/**
 * The single table of application keyboard shortcuts. Key handling, the
 * Settings page, and the documentation all derive from it, so a binding can
 * be changed in one place.
 */

export type ShortcutAction =
	| 'today'
	| 'previous'
	| 'next'
	| 'view-day'
	| 'view-three-day'
	| 'view-week'
	| 'create-entry'
	| 'quick-add'
	| 'search'
	| 'toggle-time-zones'
	| 'toggle-sidebar';

export type ShortcutContext = 'calendar' | 'tasks' | 'both';
export type ShortcutGroup = 'Navigation' | 'Views' | 'Create' | 'Panels';

export interface KeyBinding {
	/** `KeyboardEvent.key`, with single characters lower-cased. */
	key: string;
	ctrl?: boolean;
	alt?: boolean;
	shift?: boolean;
	meta?: boolean;
}

export interface ShortcutDefinition {
	id: ShortcutAction;
	label: string;
	description: string;
	group: ShortcutGroup;
	context: ShortcutContext;
	default: KeyBinding;
}

export const shortcutDefinitions: readonly ShortcutDefinition[] = [
	{
		id: 'today',
		label: 'Today',
		description: 'Show the current date.',
		group: 'Navigation',
		context: 'calendar',
		default: { key: 't' }
	},
	{
		id: 'previous',
		label: 'Previous range',
		description: 'Move back one day, three days, or week.',
		group: 'Navigation',
		context: 'calendar',
		default: { key: 'ArrowLeft' }
	},
	{
		id: 'next',
		label: 'Next range',
		description: 'Move forward one day, three days, or week.',
		group: 'Navigation',
		context: 'calendar',
		default: { key: 'ArrowRight' }
	},
	{
		id: 'view-day',
		label: 'Day view',
		description: 'Show one day.',
		group: 'Views',
		context: 'calendar',
		default: { key: 'd' }
	},
	{
		id: 'view-three-day',
		label: '3-day view',
		description: 'Show the focused date and the next two days.',
		group: 'Views',
		context: 'calendar',
		default: { key: '3' }
	},
	{
		id: 'view-week',
		label: 'Week view',
		description: 'Show the whole week.',
		group: 'Views',
		context: 'calendar',
		default: { key: 'w' }
	},
	{
		id: 'create-entry',
		label: 'Create entry',
		description:
			'Open a new entry in the editor; in task views, focus quick add.',
		group: 'Create',
		context: 'both',
		default: { key: 'c' }
	},
	{
		id: 'quick-add',
		label: 'Quick add',
		description:
			'Open the quick add sheet, or focus the quick add field in a task view.',
		group: 'Create',
		context: 'both',
		default: { key: 'q' }
	},
	{
		id: 'search',
		label: 'Search',
		description: 'Open the entry search.',
		group: 'Panels',
		context: 'calendar',
		default: { key: '/' }
	},
	{
		id: 'toggle-time-zones',
		label: 'Toggle time zones',
		description: 'Hide or show the secondary time-zone columns.',
		group: 'Panels',
		context: 'calendar',
		default: { key: 'z' }
	},
	{
		id: 'toggle-sidebar',
		label: 'Toggle sidebar',
		description: 'Hide or show the sidebar.',
		group: 'Panels',
		context: 'both',
		default: { key: 's' }
	}
];

export const shortcutGroups: readonly ShortcutGroup[] = [
	'Navigation',
	'Views',
	'Create',
	'Panels'
];

/** Keys with fixed meanings that the Shortcuts page lists but never rebinds. */
export const fixedKeys: readonly { keys: string; description: string }[] = [
	{
		keys: 'Escape',
		description:
			'Close the editor, a menu, Settings, Search, or the sidebar drawer; cancel a drag.'
	},
	{
		keys: 'Delete',
		description: 'Delete the entry open in the editor.'
	},
	{
		keys: 'Enter',
		description: 'Submit quick add or confirm a menu choice.'
	},
	{
		keys: '↑ ↓ Home End',
		description: 'Move through menu and suggestion items.'
	}
];

export const reservedKeys: ReadonlySet<string> = new Set([
	'Escape',
	'Tab',
	'Enter',
	'Backspace',
	'Delete'
]);

const modifierKeys = new Set(['Control', 'Alt', 'Shift', 'Meta', 'OS']);

export const shortcutPreferenceKey = 'zkoyomi.shortcuts';

export interface ShortcutPreferences {
	version: 1;
	/** Only customised actions appear; `null` leaves an action unbound. */
	bindings: Partial<Record<ShortcutAction, KeyBinding | null>>;
}

export const defaultShortcutPreferences: ShortcutPreferences = {
	version: 1,
	bindings: {}
};

const actionIds = new Set(shortcutDefinitions.map((entry) => entry.id));

function isAction(value: unknown): value is ShortcutAction {
	return typeof value === 'string' && actionIds.has(value as ShortcutAction);
}

export function normalizeKey(key: string): string {
	if (key === ' ' || key === 'Spacebar') return 'Space';
	return key.length === 1 ? key.toLowerCase() : key;
}

function isBinding(value: unknown): value is KeyBinding {
	if (typeof value !== 'object' || value === null || Array.isArray(value))
		return false;
	const record = value as Record<string, unknown>;
	if (typeof record.key !== 'string' || record.key.length === 0) return false;
	return (['ctrl', 'alt', 'shift', 'meta'] as const).every(
		(flag) => record[flag] === undefined || typeof record[flag] === 'boolean'
	);
}

/** Letters distinguish Shift; other characters already encode it (`?`, `#`). */
function shiftMatters(key: string): boolean {
	return key.length !== 1 || /\p{L}/u.test(key);
}

function cleanBinding(binding: KeyBinding): KeyBinding {
	const key = normalizeKey(binding.key);
	return {
		key,
		...(binding.ctrl ? { ctrl: true } : {}),
		...(binding.alt ? { alt: true } : {}),
		...(binding.shift && shiftMatters(key) ? { shift: true } : {}),
		...(binding.meta ? { meta: true } : {})
	};
}

export function validateShortcutPreferences(
	value: unknown
): ShortcutPreferences {
	if (
		typeof value !== 'object' ||
		value === null ||
		Array.isArray(value) ||
		!('version' in value) ||
		value.version !== 1 ||
		!('bindings' in value) ||
		typeof value.bindings !== 'object' ||
		value.bindings === null ||
		Array.isArray(value.bindings)
	)
		throw new TypeError('Shortcut preferences are invalid');
	const bindings: ShortcutPreferences['bindings'] = {};
	for (const [id, binding] of Object.entries(
		value.bindings as Record<string, unknown>
	)) {
		if (!isAction(id)) continue;
		if (binding === null) bindings[id] = null;
		else if (isBinding(binding) && !reservedKeys.has(binding.key))
			bindings[id] = cleanBinding(binding);
	}
	return { version: 1, bindings };
}

export function readShortcutPreferences(
	storage: Pick<Storage, 'getItem'>
): ShortcutPreferences {
	const raw = storage.getItem(shortcutPreferenceKey);
	return raw === null
		? { version: 1, bindings: {} }
		: validateShortcutPreferences(JSON.parse(raw));
}

export function saveShortcutPreferences(
	storage: Pick<Storage, 'setItem'>,
	preferences: ShortcutPreferences
): void {
	storage.setItem(
		shortcutPreferenceKey,
		JSON.stringify(validateShortcutPreferences(preferences))
	);
}

export type ResolvedBindings = Record<ShortcutAction, KeyBinding | null>;

/** Defaults with the user's customisations applied. */
export function resolveBindings(
	preferences: ShortcutPreferences
): ResolvedBindings {
	const resolved = {} as ResolvedBindings;
	for (const definition of shortcutDefinitions) {
		const custom = preferences.bindings[definition.id];
		resolved[definition.id] =
			custom === undefined ? definition.default : custom;
	}
	return resolved;
}

export function sameBinding(
	a: KeyBinding | null | undefined,
	b: KeyBinding | null | undefined
): boolean {
	if (!a || !b) return a === b;
	return (
		normalizeKey(a.key) === normalizeKey(b.key) &&
		Boolean(a.ctrl) === Boolean(b.ctrl) &&
		Boolean(a.alt) === Boolean(b.alt) &&
		Boolean(a.shift) === Boolean(b.shift) &&
		Boolean(a.meta) === Boolean(b.meta)
	);
}

/** Whether an action is bound to something other than its default. */
export function isCustomised(
	preferences: ShortcutPreferences,
	action: ShortcutAction
): boolean {
	return preferences.bindings[action] !== undefined;
}

/**
 * The binding a key press represents, or null for lone modifiers and
 * reserved keys, which cannot be bound.
 */
export function bindingFromEvent(
	event: Pick<
		KeyboardEvent,
		'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
	>
): KeyBinding | null {
	if (modifierKeys.has(event.key) || reservedKeys.has(event.key)) return null;
	if (event.key === 'Dead' || event.key === 'Unidentified') return null;
	return cleanBinding({
		key: event.key,
		ctrl: event.ctrlKey,
		alt: event.altKey,
		shift: event.shiftKey,
		meta: event.metaKey
	});
}

/** Exact match: modifiers must agree, so Ctrl+T is not Today and Shift+N is not N. */
export function matchesBinding(
	event: Pick<
		KeyboardEvent,
		'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
	>,
	binding: KeyBinding | null
): boolean {
	if (!binding) return false;
	const key = normalizeKey(event.key);
	return (
		key === normalizeKey(binding.key) &&
		event.ctrlKey === Boolean(binding.ctrl) &&
		event.altKey === Boolean(binding.alt) &&
		event.metaKey === Boolean(binding.meta) &&
		(!shiftMatters(key) || event.shiftKey === Boolean(binding.shift))
	);
}

const keyLabels: Record<string, string> = {
	ArrowLeft: '←',
	ArrowRight: '→',
	ArrowUp: '↑',
	ArrowDown: '↓',
	Space: 'Space',
	Escape: 'Esc'
};

export function formatBinding(binding: KeyBinding | null): string {
	if (!binding) return 'Not set';
	const parts: string[] = [];
	if (binding.ctrl) parts.push('Ctrl');
	if (binding.alt) parts.push('Alt');
	if (binding.shift) parts.push('Shift');
	if (binding.meta) parts.push('Meta');
	const key = normalizeKey(binding.key);
	parts.push(keyLabels[key] ?? (key.length === 1 ? key.toUpperCase() : key));
	return parts.join('+');
}

/** The other action already using a binding, if any. */
export function findConflict(
	resolved: ResolvedBindings,
	binding: KeyBinding,
	except: ShortcutAction
): ShortcutAction | null {
	for (const definition of shortcutDefinitions) {
		if (definition.id === except) continue;
		if (sameBinding(resolved[definition.id], binding)) return definition.id;
	}
	return null;
}

/** The action a key press triggers in the given context, if any. */
export function actionForEvent(
	event: Pick<
		KeyboardEvent,
		'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
	>,
	resolved: ResolvedBindings,
	context: Exclude<ShortcutContext, 'both'>
): ShortcutAction | null {
	for (const definition of shortcutDefinitions) {
		if (definition.context !== 'both' && definition.context !== context)
			continue;
		if (matchesBinding(event, resolved[definition.id])) return definition.id;
	}
	return null;
}

export function definitionFor(action: ShortcutAction): ShortcutDefinition {
	return shortcutDefinitions.find((entry) => entry.id === action)!;
}
