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
export type RecurrenceDay = 'SU' | 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA';

export interface RecurrenceRule {
	frequency: RecurrenceFrequency;
	interval?: number;
	byDay?: RecurrenceDay[];
	bySetPos?: number;
	count?: number;
	/** Inclusive last recurrence date in the entry's local calendar. */
	until?: string;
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
	/** True for the signed-in account's own attendee entry. */
	self?: boolean;
}

/** An attendee's answer to an invitation. */
export type InvitationResponse = 'accepted' | 'declined' | 'tentative';

export interface CalendarCapabilities {
	location: FieldCapability;
	description: FieldCapability;
	timeZone: FieldCapability;
	recurrence: FieldCapability;
	reminders: FieldCapability;
	/** Longest lead time the provider accepts for a reminder, in minutes. */
	reminderLimitMinutes?: number;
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
	/** Grid placement; null only for undated tasks. */
	start: CalendarDateTime | null;
	end: CalendarDateTime | null;
	readOnly: boolean;
	etag: string | null;
	/** Version of the recurring master when an expanded provider instance is loaded. */
	seriesEtag?: string | null;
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

/** An item that can be placed on the calendar grid. */
export type ScheduledItem = CalendarItem & {
	start: CalendarDateTime;
	end: CalendarDateTime;
};

export interface RecurrenceInfo {
	seriesId: string;
	recurrenceId: string;
	isException: boolean;
}

export interface TaskInfo {
	status: 'NEEDS-ACTION' | 'IN-PROCESS' | 'COMPLETED' | 'CANCELLED';
	completedAt: Instant | null;
	timing:
		| 'start-due'
		| 'start-duration'
		| 'start-only'
		| 'due-only'
		| 'date'
		| 'undated';
	/** The task's own DTSTART and DUE values, without grid synthesis. */
	start: CalendarDateTime | null;
	due: CalendarDateTime | null;
}

export interface ItemPatch {
	scope: 'series' | 'occurrence';
	etag: string | null;
	seriesEtag?: string | null;
	confirmRecurrenceChange?: boolean;
	title?: string;
	calendarId?: string;
	allDay?: boolean;
	/** Tasks accept null for both to remove their dates. */
	start?: string | null;
	end?: string | null;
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
	/** The signed-in attendee's own invitation response; sent alone. */
	responseStatus?: InvitationResponse;
}

export type DeleteScope = 'occurrence' | 'series' | 'future';

export interface ItemDelete {
	scope?: DeleteScope;
	etag?: string | null;
	seriesEtag?: string | null;
}

/** The provider's stored representation of an entry, for debugging. */
export interface ItemSource {
	provider: Source['provider'];
	contentType: 'text/calendar' | 'application/json';
	/** CalDAV object URL; absent for Google. */
	href?: string;
	etag: string | null;
	data: string;
}
