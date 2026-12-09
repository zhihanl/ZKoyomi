/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import {
	notificationTarget,
	parseReminderPayload
} from '#lib/calendar/push-payload.js';

// This worker only receives reminders; it caches nothing and never intercepts fetches.
const worker = self as unknown as ServiceWorkerGlobalScope;

worker.addEventListener('install', () => {
	void worker.skipWaiting();
});

worker.addEventListener('activate', (event) => {
	event.waitUntil(worker.clients.claim());
});

worker.addEventListener('push', (event) => {
	let data: unknown;
	try {
		data = event.data?.json() ?? null;
	} catch {
		data = { title: event.data?.text() ?? 'Reminder' };
	}
	const payload = parseReminderPayload(data);
	event.waitUntil(
		worker.registration.showNotification(payload.title, {
			body: payload.body,
			tag: payload.tag,
			icon: '/apple-touch-icon.png',
			badge: '/apple-touch-icon.png',
			data: { url: payload.url }
		})
	);
});

worker.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url =
		typeof event.notification.data?.url === 'string'
			? event.notification.data.url
			: '/';
	const target = notificationTarget(url, worker.location.origin);
	event.waitUntil(
		worker.clients
			.matchAll({ type: 'window', includeUncontrolled: true })
			.then(async (clients) => {
				const existing = clients.find(
					(client) => new URL(client.url).origin === worker.location.origin
				);
				if (existing) {
					await existing.focus();
					if ('navigate' in existing) await existing.navigate(target);
					return;
				}
				await worker.clients.openWindow(target);
			})
	);
});
