<script lang="ts">
	import { Temporal } from 'temporal-polyfill';
	import { tick, type Snippet } from 'svelte';
	import {
		additionalReminderCount,
		describeReminder,
		editorReminderMinutes,
		formatAllDayReminderTime,
		reminderLimitError,
		reminderMinutes,
		reminderParts,
		reminderPresetLabel,
		reminderPresets,
		reminderUnits,
		withEditorReminder,
		type ReminderAnchor,
		type ReminderUnit
	} from '#lib/calendar/reminders.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type { Reminder } from '#lib/calendar/types.js';

	let {
		value,
		anchor,
		kind,
		allDay,
		allDayReminderTime,
		timeFormat,
		limit,
		disabled,
		onChange,
		icon
	}: {
		value: Reminder[];
		/** `YYYY-MM-DD` for all-day entries, else `YYYY-MM-DDTHH:MM`. */
		anchor: string;
		kind: 'event' | 'task';
		allDay: boolean;
		allDayReminderTime: string;
		timeFormat: TimeFormat;
		limit: number | undefined;
		disabled: boolean;
		/** Renders an icon-only trigger whose tooltip carries the label. */
		icon?: Snippet;
		onChange: (reminders: Reminder[]) => void;
	} = $props();

	const anchorValue = $derived.by((): ReminderAnchor | null => {
		try {
			return allDay
				? Temporal.PlainDate.from(anchor.slice(0, 10))
				: Temporal.PlainDateTime.from(anchor);
		} catch {
			return null;
		}
	});
	const minutes = $derived(editorReminderMinutes(value));
	const selected = $derived(
		minutes === null
			? 'none'
			: reminderPresets.some((preset) => preset.minutes === minutes)
				? String(minutes)
				: 'custom'
	);
	const allDayNote = $derived(
		allDay && minutes !== null
			? ` · ${formatAllDayReminderTime(allDayReminderTime, timeFormat)}${minutes < 1440 ? ' on the day' : ''}`
			: ''
	);
	const extra = $derived(additionalReminderCount(value));
	const label = $derived(
		(minutes === null
			? 'No reminder'
			: describeReminder(minutes, anchorValue, kind)) +
			allDayNote +
			(extra ? ` (+${extra} more)` : '')
	);
	const availableUnits = $derived(
		reminderUnits.filter(
			(unit) => !allDay || unit.value === 'days' || unit.value === 'months'
		)
	);

	let trigger = $state<HTMLButtonElement | null>(null);
	let menu = $state<HTMLDivElement | null>(null);
	let dialog = $state<HTMLDialogElement | null>(null);
	let menuOpen = $state(false);
	let menuLeft = $state(0);
	let menuTop = $state(0);
	let amount = $state<number | undefined>(1);
	let unit = $state<ReminderUnit>('hours');
	let error = $state<string | null>(null);

	function closeMenu(): void {
		if (menu?.matches(':popover-open')) menu.hidePopover();
		trigger?.focus();
	}
	function openMenu(): void {
		if (!menu || !trigger || disabled || !anchorValue) return;
		if (menu.matches(':popover-open')) {
			closeMenu();
			return;
		}
		menu.showPopover();
		const bounds = trigger.getBoundingClientRect();
		menuLeft = Math.max(
			12,
			Math.min(bounds.left, window.innerWidth - menu.offsetWidth - 12)
		);
		menuTop =
			bounds.bottom + 6 + menu.offsetHeight <= window.innerHeight - 12
				? bounds.bottom + 6
				: Math.max(12, bounds.top - menu.offsetHeight - 6);
		menu.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
	}
	function menuKeydown(event: KeyboardEvent): void {
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			closeMenu();
			return;
		}
		if (event.key === 'Tab') {
			closeMenu();
			return;
		}
		if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
		event.preventDefault();
		const buttons = Array.from(
			menu?.querySelectorAll<HTMLButtonElement>('button') ?? []
		);
		const index = buttons.findIndex(
			(button) => button === document.activeElement
		);
		const next =
			event.key === 'Home'
				? 0
				: event.key === 'End'
					? buttons.length - 1
					: (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
						buttons.length;
		buttons[next]?.focus();
	}
	function choose(next: number | null): void {
		onChange(withEditorReminder(value, next));
		closeMenu();
	}
	async function openCustom(): Promise<void> {
		closeMenu();
		const parts =
			minutes === null
				? { amount: 1, unit: allDay ? ('days' as const) : ('hours' as const) }
				: minutes === 0
					? { amount: 1, unit: allDay ? ('days' as const) : ('hours' as const) }
					: reminderParts(minutes, anchorValue);
		amount = parts.amount;
		unit = availableUnits.some((entry) => entry.value === parts.unit)
			? parts.unit
			: 'days';
		error = null;
		await tick();
		dialog?.showModal();
		dialog?.querySelector<HTMLInputElement>('input[type="number"]')?.focus();
	}
	function closeCustom(): void {
		dialog?.close();
		trigger?.focus();
	}
	function saveCustom(event: SubmitEvent): void {
		event.preventDefault();
		if (!anchorValue) return;
		const count = Number(amount);
		if (!Number.isSafeInteger(count) || count <= 0) {
			error = 'Enter a whole number greater than zero.';
			return;
		}
		if (unit === 'months' && count > 12) {
			error = 'Reminders cannot be more than 12 months before.';
			return;
		}
		const total = reminderMinutes(count, unit, anchorValue);
		error = reminderLimitError(total, limit);
		if (error) return;
		onChange(withEditorReminder(value, total));
		closeCustom();
	}
</script>

<button
	bind:this={trigger}
	type="button"
	class="reminder-trigger"
	class:compact={Boolean(icon)}
	class:active={Boolean(icon) && value.length > 0}
	aria-label={icon ? `Reminder: ${label}` : 'Reminder'}
	title={icon ? label : undefined}
	aria-haspopup="menu"
	aria-expanded={menuOpen}
	disabled={disabled || !anchorValue}
	onclick={openMenu}
	onkeydown={(event) => {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			event.stopPropagation();
			openMenu();
		}
	}}
>
	{#if icon}{@render icon()}{:else}<span>{label}</span>{/if}
</button>

<div
	bind:this={menu}
	popover="auto"
	class="reminder-menu"
	role="menu"
	tabindex="-1"
	aria-label="Reminder options"
	style:left={`${menuLeft}px`}
	style:top={`${menuTop}px`}
	ontoggle={() => (menuOpen = menu?.matches(':popover-open') ?? false)}
	onkeydown={menuKeydown}
>
	<button
		type="button"
		role="menuitemradio"
		aria-checked={selected === 'none'}
		onclick={() => choose(null)}
	>
		<span class="check" aria-hidden="true">
			{selected === 'none' ? '✓' : ''}
		</span>
		<span>No reminder</span>
	</button>
	{#each reminderPresets as preset (preset.minutes)}
		<button
			type="button"
			role="menuitemradio"
			aria-checked={selected === String(preset.minutes)}
			onclick={() => choose(preset.minutes)}
		>
			<span class="check" aria-hidden="true">
				{selected === String(preset.minutes) ? '✓' : ''}
			</span>
			<span>{reminderPresetLabel(preset.minutes, kind)}</span>
			{#if allDay}
				<span class="detail">
					{formatAllDayReminderTime(allDayReminderTime, timeFormat)}
					{preset.minutes < 1440 ? 'on the day' : 'day before'}
				</span>
			{/if}
		</button>
	{/each}
	<button
		type="button"
		role="menuitemradio"
		aria-checked={selected === 'custom'}
		class="custom-choice"
		onclick={openCustom}
	>
		<span class="check" aria-hidden="true">
			{selected === 'custom' ? '✓' : ''}
		</span>
		<span>Custom...</span>
	</button>
</div>

<dialog
	bind:this={dialog}
	aria-labelledby="reminder-title"
	onkeydown={(event) => event.stopPropagation()}
	oncancel={(event) => {
		event.preventDefault();
		closeCustom();
	}}
>
	<form onsubmit={saveCustom} novalidate>
		<header>
			<h2 id="reminder-title">Custom reminder</h2>
			<button
				type="button"
				class="close"
				aria-label="Close custom reminder"
				onclick={closeCustom}
			>
				×
			</button>
		</header>
		<div class="amount-row">
			<input
				type="number"
				aria-label="Reminder amount"
				min="1"
				step="1"
				bind:value={amount}
			/>
			<select aria-label="Reminder unit" bind:value={unit}>
				{#each availableUnits as entry (entry.value)}
					<option value={entry.value}>{entry.label}</option>
				{/each}
			</select>
		</div>
		{#if allDay}
			<p class="hint">
				All-day reminders arrive at {formatAllDayReminderTime(
					allDayReminderTime,
					timeFormat
				)}; change this in Settings.
			</p>
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<footer><button type="submit" class="done">Done</button></footer>
	</form>
</dialog>

<style>
	button {
		cursor: pointer;
	}
	button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	button:focus-visible,
	input:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.reminder-trigger.compact {
		flex: 0 0 auto;
		width: 32px;
		height: 32px;
		justify-content: center;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-muted);
	}

	.reminder-trigger.compact.active {
		border-color: var(--accent);
		color: var(--accent);
	}

	.reminder-trigger {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-width: 0;
		flex: 1;
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
		font: inherit;
		text-align: left;
	}
	.reminder-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		width: min(300px, calc(100vw - 24px));
		max-height: calc(100dvh - 24px);
		overflow: auto;
		overscroll-behavior: none;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-raised);
		color: var(--text);
		box-shadow: 0 8px 28px rgb(0 0 0 / 25%);
		font-size: 12px;
	}
	.reminder-menu button {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: 30px;
		padding: 6px 8px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
	}
	.reminder-menu button:hover {
		background: var(--surface);
	}
	.reminder-menu [aria-checked='true'] {
		background: color-mix(in srgb, var(--accent) 20%, transparent);
		color: var(--accent);
		font-weight: 600;
	}
	.check {
		width: 16px;
		flex: 0 0 16px;
		text-align: center;
	}
	.detail {
		margin-left: auto;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.reminder-menu .custom-choice {
		color: var(--text-muted);
	}
	dialog {
		position: fixed;
		inset: 0;
		margin: auto;
		width: min(320px, calc(100vw - 24px));
		max-width: calc(100vw - 24px);
		max-height: calc(100dvh - 24px);
		overflow: auto;
		overscroll-behavior: none;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-raised);
		color: var(--text);
		font-size: 13px;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 35%);
	}
	form {
		display: grid;
		gap: 12px;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	.close {
		width: 28px;
		height: 28px;
		flex: 0 0 28px;
		border: 0;
		border-radius: var(--radius-small);
		background: transparent;
		color: var(--text);
		font-size: 20px;
		line-height: 1;
		padding: 0;
	}
	.amount-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	input,
	select {
		min-width: 0;
		min-height: 30px;
		padding: 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text);
		font: inherit;
	}
	input[type='number'] {
		width: 72px;
	}
	select {
		flex: 1;
	}
	input:focus,
	select:focus {
		background: var(--surface);
	}
	p {
		margin: 0;
		line-height: 1.5;
	}
	.hint {
		color: var(--text-muted);
		font-size: 12px;
	}
	.error {
		color: var(--danger);
	}
	footer {
		display: flex;
		justify-content: flex-end;
		border-top: 1px solid var(--border);
		padding-top: 8px;
	}
	.done {
		border: 0;
		border-radius: var(--radius-small);
		padding: 6px 12px;
		background: var(--accent);
		color: var(--accent-contrast, white);
		font: inherit;
	}
</style>
