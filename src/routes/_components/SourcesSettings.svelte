<script lang="ts">
	import { onMount } from 'svelte';
	import type {
		CredentialChange,
		SourceDraft,
		SourceMetadata,
		SourceSettings
	} from '#lib/calendar/source-settings.js';
	import {
		parseAuthorizationUrl,
		parseCalendarSelection,
		parseSourceSettings,
		sourcesRequest,
		type SelectionCalendar
	} from '#lib/calendar/sources-api.js';
	import AddConnectionDialog, {
		type DraftCredentials
	} from './sources/AddConnectionDialog.svelte';
	import ConnectionCard from './sources/ConnectionCard.svelte';
	import RemovalDialog from './sources/RemovalDialog.svelte';

	let {
		onChanged,
		onError
	}: {
		onChanged: (sourceId?: string) => Promise<void>;
		onError: (message: string | null) => void;
	} = $props();
	let settings = $state<SourceSettings | null>(null);
	let draft = $state<SourceDraft | null>(null);
	let addDialog = $state<HTMLDialogElement>();
	let removalDialog = $state<HTMLDialogElement>();
	let rename = $state<{ id: string; name: string } | null>(null);
	let credentials = $state<DraftCredentials>({
		password: '',
		accessToken: '',
		tokenAction: 'keep'
	});
	let pendingRemoval = $state<SourceMetadata | null>(null);
	let busy = $state(false);
	let pendingRename: Promise<boolean> | null = null;
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let selectedProvider = $state<'caldav' | 'google' | null>(null);
	let selectionSource = $state<string | null>(null);
	let selection = $state<SelectionCalendar[]>([]);

	/** Applies a settings response; a sign-in notice also switches to the Google tab. */
	function receive(value: unknown): SourceSettings {
		const parsed = parseSourceSettings(value);
		if (parsed.notice) {
			notice = parsed.notice;
			selectedProvider = 'google';
		}
		return parsed.settings;
	}
	async function run(
		operation: () => Promise<void>,
		deferBusy = false
	): Promise<boolean> {
		if (pendingRename && !(await pendingRename)) return false;
		// Let the click that caused a blur reach its target before disabling controls.
		const timer = deferBusy ? setTimeout(() => (busy = true), 0) : undefined;
		if (!deferBusy) busy = true;
		error = null;
		notice = null;
		onError(null);
		try {
			await operation();
			return true;
		} catch (failure) {
			error =
				failure instanceof Error ? failure.message : 'Source settings failed';
			onError(error);
			return false;
		} finally {
			clearTimeout(timer);
			busy = false;
		}
	}
	async function reload(): Promise<void> {
		settings = receive(await sourcesRequest('/api/sources'));
	}
	onMount(() => {
		void run(reload);
	});

	function edit(): void {
		error = null;
		notice = null;
		pendingRemoval = null;
		rename = null;
		credentials = { password: '', accessToken: '', tokenAction: 'keep' };
		draft = {
			provider: 'caldav',
			name: '',
			url: '',
			username: '',
			authMethod: 'Basic',
			password: { action: 'keep' },
			accessToken: { action: 'keep' }
		};
	}
	function cancelAdd(): void {
		addDialog?.close();
		draft = null;
		credentials = { ...credentials, password: '', accessToken: '' };
	}
	function startRename(source: SourceMetadata): void {
		error = null;
		notice = null;
		draft = null;
		pendingRemoval = null;
		rename = { id: source.id, name: source.name };
	}
	function credential(
		action: CredentialChange['action'],
		value: string
	): CredentialChange {
		return action === 'replace' ? { action, value } : { action };
	}
	function currentDraft(): SourceDraft {
		if (!draft) throw new Error('No connection is being edited');
		return {
			...draft,
			password:
				draft.authMethod !== 'Bearer' && credentials.password
					? { action: 'replace', value: credentials.password }
					: { action: 'keep' },
			accessToken: credential(credentials.tokenAction, credentials.accessToken)
		};
	}
	async function save(): Promise<void> {
		if (!settings) throw new Error('Reload Sources before saving');
		const value = currentDraft();
		const previousIds = new Set(settings.sources.map((source) => source.id));
		settings = receive(
			await sourcesRequest('/api/sources', {
				revision: settings.revision,
				draft: value
			})
		);
		cancelAdd();
		notice = 'Connection saved.';
		const changedId = settings.sources.find(
			(source) => !previousIds.has(source.id)
		)?.id;
		if (!changedId)
			throw new Error(
				'Connection saved, but its identity could not be reconciled. Reload Sources.'
			);
		try {
			await onChanged(changedId);
		} catch (failure) {
			throw new Error(
				`Connection saved, but calendar refresh failed: ${failure instanceof Error ? failure.message : 'reload the calendar'}`,
				{ cause: failure }
			);
		}
	}
	async function saveRename(
		editing: { id: string; name: string },
		value: { id: string; name: string }
	): Promise<void> {
		if (!settings) throw new Error('No connection selected');
		settings = receive(
			await sourcesRequest('/api/sources', {
				revision: settings.revision,
				rename: value
			})
		);
		if (rename === editing) rename = null;
		notice = 'Connection saved.';
		try {
			await onChanged(value.id);
		} catch (failure) {
			throw new Error(
				`Connection saved, but calendar refresh failed: ${failure instanceof Error ? failure.message : 'reload the calendar'}`,
				{ cause: failure }
			);
		}
	}
	function finishRename(source: SourceMetadata): void {
		if (busy || !rename) return;
		if (rename.name === source.name) {
			rename = null;
			return;
		}
		const editing = rename;
		const value = { ...rename };
		const pending = run(() => saveRename(editing, value), true);
		pendingRename = pending;
		void pending.then(() => {
			if (pendingRename === pending) pendingRename = null;
		});
	}
	function confirmRemoval(source: SourceMetadata): void {
		rename = null;
		error = null;
		pendingRemoval = source;
	}
	function cancelRemoval(): void {
		removalDialog?.close();
		pendingRemoval = null;
	}
	async function remove(): Promise<void> {
		if (!settings || !pendingRemoval) throw new Error('No connection selected');
		const id = pendingRemoval.id;
		settings = receive(
			await sourcesRequest('/api/sources', {
				revision: settings.revision,
				removeId: id
			})
		);
		cancelRemoval();
		draft = null;
		rename = null;
		notice = 'Connection removed. Remote calendars and items were not deleted.';
		try {
			await onChanged(id);
		} catch (failure) {
			throw new Error(
				`Connection removed, but calendar refresh failed: ${failure instanceof Error ? failure.message : 'reload the calendar'}`,
				{ cause: failure }
			);
		}
	}
	async function openCalendarSelection(source: SourceMetadata): Promise<void> {
		if (selectionSource === source.id) {
			selectionSource = null;
			return;
		}
		selectionSource = null;
		const result = await sourcesRequest(
			`/api/sources/calendars?sourceId=${encodeURIComponent(source.id)}`
		);
		const discovered = parseCalendarSelection(result);
		selection = discovered.calendars;
		if (!settings) throw new Error('Reload Sources before choosing calendars');
		settings = { ...settings, revision: discovered.revision };
		selectionSource = source.id;
	}
	function calendarKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || !selectionSource || busy) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.currentTarget instanceof HTMLElement)
			event.currentTarget
				.closest('.calendar-picker')
				?.querySelector<HTMLButtonElement>('.calendar-trigger')
				?.focus();
		selectionSource = null;
	}
	async function saveCalendarSelection(
		calendar: SelectionCalendar,
		previousEnabled: boolean
	): Promise<void> {
		if (!settings || !selectionSource)
			throw new Error('No connection selected');
		const sourceId = selectionSource;
		try {
			settings = receive(
				await sourcesRequest('/api/sources', {
					revision: settings.revision,
					calendarSelection: {
						sourceId,
						calendars: selection.map(({ id, enabled }) => ({ id, enabled }))
					}
				})
			);
		} catch (failure) {
			calendar.enabled = previousEnabled;
			throw failure;
		}
		notice = 'Calendar selection saved.';
		try {
			await onChanged(sourceId);
		} catch (failure) {
			throw new Error(
				`Calendar selection saved, but calendar refresh failed: ${failure instanceof Error ? failure.message : 'reload the calendar'}`,
				{ cause: failure }
			);
		}
	}
	async function signIn(sourceId?: string): Promise<void> {
		if (!settings) throw new Error('Reload Sources before signing in');
		const result = await sourcesRequest('/api/sources/google/start', {
			revision: settings.revision,
			sourceId
		});
		window.location.assign(parseAuthorizationUrl(result).toString());
	}
</script>

<h3>Sources</h3>
<p>Connections are shared by everyone using this app.</p>
{#if error}<p role="alert">{error}</p>{/if}
{#if notice}<p role="status">{notice}</p>{/if}
<button disabled={busy} onclick={() => void run(reload)}>Reload Sources</button>
{#if !settings}<p role="status">Loading connections...</p>{/if}
<div class="providers" aria-label="Calendar providers">
	{#each ['caldav', 'google'] as provider (provider)}
		<button
			disabled={busy}
			aria-pressed={selectedProvider === provider}
			onclick={() => {
				selectedProvider = provider === 'caldav' ? 'caldav' : 'google';
				draft = null;
				rename = null;
				pendingRemoval = null;
				selectionSource = null;
				error = null;
			}}
		>
			{provider === 'caldav' ? 'CalDAV' : 'Google Calendar'}
		</button>
	{/each}
</div>
{#each ['caldav', 'google'] as provider (provider)}
	{#if selectedProvider === provider}
		<section
			aria-label={provider === 'caldav'
				? 'CalDAV connections'
				: 'Google Calendar connections'}
		>
			<h4>{provider === 'caldav' ? 'CalDAV' : 'Google Calendar'}</h4>
			{#each settings?.sources.filter((source) => source.provider === provider) ?? [] as source (source.id)}
				<ConnectionCard
					{source}
					{busy}
					bind:rename
					selectionOpen={selectionSource === source.id}
					{selection}
					onStartRename={startRename}
					onFinishRename={finishRename}
					onRemove={confirmRemoval}
					onToggleCalendars={(source) =>
						run(() => openCalendarSelection(source))}
					onCalendarKeydown={calendarKeydown}
					onSaveCalendarSelection={(calendar, previousEnabled, onStart) =>
						run(() => {
							onStart();
							return saveCalendarSelection(calendar, previousEnabled);
						})}
					onReconnect={(source) => run(() => signIn(source.id))}
				/>
			{/each}
			{#if provider === 'caldav'}
				<button disabled={busy || !settings} onclick={edit}>
					Add CalDAV connection
				</button>
			{:else}
				<button
					disabled={busy || !settings}
					onclick={() => void run(() => signIn())}
				>
					Sign in with Google
				</button>
				{#if settings && !settings.googleEnabled}<p>
						Deployment OAuth configuration is required for new Google
						connections.
					</p>{/if}
			{/if}
		</section>
	{/if}
{/each}
{#if pendingRemoval}
	<RemovalDialog
		bind:dialog={removalDialog}
		source={pendingRemoval}
		{busy}
		{error}
		onConfirm={() => run(remove)}
		onCancel={cancelRemoval}
	/>
{/if}
{#if draft}
	<AddConnectionDialog
		bind:dialog={addDialog}
		bind:draft
		bind:credentials
		{busy}
		{error}
		{notice}
		onSave={() => run(save)}
		onTest={() =>
			run(async () => {
				await sourcesRequest('/api/sources/test', {
					revision: settings?.revision,
					draft: currentDraft()
				});
				notice = 'CalDAV connection test succeeded. No changes were saved.';
			})}
		onCancel={cancelAdd}
	/>
{/if}

<style>
	h3 {
		margin-top: 0;
	}
	h4 {
		margin: 12px 0 8px;
		font-size: 13px;
	}
	p {
		font-size: 12px;
		color: var(--text-muted);
	}
	p[role='alert'] {
		color: var(--danger);
	}
	section {
		border-top: 1px solid var(--border);
		margin-top: 12px;
	}
	section > h4 {
		margin-bottom: 0;
	}
	section > button {
		margin-top: 12px;
	}
	button {
		color: inherit;
		font: inherit;
		min-height: 30px;
		margin: 3px 3px 3px 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 6px 12px;
		background: var(--surface);
		font-size: 12px;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.6;
		cursor: default;
	}
</style>
