import { tick } from 'svelte';
import { Temporal } from 'temporal-polyfill';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { GeneralPreferences } from './preferences.js';
import type { PlainDate } from './types.js';

export const NARROW_SCREEN_QUERY = '(max-width: 760px)';

export interface LayoutCallbacks {
	setSystemDark(dark: boolean): void;
	/** Narrow screens show the sidebar as a drawer that starts closed. */
	setNarrowScreen(narrow: boolean): void;
	readonly sidebarOpen: boolean;
	setSidebarOpen(open: boolean): void;
}

/**
 * Tracks the system colour scheme and the narrow-screen breakpoint, moves
 * focus out of the sidebar when it becomes a drawer, and closes the open
 * drawer on taps outside it. Returns the cleanup.
 */
export function watchLayout(callbacks: LayoutCallbacks): () => void {
	const themeQuery = window.matchMedia('(prefers-color-scheme: dark)');
	const updateSystemTheme = () => callbacks.setSystemDark(themeQuery.matches);
	updateSystemTheme();
	themeQuery.addEventListener('change', updateSystemTheme);
	const narrowQuery = window.matchMedia(NARROW_SCREEN_QUERY);
	let narrow = false;
	const updateSidebarLayout = () => {
		narrow = narrowQuery.matches;
		callbacks.setNarrowScreen(narrow);
		if (
			narrow &&
			document
				.getElementById('calendar-sidebar')
				?.contains(document.activeElement)
		) {
			void tick().then(() =>
				document
					.querySelector<HTMLButtonElement>(
						'[aria-controls="calendar-sidebar"]'
					)
					?.focus()
			);
		}
		callbacks.setSidebarOpen(!narrow);
	};
	updateSidebarLayout();
	narrowQuery.addEventListener('change', updateSidebarLayout);
	const closeDrawerOutside = (event: PointerEvent) => {
		if (
			narrow &&
			callbacks.sidebarOpen &&
			event.target instanceof Element &&
			!event.target.closest(
				'#calendar-sidebar, [aria-controls="calendar-sidebar"]'
			) &&
			!event.target.closest('[data-item-id]')
		) {
			callbacks.setSidebarOpen(false);
		}
	};
	document.addEventListener('pointerdown', closeDrawerOutside);
	return () => {
		narrowQuery.removeEventListener('change', updateSidebarLayout);
		themeQuery.removeEventListener('change', updateSystemTheme);
		document.removeEventListener('pointerdown', closeDrawerOutside);
	};
}

export interface StartupCallbacks {
	focusDate(date: PlainDate): void;
	/** Opens Settings on a section, anchored to the button matching `trigger`. */
	openSettings(section: 'sources' | 'sync', trigger: HTMLElement | null): void;
}

/**
 * Applies the address the app was opened with: a reminder's `date`, a
 * `settings` deep link, or the Startup screen preference when neither is
 * present. Consumed query parameters are removed from the address.
 */
export function applyStartupLocation(
	preferences: GeneralPreferences,
	callbacks: StartupCallbacks
): void {
	const url = new URL(window.location.href);
	const requestedDate = url.searchParams.get('date');
	if (requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
		try {
			callbacks.focusDate(Temporal.PlainDate.from(requestedDate));
		} catch {
			// Ignore an unparseable date from a stale notification.
		}
		const cleaned = new URL(window.location.href);
		cleaned.searchParams.delete('date');
		window.history.replaceState({}, '', cleaned);
	}
	const settings = url.searchParams.get('settings');
	const startScreen = preferences.startScreen ?? 'calendar';
	if (
		startScreen !== 'calendar' &&
		window.location.pathname === '/' &&
		!requestedDate &&
		settings === null
	) {
		void goto(resolve('/tasks/[view=taskView]', { view: startScreen }), {
			replaceState: true
		});
	}
	if (settings === 'sources') {
		callbacks.openSettings(
			'sources',
			Array.from(
				document.querySelectorAll<HTMLElement>('button[aria-label="Settings"]')
			).find((button) => button.getClientRects().length > 0) ?? null
		);
	}
	if (settings === 'sync') {
		callbacks.openSettings(
			'sync',
			Array.from(
				document.querySelectorAll<HTMLElement>('[aria-label="Open settings"]')
			)[0] ?? null
		);
		const cleaned = new URL(window.location.href);
		cleaned.searchParams.delete('settings');
		window.history.replaceState({}, '', cleaned);
	}
}
