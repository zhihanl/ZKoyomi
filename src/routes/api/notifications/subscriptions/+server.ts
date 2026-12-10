import type { RequestHandler } from './$types.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import { rescanReminders } from '#lib/server/push/index.js';
import {
	pushSubscriptionRepository,
	validateSubscriptionInput
} from '#lib/server/push/subscriptions.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';

function safe(record: {
	endpoint: string;
	timeZone: string;
	allDayReminderTime: string;
	mutedCalendarIds?: string[];
	createdAt: string;
	lastSeenAt: string;
}) {
	return {
		endpoint: record.endpoint,
		timeZone: record.timeZone,
		allDayReminderTime: record.allDayReminderTime,
		mutedCalendarIds: record.mutedCalendarIds ?? [],
		createdAt: record.createdAt,
		lastSeenAt: record.lastSeenAt
	};
}

/** Registers or refreshes this device for reminder notifications. */
export const POST: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const input = validateSubscriptionInput(await settingsBody(request));
		const record = await pushSubscriptionRepository.upsert(input);
		void rescanReminders().catch(() => undefined);
		return Response.json(safe(record), {
			status: 201,
			headers: { 'Cache-Control': 'no-store' }
		});
	} catch (error) {
		return errorResponse(error);
	}
};

/** Removes this device's registration; the body carries its endpoint. */
export const DELETE: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (
			!body ||
			typeof body !== 'object' ||
			typeof (body as { endpoint?: unknown }).endpoint !== 'string'
		)
			throw new HttpError(400, 'Notification endpoint is required');
		const removed = await pushSubscriptionRepository.remove(
			(body as { endpoint: string }).endpoint
		);
		return Response.json(
			{ removed },
			{ headers: { 'Cache-Control': 'no-store' } }
		);
	} catch (error) {
		return errorResponse(error);
	}
};
