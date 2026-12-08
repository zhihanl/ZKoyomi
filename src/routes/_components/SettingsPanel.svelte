<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		resolveDefaultTaskCalendar,
		snapIntervals,
		type GeneralPreferences
	} from '#lib/calendar/preferences.js';
	import type { Calendar, Source } from '#lib/calendar/types.js';
	import SourcesSettings from './SourcesSettings.svelte';

	let {
		preferences,
		preferenceError,
		calendars = [],
		sources = [],
		initialSection = 'general',
		onChange,
		onClose,
		onSourceError,
		onSourcesChanged
	}: {
		preferences: GeneralPreferences;
		preferenceError: string | null;
		calendars?: Calendar[];
		sources?: Source[];
		initialSection?: 'general' | 'sources';
		onChange: (value: GeneralPreferences) => void;
		onClose: () => void;
		onSourceError: (message: string | null) => void;
		onSourcesChanged: (sourceId?: string) => Promise<void>;
	} = $props();
	let section = $state(untrack(() => initialSection));
	let dialog: HTMLDialogElement;
	const weekdays = [
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday',
		'Sunday'
	];
	const zones = [
		...new Set([
			'UTC',
			Intl.DateTimeFormat().resolvedOptions().timeZone,
			...Intl.supportedValuesOf('timeZone')
		])
	].sort();
	const taskCalendars = $derived(
		calendars.filter(
			(calendar) => calendar.supports.tasks && !calendar.readOnly
		)
	);
	const defaultTaskCalendar = $derived(
		resolveDefaultTaskCalendar(calendars, preferences.defaultTaskCalendarId)
	);
	function sourceName(sourceId: string): string {
		return sources.find((source) => source.id === sourceId)?.name ?? '';
	}
	onMount(() => {
		dialog.showModal();
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="settings-title"
	oncancel={(event) => {
		event.preventDefault();
		onClose();
	}}
>
	<header>
		<h2 id="settings-title">Settings</h2>
		<button aria-label="Close settings" onclick={onClose}>Close</button>
	</header>
	<div class="settings-layout">
		<nav aria-label="Settings sections">
			<button
				class:active={section === 'general'}
				aria-current={section === 'general' ? 'page' : undefined}
				onclick={() => (section = 'general')}
			>
				General
			</button>
			<button
				class:active={section === 'sources'}
				aria-current={section === 'sources' ? 'page' : undefined}
				onclick={() => (section = 'sources')}
			>
				Sources
			</button>
		</nav>
		<section
			aria-label={section === 'general'
				? 'General settings'
				: 'Source settings'}
		>
			{#if section === 'general'}
				<h3>General</h3>
				<p>Preferences apply to this browser.</p>
				{#if preferenceError}<p role="alert">{preferenceError}</p>{/if}
				<label>
					First day of week
					<select
						value={preferences.firstDayOfWeek}
						onchange={(event) =>
							onChange({
								...preferences,
								firstDayOfWeek: Number(event.currentTarget.value)
							})}
					>
						{#each weekdays as name, index (name)}<option value={index + 1}>
								{name}
							</option>{/each}
					</select>
				</label>
				<label>
					Theme
					<select
						aria-label="Theme"
						value={preferences.theme}
						onchange={(event) => {
							const theme = event.currentTarget.value;
							if (theme === 'system' || theme === 'light' || theme === 'dark')
								onChange({ ...preferences, theme });
						}}
					>
						<option value="system">System</option><option value="light">
							Light
						</option><option value="dark">Dark</option>
					</select>
				</label>
				<label>
					Display time zone
					<select
						value={preferences.timeZone}
						onchange={(event) =>
							onChange({ ...preferences, timeZone: event.currentTarget.value })}
					>
						<option value="auto">Automatic (browser time zone)</option>
						{#each zones as zone (zone)}<option value={zone}>
								{zone}
							</option>{/each}
					</select>
				</label>
				<label>
					Time snap interval
					<select
						value={preferences.snapMinutes}
						onchange={(event) =>
							onChange({
								...preferences,
								snapMinutes: Number(event.currentTarget.value)
							})}
					>
						{#each snapIntervals as step (step)}<option value={step}>
								{step} minutes
							</option>{/each}
					</select>
				</label>
				{#if taskCalendars.length > 0}
					<label>
						Default task list
						<select
							value={defaultTaskCalendar?.id}
							onchange={(event) =>
								onChange({
									...preferences,
									defaultTaskCalendarId: event.currentTarget.value
								})}
						>
							{#each taskCalendars as calendar (calendar.id)}<option
									value={calendar.id}
								>
									{calendar.name}{sourceName(calendar.sourceId)
										? ` (${sourceName(calendar.sourceId)})`
										: ''}
								</option>{/each}
						</select>
					</label>
				{/if}
			{:else}
				<SourcesSettings onChanged={onSourcesChanged} onError={onSourceError} />
			{/if}
		</section>
	</div>
</dialog>

<style>
	dialog {
		width: min(720px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		padding: 0;
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 16px 70px #0004;
	}
	dialog::backdrop {
		background: #0006;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 16px 20px;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		margin: 0;
		font-size: 18px;
	}
	h3 {
		margin-top: 0;
	}
	p {
		color: var(--text-muted);
		font-size: 13px;
	}
	p[role='alert'] {
		color: #c34343;
	}
	button,
	select {
		font: inherit;
		color: inherit;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		padding: 8px 10px;
	}
	button {
		cursor: pointer;
	}
	.settings-layout {
		display: grid;
		grid-template-columns: 130px minmax(0, 1fr);
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 16px 10px;
		border-right: 1px solid var(--border);
	}
	nav button {
		text-align: left;
		border: 0;
	}
	nav button.active {
		color: var(--accent);
		background: var(--surface-canvas);
		font-weight: 600;
	}
	section {
		padding: 20px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-bottom: 18px;
		font-size: 14px;
	}
	select {
		width: 100%;
		min-width: 0;
	}
	@media (max-width: 480px) {
		.settings-layout {
			grid-template-columns: 90px minmax(0, 1fr);
		}
		section {
			padding: 12px;
		}
		nav {
			padding: 12px 4px;
		}
	}
</style>
