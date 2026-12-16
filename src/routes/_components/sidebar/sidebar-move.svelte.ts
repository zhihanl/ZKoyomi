import { tick } from 'svelte';
import type { Calendar } from '#lib/calendar/types.js';
import type {
	PresentationMutation,
	reconcilePresentation
} from '#lib/calendar/presentation.js';

/** A section of the sidebar list: the ungrouped calendars or one named group. */
export interface SidebarSection {
	id: string | null;
	name: string;
	calendarIds: string[];
}

export interface SidebarMoveHost {
	/** The sidebar element; pointer capture and focus queries run against it. */
	readonly root: HTMLElement;
	readonly mode: 'calendar' | 'tasks';
	readonly organised: ReturnType<typeof reconcilePresentation>;
	readonly sections: SidebarSection[];
	readonly byId: Map<string, Calendar>;
	readonly presentationBusy: boolean;
	/** True while a name is being edited, which blocks moves. */
	readonly editing: boolean;
	readonly collapsed: string[];
	shown(ids: string[]): Calendar[];
	onMutation(mutation: PresentationMutation): Promise<boolean>;
}

export type Target = { groupId: string | null; beforeId: string | null };
export type Moving = { kind: 'calendar' | 'group'; id: string; label: string };

/**
 * Reordering calendars and groups in the sidebar by pointer drag (with a
 * long-press on touch) or by keyboard (Alt+Space, arrows, Space to drop).
 * Announces progress for screen readers.
 */
export function createSidebarMove(host: SidebarMoveHost) {
	let announcement = $state('');
	let moving = $state<Moving | null>(null);
	let target = $state<Target | null>(null);
	let keyboardMove = $state(false);
	/** Pointer position while dragging, for the floating copy of the row. */
	let dragPoint = $state<{ x: number; y: number; width: number } | null>(null);
	let pointer: {
		id: number;
		x: number;
		y: number;
		moving: Moving;
		touch: boolean;
		touchReady: boolean;
	} | null = null;
	let touchTimer: ReturnType<typeof setTimeout> | null = null;
	let suppressClick = false;

	function targets(move: Moving): Target[] {
		if (move.kind === 'group')
			return [
				...host.organised.groups
					.filter((group) => group.id !== move.id)
					.map((group) => ({ groupId: null, beforeId: group.id })),
				{ groupId: null, beforeId: null }
			];
		return host.sections.flatMap((section) => [
			...host
				.shown(section.calendarIds)
				.filter((entry) => entry.id !== move.id)
				.map((entry) => ({ groupId: section.id, beforeId: entry.id })),
			{ groupId: section.id, beforeId: null }
		]);
	}
	/** Where the current target lands, for the insertion line. */
	function dropLine(
		section: { id: string | null; calendarIds: string[] },
		rowId: string | null,
		isLastRow: boolean
	): 'before' | 'after' | null {
		if (!moving || !target || moving.kind !== 'calendar') return null;
		if (target.groupId !== section.id) return null;
		if (target.beforeId !== null)
			return target.beforeId === rowId ? 'before' : null;
		return isLastRow ? 'after' : null;
	}
	function announceTarget() {
		if (!moving || !target) return;
		const group = host.organised.groups.find(
			(entry) => entry.id === target?.groupId
		);
		announcement = `${moving.label}: ${moving.kind === 'group' ? 'group position' : host.mode === 'tasks' ? 'task lists' : (group?.name ?? 'ungrouped')}, ${target.beforeId ? 'before ' + (host.byId.get(target.beforeId)?.name ?? host.organised.groups.find((entry) => entry.id === target?.beforeId)?.name) : 'at end'}. Space to save, Escape to cancel.`;
	}
	function focusRow(move: Moving) {
		host.root
			?.querySelector<HTMLElement>(
				`[data-entry-id="${CSS.escape(move.id)}"] .row-target`
			)
			?.focus();
	}
	async function commitMove() {
		if (!moving || !target) return;
		const move = moving;
		const destination = target;
		moving = null;
		target = null;
		keyboardMove = false;
		const success = await host.onMutation(
			move.kind === 'group'
				? { type: 'move-group', id: move.id, beforeId: destination.beforeId }
				: host.mode === 'tasks'
					? {
							type: 'move-task-calendar',
							id: move.id,
							beforeId: destination.beforeId
						}
					: { type: 'move-calendar', id: move.id, ...destination }
		);
		announcement = success
			? `${move.label} moved.`
			: `Could not move ${move.label}.`;
		if (
			success &&
			destination.groupId &&
			host.collapsed.includes(destination.groupId)
		) {
			host.root
				.querySelector<HTMLButtonElement>(
					`[data-entry-id="${CSS.escape(destination.groupId)}"] .disclosure`
				)
				?.focus();
		} else {
			await tick();
			focusRow(move);
		}
	}
	function handleMoveKey(event: KeyboardEvent, move: Moving) {
		event.stopPropagation();
		if (host.presentationBusy || host.editing) return;
		if (event.key === ' ' || event.key === 'Enter') {
			if (
				!keyboardMove &&
				!(event.altKey && event.key === ' ') &&
				(move.kind === 'group' || host.mode === 'tasks')
			)
				return;
			event.preventDefault();
			if (moving && keyboardMove) void commitMove();
			else {
				moving = move;
				keyboardMove = true;
				const choices = targets(move);
				if (move.kind === 'group') {
					const index = host.organised.groups.findIndex(
						(entry) => entry.id === move.id
					);
					target = choices[Math.min(index, choices.length - 1)];
				} else {
					const section = host.sections.find((entry) =>
						entry.calendarIds.includes(move.id)
					);
					const entries = section ? host.shown(section.calendarIds) : [];
					const next =
						entries[entries.findIndex((entry) => entry.id === move.id) + 1];
					target = { groupId: section?.id ?? null, beforeId: next?.id ?? null };
				}
				announceTarget();
			}
		} else if (
			moving &&
			keyboardMove &&
			[
				'ArrowDown',
				'ArrowUp',
				'ArrowRight',
				'ArrowLeft',
				'Home',
				'End'
			].includes(event.key)
		) {
			event.preventDefault();
			const choices = targets(move);
			const index = choices.findIndex(
				(entry) =>
					entry.groupId === target?.groupId &&
					entry.beforeId === target?.beforeId
			);
			const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
			const next =
				event.key === 'Home'
					? 0
					: event.key === 'End'
						? choices.length - 1
						: Math.max(
								0,
								Math.min(choices.length - 1, index + (forward ? 1 : -1))
							);
			target = choices[next];
			announceTarget();
		} else if (event.key === 'Escape' && moving) {
			event.preventDefault();
			moving = null;
			target = null;
			keyboardMove = false;
			announcement = 'Move cancelled.';
		}
	}
	function pointerDown(event: PointerEvent, move: Moving) {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick = false;
		if (
			host.presentationBusy ||
			host.editing ||
			!(event.currentTarget instanceof HTMLElement) ||
			!(event.target instanceof Element) ||
			event.target.closest('.row-actions, .sidebar-menu, input')
		)
			return;
		event.stopPropagation();
		pointer = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			moving: move,
			touch: event.pointerType === 'touch',
			touchReady: false
		};
		if (pointer.touch) {
			touchTimer = setTimeout(() => {
				touchTimer = null;
				if (pointer) {
					pointer.touchReady = true;
					suppressClick = true;
				}
			}, 300);
		}
	}
	function pointerMove(event: PointerEvent) {
		if (!pointer || event.pointerId !== pointer.id) return;
		const distance = Math.hypot(
			event.clientX - pointer.x,
			event.clientY - pointer.y
		);
		if (pointer.touch && !pointer.touchReady) {
			if (distance >= 5) cancelPointer();
			return;
		}
		if (!moving && distance < 5) return;
		if (!host.root.hasPointerCapture(event.pointerId))
			host.root.setPointerCapture(event.pointerId);
		moving = pointer.moving;
		keyboardMove = false;
		dragPoint = {
			x: event.clientX,
			y: event.clientY,
			width: Math.max(120, host.root.clientWidth - 40)
		};
		const element = document.elementFromPoint(event.clientX, event.clientY);
		const entry = element?.closest<HTMLElement>('[data-drop-id]');
		if (!entry || !host.root.contains(entry)) {
			target = null;
			return;
		}
		if (moving.kind === 'group') {
			const section = entry.closest<HTMLElement>('[data-group-id]');
			if (!section?.dataset.groupId) {
				target = null;
				return;
			}
			if (section.dataset.groupId === moving.id) {
				target = null;
				return;
			}
			const index = host.organised.groups.findIndex(
				(group) => group.id === section.dataset.groupId
			);
			const after =
				event.clientY >
				section.getBoundingClientRect().top +
					section.getBoundingClientRect().height / 2;
			target = {
				groupId: null,
				beforeId: after
					? (host.organised.groups[index + 1]?.id ?? null)
					: section.dataset.groupId
			};
		} else {
			const groupId = entry.dataset.groupId || null;
			const id = entry.dataset.dropId || null;
			if (id === moving.id) return;
			if (
				id &&
				event.clientY >
					entry.getBoundingClientRect().top +
						entry.getBoundingClientRect().height / 2
			) {
				const section = host.sections.find((section) => section.id === groupId);
				const ids = section
					? host
							.shown(section.calendarIds)
							.filter((entry) => entry.id !== moving?.id)
							.map((entry) => entry.id)
					: [];
				target = { groupId, beforeId: ids[ids.indexOf(id) + 1] ?? null };
			} else target = { groupId, beforeId: id };
		}
		const scroll = host.root.closest<HTMLElement>('.sidebar-shell');
		if (scroll) {
			const bounds = scroll.getBoundingClientRect();
			if (event.clientY < bounds.top + 35) scroll.scrollTop -= 16;
			if (event.clientY > bounds.bottom - 35) scroll.scrollTop += 16;
		}
	}
	function pointerUp(event: PointerEvent) {
		if (!pointer || pointer.id !== event.pointerId) return;
		if (touchTimer !== null) clearTimeout(touchTimer);
		touchTimer = null;
		if (host.root.hasPointerCapture(event.pointerId))
			host.root.releasePointerCapture(event.pointerId);
		pointer = null;
		dragPoint = null;
		if (moving && !keyboardMove) {
			suppressClick = true;
			if (target) void commitMove();
			else {
				moving = null;
				target = null;
			}
		}
	}
	function cancelPointer() {
		if (moving && !keyboardMove) suppressClick = true;
		if (touchTimer !== null) clearTimeout(touchTimer);
		touchTimer = null;
		if (pointer && host.root.hasPointerCapture(pointer.id))
			host.root.releasePointerCapture(pointer.id);
		pointer = null;
		dragPoint = null;
		moving = null;
		target = null;
		keyboardMove = false;
	}
	function sidebarKeydown(event: KeyboardEvent) {
		if (host.editing || moving) {
			event.stopPropagation();
			if (moving) event.preventDefault();
			if (event.key === 'Escape' && moving) {
				event.preventDefault();
				cancelPointer();
				announcement = 'Move cancelled.';
			}
		}
	}

	return {
		get moving() {
			return moving;
		},
		get target() {
			return target;
		},
		get keyboardMove() {
			return keyboardMove;
		},
		get dragPoint() {
			return dragPoint;
		},
		get announcement() {
			return announcement;
		},
		/** True once a touch long-press has armed a drag, so scrolling must not start. */
		get touchDragArmed() {
			return pointer?.touchReady ?? false;
		},
		/** The click that ends a drag must not activate the row underneath. */
		get suppressClick() {
			return suppressClick;
		},
		set suppressClick(value: boolean) {
			suppressClick = value;
		},
		dropLine,
		handleMoveKey,
		pointerDown,
		pointerMove,
		pointerUp,
		cancelPointer,
		sidebarKeydown
	};
}

export type SidebarMove = ReturnType<typeof createSidebarMove>;
