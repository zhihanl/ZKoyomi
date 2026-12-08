import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPresentationRepository } from '#lib/server/presentation-repository.js';
import {
	GET,
	POST
} from '../../../src/routes/api/calendar-presentation/+server.js';
import { presentationRepository } from '#lib/server/presentation-repository.js';

vi.mock('node:fs/promises', async (original) => ({
	...(await original<typeof fs>())
}));
let directory: string;
beforeEach(async () => {
	directory = await fs.mkdtemp(join(tmpdir(), 'zkoyomi-presentation-'));
});
afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await fs.rm(directory, { recursive: true, force: true });
});
const mutation = { type: 'create-group', id: 'work', name: 'Work' } as const;
describe('presentation persistence', () => {
	it('creates durable data, rejects concurrent stale revisions, and preserves committed data on failure', async () => {
		const file = join(directory, 'presentation.json');
		const repository = createPresentationRepository(file);
		const initial = await repository.read();
		const results = await Promise.allSettled([
			repository.mutate(initial.revision, mutation, ['caldav:one:YQ']),
			repository.mutate(initial.revision, { ...mutation, id: 'other' }, [])
		]);
		expect(results.map((entry) => entry.status)).toEqual([
			'fulfilled',
			'rejected'
		]);
		const current = await repository.read();
		expect(current.presentation.ungrouped).toEqual(['caldav:one:YQ']);
		expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
		vi.spyOn(fs, 'rename').mockRejectedValue(new Error('disk'));
		await expect(
			repository.mutate(
				current.revision,
				{ type: 'delete-group', id: 'work' },
				[]
			)
		).rejects.toMatchObject({ status: 500 });
		expect(await repository.read()).toEqual(current);
	});
	it('does not replace malformed data or accept unknown group targets', async () => {
		const file = join(directory, 'presentation.json');
		const repository = createPresentationRepository(file);
		await fs.writeFile(file, '{invalid');
		await expect(repository.read()).rejects.toMatchObject({ status: 500 });
		await expect(repository.mutate('bad', mutation, [])).rejects.toMatchObject({
			status: 500
		});
		expect(await fs.readFile(file, 'utf8')).toBe('{invalid');
		await fs.unlink(file);
		const current = await repository.read();
		await expect(
			repository.mutate(
				current.revision,
				{ type: 'delete-group', id: 'missing' },
				[]
			)
		).rejects.toMatchObject({ status: 400 });
	});
	it('validates API actions and origins and exposes only safe metadata', async () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('ORIGIN', undefined);
		const snapshot = await createPresentationRepository(
			join(directory, 'api.json')
		).read();
		vi.spyOn(presentationRepository, 'read').mockResolvedValue(snapshot);
		const save = vi
			.spyOn(presentationRepository, 'mutate')
			.mockResolvedValue(snapshot);
		const post = (body: unknown, origin = 'http://127.0.0.1:5173') =>
			POST({
				request: new Request(
					'http://127.0.0.1:5173/api/calendar-presentation',
					{
						method: 'POST',
						headers: { Origin: origin },
						body: JSON.stringify(body)
					}
				)
			} as Parameters<typeof POST>[0]);
		const body = { revision: snapshot.revision, mutation, calendarIds: [] };
		expect((await post(body)).status).toBe(200);
		expect((await post(body, 'http://untrusted.example')).status).toBe(403);
		expect(
			(await post({ ...body, mutation: { type: 'delete-group' } })).status
		).toBe(400);
		expect(save).toHaveBeenCalledTimes(1);
		expect(await (await GET({} as Parameters<typeof GET>[0])).json()).toEqual(
			snapshot
		);
	});
});
