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
	import { recurrenceSummary } from '#lib/calendar/recurrence.js';
	import { describeReminder } from '#lib/calendar/reminders.js';
	import type { QuickEntryEnvironment } from '#lib/calendar/tasks/context.js';
	import { formatClockTime } from '#lib/calendar/time.js';
	import type { CalendarItem, RecurrenceRule } from '#lib/calendar/types.js';
	import RepeatMenu from './RepeatMenu.svelte';
	import ReminderMenu from './ReminderMenu.svelte';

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
	let dateInput = $state<HTMLInputElement | null>(null);
	let timeInput = $state<HTMLInputElement | null>(null);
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

	const fieldNames: Record<QuickEntryField, string> = {
		date: 'Date',
		time: 'Time',
		duration: 'Duration',
		calendar: 'Calendar',
		kind: 'Type',
		repeat: 'Repeat',
		reminder: 'Reminder'
	};

	function formatDate(date: Temporal.PlainDate): string {
		const delta = date.since(today, { largestUnit: 'day' }).days;
		if (delta === 0) return 'Today';
		if (delta === 1) return 'Tomorrow';
		return new Intl.DateTimeFormat('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			...(date.year !== today.year ? { year: 'numeric' } : {}),
			timeZone: 'UTC'
		}).format(new Date(`${date.toString()}T12:00:00Z`));
	}

	function formatTime(value: Temporal.ZonedDateTime): string {
		return formatClockTime(value, environment.timeZone, timeFormat, 'task');
	}

	function formatDuration(minutes: number): string {
		if (minutes % 1440 === 0) {
			const days = minutes / 1440;
			return `${days} ${days === 1 ? 'day' : 'days'}`;
		}
		if (minutes % 60 === 0) {
			const hours = minutes / 60;
			return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
		}
		if (minutes > 60)
			return `${(minutes / 60).toFixed(1).replace(/\.0$/, '')} hours`;
		return `${minutes} min`;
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

	interface Chip {
		field: QuickEntryField;
		label: string;
		color: string | null;
		overridden: boolean;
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

	interface Segment {
		text: string;
		field: QuickEntryField | null;
		overridden: boolean;
		color: string | null;
	}

	const segments = $derived.by((): Segment[] => {
		const parts: Segment[] = [];
		let cursor = 0;
		for (const clause of draft.clauses) {
			if (clause.start > cursor)
				parts.push({
					text: text.slice(cursor, clause.start),
					field: null,
					overridden: false,
					color: null
				});
			parts.push({
				text: text.slice(clause.start, clause.end),
				field: clause.field,
				overridden: resolved.overridden.includes(clause.field),
				color:
					clause.field === 'calendar'
						? (environment.calendars.find(
								(calendar) => calendar.id === clause.calendarId
							)?.color ?? null)
						: null
			});
			cursor = clause.end;
		}
		if (cursor < text.length)
			parts.push({
				text: text.slice(cursor),
				field: null,
				overridden: false,
				color: null
			});
		return parts;
	});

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

	const hints: Record<QuickEntryField, string> = {
		date: 'tomorrow, fri, Dec 12, in 3 days',
		time: '3pm, 15:00, 3-4pm, noon',
		duration: 'for 45 min, for 1.5h',
		calendar: '#name or #"Two words"',
		kind: '!task or !event',
		repeat: 'every weekday, every 2 weeks, daily',
		reminder: 'remind 1 hour before'
	};
	const legend: { symbol: string; example: string; field: QuickEntryField }[] =
		[
			{ symbol: '#', example: '#Work', field: 'calendar' },
			{ symbol: '!', example: '!event', field: 'kind' },
			{
				symbol: 'date words',
				example: 'tomorrow · fri · Dec 12',
				field: 'date'
			},
			{ symbol: 'clock time', example: '3pm · 15:00 · 3-4pm', field: 'time' },
			{ symbol: 'for', example: 'for 45 min', field: 'duration' },
			{ symbol: 'every', example: 'every mon, wed', field: 'repeat' },
			{ symbol: 'remind', example: 'remind 10 min before', field: 'reminder' }
		];
	let legendOpen = $state(false);

	interface Suggestion {
		id: string;
		label: string;
		insert: string;
		color: string | null;
	}
	let caret = $state(0);
	let suggestionIndex = $state(0);
	let suggestionsDismissed = $state(false);

	/** The `#` or `!` word the caret sits in, if any. */
	const caretWord = $derived.by(() => {
		if (suggestionsDismissed) return null;
		const before = text.slice(0, caret);
		const match = /(?:^|\s)([#!])("?)([^\s"#!]*)$/.exec(before);
		if (!match) return null;
		const start = caret - match[1].length - match[2].length - match[3].length;
		return {
			symbol: match[1] as '#' | '!',
			fragment: match[3].toLowerCase(),
			start,
			end: caret
		};
	});
	const suggestions = $derived.by((): Suggestion[] => {
		const word = caretWord;
		if (!word) return [];
		const typed = text.slice(word.start, word.end).toLowerCase();
		const list: Suggestion[] =
			word.symbol === '!'
				? (['task', 'event'] as const)
						.filter((kind) => kind.startsWith(word.fragment))
						.map((kind) => ({
							id: `${id}-kind-${kind}`,
							label: kind,
							insert: `!${kind}`,
							color: null
						}))
				: writableCalendars
						.filter((calendar) =>
							calendar.name.toLowerCase().includes(word.fragment)
						)
						.slice(0, 8)
						.map((calendar) => ({
							id: `${id}-calendar-${calendar.id}`,
							label: calendar.name,
							insert: /\s/.test(calendar.name)
								? `#"${calendar.name}"`
								: `#${calendar.name}`,
							color: calendar.color
						}));
		// A fully typed symbol needs no suggestion, so Enter can submit.
		return list.filter(
			(suggestion) => suggestion.insert.toLowerCase() !== typed
		);
	});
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

	function openPicker(input: HTMLInputElement | null): void {
		if (!input) return;
		try {
			input.showPicker();
		} catch {
			input.focus();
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

{#snippet svg(children: import('svelte').Snippet)}
	<svg
		width="16"
		height="16"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{@render children()}
	</svg>
{/snippet}

{#snippet dateGlyph()}
	<rect x="3" y="5" width="18" height="16" rx="2" />
	<path d="M3 10h18M8 3v4M16 3v4" />
{/snippet}

{#snippet timeGlyph()}
	<circle cx="12" cy="12" r="9" />
	<path d="M12 7v5l3 2" />
{/snippet}

{#snippet eventGlyph()}
	<rect x="3" y="4" width="18" height="17" rx="2" />
	<path d="M3 9h18" />
	<path d="M8 13h8M8 17h5" />
{/snippet}

{#snippet taskGlyph()}
	<rect x="4" y="4" width="16" height="16" rx="3" />
	<path d="m8 12 3 3 5-6" />
{/snippet}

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
			<ul
				class="suggestions"
				id={`${id}-suggestions`}
				role="listbox"
				aria-label={caretWord?.symbol === '!' ? 'Entry types' : 'Calendars'}
			>
				{#each suggestions as suggestion, index (suggestion.id)}
					<li
						id={suggestion.id}
						role="option"
						aria-selected={index === suggestionIndex}
						class:highlighted={index === suggestionIndex}
						style:--mark-color={suggestion.color}
						onpointerdown={(event) => {
							event.preventDefault();
							void applySuggestion(suggestion);
						}}
					>
						{#if suggestion.color}<span class="dot" aria-hidden="true"
							></span>{/if}
						<span>{suggestion.label}</span>
						<span class="insert">{suggestion.insert}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<div class="tools">
		<div class="buttons" role="group" aria-label="Entry fields">
			<button
				type="button"
				class="tool"
				class:active={hasValue('date')}
				aria-label={`Date${resolved.date && hasValue('date') ? `: ${formatDate(resolved.date)}` : ''}`}
				title={`Date · ${hints.date}`}
				onclick={() => openPicker(dateInput)}
			>
				{@render svg(dateGlyph)}
				<input
					bind:this={dateInput}
					type="date"
					tabindex="-1"
					aria-hidden="true"
					value={resolved.date?.toString() ?? ''}
					onchange={(event) => pickDate(event.currentTarget.value)}
				/>
			</button>
			<button
				type="button"
				class="tool"
				class:active={hasValue('time')}
				aria-label={`Time${startZoned ? `: ${formatTime(startZoned)}` : ''}`}
				title={`Time · ${hints.time}`}
				onclick={() => openPicker(timeInput)}
			>
				{@render svg(timeGlyph)}
				<input
					bind:this={timeInput}
					type="time"
					tabindex="-1"
					aria-hidden="true"
					value={resolved.startTime?.toString({ smallestUnit: 'minute' }) ?? ''}
					onchange={(event) => pickTime(event.currentTarget.value)}
				/>
			</button>
			<button
				type="button"
				class="tool calendar-tool"
				class:active={hasValue('calendar')}
				aria-label={`Calendar${selectedCalendar ? `: ${selectedCalendar.name}` : ''}`}
				title={`Calendar · ${hints.calendar}`}
				style:--mark-color={selectedCalendar?.color ?? null}
			>
				<span class="dot" aria-hidden="true"></span>
				<span class="calendar-name">
					{selectedCalendar?.name ?? 'Calendar'}
				</span>
				<select
					class="cover"
					tabindex="-1"
					aria-hidden="true"
					value={resolved.calendarId ?? ''}
					onchange={(event) => pickCalendar(event.currentTarget.value)}
				>
					{#each kindCalendars as calendar (calendar.id)}
						<option value={calendar.id}>{calendar.name}</option>
					{/each}
				</select>
			</button>
			<button
				type="button"
				class="tool kind"
				class:active={hasValue('kind')}
				aria-label={`Type: ${resolved.kind === 'event' ? 'Event' : 'Task'}. Switch to ${resolved.kind === 'event' ? 'task' : 'event'}`}
				title={`${resolved.kind === 'event' ? 'Event' : 'Task'} · ${hints.kind}`}
				onclick={toggleKind}
			>
				{#if resolved.kind === 'event'}
					{@render svg(eventGlyph)}
				{:else}
					{@render svg(taskGlyph)}
				{/if}
			</button>
			<RepeatMenu
				value={resolved.recurrenceRule}
				start={anchorDate.toString()}
				timeZone={environment.timeZone}
				disabled={busy}
				onChange={pickRepeat}
			>
				{#snippet icon()}
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M17 2l4 4-4 4" />
						<path d="M3 11v-1a4 4 0 0 1 4-4h14" />
						<path d="M7 22l-4-4 4-4" />
						<path d="M21 13v1a4 4 0 0 1-4 4H3" />
					</svg>
				{/snippet}
			</RepeatMenu>
			<ReminderMenu
				value={reminderValue}
				anchor={startZoned
					? startZoned.toPlainDateTime().toString({ smallestUnit: 'minute' })
					: anchorDate.toString()}
				kind={resolved.kind}
				allDay={!startZoned}
				allDayReminderTime={environment.allDayReminderTime}
				{timeFormat}
				limit={selectedCalendar?.capabilities?.reminderLimitMinutes}
				disabled={busy}
				onChange={pickReminder}
			>
				{#snippet icon()}
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
						<path d="M10 21a2 2 0 0 0 4 0" />
					</svg>
				{/snippet}
			</ReminderMenu>
		</div>
		<div class="tools-end">
			{#if busy}
				<span class="status" role="status">{busyLabel}</span>
			{/if}
			<button
				type="button"
				class="tool help"
				class:active={legendOpen}
				aria-label="Quick add help"
				aria-expanded={legendOpen}
				aria-controls={`${id}-legend`}
				title="What can I type?"
				onclick={() => (legendOpen = !legendOpen)}
			>
				?
			</button>
		</div>
	</div>
	{#if legendOpen}
		<dl class="legend" id={`${id}-legend`}>
			{#each legend as entry (entry.symbol)}
				<div class="legend-row" data-field={entry.field}>
					<dt><code>{entry.symbol}</code></dt>
					<dd>
						<span class="legend-field">{fieldNames[entry.field]}</span>
						<span class="legend-example">{entry.example}</span>
					</dd>
				</div>
			{/each}
		</dl>
	{/if}
	{#if chips.length || (text.trim() && !draft.title)}
		<div class="preview" id={`${id}-preview`}>
			{#if text.trim()}
				<span class="title" class:missing={!resolved.title}>
					{resolved.title || 'Title needed'}
				</span>
			{/if}
			<ul class="chips" aria-label="Recognised fields">
				{#each chips as chip (chip.field)}
					<li>
						<button
							type="button"
							class="chip"
							data-field={chip.field}
							style:--mark-color={chip.color}
							aria-label={`Remove ${fieldNames[chip.field].toLowerCase()} ${chip.label}`}
							onclick={() => removeChip(chip)}
						>
							{#if chip.color}<span class="dot" aria-hidden="true"></span>{/if}
							<span class="chip-field">{fieldNames[chip.field]}</span>
							<span>{chip.label}</span>
							<span class="remove" aria-hidden="true">×</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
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

	mark[data-field='date'] {
		--mark-color: var(--qe-date);
	}
	mark[data-field='time'] {
		--mark-color: var(--qe-time);
	}
	mark[data-field='duration'] {
		--mark-color: var(--qe-duration);
	}
	mark[data-field='calendar'] {
		--mark-color: var(--qe-calendar);
	}
	mark[data-field='kind'] {
		--mark-color: var(--qe-kind);
	}
	mark[data-field='repeat'] {
		--mark-color: var(--qe-repeat);
	}
	mark[data-field='reminder'] {
		--mark-color: var(--qe-reminder);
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

	.tools {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.tool {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 0;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}

	.tool:hover,
	.tool:focus-visible {
		border-color: var(--border-strong);
		color: var(--text);
	}

	.tool:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.tool.active {
		border-color: var(--mark-color, var(--accent));
		color: var(--mark-color, var(--accent));
	}

	.tool input,
	.tool select {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		pointer-events: none;
	}

	/* The native select opens on its own; it covers the button so a tap lands on it. */
	.tool select.cover {
		pointer-events: auto;
		cursor: pointer;
	}

	.dot {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--mark-color, currentColor);
	}

	.tool .dot {
		width: 12px;
		height: 12px;
		box-shadow: 0 0 0 2px var(--surface) inset;
	}

	.tool.calendar-tool {
		width: auto;
		max-width: 180px;
		gap: 6px;
		padding: 0 10px 0 8px;
		color: var(--text);
		font: inherit;
		font-size: 12px;
	}

	.calendar-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tools-end {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.status {
		color: var(--text-muted);
		font-size: 12px;
	}

	.tool.help {
		font-size: 14px;
		font-weight: 600;
	}

	.suggestions {
		position: absolute;
		z-index: 4;
		top: calc(100% + 4px);
		left: 0;
		min-width: 200px;
		max-width: 100%;
		margin: 0;
		padding: 4px;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface-raised);
		box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
	}

	.suggestions li {
		display: flex;
		align-items: center;
		gap: 8px;
		border-radius: 3px;
		padding: 7px 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.suggestions li.highlighted {
		background: color-mix(in srgb, var(--accent) 16%, transparent);
	}

	.suggestions .insert {
		margin-left: auto;
		color: var(--text-muted);
		font-size: 12px;
	}

	.legend {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 12px;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 8px 10px;
		background: var(--surface-raised);
		font-size: 12px;
	}

	.legend-row {
		display: contents;
	}

	.legend dt,
	.legend dd {
		margin: 0;
	}

	.legend code {
		border-radius: 3px;
		padding: 0 5px;
		background: color-mix(
			in srgb,
			var(--mark-color, var(--qe-kind)) 18%,
			transparent
		);
		color: var(--text);
	}

	.legend-row[data-field='date'] {
		--mark-color: var(--qe-date);
	}
	.legend-row[data-field='time'] {
		--mark-color: var(--qe-time);
	}
	.legend-row[data-field='duration'] {
		--mark-color: var(--qe-duration);
	}
	.legend-row[data-field='calendar'] {
		--mark-color: var(--qe-calendar);
	}
	.legend-row[data-field='kind'] {
		--mark-color: var(--qe-kind);
	}
	.legend-row[data-field='repeat'] {
		--mark-color: var(--qe-repeat);
	}
	.legend-row[data-field='reminder'] {
		--mark-color: var(--qe-reminder);
	}

	.legend-field {
		margin-right: 8px;
		color: var(--text);
		font-weight: 600;
	}

	.legend-example {
		color: var(--text-muted);
	}

	.preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		font-size: 13px;
	}

	.title {
		color: var(--text);
		font-weight: 600;
	}

	.title.missing {
		color: var(--danger);
		font-weight: 500;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		border: 1px solid
			color-mix(in srgb, var(--mark-color, var(--qe-kind)) 45%, transparent);
		border-radius: 999px;
		padding: 2px 8px 2px 8px;
		background: color-mix(
			in srgb,
			var(--mark-color, var(--qe-kind)) 14%,
			transparent
		);
		color: var(--text);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}

	.chip[data-field='date'] {
		--mark-color: var(--qe-date);
	}
	.chip[data-field='time'] {
		--mark-color: var(--qe-time);
	}
	.chip[data-field='duration'] {
		--mark-color: var(--qe-duration);
	}
	.chip[data-field='calendar']:not([style*='--mark-color']) {
		--mark-color: var(--qe-calendar);
	}
	.chip[data-field='kind'] {
		--mark-color: var(--qe-kind);
	}
	.chip[data-field='repeat'] {
		--mark-color: var(--qe-repeat);
	}
	.chip[data-field='reminder'] {
		--mark-color: var(--qe-reminder);
	}

	.chip-field {
		color: var(--text-muted);
	}

	.chip .remove {
		margin-left: 2px;
		color: var(--text-muted);
	}

	.chip:hover .remove,
	.chip:focus-visible .remove {
		color: var(--danger);
	}

	.chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.inline-error {
		margin: 0;
		color: var(--danger);
		font-size: 13px;
	}

	@media (hover: none) {
		.tool {
			width: 36px;
			height: 36px;
		}
	}
</style>
