import { afterEach, describe, expect, it, vi } from 'vitest';
import { google } from 'googleapis';
import { encodeItemId } from '#lib/calendar/identity.js';
import {
	clearCalendarCachesForTests,
	getCalendarList,
	patchItem
} from '#lib/server/calendar-service.js';
import {
	resetGoogleForTests,
	setGoogleClientFactoryForTests
} from '#lib/server/providers/google.js';
import {
	resetSourcesForTests,
	setSourcesForTests,
	type ServerSource
} from '#lib/server/sources.js';

const source1: ServerSource = {
	id: 'one',
	provider: 'google',
	name: 'One',
	accessToken: 'token-one'
};
const source2: ServerSource = {
	id: 'two',
	provider: 'google',
	name: 'Two',
	accessToken: 'token-two'
};

afterEach(() => {
	clearCalendarCachesForTests();
	resetGoogleForTests();
	resetSourcesForTests();
});

describe('same-source calendar patch validation', () => {
	it('rejects moving an item into a calendar belonging to another source', async () => {
		setSourcesForTests([source1, source2]);
		setGoogleClientFactoryForTests((source) => {
			const list = vi.fn().mockResolvedValue({
				data: {
					items: [
						{
							id: `${source.id}-calendar`,
							summary: `${source.name} calendar`,
							accessRole: 'writer'
						}
					]
				}
			});
			return {
				calendarList: { list }
			} as unknown as ReturnType<typeof google.calendar>;
		});
		const { calendars } = await getCalendarList();
		const itemId = encodeItemId({
			calendarId: calendars[0].id,
			objectRef: 'event-1',
			recurrenceId: null
		});
		await expect(
			patchItem(itemId, {
				scope: 'series',
				etag: null,
				calendarId: calendars[1].id
			})
		).rejects.toThrow('same source');
	});

	it('rejects unknown item locators as a client error', async () => {
		setSourcesForTests([source1]);
		await expect(
			patchItem('not-an-item-id', { scope: 'series', etag: null })
		).rejects.toThrow('Invalid item id');
	});
});
