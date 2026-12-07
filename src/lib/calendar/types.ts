import { Temporal } from 'temporal-polyfill';

export type ItemId = string;
export type ZonedDateTime = InstanceType<typeof Temporal.ZonedDateTime>;
export type PlainDate = InstanceType<typeof Temporal.PlainDate>;
export type Instant = InstanceType<typeof Temporal.Instant>;
export type CalendarDateTime = ZonedDateTime | PlainDate;

export interface Source {
	id: string;
	provider: 'google' | 'caldav';
	name: string;
}

export interface Calendar {
	id: string;
	sourceId: string;
	name: string;
	color: string;
	readOnly: boolean;
	supports: { events: boolean; tasks: boolean };
	visible: boolean;
}

export interface CalendarItem {
	id: ItemId;
	calendarId: string;
	kind: 'event' | 'task';
	title: string;
	allDay: boolean;
	start: CalendarDateTime;
	end: CalendarDateTime;
	readOnly: boolean;
	etag: string | null;
	recurrence: RecurrenceInfo | null;
	task: TaskInfo | null;
}

export interface RecurrenceInfo {
	seriesId: string;
	recurrenceId: string;
	isException: boolean;
}

export interface TaskInfo {
	status: 'NEEDS-ACTION' | 'IN-PROCESS' | 'COMPLETED' | 'CANCELLED';
	completedAt: Instant | null;
	timing: 'start-due' | 'start-duration' | 'start-only' | 'due-only' | 'date';
}

export interface ItemPatch {
	scope: 'series' | 'occurrence';
	etag: string | null;
	title?: string;
	calendarId?: string;
	allDay?: boolean;
	start?: string;
	end?: string;
	status?: TaskInfo['status'];
}
