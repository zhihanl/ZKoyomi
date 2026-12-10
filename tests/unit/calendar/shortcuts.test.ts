import { describe, expect, it } from 'vitest';
import {
	actionForEvent,
	bindingFromEvent,
	findConflict,
	formatBinding,
	matchesBinding,
	readShortcutPreferences,
	resolveBindings,
	saveShortcutPreferences,
	shortcutDefinitions,
	validateShortcutPreferences,
	type ShortcutPreferences
} from '#lib/calendar/shortcuts.js';

const press = (
	key: string,
	modifiers: Partial<
		Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>
	> = {}
) => ({
	key,
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	metaKey: false,
	...modifiers
});

describe('key bindings', () => {
	it('records letters lower-cased with their modifiers and ignores lone modifiers and reserved keys', () => {
		expect(bindingFromEvent(press('T'))).toEqual({ key: 't' });
		expect(bindingFromEvent(press('N', { shiftKey: true }))).toEqual({
			key: 'n',
			shift: true
		});
		expect(bindingFromEvent(press('k', { ctrlKey: true }))).toEqual({
			key: 'k',
			ctrl: true
		});
		expect(bindingFromEvent(press('ArrowLeft'))).toEqual({ key: 'ArrowLeft' });
		expect(bindingFromEvent(press(' '))).toEqual({ key: 'Space' });
		// A shifted symbol already encodes Shift in the character.
		expect(bindingFromEvent(press('?', { shiftKey: true }))).toEqual({
			key: '?'
		});
		for (const key of [
			'Shift',
			'Control',
			'Alt',
			'Meta',
			'Escape',
			'Tab',
			'Enter',
			'Backspace',
			'Delete'
		])
			expect(bindingFromEvent(press(key))).toBeNull();
	});

	it('matches only when the modifiers agree', () => {
		expect(matchesBinding(press('t'), { key: 't' })).toBe(true);
		expect(matchesBinding(press('T'), { key: 't' })).toBe(true);
		expect(matchesBinding(press('t', { ctrlKey: true }), { key: 't' })).toBe(
			false
		);
		expect(matchesBinding(press('N', { shiftKey: true }), { key: 'n' })).toBe(
			false
		);
		expect(
			matchesBinding(press('N', { shiftKey: true }), { key: 'n', shift: true })
		).toBe(true);
		expect(matchesBinding(press('/'), { key: '/' })).toBe(true);
		expect(matchesBinding(press('?', { shiftKey: true }), { key: '/' })).toBe(
			false
		);
		expect(matchesBinding(press('/', { shiftKey: true }), { key: '/' })).toBe(
			true
		);
		expect(matchesBinding(press('3'), { key: '3' })).toBe(true);
		expect(matchesBinding(press('ArrowLeft'), { key: 'ArrowLeft' })).toBe(true);
		expect(
			matchesBinding(press('ArrowLeft', { shiftKey: true }), {
				key: 'ArrowLeft'
			})
		).toBe(false);
		expect(matchesBinding(press('t'), null)).toBe(false);
	});

	it('formats bindings for display', () => {
		expect(formatBinding({ key: 't' })).toBe('T');
		expect(formatBinding({ key: 'n', shift: true })).toBe('Shift+N');
		expect(formatBinding({ key: 'k', ctrl: true, alt: true })).toBe(
			'Ctrl+Alt+K'
		);
		expect(formatBinding({ key: 'ArrowLeft' })).toBe('←');
		expect(formatBinding({ key: 'Space' })).toBe('Space');
		expect(formatBinding({ key: '/' })).toBe('/');
		expect(formatBinding(null)).toBe('Not set');
	});
});

describe('shortcut preferences', () => {
	it('validates, drops unknown actions and malformed or reserved bindings, and keeps explicit unbinding', () => {
		const valid = validateShortcutPreferences({
			version: 1,
			bindings: {
				today: { key: 'N', shift: true },
				search: null,
				bogus: { key: 'x' },
				next: { key: 42 },
				previous: { key: 'Escape' },
				'view-week': { key: 'w', ctrl: 'yes' }
			}
		});
		expect(valid).toEqual({
			version: 1,
			bindings: { today: { key: 'n', shift: true }, search: null }
		});
		expect(() =>
			validateShortcutPreferences({ version: 2, bindings: {} })
		).toThrow(/invalid/);
		expect(() =>
			validateShortcutPreferences({ version: 1, bindings: [] })
		).toThrow(/invalid/);
	});

	it('round-trips through storage and falls back to defaults when nothing is stored', () => {
		const store = new Map<string, string>();
		const storage = {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => void store.set(key, value)
		};
		expect(readShortcutPreferences(storage)).toEqual({
			version: 1,
			bindings: {}
		});
		const preferences: ShortcutPreferences = {
			version: 1,
			bindings: { today: { key: 'n', shift: true }, 'toggle-sidebar': null }
		};
		saveShortcutPreferences(storage, preferences);
		expect(readShortcutPreferences(storage)).toEqual(preferences);
	});

	it('resolves defaults with customisations and finds conflicts', () => {
		const resolved = resolveBindings({
			version: 1,
			bindings: { today: { key: 'n', shift: true }, search: null }
		});
		expect(resolved.today).toEqual({ key: 'n', shift: true });
		expect(resolved.search).toBeNull();
		expect(resolved.next).toEqual({ key: 'ArrowRight' });
		expect(findConflict(resolved, { key: 'ArrowRight' }, 'today')).toBe('next');
		expect(
			findConflict(resolved, { key: 'n', shift: true }, 'today')
		).toBeNull();
		expect(findConflict(resolved, { key: 'n' }, 'previous')).toBeNull();
		expect(findConflict(resolved, { key: '/' }, 'today')).toBeNull();
	});

	it('resolves the action for a key press in context', () => {
		const resolved = resolveBindings({ version: 1, bindings: {} });
		expect(actionForEvent(press('t'), resolved, 'calendar')).toBe('today');
		expect(actionForEvent(press('t'), resolved, 'tasks')).toBeNull();
		expect(actionForEvent(press('q'), resolved, 'tasks')).toBe('quick-add');
		expect(actionForEvent(press('c'), resolved, 'tasks')).toBe('create-entry');
		expect(actionForEvent(press('/'), resolved, 'calendar')).toBe('search');
		expect(
			actionForEvent(press('/', { ctrlKey: true }), resolved, 'calendar')
		).toBeNull();
		expect(actionForEvent(press('3'), resolved, 'calendar')).toBe(
			'view-three-day'
		);
		expect(actionForEvent(press('s'), resolved, 'tasks')).toBe(
			'toggle-sidebar'
		);
	});

	it('gives every definition a unique default', () => {
		const seen = new Set(
			shortcutDefinitions.map((entry) => formatBinding(entry.default))
		);
		expect(seen.size).toBe(shortcutDefinitions.length);
	});
});
