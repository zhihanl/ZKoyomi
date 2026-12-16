import { actionForEvent, type ResolvedBindings } from './shortcuts.js';
import type { CalendarViewMode, PlainDate } from './types.js';

/** What the keyboard dispatcher reads from and asks of the shell. */
export interface ShortcutHost {
	readonly bindings: ResolvedBindings;
	readonly showGrid: boolean;
	readonly narrowScreen: boolean;
	readonly sidebarOpen: boolean;
	readonly modalOpen: boolean;
	readonly gestureActive: boolean;
	readonly editorOpen: boolean;
	readonly selectedDeletable: boolean;
	readonly dayDates: PlainDate[];
	readonly today: string;
	setSidebarOpen(open: boolean): void;
	cancelGesture(): void;
	closeEditor(): void;
	deleteSelected(): void;
	focusQuickAdd(): void;
	toggleTimeAxis(): void;
	openSearch(): void;
	goToday(): void;
	navigate(direction: -1 | 1): void;
	setViewMode(mode: CalendarViewMode): void;
	openDraft(date: PlainDate): void;
	openAddSheet(): void;
}

/** Routes a window keydown to the shell action its bindings name, if any. */
export function handleShellKeydown(
	event: KeyboardEvent,
	host: ShortcutHost
): void {
	if (event.defaultPrevented) return;
	if (host.modalOpen) return;
	if (event.key === 'Escape' && host.gestureActive) {
		event.preventDefault();
		host.cancelGesture();
		return;
	}
	if (event.key === 'Escape' && host.editorOpen) {
		host.closeEditor();
		return;
	}
	if (event.key === 'Escape' && host.narrowScreen && host.sidebarOpen) {
		event.preventDefault();
		host.setSidebarOpen(false);
		return;
	}
	const target = event.target;
	if (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.closest('input, textarea, select, [contenteditable="true"]'))
	) {
		return;
	}
	if (event.key === 'Delete' && host.editorOpen && host.selectedDeletable) {
		event.preventDefault();
		host.deleteSelected();
		return;
	}
	const action = actionForEvent(
		event,
		host.bindings,
		host.showGrid ? 'calendar' : 'tasks'
	);
	if (!action) return;
	if (!host.showGrid) {
		if (action === 'create-entry' || action === 'quick-add') {
			event.preventDefault();
			host.focusQuickAdd();
		} else if (action === 'toggle-sidebar') {
			event.preventDefault();
			host.setSidebarOpen(!host.sidebarOpen);
		}
		return;
	}
	switch (action) {
		case 'toggle-time-zones':
			if (event.repeat || host.editorOpen || host.gestureActive) return;
			event.preventDefault();
			host.toggleTimeAxis();
			return;
		case 'search':
			event.preventDefault();
			host.openSearch();
			return;
		case 'today':
			event.preventDefault();
			host.goToday();
			return;
		case 'previous':
			event.preventDefault();
			host.navigate(-1);
			return;
		case 'next':
			event.preventDefault();
			host.navigate(1);
			return;
		case 'view-day':
		case 'view-three-day':
		case 'view-week':
			event.preventDefault();
			if (!host.narrowScreen)
				host.setViewMode(
					action === 'view-day'
						? 'day'
						: action === 'view-three-day'
							? 'three-day'
							: 'week'
				);
			return;
		case 'create-entry': {
			event.preventDefault();
			const date =
				host.dayDates.find(
					(candidate) => candidate.toString() === host.today
				) ?? host.dayDates[0];
			host.openDraft(date);
			return;
		}
		case 'quick-add':
			event.preventDefault();
			host.openAddSheet();
			return;
		case 'toggle-sidebar':
			event.preventDefault();
			host.setSidebarOpen(!host.sidebarOpen);
			return;
	}
}
