import type {
	Calendar,
	CalendarItem,
	ItemDelete,
	ItemSource,
	Source
} from '../../calendar/types.js';
import type { TaskWindow } from '../ical/parse.js';
import type { ServerSource } from '../sources.js';
import type { ServerItemPatch } from '../validation.js';
import {
	createCaldavItem,
	deleteCaldavItem,
	fetchCaldavItems,
	fetchCaldavItemSource,
	fetchCaldavTasks,
	listCaldavCalendars,
	patchCaldavItem,
	searchCaldavItems
} from './caldav/index.js';
import {
	createGoogleItem,
	deleteGoogleItem,
	fetchGoogleItems,
	fetchGoogleItemSource,
	listGoogleCalendars,
	patchGoogleItem,
	searchGoogleItems
} from './google/index.js';

export type ItemDraft = Partial<CalendarItem> & {
	title: string;
	kind: 'event' | 'task';
};

/** The operations the calendar service needs from any connected provider. */
export interface CalendarProvider {
	listCalendars(source: ServerSource): Promise<Calendar[]>;
	fetchItems(
		source: ServerSource,
		calendar: Calendar,
		from: string,
		to: string
	): Promise<CalendarItem[]>;
	/** Every task for task views; providers without tasks return none. */
	fetchTasks(
		source: ServerSource,
		calendar: Calendar,
		window: TaskWindow
	): Promise<CalendarItem[]>;
	searchItems(
		source: ServerSource,
		calendar: Calendar,
		query: string,
		now: string
	): Promise<CalendarItem[]>;
	createItem(
		source: ServerSource,
		calendarId: string,
		draft: ItemDraft
	): Promise<CalendarItem>;
	patchItem(
		source: ServerSource,
		id: string,
		patch: ServerItemPatch,
		targetCalendar?: Calendar
	): Promise<CalendarItem>;
	deleteItem(
		source: ServerSource,
		id: string,
		etag?: string | null,
		options?: ItemDelete
	): Promise<void>;
	fetchItemSource(source: ServerSource, id: string): Promise<ItemSource>;
}

const caldavProvider: CalendarProvider = {
	listCalendars: listCaldavCalendars,
	fetchItems: fetchCaldavItems,
	fetchTasks: fetchCaldavTasks,
	searchItems: searchCaldavItems,
	createItem: createCaldavItem,
	patchItem: patchCaldavItem,
	deleteItem: deleteCaldavItem,
	fetchItemSource: fetchCaldavItemSource
};

const googleProvider: CalendarProvider = {
	listCalendars: listGoogleCalendars,
	fetchItems: fetchGoogleItems,
	fetchTasks: async () => [],
	searchItems: searchGoogleItems,
	createItem: createGoogleItem,
	patchItem: patchGoogleItem,
	deleteItem: deleteGoogleItem,
	fetchItemSource: fetchGoogleItemSource
};

export const providers: Record<Source['provider'], CalendarProvider> = {
	caldav: caldavProvider,
	google: googleProvider
};

export function providerFor(source: ServerSource): CalendarProvider {
	return providers[source.provider];
}
