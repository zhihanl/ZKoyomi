import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Calendar } from '#lib/calendar/types.js';
import type { ServerSource } from '#lib/server/sources.js';
import { resolveSyncSelection } from '#lib/server/task-sync/selection.js';

const mocks = vi.hoisted(() => ({
	getSources: vi.fn(),
	getSourceGeneration: vi.fn(),
	listCaldavCalendars: vi.fn(),
	listGoogleCalendars: vi.fn(),
	googleSyncCalendarIdentity: vi.fn()
}));
vi.mock('#lib/server/sources.js', () => mocks);
vi.mock('#lib/server/providers/caldav/index.js', () => mocks);
vi.mock('#lib/server/providers/google/index.js', () => mocks);

const taskSource: ServerSource = {
	id: 'tasks',
	provider: 'caldav',
	name: 'Tasks'
};
const googleSource: ServerSource = {
	id: 'events',
	provider: 'google',
	name: 'Events'
};
const id = (provider: string, source: string, remote: string) =>
	`${provider}:${source}:${Buffer.from(remote).toString('base64url')}`;
const taskId = id('caldav', 'tasks', 'https://example.test/tasks/');
const googleId = id('google', 'events', 'calendar@example.test');
const calendar = (id: string, sourceId: string): Calendar => ({
	id,
	sourceId,
	name: 'Calendar',
	color: '#000000',
	readOnly: false,
	supports: { events: true, tasks: true },
	visible: true
});

beforeEach(() => {
	vi.resetAllMocks();
	mocks.getSourceGeneration.mockReturnValue(1);
	mocks.getSources.mockResolvedValue([taskSource, googleSource]);
	mocks.listCaldavCalendars.mockResolvedValue([calendar(taskId, 'tasks')]);
	mocks.listGoogleCalendars.mockResolvedValue([calendar(googleId, 'events')]);
	mocks.googleSyncCalendarIdentity.mockReturnValue('calendar@example.test');
});

describe('sync calendar selection', () => {
	it('uses normalized CalDAV URLs and Google IDs across source connections', async () => {
		const first = await resolveSyncSelection(taskId, googleId);
		const aliasTaskId = id(
			'caldav',
			'other',
			'https://EXAMPLE.test:443/%74asks'
		);
		const aliasGoogleId = id('google', 'another', 'calendar@example.test');
		mocks.getSources.mockResolvedValue([
			{ ...taskSource, id: 'other' },
			{ ...googleSource, id: 'another' }
		]);
		mocks.listCaldavCalendars.mockResolvedValue([
			calendar(aliasTaskId, 'other')
		]);
		mocks.listGoogleCalendars.mockResolvedValue([
			calendar(aliasGoogleId, 'another')
		]);
		expect(await resolveSyncSelection(aliasTaskId, aliasGoogleId)).toEqual(
			first
		);
	});

	it('rejects disabled, missing, incompatible and read-only Google calendars', async () => {
		mocks.getSources.mockResolvedValue([
			{ ...taskSource, disabledCalendarIds: [taskId] },
			googleSource
		]);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 400
		});
		mocks.getSources.mockResolvedValue([taskSource, googleSource]);
		mocks.listCaldavCalendars.mockResolvedValue([]);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 404
		});
		mocks.listCaldavCalendars.mockResolvedValue([
			{ ...calendar(taskId, 'tasks'), readOnly: true }
		]);
		await expect(resolveSyncSelection(taskId, googleId)).resolves.toMatchObject(
			{ taskCalendarIdentity: expect.any(String) }
		);
		mocks.listCaldavCalendars.mockResolvedValue([
			{ ...calendar(taskId, 'tasks'), supports: { events: true, tasks: false } }
		]);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 400
		});
		mocks.listCaldavCalendars.mockResolvedValue([calendar(taskId, 'tasks')]);
		mocks.listGoogleCalendars.mockResolvedValue([
			{ ...calendar(googleId, 'events'), readOnly: true }
		]);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 403
		});
		mocks.getSources.mockResolvedValue([taskSource]);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 404
		});
	});

	it('rejects changed source configuration and invalid or credential-bearing URLs', async () => {
		mocks.getSourceGeneration.mockReturnValueOnce(1).mockReturnValueOnce(2);
		await expect(resolveSyncSelection(taskId, googleId)).rejects.toMatchObject({
			status: 409
		});
		mocks.getSourceGeneration.mockReturnValue(1);
		const unsafeId = id(
			'caldav',
			'tasks',
			'https://user:pass@example.test/tasks/'
		);
		mocks.listCaldavCalendars.mockResolvedValue([calendar(unsafeId, 'tasks')]);
		await expect(
			resolveSyncSelection(unsafeId, googleId)
		).rejects.toMatchObject({
			status: 400
		});
		const queryId = id(
			'caldav',
			'tasks',
			'https://example.test/tasks/?token=secret'
		);
		mocks.listCaldavCalendars.mockResolvedValue([calendar(queryId, 'tasks')]);
		await expect(resolveSyncSelection(queryId, googleId)).rejects.toMatchObject(
			{
				status: 400
			}
		);
	});
});
