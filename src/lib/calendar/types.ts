import { Temporal } from 'temporal-polyfill';

export type ItemId = string;
export type ZonedDateTime = InstanceType<typeof Temporal.ZonedDateTime>;
export type PlainDate = InstanceType<typeof Temporal.PlainDate>;
export type Instant = InstanceType<typeof Temporal.Instant>;
export type CalendarDateTime = ZonedDateTime | PlainDate;
export type CalendarViewMode = 'week' | 'three-day' | 'day';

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
	capabilities?: CalendarCapabilities;
	visible: boolean;
}

export type FieldCapability = 'read-write' | 'read-only' | 'unsupported';
export type EventAvailability = 'busy' | 'free';
export type EventVisibility = 'default' | 'public' | 'private' | 'confidential';
export type RecurrenceFrequency =
	'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRule {
	frequency: RecurrenceFrequency;
	interval?: number;
	custom?: string;
}

export interface Reminder {
	method: 'popup' | 'email';
	minutes: number;
}

export interface Participant {
	email: string;
	name?: string;
	optional?: boolean;
	responseStatus?: 'needsAction' | 'declined' | 'tentative' | 'accepted';
}

export interface CalendarCapabilities {
	location: FieldCapability;
	description: FieldCapability;
	timeZone: FieldCapability;
	recurrence: FieldCapability;
	reminders: FieldCapability;
	availability: FieldCapability;
	visibility: FieldCapability;
	participants: FieldCapability;
	participantNotifications:
		'controllable' | 'provider-controlled' | 'uncontrolled' | 'unsupported';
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
	location?: string | null;
	description?: string | null;
	availability?: EventAvailability;
	visibility?: EventVisibility;
	timeZone?: string | null;
	recurrenceRule?: RecurrenceRule | null;
	reminders?: Reminder[];
	participants?: Participant[];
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
	location?: string | null;
	description?: string | null;
	availability?: EventAvailability;
	visibility?: EventVisibility;
	timeZone?: string | null;
	recurrence?: RecurrenceRule | null;
	recurrenceRule?: RecurrenceRule | null;
	reminders?: Reminder[] | null;
	participants?: Participant[] | null;
	notifyParticipants?: boolean;
}
