import type { Calendar } from './types.js';
import type { ResolvedTheme } from './preferences.js';

export const calendarPalette = [
	{
		id: 'rosewater',
		name: 'Rosewater',
		light: '#ad7772',
		dark: '#e5b3ad',
		'catppuccin-latte': '#dc8a78',
		'catppuccin-frappe': '#f2d5cf',
		'catppuccin-macchiato': '#f4dbd6',
		'catppuccin-mocha': '#f5e0dc'
	},
	{
		id: 'flamingo',
		name: 'Flamingo',
		light: '#b96c6c',
		dark: '#edaaaa',
		'catppuccin-latte': '#dd7878',
		'catppuccin-frappe': '#eebebe',
		'catppuccin-macchiato': '#f0c6c6',
		'catppuccin-mocha': '#f2cdcd'
	},
	{
		id: 'pink',
		name: 'Pink',
		light: '#a65082',
		dark: '#db9ac0',
		'catppuccin-latte': '#ea76cb',
		'catppuccin-frappe': '#f4b8e4',
		'catppuccin-macchiato': '#f5bde6',
		'catppuccin-mocha': '#f5c2e7'
	},
	{
		id: 'purple',
		name: 'Purple',
		light: '#7956a3',
		dark: '#bca0df',
		'catppuccin-latte': '#8839ef',
		'catppuccin-frappe': '#ca9ee6',
		'catppuccin-macchiato': '#c6a0f6',
		'catppuccin-mocha': '#cba6f7'
	},
	{
		id: 'red',
		name: 'Red',
		light: '#b45257',
		dark: '#ea989e',
		'catppuccin-latte': '#d20f39',
		'catppuccin-frappe': '#e78284',
		'catppuccin-macchiato': '#ed8796',
		'catppuccin-mocha': '#f38ba8'
	},
	{
		id: 'maroon',
		name: 'Maroon',
		light: '#a34454',
		dark: '#e28d9b',
		'catppuccin-latte': '#e64553',
		'catppuccin-frappe': '#ea999c',
		'catppuccin-macchiato': '#ee99a0',
		'catppuccin-mocha': '#eba0ac'
	},
	{
		id: 'orange',
		name: 'Orange',
		light: '#b36935',
		dark: '#e8ab77',
		'catppuccin-latte': '#fe640b',
		'catppuccin-frappe': '#ef9f76',
		'catppuccin-macchiato': '#f5a97f',
		'catppuccin-mocha': '#fab387'
	},
	{
		id: 'yellow',
		name: 'Yellow',
		light: '#947118',
		dark: '#dbc36e',
		'catppuccin-latte': '#df8e1d',
		'catppuccin-frappe': '#e5c890',
		'catppuccin-macchiato': '#eed49f',
		'catppuccin-mocha': '#f9e2af'
	},
	{
		id: 'green',
		name: 'Green',
		light: '#487c45',
		dark: '#9ac78e',
		'catppuccin-latte': '#40a02b',
		'catppuccin-frappe': '#a6d189',
		'catppuccin-macchiato': '#a6da95',
		'catppuccin-mocha': '#a6e3a1'
	},
	{
		id: 'teal',
		name: 'Teal',
		light: '#287c80',
		dark: '#75c5c7',
		'catppuccin-latte': '#179299',
		'catppuccin-frappe': '#81c8be',
		'catppuccin-macchiato': '#8bd5ca',
		'catppuccin-mocha': '#94e2d5'
	},
	{
		id: 'sky',
		name: 'Sky',
		light: '#3e7891',
		dark: '#83b9d1',
		'catppuccin-latte': '#04a5e5',
		'catppuccin-frappe': '#99d1db',
		'catppuccin-macchiato': '#91d7e3',
		'catppuccin-mocha': '#89dceb'
	},
	{
		id: 'sapphire',
		name: 'Sapphire',
		light: '#366b8d',
		dark: '#80b0d1',
		'catppuccin-latte': '#209fb5',
		'catppuccin-frappe': '#85c1dc',
		'catppuccin-macchiato': '#7dc4e4',
		'catppuccin-mocha': '#74c7ec'
	},
	{
		id: 'blue',
		name: 'Blue',
		light: '#4266a8',
		dark: '#8eafe8',
		'catppuccin-latte': '#1e66f5',
		'catppuccin-frappe': '#8caaee',
		'catppuccin-macchiato': '#8aadf4',
		'catppuccin-mocha': '#89b4fa'
	},
	{
		id: 'lavender',
		name: 'Lavender',
		light: '#6d64aa',
		dark: '#aaa2e1',
		'catppuccin-latte': '#7287fd',
		'catppuccin-frappe': '#babbf1',
		'catppuccin-macchiato': '#b7bdf8',
		'catppuccin-mocha': '#b4befe'
	}
] as const satisfies readonly {
	id: string;
	name: string;
	light: string;
	dark: string;
	'catppuccin-latte': string;
	'catppuccin-frappe': string;
	'catppuccin-macchiato': string;
	'catppuccin-mocha': string;
}[];
export type CalendarColour = (typeof calendarPalette)[number]['id'];
export interface CalendarGroup {
	id: string;
	name: string;
	calendarIds: string[];
}
export interface CalendarPresentation {
	version: 1;
	ungrouped: string[];
	groups: CalendarGroup[];
	overrides: Record<string, { name?: string; colour?: CalendarColour }>;
	/** Task sidebar order, independent of groups; absent calendars follow the flat order. */
	taskOrder: string[];
}
export interface PresentationSnapshot {
	presentation: CalendarPresentation;
	revision: string;
}
export type PresentationMutation =
	| { type: 'create-group'; id: string; name: string }
	| { type: 'rename-group'; id: string; name: string }
	| { type: 'delete-group'; id: string }
	| { type: 'move-group'; id: string; beforeId: string | null }
	| {
			type: 'move-calendar';
			id: string;
			groupId: string | null;
			beforeId: string | null;
	  }
	| { type: 'move-task-calendar'; id: string; beforeId: string | null }
	| { type: 'rename-calendar'; id: string; name: string }
	| { type: 'colour-calendar'; id: string; colour: CalendarColour | null };

export function emptyPresentation(): CalendarPresentation {
	return {
		version: 1,
		ungrouped: [],
		groups: [],
		overrides: {},
		taskOrder: []
	};
}
function record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function calendarId(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		/^(caldav|google):[^:\s]+:[A-Za-z0-9_-]+$/.test(value)
	);
}
function groupId(value: unknown): value is string {
	return typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value);
}
function name(value: unknown): string {
	if (typeof value !== 'string' || !value.trim())
		throw new TypeError('A nonempty name is required');
	return value.trim();
}
function colour(value: unknown): CalendarColour {
	const entry = calendarPalette.find((entry) => entry.id === value);
	if (!entry) throw new TypeError('Calendar colour is invalid');
	return entry.id;
}
export function validateCalendarIds(value: unknown): string[] {
	if (!Array.isArray(value) || !value.every(calendarId))
		throw new TypeError('Calendar IDs are invalid');
	if (new Set(value).size !== value.length)
		throw new TypeError('Calendar IDs must not be duplicated');
	return value;
}
export function validatePresentation(value: unknown): CalendarPresentation {
	if (
		!record(value) ||
		value.version !== 1 ||
		!Array.isArray(value.groups) ||
		!record(value.overrides)
	)
		throw new TypeError('Calendar presentation is invalid');
	const ungrouped = validateCalendarIds(value.ungrouped);
	const groups = value.groups.map((group: unknown) => {
		if (!record(group) || !groupId(group.id))
			throw new TypeError('Calendar group is invalid');
		return {
			id: group.id,
			name: name(group.name),
			calendarIds: validateCalendarIds(group.calendarIds)
		};
	});
	const ids = [...ungrouped, ...groups.flatMap((group) => group.calendarIds)];
	if (
		new Set(ids).size !== ids.length ||
		new Set(groups.map((group) => group.id)).size !== groups.length
	)
		throw new TypeError('Calendar membership or group IDs are duplicated');
	// Older files have no task order; it then follows the flat calendar order.
	const taskOrder = validateCalendarIds(value.taskOrder ?? []);
	const overrides = Object.fromEntries(
		Object.entries(value.overrides).map(([id, override]) => {
			if (!calendarId(id) || !record(override))
				throw new TypeError('Calendar display override is invalid');
			return [
				id,
				{
					...(override.name === undefined ? {} : { name: name(override.name) }),
					...(override.colour === undefined
						? {}
						: { colour: colour(override.colour) })
				}
			];
		})
	);
	return { version: 1, ungrouped, groups, overrides, taskOrder };
}
export function parsePresentationMutation(
	value: unknown
): PresentationMutation {
	if (!record(value) || typeof value.type !== 'string')
		throw new TypeError('Calendar presentation action is required');
	const id = value.id;
	if (value.type.endsWith('-group')) {
		if (!groupId(id)) throw new TypeError('Group ID is invalid');
		switch (value.type) {
			case 'create-group':
			case 'rename-group':
				return { type: value.type, id, name: name(value.name) };
			case 'delete-group':
				return { type: value.type, id };
			case 'move-group':
				if (value.beforeId !== null && !groupId(value.beforeId))
					throw new TypeError('Group insertion target is invalid');
				return { type: value.type, id, beforeId: value.beforeId };
		}
	}
	if (!calendarId(id)) throw new TypeError('Calendar ID is invalid');
	switch (value.type) {
		case 'rename-calendar':
			return { type: value.type, id, name: name(value.name) };
		case 'colour-calendar':
			return {
				type: value.type,
				id,
				colour: value.colour === null ? null : colour(value.colour)
			};
		case 'move-calendar':
			if (
				(value.groupId !== null && !groupId(value.groupId)) ||
				(value.beforeId !== null && !calendarId(value.beforeId))
			)
				throw new TypeError('Calendar insertion target is invalid');
			return {
				type: value.type,
				id,
				groupId: value.groupId,
				beforeId: value.beforeId
			};
		case 'move-task-calendar':
			if (value.beforeId !== null && !calendarId(value.beforeId))
				throw new TypeError('Calendar insertion target is invalid');
			return { type: value.type, id, beforeId: value.beforeId };
		default:
			throw new TypeError('Unknown calendar presentation action');
	}
}
export function reconcilePresentation(
	presentation: CalendarPresentation,
	calendarIds: readonly string[]
): CalendarPresentation {
	const next: CalendarPresentation = {
		version: 1,
		ungrouped: [...presentation.ungrouped],
		groups: presentation.groups.map((group) => ({
			...group,
			calendarIds: [...group.calendarIds]
		})),
		overrides: Object.fromEntries(
			Object.entries(presentation.overrides).map(([id, override]) => [
				id,
				{ ...override }
			])
		),
		taskOrder: []
	};
	const known = new Set([
		...next.ungrouped,
		...next.groups.flatMap((group) => group.calendarIds)
	]);
	for (const id of calendarIds) {
		if (!known.has(id)) {
			next.ungrouped.push(id);
			known.add(id);
		}
	}
	// Task positions survive only for calendars that still belong somewhere.
	next.taskOrder = presentation.taskOrder.filter((id) => known.has(id));
	return next;
}
/** Flat calendar order: ungrouped first, then each group's members. */
export function flatCalendarOrder(
	presentation: CalendarPresentation
): string[] {
	return [
		...presentation.ungrouped,
		...presentation.groups.flatMap((group) => group.calendarIds)
	];
}
/**
 * Task sidebar order: saved task positions first, then every other calendar
 * in the flat order. Call with a reconciled presentation.
 */
export function taskCalendarOrder(
	presentation: CalendarPresentation
): string[] {
	const placed = new Set(presentation.taskOrder);
	return [
		...presentation.taskOrder,
		...flatCalendarOrder(presentation).filter((id) => !placed.has(id))
	];
}
export function mutatePresentation(
	presentation: CalendarPresentation,
	mutation: PresentationMutation,
	calendarIds: readonly string[] = []
): CalendarPresentation {
	const next = reconcilePresentation(presentation, calendarIds);
	const group = next.groups.find((entry) => entry.id === mutation.id);
	const lists = [
		next.ungrouped,
		...next.groups.map((entry) => entry.calendarIds)
	];
	const insert = (list: string[], id: string, before: string | null) => {
		const index = before === null ? list.length : list.indexOf(before);
		if (index < 0) throw new TypeError('Insertion target no longer exists');
		list.splice(index, 0, id);
	};
	switch (mutation.type) {
		case 'create-group':
			if (group) throw new TypeError('Group already exists');
			next.groups.push({
				id: mutation.id,
				name: mutation.name,
				calendarIds: []
			});
			break;
		case 'rename-group':
			if (!group) throw new TypeError('Group no longer exists');
			group.name = mutation.name;
			break;
		case 'delete-group':
			if (!group) throw new TypeError('Group no longer exists');
			next.ungrouped.push(...group.calendarIds);
			next.groups = next.groups.filter((entry) => entry !== group);
			break;
		case 'move-group': {
			if (!group) throw new TypeError('Group no longer exists');
			if (mutation.beforeId === mutation.id) break;
			next.groups = next.groups.filter((entry) => entry !== group);
			const index =
				mutation.beforeId === null
					? next.groups.length
					: next.groups.findIndex((entry) => entry.id === mutation.beforeId);
			if (index < 0)
				throw new TypeError('Group insertion target no longer exists');
			next.groups.splice(index, 0, group);
			break;
		}
		default: {
			if (!lists.some((list) => list.includes(mutation.id)))
				throw new TypeError('Calendar no longer exists');
			if (mutation.type === 'move-task-calendar') {
				if (mutation.beforeId === mutation.id) break;
				const order = taskCalendarOrder(next).filter(
					(id) => id !== mutation.id
				);
				insert(order, mutation.id, mutation.beforeId);
				next.taskOrder = order;
			} else if (mutation.type === 'move-calendar') {
				const target =
					mutation.groupId === null
						? next.ungrouped
						: next.groups.find((entry) => entry.id === mutation.groupId)
								?.calendarIds;
				if (!target) throw new TypeError('Group no longer exists');
				if (mutation.beforeId === mutation.id) break;
				for (const list of lists) {
					const index = list.indexOf(mutation.id);
					if (index >= 0) list.splice(index, 1);
				}
				insert(target, mutation.id, mutation.beforeId);
			} else {
				const override = { ...next.overrides[mutation.id] };
				if (mutation.type === 'rename-calendar') override.name = mutation.name;
				else if (mutation.colour === null) delete override.colour;
				else override.colour = mutation.colour;
				if (Object.keys(override).length > 0)
					next.overrides[mutation.id] = override;
				else delete next.overrides[mutation.id];
			}
		}
	}
	return validatePresentation(next);
}
export function presentCalendars(
	calendars: readonly Calendar[],
	presentation: CalendarPresentation,
	theme: ResolvedTheme
): Calendar[] {
	const order = reconcilePresentation(
		presentation,
		calendars.map((entry) => entry.id)
	);
	const byId = new Map(calendars.map((entry) => [entry.id, entry]));
	return [
		...order.ungrouped,
		...order.groups.flatMap((group) => group.calendarIds)
	].flatMap((id) => {
		const calendar = byId.get(id);
		if (!calendar) return [];
		const override = presentation.overrides[id];
		const swatch = calendarPalette.find(
			(entry) => entry.id === override?.colour
		);
		return [
			{
				...calendar,
				name: override?.name ?? calendar.name,
				color: swatch?.[theme] ?? calendar.color
			}
		];
	});
}
