import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { createSourceRepository } from '#lib/server/source-repository.js';
import {
	getCalendarList,
	getItems,
	getSourceCalendars
} from '#lib/server/calendar-service.js';
import { listCaldavCalendars } from '#lib/server/providers/caldav/index.js';
import { publishSources } from '#lib/server/sources.js';

describe.skipIf(!process.env.CALDAV_URL)('live source reconciliation', () => {
	it('loads multiple connections without restart and removes only local configuration/items', async () => {
		const directory = await mkdtemp(
			join(tmpdir(), 'zkoyomi-source-integration-')
		);
		const file = join(directory, 'sources.json');
		const source = {
			id: 'integration-one',
			provider: 'caldav' as const,
			name: 'First',
			url: process.env.CALDAV_URL!,
			username: 'dev',
			password: 'dev',
			authMethod: 'Basic' as const,
			calendars: [
				{
					name: 'Calendar',
					url: 'calendar/',
					components: ['VEVENT' as const, 'VTODO' as const]
				}
			]
		};
		try {
			await writeFile(file, JSON.stringify([source]));
			publishSources([source]);
			const repository = createSourceRepository(file);
			const initial = await getCalendarList();
			expect(initial.calendars).toHaveLength(1);
			const snapshot = await repository.read();
			const updated = await repository.mutate(snapshot.revision, (sources) => [
				...sources,
				{ ...source, id: 'integration-two', name: 'Second' }
			]);
			const list = await getCalendarList();
			expect(list.sources).toHaveLength(2);
			expect(new Set(list.calendars.map((calendar) => calendar.id)).size).toBe(
				2
			);
			const first = list.calendars.find(
				(calendar) => calendar.sourceId === source.id
			)!;
			const disabled = await repository.setCalendarSelection(
				updated.revision,
				source.id,
				[{ id: first.id, enabled: false }]
			);
			expect(
				(await getCalendarList()).calendars.map((entry) => entry.id)
			).not.toContain(first.id);
			expect(await getSourceCalendars(source.id)).toMatchObject([
				{ id: first.id, enabled: false }
			]);
			expect(await listCaldavCalendars(source)).toHaveLength(1);
			const enabled = await repository.setCalendarSelection(
				disabled.revision,
				source.id,
				[{ id: first.id, enabled: true }]
			);
			expect((await getCalendarList()).calendars).toHaveLength(2);
			await repository.mutate(enabled.revision, () => []);
			expect((await getCalendarList()).calendars).toEqual([]);
			const now = Temporal.Now.instant();
			expect(
				await getItems(now.toString(), now.add({ hours: 168 }).toString())
			).toEqual([]);
			expect(await listCaldavCalendars(source)).toHaveLength(1);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});
});
