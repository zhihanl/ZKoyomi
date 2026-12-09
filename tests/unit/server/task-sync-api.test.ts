import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../../../src/routes/api/task-sync/+server.js';

const mocks = vi.hoisted(() => ({
	read: vi.fn(),
	create: vi.fn(),
	remove: vi.fn(),
	run: vi.fn()
}));
vi.mock('#lib/server/task-sync/repository.js', () => ({
	taskSyncRepository: { read: mocks.read }
}));
vi.mock('#lib/server/task-sync/connections.js', () => ({
	createTaskSyncConnectionService: () => ({
		create: mocks.create,
		remove: mocks.remove
	})
}));
vi.mock('#lib/server/task-sync/worker.js', () => ({
	runTaskSync: mocks.run
}));

const configuration = {
	version: 1,
	connections: [
		{
			id: 'connection',
			taskCalendarId: 'caldav:tasks:YQ',
			googleCalendarId: 'google:events:Yg',
			taskCalendarIdentity: 'a'.repeat(64),
			googleCalendarIdentity: 'b'.repeat(64),
			state: {
				lastSuccessfulSync: '2026-12-08T12:00:00.000Z',
				lastError: null,
				issues: [{ id: 'issue', type: 'undated', taskIds: ['task-uid'] }]
			}
		}
	]
};

beforeEach(() => {
	vi.resetAllMocks();
	mocks.read.mockResolvedValue({ revision: 'revision-one', configuration });
});

describe('task sync API', () => {
	it('returns connection health without internal identities', async () => {
		const response = await GET({} as Parameters<typeof GET>[0]);
		const body = await response.json();
		expect(body).toMatchObject({
			revision: 'revision-one',
			connections: [
				{
					id: 'connection',
					taskCalendarId: 'caldav:tasks:YQ',
					googleCalendarId: 'google:events:Yg',
					lastSuccessfulSync: '2026-12-08T12:00:00.000Z',
					lastError: null,
					issues: [{ id: 'issue', type: 'undated', taskIds: ['task-uid'] }]
				}
			]
		});
		expect(JSON.stringify(body)).not.toContain('a'.repeat(64));
		expect(response.headers.get('Cache-Control')).toBe('no-store');
	});

	it('rejects cross-origin mutations before invoking services', async () => {
		const response = await POST({
			request: new Request('http://localhost:5173/api/task-sync', {
				method: 'POST',
				headers: {
					origin: 'https://attacker.example',
					'content-type': 'application/json'
				},
				body: JSON.stringify({
					action: 'remove',
					revision: 'revision-one',
					connectionId: 'connection',
					confirmed: true
				})
			})
		} as Parameters<typeof POST>[0]);
		expect(response.status).toBe(403);
		expect(mocks.remove).not.toHaveBeenCalled();
	});

	it('requires explicit removal confirmation and retains remote items', async () => {
		mocks.remove.mockResolvedValue({
			revision: 'revision-two',
			configuration: { version: 1, connections: [] }
		});
		const response = await POST({
			request: new Request('http://localhost:5173/api/task-sync', {
				method: 'POST',
				headers: {
					origin: 'http://localhost:5173',
					'content-type': 'application/json'
				},
				body: JSON.stringify({
					action: 'remove',
					revision: 'revision-one',
					connectionId: 'connection',
					confirmed: true
				})
			})
		} as Parameters<typeof POST>[0]);
		expect(response.status).toBe(200);
		expect(mocks.remove).toHaveBeenCalledWith('revision-one', 'connection');
		expect(await response.json()).toEqual({
			revision: 'revision-two',
			connections: []
		});
	});
});
