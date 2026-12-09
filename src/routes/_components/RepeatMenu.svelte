<script lang="ts">
	import { Temporal } from 'temporal-polyfill';
	import { tick, type Snippet } from 'svelte';
	import {
		editableRecurrence,
		recurrenceDays,
		recurrenceRuleError,
		recurrenceSummary,
		sameRecurrenceRule
	} from '#lib/calendar/recurrence.js';
	import type { RecurrenceDay, RecurrenceRule } from '#lib/calendar/types.js';

	let {
		value,
		start,
		timeZone,
		disabled,
		onChange,
		icon
	}: {
		value: RecurrenceRule | null;
		start: string;
		timeZone: string;
		disabled: boolean;
		/** Renders an icon-only trigger whose tooltip carries the label. */
		icon?: Snippet;
		onChange: (rule: RecurrenceRule | null) => void;
	} = $props();

	const date = $derived.by(() => {
		try {
			return Temporal.PlainDate.from(start.slice(0, 10));
		} catch {
			return null;
		}
	});
	const day = $derived(date ? recurrenceDays[date.dayOfWeek % 7] : 'MO');
	const weekPosition = $derived(date ? Math.ceil(date.day / 7) : 1);
	function ordinal(number: number): string {
		return `${number}${number % 100 >= 11 && number % 100 <= 13 ? 'th' : number % 10 === 1 ? 'st' : number % 10 === 2 ? 'nd' : number % 10 === 3 ? 'rd' : 'th'}`;
	}
	const weekday = $derived(
		date
			? new Intl.DateTimeFormat(undefined, {
					weekday: 'short',
					timeZone: 'UTC'
				}).format(new Date(`${date}T12:00:00Z`))
			: ''
	);
	const annualDate = $derived(
		date
			? new Intl.DateTimeFormat(undefined, {
					month: 'short',
					day: 'numeric',
					timeZone: 'UTC'
				}).format(new Date(`${date}T12:00:00Z`))
			: ''
	);
	const choices = $derived([
		{ id: 'none', label: 'Does not repeat', detail: '', rule: null },
		{
			id: 'daily',
			label: 'Every day',
			detail: '',
			rule: { frequency: 'daily' }
		},
		{
			id: 'weekdays',
			label: 'Every weekday',
			detail: 'Mon - Fri',
			rule: {
				frequency: 'weekly',
				byDay: ['MO', 'TU', 'WE', 'TH', 'FR']
			}
		},
		{
			id: 'weekly',
			label: 'Every week',
			detail: `on ${weekday}`,
			rule: { frequency: 'weekly' }
		},
		{
			id: 'fortnightly',
			label: 'Every 2 weeks',
			detail: `on ${weekday}`,
			rule: { frequency: 'weekly', interval: 2 }
		},
		{
			id: 'monthly',
			label: 'Every month',
			detail: `on the ${ordinal(date?.day ?? 1)}`,
			rule: { frequency: 'monthly' }
		},
		{
			id: 'monthly-weekday',
			label: 'Every month',
			detail: `on the ${ordinal(weekPosition)} ${weekday}`,
			rule: {
				frequency: 'monthly',
				byDay: [day],
				bySetPos: weekPosition
			}
		},
		{
			id: 'yearly',
			label: 'Every year',
			detail: `on ${annualDate}`,
			rule: { frequency: 'yearly' }
		}
	] satisfies {
		id: string;
		label: string;
		detail: string;
		rule: RecurrenceRule | null;
	}[]);
	const editable = $derived(editableRecurrence(value, timeZone));
	const selected = $derived(
		value?.custom && !editable
			? 'custom'
			: (choices.find((choice) =>
					sameRecurrenceRule(
						editable?.frequency === 'weekly' &&
							editable.byDay?.length === 1 &&
							editable.byDay[0] === day
							? { ...editable, byDay: undefined }
							: editable,
						choice.rule
					)
				)?.id ?? 'custom')
	);
	const label = $derived(
		value?.custom && !editable
			? 'Custom repeat (preserved)'
			: selected === 'custom'
				? recurrenceSummary(editable ?? value)
				: (choices.find((choice) => choice.id === selected)?.label ??
					'Does not repeat')
	);

	let trigger = $state<HTMLButtonElement | null>(null);
	let menu = $state<HTMLDivElement | null>(null);
	let dialog = $state<HTMLDialogElement | null>(null);
	let menuOpen = $state(false);
	let menuLeft = $state(0);
	let menuTop = $state(0);
	let frequency = $state<'daily' | 'weekly' | 'monthly' | 'yearly'>('weekly');
	let interval = $state<number | undefined>(1);
	let days = $state<RecurrenceDay[]>([]);
	let monthlyPattern = $state<'date' | 'weekday'>('date');
	let monthlyPosition = $state(1);
	let monthlyDay = $state<RecurrenceDay>('MO');
	let ending = $state<'never' | 'on' | 'after'>('never');
	let endDate = $state('');
	let count = $state<number | undefined>(10);
	let error = $state<string | null>(null);
	let originalEditable: RecurrenceRule | null = null;
	const units = [
		{ frequency: 'daily', name: 'day' },
		{ frequency: 'weekly', name: 'week' },
		{ frequency: 'monthly', name: 'month' },
		{ frequency: 'yearly', name: 'year' }
	] as const;
	const dayNames = [
		'Sunday',
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday'
	];
	const unsupported = $derived(Boolean(value?.custom && !editable));

	function closeMenu(): void {
		if (menu?.matches(':popover-open')) menu.hidePopover();
		trigger?.focus();
	}
	function openMenu(): void {
		if (!menu || !trigger || disabled || !date) return;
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
	async function openCustom(): Promise<void> {
		closeMenu();
		originalEditable =
			editable?.frequency === 'weekly' && !editable.byDay
				? { ...editable, byDay: [day] }
				: editable;
		frequency =
			editable && editable.frequency !== 'none' ? editable.frequency : 'weekly';
		interval = editable?.interval ?? 1;
		days = [...(editable?.byDay ?? [day])];
		monthlyPattern = editable?.bySetPos !== undefined ? 'weekday' : 'date';
		monthlyPosition = editable?.bySetPos ?? weekPosition;
		monthlyDay = editable?.byDay?.[0] ?? day;
		ending = editable?.until ? 'on' : editable?.count ? 'after' : 'never';
		endDate = editable?.until ?? date!.add({ months: 1 }).toString();
		count = editable?.count ?? 10;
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
		if (unsupported) {
			closeCustom();
			return;
		}
		const rule: RecurrenceRule = {
			frequency,
			interval: interval ?? 0,
			...(frequency === 'weekly' ? { byDay: days } : {}),
			...(frequency === 'monthly' && monthlyPattern === 'weekday'
				? { byDay: [monthlyDay], bySetPos: monthlyPosition }
				: {}),
			...(ending === 'on' ? { until: endDate } : {}),
			...(ending === 'after' ? { count: count ?? 0 } : {})
		};
		error = recurrenceRuleError(rule);
		if (
			!error &&
			rule.until &&
			date &&
			Temporal.PlainDate.compare(Temporal.PlainDate.from(rule.until), date) < 0
		)
			error = 'End date cannot be before the start date.';
		if (error) return;
		onChange(sameRecurrenceRule(rule, originalEditable) ? value : rule);
		closeCustom();
	}
</script>

<button
	bind:this={trigger}
	type="button"
	class="repeat-trigger"
	class:compact={Boolean(icon)}
	class:active={Boolean(icon) && value !== null}
	aria-label={icon ? `Repeat: ${label}` : 'Repeat'}
	title={icon ? label : undefined}
	aria-haspopup="menu"
	aria-expanded={menuOpen}
	disabled={disabled || !date}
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
	class="repeat-menu"
	role="menu"
	tabindex="-1"
	aria-label="Repeat options"
	style:left={`${menuLeft}px`}
	style:top={`${menuTop}px`}
	ontoggle={() => (menuOpen = menu?.matches(':popover-open') ?? false)}
	onkeydown={menuKeydown}
>
	{#each choices as choice (choice.id)}
		<button
			type="button"
			role="menuitemradio"
			aria-checked={selected === choice.id}
			onclick={() => {
				onChange(choice.rule);
				closeMenu();
			}}
		>
			<span class="check" aria-hidden="true">
				{selected === choice.id ? '✓' : ''}
			</span>
			<span>{choice.label}</span><span class="detail">{choice.detail}</span>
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
	aria-labelledby="repeat-title"
	onkeydown={(event) => event.stopPropagation()}
	oncancel={(event) => {
		event.preventDefault();
		closeCustom();
	}}
>
	<form onsubmit={saveCustom} novalidate>
		<header>
			<h2 id="repeat-title">Repeat</h2>
			<button
				type="button"
				class="close"
				aria-label="Close repeat settings"
				onclick={closeCustom}
			>
				×
			</button>
		</header>
		{#if unsupported}
			<p role="status">
				This imported pattern cannot be edited with these controls. It will be
				preserved. Choose a preset from the repeat menu to replace it.
			</p>
		{/if}
		<fieldset disabled={unsupported}>
			<div class="interval-row">
				<span>Every</span>
				<input
					type="number"
					aria-label="Repeat interval"
					min="1"
					step="1"
					bind:value={interval}
				/>
				<select
					aria-label="Repeat unit"
					value={frequency}
					onchange={(event) => {
						const unit = units.find(
							(entry) => entry.frequency === event.currentTarget.value
						);
						if (unit) frequency = unit.frequency;
					}}
				>
					{#each units as unit (unit.frequency)}<option value={unit.frequency}>
							{unit.name}
						</option>{/each}
				</select>
			</div>
			{#if frequency === 'weekly'}
				<div class="weekdays" role="group" aria-label="Repeat on weekdays">
					{#each recurrenceDays as code, index (code)}
						<button
							type="button"
							aria-label={dayNames[index]}
							aria-pressed={days.includes(code)}
							onclick={() =>
								(days = days.includes(code)
									? days.filter((day) => day !== code)
									: recurrenceDays.filter(
											(day) => day === code || days.includes(day)
										))}
						>
							{dayNames[index][0]}
						</button>
					{/each}
				</div>
			{:else if frequency === 'monthly'}
				<label class="monthly-row">
					On
					<select aria-label="Monthly pattern" bind:value={monthlyPattern}>
						<option value="date">the {ordinal(date?.day ?? 1)}</option>
						<option value="weekday">
							the {monthlyPosition === -1 ? 'last' : ordinal(monthlyPosition)}
							{dayNames[recurrenceDays.indexOf(monthlyDay)]}
						</option>
					</select>
				</label>
			{/if}
			<fieldset class="ends">
				<legend>Ends</legend>
				<label>
					<input
						type="radio"
						name="repeat-end"
						bind:group={ending}
						value="never"
					/>Never
				</label>
				<div class="end-row">
					<label>
						<input
							type="radio"
							name="repeat-end"
							bind:group={ending}
							value="on"
						/>On
					</label>
					<input
						type="date"
						aria-label="Repeat end date"
						min={date?.toString()}
						bind:value={endDate}
						disabled={ending !== 'on'}
					/>
				</div>
				<div class="end-row">
					<label>
						<input
							type="radio"
							name="repeat-end"
							bind:group={ending}
							value="after"
						/>After
					</label>
					<input
						type="number"
						aria-label="Occurrence count"
						min="1"
						step="1"
						bind:value={count}
						disabled={ending !== 'after'}
					/>
					<span>times</span>
				</div>
			</fieldset>
		</fieldset>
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
	.repeat-trigger.compact {
		flex: 0 0 auto;
		width: 32px;
		height: 32px;
		justify-content: center;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-muted);
	}

	.repeat-trigger.compact.active {
		border-color: var(--accent);
		color: var(--accent);
	}

	.repeat-trigger {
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
	.repeat-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		width: min(280px, calc(100vw - 24px));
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
	.repeat-menu button {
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
	.repeat-menu button:hover {
		background: var(--surface);
	}
	.repeat-menu [aria-checked='true'],
	.weekdays [aria-pressed='true'] {
		background: color-mix(in srgb, var(--accent) 20%, transparent);
		color: var(--accent);
	}
	.repeat-menu [aria-checked='true'] {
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
	.repeat-menu .custom-choice {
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
	fieldset {
		display: grid;
		gap: 12px;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
		font-size: 12px;
	}
	.interval-row,
	.end-row,
	.monthly-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	input:not([type='radio']),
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
		width: 60px;
	}
	input[type='date'] {
		flex: 1;
		max-width: 155px;
	}
	select {
		flex: 1;
	}
	input:disabled {
		opacity: 0.45;
	}
	input:not([type='radio']):focus,
	select:focus {
		background: var(--surface);
	}
	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 4px;
	}
	.weekdays button {
		border: 0;
		border-radius: 4px;
		min-height: 30px;
		padding: 6px 0;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-weight: 600;
	}
	.ends {
		gap: 8px;
	}
	legend {
		margin-bottom: 8px;
		color: var(--text-muted);
		font-weight: 600;
	}
	.ends label {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 68px;
		min-height: 30px;
	}
	input[type='radio'] {
		margin: 0;
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
	}
	p {
		margin: 0;
		line-height: 1.5;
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
