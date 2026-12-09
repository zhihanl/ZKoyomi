<script lang="ts">
	import { tick } from 'svelte';
	import {
		calendarPalette,
		type CalendarColour
	} from '#lib/calendar/presentation.js';
	import type { ResolvedTheme } from '#lib/calendar/preferences.js';

	let {
		name,
		visible,
		group = false,
		sourceName = '',
		selectedColour,
		theme,
		disabled,
		onToggle,
		onRename,
		onDelete,
		onColour
	}: {
		name: string;
		visible: boolean | null;
		group?: boolean;
		sourceName?: string;
		selectedColour?: CalendarColour;
		theme: ResolvedTheme;
		disabled: boolean;
		onToggle: () => void;
		onRename: () => void;
		onDelete?: () => Promise<void>;
		onColour?: (colour: CalendarColour | null) => Promise<void>;
	} = $props();
	let trigger: HTMLButtonElement;
	let menu: HTMLDivElement;
	let open = $state(false);
	let picker = $state(false);
	let left = $state(0);
	let top = $state(0);

	function position() {
		if (!trigger || !menu) return;
		const bounds = trigger.getBoundingClientRect();
		left =
			bounds.right + 6 + menu.offsetWidth <= window.innerWidth - 8
				? bounds.right + 6
				: Math.max(8, bounds.left - menu.offsetWidth - 6);
		top = Math.max(
			8,
			Math.min(bounds.top, window.innerHeight - menu.offsetHeight - 8)
		);
	}
	function close(restore = true) {
		if (menu?.matches(':popover-open')) menu.hidePopover();
		open = false;
		if (restore) trigger?.focus();
	}
	async function show() {
		if (open) {
			close();
			return;
		}
		picker = false;
		menu.showPopover();
		open = true;
		await tick();
		position();
		menu.querySelector<HTMLButtonElement>('button')?.focus();
	}
	function keydown(event: KeyboardEvent) {
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			if (picker) {
				picker = false;
				void tick().then(() => {
					position();
					menu.querySelector<HTMLButtonElement>('button')?.focus();
				});
			} else close();
		} else if (event.key === 'Tab') {
			close();
		} else if (
			[
				'ArrowDown',
				'ArrowUp',
				'ArrowLeft',
				'ArrowRight',
				'Home',
				'End'
			].includes(event.key)
		) {
			event.preventDefault();
			const buttons = Array.from(
				menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
			);
			const index = buttons.findIndex(
				(entry) => entry === document.activeElement
			);
			const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
			const next =
				event.key === 'Home'
					? 0
					: event.key === 'End'
						? buttons.length - 1
						: (index + (forward ? 1 : -1) + buttons.length) % buttons.length;
			buttons[next]?.focus();
		}
	}
</script>

<svelte:window onresize={() => close(false)} />

<span class="row-actions" class:open>
	<button
		type="button"
		class="icon-button eye"
		aria-label={`${name} visibility`}
		aria-pressed={visible ?? false}
		title={visible ? `Hide ${name} on calendar` : `Show ${name} on calendar`}
		disabled={visible === null}
		onclick={onToggle}
	>
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.7"
			aria-hidden="true"
		>
			<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
			<circle cx="12" cy="12" r="3" />
			{#if visible === false}<path d="m3 3 18 18" class="eye-slash" />{/if}
		</svg>
	</button>
	<button
		bind:this={trigger}
		type="button"
		class="icon-button"
		aria-label={`Options for ${name}`}
		aria-haspopup="menu"
		aria-expanded={open}
		{disabled}
		onclick={() => void show()}
	>
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle
				cx="19"
				cy="12"
				r="1.7"
			/>
		</svg>
	</button>
</span>

<div
	bind:this={menu}
	class="sidebar-menu"
	popover="auto"
	role="menu"
	tabindex="-1"
	aria-label={picker ? `Colour for ${name}` : `Options for ${name}`}
	style:left={`${left}px`}
	style:top={`${top}px`}
	ontoggle={() => (open = menu?.matches(':popover-open') ?? false)}
	onkeydown={keydown}
>
	{#if picker}
		<p class="menu-caption">Calendar colour</p>
		<div class="swatches">
			<button
				type="button"
				role="menuitemradio"
				aria-label="Use provider colour"
				aria-checked={selectedColour === undefined}
				{disabled}
				onclick={async () => {
					await onColour?.(null);
					close();
				}}
			>
				<span>Use provider colour</span>
				{#if selectedColour === undefined}
					<span aria-hidden="true" class="selected">✓</span>
				{/if}
			</button>
			{#each calendarPalette as swatch (swatch.id)}
				<button
					type="button"
					role="menuitemradio"
					aria-label={swatch.name}
					aria-checked={selectedColour === swatch.id}
					{disabled}
					style:--swatch={swatch[theme]}
					onclick={async () => {
						await onColour?.(swatch.id);
						close();
					}}
				>
					<span class="swatch"></span><span>{swatch.name}</span>
					{#if selectedColour === swatch.id}<span
							aria-hidden="true"
							class="selected"
						>
							✓
						</span>{/if}
				</button>
			{/each}
		</div>
	{:else}
		<button
			type="button"
			role="menuitem"
			{disabled}
			onclick={() => {
				close(false);
				onRename();
			}}
		>
			Rename
		</button>
		{#if group}
			<button
				type="button"
				role="menuitem"
				class="delete"
				{disabled}
				onclick={async () => {
					close(false);
					await onDelete?.();
				}}
			>
				Delete
			</button>
		{:else}
			<button
				type="button"
				role="menuitem"
				{disabled}
				onclick={async () => {
					picker = true;
					await tick();
					position();
					menu
						.querySelector<HTMLButtonElement>('[aria-checked="true"]')
						?.focus();
					if (!menu.contains(document.activeElement))
						menu.querySelector<HTMLButtonElement>('button')?.focus();
				}}
			>
				Change colour
			</button>
			<p class="connection">Connection: {sourceName}</p>
		{/if}
	{/if}
</div>

<style>
	.row-actions {
		display: flex;
		flex: 0 0 auto;
		margin-left: auto;
		opacity: 0;
	}
	:global(.sidebar-row:hover) .row-actions,
	:global(.sidebar-row:focus-within) .row-actions,
	.row-actions.open {
		opacity: 1;
	}
	.icon-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 28px;
		padding: 4px;
		border: 0;
		border-radius: var(--radius-small);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.icon-button:hover {
		background: var(--surface-canvas);
		color: var(--text);
	}
	.icon-button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	svg {
		width: 18px;
		height: 18px;
	}
	.eye-slash {
		paint-order: stroke;
		stroke-width: 2.5;
	}
	.sidebar-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		min-width: 180px;
		max-width: calc(100vw - 16px);
		max-height: calc(100dvh - 16px);
		overflow: auto;
		overscroll-behavior: none;
		padding: 5px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface-raised);
		color: var(--text);
		box-shadow: 0 6px 24px rgb(0 0 0 / 16%);
		font-size: 13px;
	}
	.sidebar-menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 8px 10px;
		border: 0;
		border-radius: var(--radius-small);
		background: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.sidebar-menu button:hover {
		background: var(--surface-canvas);
	}
	.sidebar-menu .delete {
		color: var(--danger);
	}
	.connection {
		max-width: 230px;
		overflow-wrap: anywhere;
		border-top: 1px solid var(--border);
		margin: 4px 0 0;
		padding: 9px 10px 5px;
		color: var(--text-muted);
		font-size: 11px;
	}
	.menu-caption {
		margin: 5px 10px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.swatch {
		width: 16px;
		height: 16px;
		flex: 0 0 16px;
		border-radius: 50%;
		background: var(--swatch);
	}
	.selected {
		margin-left: auto;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	@media (hover: none) {
		.row-actions {
			opacity: 1;
		}
	}
</style>
