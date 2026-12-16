/* eslint-disable svelte/prefer-svelte-reactivity -- the sets below are transient locals, never read reactively */
import type { Calendar, Source } from './types.js';
import {
	emptyPresentation,
	validatePresentation,
	type PresentationMutation,
	type PresentationSnapshot
} from './presentation.js';

export interface CalendarStateHost {
	/** Calendars as presented (ordered, coloured), derived from the raw list. */
	readonly calendars: Calendar[];
	cancelInteraction(): void;
	pruneStores(affected: ReadonlySet<string>): void;
	/** Lets the shell close an editor or note that pruned calendars changed history. */
	afterPrune(affected: ReadonlySet<string>): void;
	reloadItems(): Promise<unknown>;
}

/**
 * Owns the connected sources and calendars, the shared sidebar presentation,
 * per-browser calendar visibility, and the versioning that lets in-flight
 * writes detect a connection change. Items themselves live in the stores.
 */
export function createCalendarState(host: CalendarStateHost) {
	let calendarsLoaded = $state(false);
	let sources = $state<Source[]>([]);
	let rawCalendars = $state<Calendar[]>([]);
	let presentation = $state(emptyPresentation());
	let presentationRevision = $state<string | null>(null);
	let presentationError = $state<string | null>(null);
	let presentationBusy = $state(false);
	let presentationRequest = 0;
	let visibilityError = $state<string | null>(null);
	let calendarLoadVersion = 0;
	let calendarStateVersion = 0;
	const calendarInvalidatedAt = $state<Record<string, number>>({});

	async function loadCalendars(): Promise<void> {
		const version = ++calendarLoadVersion;
		try {
			const response = await fetch('/api/calendars');
			const payload: unknown = await response.json();
			if (!response.ok) {
				const message =
					typeof payload === 'object' &&
					payload !== null &&
					'error' in payload &&
					typeof payload.error === 'string'
						? payload.error
						: `Could not load calendars (HTTP ${response.status})`;
				throw new Error(message);
			}
			if (
				typeof payload !== 'object' ||
				payload === null ||
				!('sources' in payload) ||
				!('calendars' in payload) ||
				!Array.isArray(payload.sources) ||
				!Array.isArray(payload.calendars)
			) {
				throw new TypeError('Calendars API returned an invalid response');
			}
			if (version !== calendarLoadVersion) return;
			const nextCalendars = payload.calendars as Calendar[];
			const nextIds = new Set(nextCalendars.map((calendar) => calendar.id));
			pruneCalendarState(
				new Set(
					host.calendars
						.filter((calendar) => !nextIds.has(calendar.id))
						.map((calendar) => calendar.id)
				)
			);
			sources = payload.sources as Source[];
			visibilityError = null;
			const savedVisibility = readVisibilityPreferences();
			rawCalendars = nextCalendars.map((calendar) => ({
				...calendar,
				visible: savedVisibility[calendar.id] ?? calendar.visible
			}));
			calendarsLoaded = true;
		} catch (error) {
			if (version !== calendarLoadVersion) return;
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load calendar sources';
			throw error;
		}
	}

	async function presentationResponse(
		response: Response
	): Promise<PresentationSnapshot> {
		const payload: unknown = await response.json();
		if (!response.ok) {
			throw new Error(
				typeof payload === 'object' &&
					payload !== null &&
					'error' in payload &&
					typeof payload.error === 'string'
					? payload.error
					: `Could not load sidebar (HTTP ${response.status})`
			);
		}
		if (
			!payload ||
			typeof payload !== 'object' ||
			!('revision' in payload) ||
			typeof payload.revision !== 'string' ||
			!('presentation' in payload)
		)
			throw new TypeError('Sidebar API returned an invalid response');
		return {
			revision: payload.revision,
			presentation: validatePresentation(payload.presentation)
		};
	}

	async function loadPresentation(preserveError = false): Promise<void> {
		if (presentationBusy && !preserveError) return;
		const request = ++presentationRequest;
		try {
			const snapshot = await presentationResponse(
				await fetch('/api/calendar-presentation')
			);
			if (request !== presentationRequest) return;
			presentation = snapshot.presentation;
			presentationRevision = snapshot.revision;
			if (!preserveError) presentationError = null;
		} catch (error) {
			if (request !== presentationRequest) return;
			presentationError =
				error instanceof Error ? error.message : 'Could not load sidebar';
		}
	}

	async function changePresentation(
		mutation: PresentationMutation
	): Promise<boolean> {
		if (presentationBusy || !presentationRevision) {
			presentationError = 'Sidebar is not ready to save. Refresh and retry.';
			return false;
		}
		presentationBusy = true;
		presentationError = null;
		++presentationRequest;
		try {
			const response = await fetch('/api/calendar-presentation', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					revision: presentationRevision,
					calendarIds: rawCalendars.map((calendar) => calendar.id),
					mutation
				})
			});
			const snapshot = await presentationResponse(response);
			presentation = snapshot.presentation;
			presentationRevision = snapshot.revision;
			return true;
		} catch (error) {
			presentationError =
				error instanceof Error ? error.message : 'Could not save sidebar';
			await loadPresentation(true);
			return false;
		} finally {
			presentationBusy = false;
		}
	}

	function pruneCalendarState(affected: ReadonlySet<string>): void {
		if (!affected.size) return;
		calendarStateVersion += 1;
		for (const id of affected) calendarInvalidatedAt[id] = calendarStateVersion;
		host.cancelInteraction();
		host.pruneStores(affected);
		rawCalendars = rawCalendars.filter(
			(calendar) => !affected.has(calendar.id)
		);
		host.afterPrune(affected);
	}

	async function refreshSources(sourceId?: string): Promise<void> {
		const affected = new Set(
			host.calendars
				.filter((calendar) => !sourceId || calendar.sourceId === sourceId)
				.map((calendar) => calendar.id)
		);
		pruneCalendarState(affected);
		sources = sources.filter((source) => source.id !== sourceId);
		await loadCalendars();
		await host.reloadItems();
	}

	function readVisibilityPreferences(
		throwOnFailure = false
	): Record<string, boolean> {
		try {
			const raw = localStorage.getItem('zkoyomi.calendarVisibility');
			if (!raw) return {};
			const parsed: unknown = JSON.parse(raw);
			if (
				typeof parsed !== 'object' ||
				parsed === null ||
				Array.isArray(parsed)
			) {
				throw new TypeError(
					'Saved calendar visibility preferences are invalid'
				);
			}
			const result: Record<string, boolean> = {};
			for (const [id, value] of Object.entries(parsed)) {
				if (typeof value !== 'boolean') {
					throw new TypeError(
						'Saved calendar visibility preferences are invalid'
					);
				}
				result[id] = value;
			}
			return result;
		} catch (error) {
			if (throwOnFailure) throw error;
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load saved calendar visibility';
			return {};
		}
	}

	function toggleCalendar(calendarId: string): void {
		const calendar = host.calendars.find((entry) => entry.id === calendarId);
		if (calendar) setCalendarVisibility([calendarId], !calendar.visible);
	}

	function setCalendarVisibility(ids: string[], visible: boolean): void {
		try {
			const affected = new Set(ids);
			const next = rawCalendars.map((calendar) =>
				affected.has(calendar.id) ? { ...calendar, visible } : calendar
			);
			localStorage.setItem(
				'zkoyomi.calendarVisibility',
				JSON.stringify({
					...readVisibilityPreferences(true),
					...Object.fromEntries(
						next.map((calendar) => [calendar.id, calendar.visible])
					)
				})
			);
			rawCalendars = next;
			visibilityError = null;
		} catch (error) {
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not save calendar visibility';
		}
	}

	/** True when `calendarId` has not been invalidated since `startedAt`. */
	function isCurrent(calendarId: string, startedAt: number): boolean {
		return (calendarInvalidatedAt[calendarId] ?? 0) <= startedAt;
	}

	return {
		get calendarsLoaded() {
			return calendarsLoaded;
		},
		get sources() {
			return sources;
		},
		get rawCalendars() {
			return rawCalendars;
		},
		get presentation() {
			return presentation;
		},
		get presentationRevision() {
			return presentationRevision;
		},
		get presentationError() {
			return presentationError;
		},
		get presentationBusy() {
			return presentationBusy;
		},
		get visibilityError() {
			return visibilityError;
		},
		/** Increases whenever calendars are pruned; compare with `isCurrent`. */
		get stateVersion() {
			return calendarStateVersion;
		},
		isCurrent,
		loadCalendars,
		loadPresentation,
		changePresentation,
		refreshSources,
		toggleCalendar,
		setCalendarVisibility
	};
}
