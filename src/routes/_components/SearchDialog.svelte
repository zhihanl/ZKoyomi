<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { Temporal } from 'temporal-polyfill';
	import type { Calendar, CalendarItem } from '#lib/calendar/types.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import { formatClockTime, toDisplayZone } from '#lib/calendar/time.js';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import {
		replaceSearchResult,
		requestSearch
	} from '#lib/calendar/search/client.js';
	import RepeatIcon from './RepeatIcon.svelte';

	const SEARCH_DEBOUNCE_MS = 200;

	let {
		calendars,
		displayZone,
		timeFormat,
		onClose,
		onSelect,
		onToggleCompletion
	}: {
		calendars: Calendar[];
		displayZone: string;
		timeFormat: TimeFormat;
		onClose: () => void;
		onSelect: (item: CalendarItem) => void;
		onToggleCompletion: (item: CalendarItem) => Promise<CalendarItem>;
	} = $props();

	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let query = $state('');
	let results = $state<CalendarItem[]>([]);
	let truncated = $state(false);
	let failedCalendars = $state<string[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let searched = $state(false);
	let activeIndex = $state(-1);
	let timer: ReturnType<typeof setTimeout> | null = null;
	let controller: AbortController | null = null;
	let version = 0;

	const dateFormatter = $derived(
		new Intl.DateTimeFormat('en-US', {
			timeZone: displayZone,
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		})
	);

	onMount(() => {
		dialog.showModal();
		input.focus();
		return () => {
			if (timer !== null) clearTimeout(timer);
			controller?.abort();
			dialog.close();
		};
	});

	function resetResults(): void {
		results = [];
		truncated = false;
		failedCalendars = [];
		error = null;
		searched = false;
		activeIndex = -1;
	}

	function changeQuery(value: string): void {
		query = value;
		if (timer !== null) clearTimeout(timer);
		controller?.abort();
		version += 1;
		if (!value.trim()) {
			loading = false;
			resetResults();
			return;
		}
		loading = true;
		timer = setTimeout(() => void search(value.trim()), SEARCH_DEBOUNCE_MS);
	}

	async function search(value: string): Promise<void> {
		const startedAt = ++version;
		controller = new AbortController();
		try {
			const response = await requestSearch(fetch, value, controller.signal);
			if (startedAt !== version) return;
			results = response.items;
			truncated = response.truncated;
			failedCalendars = response.failedCalendars;
			error = null;
			searched = true;
			activeIndex = results.length ? 0 : -1;
		} catch (caught) {
			if (startedAt !== version) return;
			if (caught instanceof DOMException && caught.name === 'AbortError')
				return;
			results = [];
			truncated = false;
			failedCalendars = [];
			searched = true;
			activeIndex = -1;
			error = caught instanceof Error ? caught.message : 'Could not search';
		} finally {
			if (startedAt === version) loading = false;
		}
	}

	function calendarFor(item: CalendarItem): Calendar | undefined {
		return calendars.find((calendar) => calendar.id === item.calendarId);
	}

	function whenLabel(item: CalendarItem): string {
		if (item.start === null) return '';
		if (item.start instanceof Temporal.PlainDate) {
			return dateFormatter.format(
				Date.UTC(item.start.year, item.start.month - 1, item.start.day)
			);
		}
		const start = toDisplayZone(item.start, displayZone);
		return `${dateFormatter.format(start.epochMilliseconds)}, ${formatClockTime(start, displayZone, timeFormat, 'task')}`;
	}

	function optionId(index: number): string {
		return `search-result-${index}`;
	}

	async function moveActive(delta: number): Promise<void> {
		if (!results.length) return;
		activeIndex = Math.min(
			results.length - 1,
			Math.max(0, (activeIndex < 0 ? -1 : activeIndex) + delta)
		);
		await tick();
		document
			.getElementById(optionId(activeIndex))
			?.scrollIntoView({ block: 'nearest' });
	}

	function handleInputKeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			// Chrome clears a search field on Escape instead of cancelling the dialog.
			event.preventDefault();
			onClose();
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			void moveActive(1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			void moveActive(-1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const item = results[activeIndex];
			if (item) onSelect(item);
		}
	}

	async function toggle(item: CalendarItem): Promise<void> {
		error = null;
		try {
			const saved = await onToggleCompletion(item);
			results = replaceSearchResult(results, item.id, saved);
		} catch (caught) {
			error =
				caught instanceof Error ? caught.message : 'Could not update task';
		}
	}

	function handleBackdropClick(event: MouseEvent): void {
		if (event.target === dialog) onClose();
	}
</script>

<dialog
	bind:this={dialog}
	class="search-dialog"
	aria-label="Search entries"
	oncancel={(event) => {
		event.preventDefault();
		onClose();
	}}
	onclick={handleBackdropClick}
>
	<div class="search-panel">
		<div class="search-field">
			<svg
				class="search-icon"
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				aria-hidden="true"
			>
				<circle cx="11" cy="11" r="7" />
				<path d="m20 20-3.5-3.5" />
			</svg>
			<input
				bind:this={input}
				type="search"
				role="combobox"
				placeholder="Search entries"
				aria-label="Search entries"
				aria-expanded={results.length > 0}
				aria-controls="search-results"
				aria-autocomplete="list"
				aria-activedescendant={activeIndex >= 0
					? optionId(activeIndex)
					: undefined}
				autocomplete="off"
				spellcheck="false"
				value={query}
				oninput={(event) => changeQuery(event.currentTarget.value)}
				onkeydown={handleInputKeydown}
			/>
			<button
				type="button"
				class="escape-hint"
				aria-label="Close search"
				onclick={onClose}
			>
				<kbd>esc</kbd>
			</button>
		</div>
		<div class="search-body" aria-busy={loading}>
			{#if error}
				<p class="search-message search-error" role="alert">{error}</p>
			{/if}
			{#if failedCalendars.length}
				<p class="search-message" role="status">
					Some calendars could not be searched: {failedCalendars.join(', ')}
				</p>
			{/if}
			{#if results.length}
				<h2 class="results-heading" id="search-results-heading">Entries</h2>
			{/if}
			<ul
				id="search-results"
				class="results"
				role="listbox"
				aria-labelledby="search-results-heading"
			>
				{#each results as item, index (item.id)}
					{@const calendar = calendarFor(item)}
					{@const done = item.task?.status === 'COMPLETED'}
					{@const when = whenLabel(item)}
					<li
						id={optionId(index)}
						class="result"
						class:active={index === activeIndex}
						class:completed={done}
						role="option"
						aria-selected={index === activeIndex}
						data-search-result={item.id}
						style:--calendar-color={calendar?.color ?? 'var(--accent)'}
						onpointerenter={() => (activeIndex = index)}
					>
						{#if item.kind === 'task'}
							<input
								class="task-check"
								type="checkbox"
								checked={done}
								disabled={item.readOnly}
								aria-label={done
									? `Mark ${item.title || 'task'} as not completed`
									: `Complete ${item.title || 'task'}`}
								onchange={() => void toggle(item)}
							/>
						{:else}
							<span class="event-dot" aria-hidden="true"></span>
						{/if}
						<button
							type="button"
							class="result-open"
							onclick={() => onSelect(item)}
						>
							<span class="result-title">{item.title || '(No title)'}</span>
							{#if isRecurring(item)}
								<span
									class="result-repeat"
									title="Repeats"
									aria-label="Repeats"
								>
									<RepeatIcon />
								</span>
							{/if}
							{#if calendar}
								<span class="visually-hidden">{calendar.name}</span>
							{/if}
							<span class="result-when">{when}</span>
						</button>
					</li>
				{/each}
			</ul>
			{#if truncated}
				<p class="search-message" role="status">
					Showing the first {results.length} matches. Refine your search to see more.
				</p>
			{/if}
			{#if loading && !results.length}
				<p class="search-message" role="status">Searching…</p>
			{:else if searched && !results.length && !error}
				<p class="search-message" role="status">No entries match “{query}”.</p>
			{/if}
		</div>
	</div>
</dialog>

<style>
	.search-dialog {
		position: fixed;
		inset: 0;
		width: min(680px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		margin: min(10vh, 96px) auto auto;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		font-size: 14px;
		box-shadow: 0 24px 64px rgb(0 0 0 / 30%);
	}

	.search-dialog::backdrop {
		background: rgb(0 0 0 / 35%);
	}

	.search-panel {
		display: flex;
		max-height: calc(100dvh - 32px);
		flex-direction: column;
	}

	.search-field {
		display: flex;
		flex: none;
		align-items: center;
		gap: 12px;
		border-bottom: 1px solid var(--border);
		padding: 14px 16px;
	}

	.search-icon {
		flex: none;
		color: var(--text-muted);
	}

	.search-field input {
		min-width: 0;
		flex: 1;
		border: 0;
		padding: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 20px;
		outline: none;
	}

	.search-field input::-webkit-search-cancel-button {
		display: none;
	}

	.escape-hint {
		flex: none;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: pointer;
	}

	.escape-hint kbd {
		display: inline-block;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		padding: 2px 7px;
		color: var(--text-muted);
		font: inherit;
		font-size: 12px;
	}

	.escape-hint:focus-visible kbd {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.search-body {
		min-height: 0;
		flex: 1;
		overflow: auto;
		overscroll-behavior: none;
		padding: 8px 0 12px;
	}

	.results-heading {
		margin: 8px 16px 6px;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.results {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.result {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 16px 0 14px;
		--task-check-size: 14px;
	}

	.result.active {
		background: var(--surface-raised);
	}

	.event-dot {
		flex: none;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--calendar-color);
	}

	.result .task-check {
		margin-inline: -1px;
	}

	.result-open {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		gap: 8px;
		border: 0;
		padding: 13px 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 16px;
		text-align: left;
		cursor: pointer;
	}

	.result-open:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.result-title {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.result-repeat {
		flex: none;
		color: var(--text-muted);
	}

	.result-when {
		flex: none;
		color: var(--text-muted);
		font-size: 15px;
		white-space: nowrap;
	}

	.result.completed .result-title {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.search-message {
		margin: 8px 16px;
		color: var(--text-muted);
		font-size: 13px;
	}

	.search-error {
		color: var(--danger);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.search-dialog {
			margin-top: 16px;
		}

		.result-open {
			flex-wrap: wrap;
			gap: 2px 8px;
			font-size: 15px;
		}

		.result-title {
			flex-basis: 100%;
		}

		.result-when {
			font-size: 13px;
		}
	}
</style>
