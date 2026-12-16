<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		calendarViewModes,
		resolveDefaultEventCalendar,
		resolveDefaultTaskCalendar,
		snapIntervals,
		startScreens,
		themes,
		timeFormats,
		type GeneralPreferences
	} from '#lib/calendar/preferences.js';
	import {
		formatAllDayReminderTime,
		reminderPresetLabel,
		reminderPresets
	} from '#lib/calendar/reminders.js';
	import type { NotificationStatus } from '#lib/calendar/notifications.js';
	import { supportedTimeZones } from '#lib/calendar/time-zones.js';
	import type { TimeAxisPreferences } from '#lib/calendar/time-axis-preferences.js';
	import type {
		Calendar,
		CalendarViewMode,
		Source
	} from '#lib/calendar/types.js';
	import SourcesSettings from './SourcesSettings.svelte';
	import TaskSyncSettings from './TaskSyncSettings.svelte';
	import TimeZoneSettings from './TimeZoneSettings.svelte';
	import ShortcutSettings from './ShortcutSettings.svelte';
	import type { ShortcutPreferences } from '#lib/calendar/shortcuts.js';

	let {
		preferences,
		preferenceError,
		badgePermission,
		badgePermissionPending,
		badgePermissionError,
		onEnableBadge,
		reminderNotifications,
		reminderNotificationsPending,
		reminderNotificationsError,
		reminderNotificationsNotice,
		reminderCalendarSyncFailed,
		onToggleReminderNotifications,
		onSendTestNotification,
		onReminderCalendarsChange,
		timeAxisPreferences,
		shortcutPreferences,
		displayZone,
		referenceTime,
		calendars = [],
		sources = [],
		initialSection = 'general',
		onChange,
		onTimeAxisChange,
		onShortcutsChange,
		onClose,
		onSourceError,
		onSourcesChanged
	}: {
		preferences: GeneralPreferences;
		preferenceError: string | null;
		badgePermission: typeof Notification.permission | null;
		badgePermissionPending: boolean;
		badgePermissionError: string | null;
		onEnableBadge: () => Promise<void>;
		reminderNotifications: NotificationStatus;
		reminderNotificationsPending: boolean;
		reminderNotificationsError: string | null;
		reminderNotificationsNotice: string | null;
		reminderCalendarSyncFailed: boolean;
		onToggleReminderNotifications: (enable: boolean) => Promise<void>;
		onSendTestNotification: () => Promise<void>;
		onReminderCalendarsChange: (mutedCalendarIds: string[]) => Promise<void>;
		timeAxisPreferences: TimeAxisPreferences;
		shortcutPreferences: ShortcutPreferences;
		displayZone: string;
		referenceTime: number;
		calendars?: Calendar[];
		sources?: Source[];
		initialSection?: 'general' | 'reminders' | 'shortcuts' | 'sources' | 'sync';
		onChange: (value: GeneralPreferences) => boolean;
		onTimeAxisChange: (value: TimeAxisPreferences) => boolean;
		onShortcutsChange: (value: ShortcutPreferences) => boolean;
		onClose: () => void;
		onSourceError: (message: string | null) => void;
		onSourcesChanged: (sourceId?: string) => Promise<void>;
	} = $props();
	let section = $state<
		'general' | 'time-zones' | 'reminders' | 'shortcuts' | 'sources' | 'sync'
	>(untrack(() => initialSection));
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
	const zones = supportedTimeZones();
	const taskCalendars = $derived(
		calendars.filter(
			(calendar) => calendar.supports.tasks && !calendar.readOnly
		)
	);
	const allDayTimes = $derived.by(() => {
		const saved = preferences.allDayReminderTime ?? '08:00';
		const options = Array.from({ length: 96 }, (_, index) => {
			const hour = Math.floor(index / 4);
			const minute = (index % 4) * 15;
			return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
		});
		return options.includes(saved) ? options : [...options, saved].sort();
	});
	const defaultTaskCalendar = $derived(
		resolveDefaultTaskCalendar(calendars, preferences.defaultTaskCalendarId)
	);
	const eventCalendars = $derived(
		calendars.filter(
			(calendar) => calendar.supports.events && !calendar.readOnly
		)
	);
	const defaultEventCalendar = $derived(
		resolveDefaultEventCalendar(calendars, preferences.defaultEventCalendarId)
	);
	const viewLabels: Record<CalendarViewMode, string> = {
		day: 'Day',
		'three-day': '3 days',
		week: 'Week'
	};
	function calendarLabel(calendar: Calendar): string {
		const source = sourceName(calendar.sourceId);
		return `${calendar.name}${source ? ` (${source})` : ''}`;
	}
	function sourceName(sourceId: string): string {
		return sources.find((source) => source.id === sourceId)?.name ?? '';
	}
	function trapDialogTab(event: KeyboardEvent): void {
		if (!dialog.open || event.key !== 'Tab') return;
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
			)
		).filter((element) => element.getClientRects().length > 0);
		const first = focusable[0];
		const last = focusable.at(-1);
		if (!first || !last) return;
		if (!dialog.contains(document.activeElement)) {
			event.preventDefault();
			(event.shiftKey ? last : first).focus();
		} else if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}
	onMount(() => {
		dialog.showModal();
		document.addEventListener('keydown', trapDialogTab, true);
		return () => document.removeEventListener('keydown', trapDialogTab, true);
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
		<button class="icon-button" aria-label="Close settings" onclick={onClose}>
			&times;
		</button>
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
				class:active={section === 'time-zones'}
				aria-current={section === 'time-zones' ? 'page' : undefined}
				onclick={() => (section = 'time-zones')}
			>
				Time zones
			</button>
			<button
				class:active={section === 'reminders'}
				aria-current={section === 'reminders' ? 'page' : undefined}
				onclick={() => (section = 'reminders')}
			>
				Reminders
			</button>
			<button
				class:active={section === 'shortcuts'}
				aria-current={section === 'shortcuts' ? 'page' : undefined}
				onclick={() => (section = 'shortcuts')}
			>
				Shortcuts
			</button>
			<button
				class:active={section === 'sources'}
				aria-current={section === 'sources' ? 'page' : undefined}
				onclick={() => (section = 'sources')}
			>
				Sources
			</button>
			<button
				class:active={section === 'sync'}
				aria-current={section === 'sync' ? 'page' : undefined}
				onclick={() => (section = 'sync')}
			>
				Sync
			</button>
		</nav>
		<section
			aria-label={section === 'general'
				? 'General settings'
				: section === 'time-zones'
					? 'Time zone settings'
					: section === 'reminders'
						? 'Reminder settings'
						: section === 'shortcuts'
							? 'Keyboard shortcut settings'
							: section === 'sources'
								? 'Source settings'
								: 'Task sync settings'}
		>
			{#if preferenceError}<p role="alert">{preferenceError}</p>{/if}
			{#if section === 'general'}
				<h3>General</h3>
				<p>Preferences apply to this browser.</p>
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
							const select = event.currentTarget;
							const theme = themes.find(
								(option) => option.value === select.value
							)?.value;
							if (theme && !onChange({ ...preferences, theme }))
								select.value = preferences.theme;
						}}
					>
						{#each themes as theme (theme.value)}
							<option value={theme.value}>{theme.label}</option>
						{/each}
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
					Time format
					<select
						value={preferences.timeFormat}
						onchange={(event) => {
							const timeFormat = timeFormats.find(
								(format) => format.value === event.currentTarget.value
							)?.value;
							if (timeFormat) onChange({ ...preferences, timeFormat });
						}}
					>
						{#each timeFormats as format (format.value)}
							<option value={format.value}>{format.label}</option>
						{/each}
					</select>
				</label>
				<label>
					Default calendar view
					<select
						value={preferences.defaultView ?? 'week'}
						onchange={(event) => {
							const defaultView = calendarViewModes.find(
								(mode) => mode === event.currentTarget.value
							);
							if (defaultView) onChange({ ...preferences, defaultView });
						}}
					>
						{#each calendarViewModes as mode (mode)}<option value={mode}>
								{viewLabels[mode]}
							</option>{/each}
					</select>
				</label>
				<label>
					Startup screen
					<select
						value={preferences.startScreen ?? 'calendar'}
						onchange={(event) => {
							const startScreen = startScreens.find(
								(screen) => screen.value === event.currentTarget.value
							)?.value;
							if (startScreen) onChange({ ...preferences, startScreen });
						}}
					>
						{#each startScreens as screen (screen.value)}<option
								value={screen.value}
							>
								{screen.label}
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
				{#if eventCalendars.length > 0}
					<label>
						Default event calendar
						<select
							value={defaultEventCalendar?.id}
							onchange={(event) =>
								onChange({
									...preferences,
									defaultEventCalendarId: event.currentTarget.value
								})}
						>
							{#each eventCalendars as calendar (calendar.id)}<option
									value={calendar.id}
								>
									{calendarLabel(calendar)}
								</option>{/each}
						</select>
					</label>
				{/if}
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
				{#if badgePermission !== null}
					<h3>Home Screen badge</h3>
					{#if badgePermission === 'granted'}
						<p>
							Shows the overdue task count. Manage badge visibility in your
							device settings.
						</p>
					{:else if badgePermission === 'denied'}
						<p>
							Allow notifications and badges for ZKoyomi in your device settings
							to show the overdue task count.
						</p>
					{:else}
						<p>
							Your device requires notification permission to show the overdue
							task count on the app icon. Reminder notifications are sent only
							when enabled above.
						</p>
						<button
							type="button"
							disabled={badgePermissionPending}
							onclick={onEnableBadge}
						>
							Enable Home Screen badge
						</button>
					{/if}
					{#if badgePermissionError}<p role="alert">
							{badgePermissionError}
						</p>{/if}
				{/if}
				<h3>Debugging</h3>
				<label class="checkbox-option">
					<input
						type="checkbox"
						checked={preferences.showEntrySource ?? false}
						onchange={(event) =>
							onChange({
								...preferences,
								showEntrySource: event.currentTarget.checked
							})}
					/>
					Show raw entry data
				</label>
				<p>
					Adds a Raw data section to the entry editor with the provider's stored
					iCalendar (CalDAV) or event JSON (Google).
				</p>
			{:else if section === 'reminders'}
				<h3>Reminders</h3>
				<p>Preferences apply to this browser; notifications to this device.</p>
				<label>
					Default event reminder
					<select
						value={String(preferences.defaultEventReminderMinutes ?? '')}
						onchange={(event) =>
							onChange({
								...preferences,
								defaultEventReminderMinutes: event.currentTarget.value
									? Number(event.currentTarget.value)
									: null
							})}
					>
						<option value="">None</option>
						{#each reminderPresets as preset (preset.minutes)}<option
								value={String(preset.minutes)}
							>
								{reminderPresetLabel(preset.minutes, 'event')}
							</option>{/each}
					</select>
				</label>
				<label>
					Default task reminder
					<select
						value={String(preferences.defaultTaskReminderMinutes ?? '')}
						onchange={(event) =>
							onChange({
								...preferences,
								defaultTaskReminderMinutes: event.currentTarget.value
									? Number(event.currentTarget.value)
									: null
							})}
					>
						<option value="">None</option>
						{#each reminderPresets as preset (preset.minutes)}<option
								value={String(preset.minutes)}
							>
								{reminderPresetLabel(preset.minutes, 'task')}
							</option>{/each}
					</select>
				</label>
				<label>
					All-day reminder time
					<select
						value={preferences.allDayReminderTime ?? '08:00'}
						onchange={(event) =>
							onChange({
								...preferences,
								allDayReminderTime: event.currentTarget.value
							})}
					>
						{#each allDayTimes as time (time)}<option value={time}>
								{formatAllDayReminderTime(time, preferences.timeFormat)}
							</option>{/each}
					</select>
				</label>
				<h3>Reminder notifications</h3>
				{#if reminderNotifications === 'enabled'}
					<p>
						This device receives reminder notifications, including when ZKoyomi
						is closed, from the calendars selected below.
					</p>
					<div class="button-row">
						<button
							type="button"
							disabled={reminderNotificationsPending}
							onclick={onSendTestNotification}
						>
							Send test notification
						</button>
						<button
							type="button"
							disabled={reminderNotificationsPending}
							onclick={() => onToggleReminderNotifications(false)}
						>
							Disable reminder notifications
						</button>
					</div>
					{#if reminderNotificationsNotice}<p role="status">
							{reminderNotificationsNotice}
						</p>{/if}
				{:else if reminderNotifications === 'blocked'}
					<p>
						Notifications are blocked for ZKoyomi. Allow them in your browser or
						device settings, then enable reminders here.
					</p>
				{:else if reminderNotifications === 'install-required'}
					<p>
						Add ZKoyomi to your Home Screen and open it from there to receive
						reminder notifications on this device.
					</p>
				{:else if reminderNotifications === 'unsupported'}
					<p>This browser cannot receive push notifications.</p>
				{:else}
					<p>
						Get a notification on this device when a reminder is due, even when
						ZKoyomi is closed.
					</p>
					<button
						type="button"
						disabled={reminderNotificationsPending}
						onclick={() => onToggleReminderNotifications(true)}
					>
						Enable reminder notifications
					</button>
				{/if}
				<details class="notification-calendars">
					<summary>Choose calendars</summary>
					<p>
						Push notifications on this device. All calendars are enabled by
						default.
					</p>
					<div role="group" aria-label="Calendars with push notifications">
						{#each calendars as calendar (calendar.id)}
							<label class="calendar-option">
								<input
									type="checkbox"
									checked={!preferences.mutedCalendarIds?.includes(calendar.id)}
									disabled={reminderNotificationsPending}
									onchange={async (event) => {
										const input = event.currentTarget;
										const muted = preferences.mutedCalendarIds ?? [];
										await onReminderCalendarsChange(
											input.checked
												? muted.filter((id) => id !== calendar.id)
												: [...muted, calendar.id]
										);
										input.checked = !preferences.mutedCalendarIds?.includes(
											calendar.id
										);
									}}
								/>
								{calendarLabel(calendar)}
							</label>
						{:else}
							<p>No enabled calendars. Choose calendars in Sources first.</p>
						{/each}
					</div>
				</details>
				{#if reminderNotificationsError}<p role="alert">
						{reminderNotificationsError}
					</p>{/if}
				{#if reminderCalendarSyncFailed}
					<button
						type="button"
						disabled={reminderNotificationsPending}
						onclick={() =>
							onReminderCalendarsChange(preferences.mutedCalendarIds ?? [])}
					>
						Retry calendar notification settings
					</button>
				{/if}
			{:else if section === 'time-zones'}
				<TimeZoneSettings
					preferences={timeAxisPreferences}
					{displayZone}
					{referenceTime}
					onChange={onTimeAxisChange}
				/>
			{:else if section === 'shortcuts'}
				<ShortcutSettings
					preferences={shortcutPreferences}
					onChange={onShortcutsChange}
				/>
			{:else if section === 'sources'}
				<SourcesSettings onChanged={onSourcesChanged} onError={onSourceError} />
			{:else}
				<TaskSyncSettings {calendars} {sources} />
			{/if}
		</section>
	</div>
</dialog>

<style>
	dialog {
		position: fixed;
		inset: 0;
		margin: auto;
		width: min(880px, calc(100vw - 24px));
		max-width: calc(100vw - 24px);
		height: fit-content;
		max-height: min(720px, calc(100dvh - 24px));
		overflow: auto;
		overscroll-behavior: none;
		padding: 0;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface-raised);
		color: var(--text);
		font-size: 13px;
		box-shadow: 0 12px 40px rgb(0 0 0 / 22%);
	}
	dialog::backdrop {
		background: #0006;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding: 12px;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	section > :global(h3) {
		margin: 0 0 8px;
		font-size: 14px;
	}
	section > :global(p) {
		margin: 0 0 12px;
		line-height: 1.5;
	}
	p {
		color: var(--text-muted);
		font-size: 12px;
	}
	p[role='alert'] {
		color: var(--danger);
	}
	button,
	select {
		font: inherit;
		font-size: 12px;
		color: inherit;
		min-height: 30px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		padding: 6px;
	}
	button {
		cursor: pointer;
	}
	.button-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.icon-button {
		width: 28px;
		height: 28px;
		min-height: 0;
		border-radius: var(--radius-small);
		padding: 0;
		font-size: 20px;
		line-height: 1;
	}
	select:focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}
	.settings-layout {
		display: grid;
		grid-template-columns: 132px minmax(0, 1fr);
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 12px;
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
		padding: 12px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-bottom: 12px;
		font-size: 12px;
		color: var(--text-muted);
	}
	label:last-child {
		margin-bottom: 0;
	}
	select {
		width: 100%;
		min-width: 0;
		color: var(--text);
	}
	.notification-calendars {
		margin-top: 12px;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
	}
	summary {
		cursor: pointer;
	}
	.notification-calendars [role='group'] {
		max-height: 220px;
		overflow-y: auto;
	}
	.calendar-option,
	.checkbox-option {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		color: var(--text);
	}
	.calendar-option input,
	.checkbox-option input {
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
	}
	.checkbox-option {
		margin-bottom: 4px;
	}
	.checkbox-option + p {
		margin-top: 0;
	}
	@media (max-width: 480px) {
		.settings-layout {
			grid-template-columns: minmax(0, 1fr);
		}
		nav {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			border-right: 0;
			border-bottom: 1px solid var(--border);
		}
	}
</style>
