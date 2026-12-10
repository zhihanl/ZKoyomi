<script lang="ts">
	import { resolve } from '$app/paths';

	let {
		mode,
		lastTaskView,
		overdueCount = 0,
		scroller,
		suppressed = false,
		onNavigate,
		onAdd
	}: {
		mode: 'calendar' | 'tasks';
		/** The task view Tasks returns to, as the sidebar switch remembers it. */
		lastTaskView: string;
		overdueCount?: number;
		/** The region whose scrolling hides and reveals the dock. */
		scroller: HTMLElement | null;
		/** Keeps the dock out of the way while a sheet or drawer is open. */
		suppressed?: boolean;
		onNavigate: () => void;
		onAdd: () => void;
	} = $props();

	const namedViews = ['inbox', 'today', 'tomorrow'] as const;
	const lastCalendarId = $derived(
		lastTaskView.startsWith('calendar:') ? lastTaskView.slice(9) : null
	);
	const lastNamedView = $derived(
		namedViews.find((view) => view === lastTaskView) ?? 'today'
	);

	let scrolledAway = $state(false);
	let focused = $state(false);
	const hidden = $derived(suppressed || (scrolledAway && !focused));

	const THRESHOLD = 8;

	/** Programmatic scrolls (initial position, zoom) re-baseline instead of hiding the dock. */
	const USER_SCROLL_WINDOW_MS = 800;

	$effect(() => {
		const element = scroller;
		if (!element) return;
		let last = element.scrollTop;
		let userScrollUntil = 0;
		scrolledAway = false;
		const arm = () => {
			userScrollUntil = performance.now() + USER_SCROLL_WINDOW_MS;
		};
		const onScroll = () => {
			const top = element.scrollTop;
			if (performance.now() > userScrollUntil) {
				last = top;
				if (top <= 0) scrolledAway = false;
				return;
			}
			if (top <= 0) {
				scrolledAway = false;
				last = 0;
				return;
			}
			const delta = top - last;
			if (delta > THRESHOLD) {
				scrolledAway = true;
				last = top;
			} else if (delta < -THRESHOLD) {
				scrolledAway = false;
				last = top;
			}
		};
		const gestures = [
			'wheel',
			'touchstart',
			'touchmove',
			'pointerdown',
			'keydown'
		];
		for (const type of gestures)
			element.addEventListener(type, arm, { passive: true });
		element.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			for (const type of gestures) element.removeEventListener(type, arm);
			element.removeEventListener('scroll', onScroll);
		};
	});
</script>

<nav
	class="dock"
	class:tucked={hidden}
	data-hidden={hidden ? 'true' : undefined}
	aria-label="Quick access"
	onfocusin={() => (focused = true)}
	onfocusout={(event) => {
		if (
			!(event.relatedTarget instanceof Node) ||
			!event.currentTarget.contains(event.relatedTarget)
		)
			focused = false;
	}}
>
	<div class="switch" role="group" aria-label="Application views">
		<a
			href={resolve('/')}
			aria-current={mode === 'calendar' ? 'page' : undefined}
			onclick={onNavigate}
		>
			Calendar
		</a>
		<a
			href={lastCalendarId !== null
				? resolve('/tasks/calendar/[id]', { id: lastCalendarId })
				: resolve('/tasks/[view=taskView]', { view: lastNamedView })}
			aria-current={mode === 'tasks' ? 'page' : undefined}
			aria-describedby={overdueCount > 0 ? 'dock-overdue-count' : undefined}
			onclick={onNavigate}
		>
			Tasks
			{#if overdueCount > 0}
				<span class="badge" aria-hidden="true">{overdueCount}</span>
				<span id="dock-overdue-count" hidden>
					{overdueCount} overdue {overdueCount === 1 ? 'task' : 'tasks'}
				</span>
			{/if}
		</a>
	</div>
	<button type="button" class="add" aria-label="Add entry" onclick={onAdd}>
		<svg
			width="22"
			height="22"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.2"
			stroke-linecap="round"
			aria-hidden="true"
		>
			<path d="M12 5v14M5 12h14" />
		</svg>
	</button>
</nav>

<style>
	.dock {
		position: fixed;
		z-index: 7;
		right: calc(12px + var(--safe-area-right));
		bottom: calc(12px + var(--safe-area-bottom));
		left: calc(12px + var(--safe-area-left));
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		pointer-events: none;
		transition: transform 200ms ease;
		will-change: transform;
	}

	.dock > * {
		pointer-events: auto;
	}

	.dock.tucked {
		transform: translateY(calc(100% + 24px + var(--safe-area-bottom)));
	}

	.switch {
		display: flex;
		grid-column: 2;
		height: 44px;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		box-shadow: 0 8px 24px rgb(0 0 0 / 22%);
		backdrop-filter: blur(12px);
	}

	.switch a {
		display: flex;
		min-width: 96px;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 0 18px;
		color: var(--text-muted);
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
	}

	.switch a + a {
		border-left: 1px solid var(--border);
	}

	.switch a[aria-current='page'] {
		background: var(--surface-raised);
		color: var(--text);
		font-weight: 600;
	}

	.switch a:focus-visible,
	.add:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.badge {
		min-width: 18px;
		border-radius: 9px;
		padding: 1px 6px;
		box-sizing: border-box;
		background: var(--danger);
		color: var(--surface);
		font-size: 11px;
		font-weight: 600;
		text-align: center;
	}

	.add {
		display: grid;
		width: 44px;
		height: 44px;
		grid-column: 3;
		justify-self: end;
		place-items: center;
		border: 0;
		border-radius: 50%;
		padding: 0;
		background: var(--accent);
		color: var(--accent-foreground);
		box-shadow: 0 8px 24px rgb(0 0 0 / 25%);
		cursor: pointer;
	}

	@media (prefers-reduced-motion: reduce) {
		.dock {
			transition: none;
		}
	}
</style>
