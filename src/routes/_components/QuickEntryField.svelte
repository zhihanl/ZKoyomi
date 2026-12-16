<script lang="ts">
	import { tick } from 'svelte';
	import { Temporal } from 'temporal-polyfill';
	import type { ItemCreate } from '#lib/calendar/client-store.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import {
		QuickEntryError,
		parseQuickEntry,
		removeClauseText,
		resolveQuickEntry,
		toItemCreate,
		type QuickEntryField,
		type QuickEntryOverrides,
		type QuickEntryReminder
	} from '#lib/calendar/quick-entry/index.js';
	import {
		caretWordAt,
		fieldNames,
		formatDuration,
		formatQuickDate,
		mirrorSegments,
		suggestionsFor,
		type Chip,
		type Suggestion
	} from '#lib/calendar/quick-entry/present.js';
	import { recurrenceSummary } from '#lib/calendar/recurrence.js';
	import { describeReminder } from '#lib/calendar/reminders.js';
	import type { QuickEntryEnvironment } from '#lib/calendar/tasks/context.js';
	import { formatClockTime } from '#lib/calendar/time.js';
	import type { CalendarItem, RecurrenceRule } from '#lib/calendar/types.js';
	import Legend from './quick-entry/Legend.svelte';
	import Preview from './quick-entry/Preview.svelte';
	import Suggestions from './quick-entry/Suggestions.svelte';
	import Tools from './quick-entry/Tools.svelte';

	export interface QuickEntryDefaults {
		kind: 'event' | 'task';
		calendarId: string | null;
		date: Temporal.PlainDate | null;
	}

	let {
		environment,
		defaults,
		timeFormat,
		label,
		placeholder = label,
		autofocus = false,
		busyLabel = 'Adding…',
		onSubmit,
		onCreated
	}: {
		environment: QuickEntryEnvironment;
		defaults: QuickEntryDefaults;
		timeFormat: TimeFormat;
		label: string;
		placeholder?: string;
		autofocus?: boolean;
		busyLabel?: string;
		onSubmit: (request: ItemCreate) => Promise<CalendarItem>;
		onCreated?: (item: CalendarItem, request: ItemCreate) => void;
	} = $props();

	let text = $state('');
	let overrides = $state<QuickEntryOverrides>({});
	let busy = $state(false);
	let error = $state<string | null>(null);
	let textarea = $state<HTMLTextAreaElement | null>(null);
	const id = `quick-entry-${Math.random().toString(36).slice(2, 8)}`;

	const writableCalendars = $derived(
		environment.calendars.filter((calendar) => !calendar.readOnly)
	);
	const draft = $derived(
		parseQuickEntry(text, {
			now: environment.now,
			calendars: writableCalendars.map(({ id, name }) => ({ id, name }))
		})
	);
	const resolved = $derived(resolveQuickEntry(draft, overrides, defaults));
	const kindCalendars = $derived(
		writableCalendars.filter((calendar) =>
			resolved.kind === 'event'
				? calendar.supports.events
				: calendar.supports.tasks
		)
	);
	const selectedCalendar = $derived(
		environment.calendars.find(
			(calendar) => calendar.id === resolved.calendarId
		) ?? null
	);
	const today = $derived(environment.now.toPlainDate());
	const anchorDate = $derived(resolved.date ?? today);
	const startZoned = $derived(
		resolved.startTime
			? anchorDate.toZonedDateTime({
					timeZone: environment.timeZone,
					plainTime: resolved.startTime
				})
			: null
	);
	const endZoned = $derived(
		startZoned && resolved.endTime
			? anchorDate.toZonedDateTime({
					timeZone: environment.timeZone,
					plainTime: resolved.endTime
				})
			: null
	);
	/** The reminders the entry will be saved with, including the Settings default. */
	const reminderValue = $derived.by(() => {
		const reminder = resolved.reminder;
		if (!reminder) {
			if (resolved.noReminder) return [];
			const dated = resolved.date !== null || startZoned !== null;
			return environment.defaultReminders(
				resolved.kind,
				selectedCalendar ?? undefined,
				dated
			);
		}
		if (reminder.kind === 'before')
			return [{ method: 'popup' as const, minutes: reminder.minutes }];
		if (!startZoned) return [];
		const trigger = anchorDate.toZonedDateTime({
			timeZone: environment.timeZone,
			plainTime: reminder.time
		});
		const minutes = Math.round(
			startZoned.since(trigger, { largestUnit: 'minute' }).total({
				unit: 'minute'
			})
		);
		return minutes >= 0 ? [{ method: 'popup' as const, minutes }] : [];
	});

	function formatDate(date: Temporal.PlainDate): string {
		return formatQuickDate(date, today);
	}

	function formatTime(value: Temporal.ZonedDateTime): string {
		return formatClockTime(value, environment.timeZone, timeFormat, 'task');
	}

	function describeQuickReminder(reminder: QuickEntryReminder): string {
		if (reminder.kind === 'before')
			return describeReminder(reminder.minutes, startZoned, resolved.kind);
		const at = anchorDate.toZonedDateTime({
			timeZone: environment.timeZone,
			plainTime: reminder.time
		});
		return `Remind at ${formatTime(at)}`;
	}

	const chips = $derived.by((): Chip[] => {
		const typed = new Set(draft.clauses.map((clause) => clause.field));
		const list: Chip[] = [];
		const add = (
			field: QuickEntryField,
			label: string,
			color: string | null = null
		) =>
			list.push({
				field,
				label,
				color,
				overridden: resolved.overridden.includes(field)
			});
		if (resolved.date && (typed.has('date') || overrides.date))
			add('date', formatDate(resolved.date));
		if (startZoned)
			add(
				'time',
				endZoned
					? `${formatTime(startZoned)} – ${formatTime(endZoned)}`
					: formatTime(startZoned)
			);
		if (resolved.durationMinutes !== null)
			add('duration', formatDuration(resolved.durationMinutes));
		if (selectedCalendar && (typed.has('calendar') || overrides.calendar))
			add('calendar', selectedCalendar.name, selectedCalendar.color);
		if (typed.has('kind') || overrides.kind)
			add('kind', resolved.kind === 'event' ? 'Event' : 'Task');
		if (resolved.recurrenceRule)
			add('repeat', recurrenceSummary(resolved.recurrenceRule));
		if (resolved.reminder)
			add('reminder', describeQuickReminder(resolved.reminder));
		else if (resolved.noReminder) add('reminder', 'None');
		return list;
	});

	const segments = $derived(
		mirrorSegments(
			text,
			draft.clauses,
			resolved.overridden,
			(calendarId) =>
				environment.calendars.find((calendar) => calendar.id === calendarId)
					?.color ?? null
		)
	);

	const description = $derived(
		chips.length
			? chips
					.map((chip) => `${fieldNames[chip.field]}: ${chip.label}`)
					.join('. ')
			: ''
	);

	function overrideKey(field: QuickEntryField): keyof QuickEntryOverrides {
		return field;
	}

	function clearOverride(field: QuickEntryField): void {
		overrides = { ...overrides, [overrideKey(field)]: null };
	}

	function removeTyped(field: QuickEntryField): void {
		const clause = draft.clauses.find((entry) => entry.field === field);
		if (clause) text = removeClauseText(text, clause);
	}

	function removeChip(chip: Chip): void {
		if (chip.overridden || overrides[overrideKey(chip.field)])
			clearOverride(chip.field);
		else removeTyped(chip.field);
		textarea?.focus();
	}

	function hasValue(field: QuickEntryField): boolean {
		return chips.some((chip) => chip.field === field);
	}

	function resize(): void {
		if (!textarea) return;
		textarea.style.height = '0px';
		textarea.style.height = `${textarea.scrollHeight}px`;
	}

	$effect(() => {
		void text;
		resize();
	});

	$effect(() => {
		if (autofocus) void tick().then(() => textarea?.focus());
	});

	let legendOpen = $state(false);

	let caret = $state(0);
	let suggestionIndex = $state(0);
	let suggestionsDismissed = $state(false);

	const caretWord = $derived(
		suggestionsDismissed ? null : caretWordAt(text, caret)
	);
	const suggestions = $derived(
		caretWord ? suggestionsFor(text, caretWord, writableCalendars, id) : []
	);
	const suggestionsOpen = $derived(suggestions.length > 0);

	$effect(() => {
		void suggestions;
		suggestionIndex = 0;
	});

	function trackCaret(): void {
		caret = textarea?.selectionStart ?? text.length;
	}

	function handleInput(): void {
		trackCaret();
		suggestionsDismissed = false;
	}

	async function applySuggestion(suggestion: Suggestion): Promise<void> {
		const word = caretWord;
		if (!word) return;
		const after = text.slice(word.end);
		const before = text.slice(0, word.start);
		const inserted = `${before}${suggestion.insert}${after.startsWith(' ') ? '' : ' '}`;
		text = inserted + after;
		const position = inserted.length;
		await tick();
		textarea?.setSelectionRange(position, position);
		caret = position;
		textarea?.focus();
	}

	function keydown(event: KeyboardEvent): void {
		if (suggestionsOpen) {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const step = event.key === 'ArrowDown' ? 1 : -1;
				suggestionIndex =
					(suggestionIndex + step + suggestions.length) % suggestions.length;
				return;
			}
			if (event.key === 'Enter' || event.key === 'Tab') {
				event.preventDefault();
				void applySuggestion(suggestions[suggestionIndex]!);
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				suggestionsDismissed = true;
				return;
			}
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			if (!event.isComposing) void submit();
		} else if (event.key === 'Escape' && (text || chips.length)) {
			event.preventDefault();
			event.stopPropagation();
			reset();
		}
	}

	function reset(): void {
		text = '';
		overrides = {};
		error = null;
	}

	export function focus(): void {
		textarea?.focus();
	}

	async function submit(): Promise<void> {
		if (busy) return;
		error = null;
		let request: ItemCreate;
		try {
			request = toItemCreate(resolved, {
				...defaults,
				timeZone: environment.timeZone,
				snapMinutes: environment.snapMinutes,
				defaultReminders: environment.defaultReminders,
				calendars: environment.calendars
			});
		} catch (failure) {
			error =
				failure instanceof QuickEntryError
					? failure.message
					: 'Could not understand this entry';
			return;
		}
		const previousText = text;
		const previousOverrides = overrides;
		busy = true;
		reset();
		try {
			const created = await onSubmit(request);
			onCreated?.(created, request);
		} catch (failure) {
			text = previousText;
			overrides = previousOverrides;
			error =
				failure instanceof Error ? failure.message : 'Could not add entry';
		} finally {
			busy = false;
			await tick();
			textarea?.focus();
		}
	}

	function pickDate(value: string): void {
		if (!value) return;
		overrides = { ...overrides, date: Temporal.PlainDate.from(value) };
	}

	function pickTime(value: string): void {
		if (!value) return;
		overrides = {
			...overrides,
			time: { start: Temporal.PlainTime.from(value), end: null }
		};
	}

	function pickCalendar(value: string): void {
		overrides = { ...overrides, calendar: value || null };
	}

	function toggleKind(): void {
		overrides = {
			...overrides,
			kind: resolved.kind === 'event' ? 'task' : 'event'
		};
	}

	function pickRepeat(rule: RecurrenceRule | null): void {
		if (rule === null) {
			removeTyped('repeat');
			clearOverride('repeat');
		} else {
			overrides = { ...overrides, repeat: rule };
		}
	}

	function pickReminder(reminders: { minutes: number }[]): void {
		const first = reminders[0];
		if (!first) {
			removeTyped('reminder');
			overrides = { ...overrides, reminder: 'none' };
		} else {
			overrides = {
				...overrides,
				reminder: { kind: 'before', minutes: first.minutes }
			};
		}
	}
</script>

<div class="quick-entry" data-quick-entry>
	<div class="field" class:busy>
		<span class="plus" aria-hidden="true">＋</span>
		<div class="text-stack">
			<div class="mirror" aria-hidden="true">
				{#each segments as segment, index (index)}
					{#if segment.field}
						<mark
							data-field={segment.field}
							class:overridden={segment.overridden}
							style:--mark-color={segment.color}
						>
							{segment.text}
						</mark>
					{:else}{segment.text}{/if}
				{/each}
				{#if text.endsWith('\n') || text === ''}&#8203;{/if}
			</div>
			<textarea
				bind:this={textarea}
				bind:value={text}
				data-quick-add
				rows="1"
				aria-label={label}
				aria-describedby={description ? `${id}-preview` : undefined}
				{placeholder}
				autocomplete="off"
				autocapitalize="sentences"
				enterkeyhint="done"
				readonly={busy}
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={suggestionsOpen}
				aria-controls={`${id}-suggestions`}
				aria-activedescendant={suggestionsOpen
					? suggestions[suggestionIndex]?.id
					: undefined}
				onkeydown={keydown}
				oninput={handleInput}
				onclick={trackCaret}
				onkeyup={trackCaret}
				onselect={trackCaret}></textarea>
		</div>
		{#if suggestionsOpen}
			<Suggestions
				id={`${id}-suggestions`}
				label={caretWord?.symbol === '!' ? 'Entry types' : 'Calendars'}
				{suggestions}
				highlighted={suggestionIndex}
				onPick={(suggestion) => void applySuggestion(suggestion)}
			/>
		{/if}
	</div>
	<Tools
		{resolved}
		{chips}
		dateLabel={resolved.date && hasValue('date')
			? formatDate(resolved.date)
			: null}
		timeLabel={startZoned ? formatTime(startZoned) : null}
		{startZoned}
		{anchorDate}
		{selectedCalendar}
		{kindCalendars}
		{reminderValue}
		timeZone={environment.timeZone}
		allDayReminderTime={environment.allDayReminderTime}
		{timeFormat}
		{busy}
		{busyLabel}
		legendId={`${id}-legend`}
		bind:legendOpen
		onPickDate={pickDate}
		onPickTime={pickTime}
		onPickCalendar={pickCalendar}
		onToggleKind={toggleKind}
		onPickRepeat={pickRepeat}
		onPickReminder={pickReminder}
	/>
	{#if legendOpen}
		<Legend id={`${id}-legend`} />
	{/if}
	{#if chips.length || (text.trim() && !draft.title)}
		<Preview
			id={`${id}-preview`}
			showTitle={Boolean(text.trim())}
			title={resolved.title}
			{chips}
			onRemove={removeChip}
		/>
	{/if}
	{#if error}
		<p class="inline-error" role="alert">{error}</p>
	{/if}
</div>

<style>
	.quick-entry {
		--qe-date: #5366a4;
		--qe-time: #2a8a8a;
		--qe-duration: #7a5aa6;
		--qe-calendar: var(--accent);
		--qe-kind: #70716d;
		--qe-repeat: #3f8a4f;
		--qe-reminder: #c27a1f;
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-bottom: 18px;
	}

	:global(:root[data-theme='dark']) .quick-entry,
	:global(:root[data-theme='catppuccin-frappe']) .quick-entry,
	:global(:root[data-theme='catppuccin-macchiato']) .quick-entry,
	:global(:root[data-theme='catppuccin-mocha']) .quick-entry {
		--qe-time: #5fc4c4;
		--qe-duration: #b89aea;
		--qe-repeat: #7fcf8f;
		--qe-reminder: #f0b45a;
	}

	.field {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 0 12px;
		background: var(--surface);
	}

	.field:focus-within {
		border-color: var(--accent);
	}

	.plus {
		align-self: flex-start;
		line-height: 38px;
		color: var(--text-muted);
	}

	.text-stack {
		position: relative;
		min-width: 0;
		flex: 1;
	}

	.mirror,
	textarea {
		box-sizing: border-box;
		width: 100%;
		min-height: 38px;
		margin: 0;
		border: 0;
		padding: 9px 0;
		font: inherit;
		font-size: 14px;
		line-height: 20px;
		letter-spacing: inherit;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		word-break: break-word;
	}

	/* iOS magnifies the page when focusing text smaller than 16px; the mirror must keep matching metrics. */
	@media (pointer: coarse) {
		.mirror,
		textarea {
			font-size: 16px;
			line-height: 22px;
		}
	}

	.mirror {
		position: absolute;
		inset: 0;
		overflow: hidden;
		color: transparent;
		pointer-events: none;
	}

	textarea {
		position: relative;
		display: block;
		overflow: hidden;
		resize: none;
		background: transparent;
		color: var(--text);
		caret-color: var(--text);
		outline: none;
	}

	textarea::placeholder {
		color: var(--text-muted);
	}

	mark {
		border-radius: 3px;
		box-shadow: 0 0 0 1px
			color-mix(in srgb, var(--mark-color, var(--qe-kind)) 45%, transparent);
		background: color-mix(
			in srgb,
			var(--mark-color, var(--qe-kind)) 18%,
			transparent
		);
		color: transparent;
	}

	mark.overridden {
		background: repeating-linear-gradient(
			135deg,
			color-mix(in srgb, var(--mark-color) 14%, transparent) 0 4px,
			transparent 4px 8px
		);
		text-decoration: line-through;
		text-decoration-color: var(--mark-color);
		text-decoration-thickness: 2px;
	}

	.inline-error {
		margin: 0;
		font-size: 13px;
	}
</style>
