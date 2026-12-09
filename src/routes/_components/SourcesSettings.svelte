<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type {
		CredentialChange,
		SourceDraft,
		SourceMetadata,
		SourceSettings
	} from '#lib/calendar/source-settings.js';

	let {
		onChanged,
		onError
	}: {
		onChanged: (sourceId?: string) => Promise<void>;
		onError: (message: string | null) => void;
	} = $props();
	let settings = $state<SourceSettings | null>(null);
	let draft = $state<SourceDraft | null>(null);
	let addDialog: HTMLDialogElement | undefined = $state();
	let addNameInput: HTMLInputElement | undefined = $state();
	let rename = $state<{ id: string; name: string } | null>(null);
	let renameInput: HTMLInputElement | undefined = $state();
	let password = $state('');
	let accessToken = $state('');
	let tokenAction = $state<CredentialChange['action']>('keep');
	let pendingRemoval = $state<SourceMetadata | null>(null);
	let removalDialog: HTMLDialogElement | undefined = $state();
	let removalCancel: HTMLButtonElement | undefined = $state();
	let busy = $state(false);
	let pendingRename: Promise<boolean> | null = null;
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let selectedProvider = $state<'caldav' | 'google' | null>(null);
	let selectionSource = $state<string | null>(null);
	let selection = $state<
		{ id: string; name: string; color: string; enabled: boolean }[]
	>([]);

	async function api(url: string, body?: unknown): Promise<unknown> {
		const response = await fetch(
			url,
			body === undefined
				? undefined
				: {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					}
		);
		const result: unknown = await response.json();
		if (!response.ok)
			throw new Error(
				typeof result === 'object' &&
					result !== null &&
					'error' in result &&
					typeof result.error === 'string'
					? result.error
					: `Settings request failed (HTTP ${response.status})`
			);
		return result;
	}
	function parseSettings(value: unknown): SourceSettings {
		if (
			!value ||
			typeof value !== 'object' ||
			!('revision' in value) ||
			typeof value.revision !== 'string' ||
			!('sources' in value) ||
			!Array.isArray(value.sources) ||
			!('googleEnabled' in value) ||
			typeof value.googleEnabled !== 'boolean'
		) {
			throw new Error('Source settings API returned an invalid response');
		}
		const sources: SourceMetadata[] = value.sources.map((entry: unknown) => {
			if (
				!entry ||
				typeof entry !== 'object' ||
				!('id' in entry) ||
				typeof entry.id !== 'string' ||
				!('name' in entry) ||
				typeof entry.name !== 'string' ||
				!('provider' in entry) ||
				(entry.provider !== 'google' && entry.provider !== 'caldav') ||
				!('hasPassword' in entry) ||
				typeof entry.hasPassword !== 'boolean' ||
				!('hasAccessToken' in entry) ||
				typeof entry.hasAccessToken !== 'boolean' ||
				!('hasRefreshToken' in entry) ||
				typeof entry.hasRefreshToken !== 'boolean'
			)
				throw new Error('Connection metadata is invalid');
			return {
				id: entry.id,
				name: entry.name,
				provider: entry.provider,
				url:
					'url' in entry && typeof entry.url === 'string'
						? entry.url
						: undefined,
				username:
					'username' in entry && typeof entry.username === 'string'
						? entry.username
						: undefined,
				authMethod:
					'authMethod' in entry &&
					(entry.authMethod === 'Basic' ||
						entry.authMethod === 'Digest' ||
						entry.authMethod === 'Bearer')
						? entry.authMethod
						: undefined,
				hasPassword: entry.hasPassword,
				hasAccessToken: entry.hasAccessToken,
				hasRefreshToken: entry.hasRefreshToken
			};
		});
		if ('notice' in value && typeof value.notice === 'string') {
			notice = value.notice;
			selectedProvider = 'google';
		}
		return {
			revision: value.revision,
			sources,
			googleEnabled: value.googleEnabled
		};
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
		settings = parseSettings(await api('/api/sources'));
	}
	onMount(() => {
		void run(reload);
	});

	async function edit(): Promise<void> {
		error = null;
		notice = null;
		pendingRemoval = null;
		rename = null;
		password = '';
		accessToken = '';
		tokenAction = 'keep';
		draft = {
			provider: 'caldav',
			name: '',
			url: '',
			username: '',
			authMethod: 'Basic',
			password: { action: 'keep' },
			accessToken: { action: 'keep' }
		};
		await tick();
		addDialog?.showModal();
		addNameInput?.focus();
	}
	function cancelAdd(): void {
		addDialog?.close();
		draft = null;
		password = '';
		accessToken = '';
	}
	function startRename(source: SourceMetadata): void {
		error = null;
		notice = null;
		draft = null;
		pendingRemoval = null;
		rename = { id: source.id, name: source.name };
		void tick().then(() => {
			renameInput?.focus();
			renameInput?.select();
		});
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
				draft.authMethod !== 'Bearer' && password
					? { action: 'replace', value: password }
					: { action: 'keep' },
			accessToken: credential(tokenAction, accessToken)
		};
	}
	async function save(): Promise<void> {
		if (!settings) throw new Error('Reload Sources before saving');
		const value = currentDraft();
		const previousIds = new Set(settings.sources.map((source) => source.id));
		settings = parseSettings(
			await api('/api/sources', { revision: settings.revision, draft: value })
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
		settings = parseSettings(
			await api('/api/sources', {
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
	async function confirmRemoval(source: SourceMetadata): Promise<void> {
		rename = null;
		error = null;
		pendingRemoval = source;
		await tick();
		removalDialog?.showModal();
		removalCancel?.focus();
	}
	function cancelRemoval(): void {
		removalDialog?.close();
		pendingRemoval = null;
	}
	async function remove(): Promise<void> {
		if (!settings || !pendingRemoval) throw new Error('No connection selected');
		const id = pendingRemoval.id;
		settings = parseSettings(
			await api('/api/sources', { revision: settings.revision, removeId: id })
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
		const result = await api(
			`/api/sources/calendars?sourceId=${encodeURIComponent(source.id)}`
		);
		if (
			!result ||
			typeof result !== 'object' ||
			!('revision' in result) ||
			typeof result.revision !== 'string' ||
			!('calendars' in result) ||
			!Array.isArray(result.calendars) ||
			!result.calendars.every(
				(calendar: unknown) =>
					calendar !== null &&
					typeof calendar === 'object' &&
					'id' in calendar &&
					typeof calendar.id === 'string' &&
					'name' in calendar &&
					typeof calendar.name === 'string' &&
					'color' in calendar &&
					typeof calendar.color === 'string' &&
					'enabled' in calendar &&
					typeof calendar.enabled === 'boolean'
			)
		)
			throw new Error('Calendar discovery returned an invalid response');
		selection = result.calendars;
		if (!settings) throw new Error('Reload Sources before choosing calendars');
		settings = { ...settings, revision: result.revision };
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
		calendar: { id: string; name: string; color: string; enabled: boolean },
		previousEnabled: boolean
	): Promise<void> {
		if (!settings || !selectionSource)
			throw new Error('No connection selected');
		const sourceId = selectionSource;
		try {
			settings = parseSettings(
				await api('/api/sources', {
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
		const result = await api('/api/sources/google/start', {
			revision: settings.revision,
			sourceId
		});
		if (
			!result ||
			typeof result !== 'object' ||
			!('url' in result) ||
			typeof result.url !== 'string'
		)
			throw new Error('Google authorization API returned an invalid response');
		const url = new URL(result.url);
		if (url.origin !== 'https://accounts.google.com')
			throw new Error('Google authorization destination is invalid');
		window.location.assign(url.toString());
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
				<div class="connection">
					<div class="connection-title">
						{#if rename?.id === source.id}
							<input
								class="inline-rename"
								aria-label={`Connection name for ${source.name}`}
								required
								bind:this={renameInput}
								bind:value={rename.name}
								disabled={busy}
								onblur={() => finishRename(source)}
								onkeydown={(event) => {
									if (event.key === 'Escape') {
										event.preventDefault();
										event.stopPropagation();
										rename = null;
									} else if (event.key === 'Enter') {
										event.preventDefault();
										event.currentTarget.blur();
									}
								}}
							/>
						{:else}
							<strong>{source.name}</strong>
							<button
								class="rename"
								aria-label={`Rename ${source.name}`}
								title={`Rename ${source.name}`}
								disabled={busy}
								onclick={() => startRename(source)}
							>
								<svg
									aria-hidden="true"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<path
										d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"
									/>
								</svg>
							</button>
						{/if}
					</div>
					<button
						class="remove"
						aria-label={`Remove ${source.name}`}
						title={`Remove ${source.name}`}
						disabled={busy}
						onclick={() => void confirmRemoval(source)}
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6"
							/>
						</svg>
					</button>
					{#if source.provider === 'caldav'}<small>
							{source.url}
						</small><small>
							{source.hasPassword ? 'Password stored' : 'No stored password'}; {source.hasAccessToken
								? 'Bearer token stored'
								: 'No stored bearer token'}
						</small>{:else}<small>
							{source.hasRefreshToken
								? 'Offline credentials stored'
								: 'Reconnect for offline access'}
						</small>{/if}
					<div class="actions">
						<div class="calendar-picker">
							<button
								class="calendar-trigger"
								disabled={busy}
								aria-expanded={selectionSource === source.id}
								onclick={() => void run(() => openCalendarSelection(source))}
								onkeydown={calendarKeydown}
							>
								Choose calendars
								<svg
									aria-hidden="true"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<path d="m6 9 6 6 6-6" />
								</svg>
							</button>
							{#if selectionSource === source.id}
								<div
									class="calendar-options"
									role="group"
									aria-label={`Calendars for ${source.name}`}
								>
									<div class="calendar-list">
										{#each selection as calendar (calendar.id)}
											<label class="calendar-option">
												<input
													type="checkbox"
													checked={calendar.enabled}
													disabled={busy}
													onkeydown={calendarKeydown}
													onchange={(event) => {
														const input = event.currentTarget;
														const previousEnabled = calendar.enabled;
														const restoreFocus =
															document.activeElement === input;
														calendar.enabled = input.checked;
														let started = false;
														void run(() => {
															started = true;
															return saveCalendarSelection(
																calendar,
																previousEnabled
															);
														}).then(async () => {
															if (!started) calendar.enabled = previousEnabled;
															await tick();
															if (
																restoreFocus &&
																input.isConnected &&
																document.activeElement === document.body
															)
																input.focus();
														});
													}}
												/>
												<span
													class="calendar-dot"
													style:--calendar-color={calendar.color}
													aria-hidden="true"
												></span>
												<span class="calendar-name">{calendar.name}</span>
												{#if calendar.enabled}
													<svg
														class="calendar-check"
														aria-hidden="true"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="2"
													>
														<path d="m4 12 5 5L20 6" />
													</svg>
												{/if}
											</label>
										{:else}
											<p>No calendars found for this connection.</p>
										{/each}
									</div>
								</div>
							{/if}
						</div>
						{#if provider === 'google'}<button
								disabled={busy}
								onclick={() => void run(() => signIn(source.id))}
							>
								Reconnect {source.name}
							</button>{/if}
					</div>
				</div>
			{/each}
			{#if provider === 'caldav'}
				<button disabled={busy || !settings} onclick={() => void edit()}>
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
	<dialog
		class="confirmation"
		bind:this={removalDialog}
		aria-labelledby="removal-title"
		aria-describedby="removal-description"
		oncancel={(event) => {
			event.preventDefault();
			if (!busy) cancelRemoval();
		}}
	>
		<h2 id="removal-title">Remove connection?</h2>
		<p id="removal-description">
			Remove {pendingRemoval.name} from this app? Remote calendars, events, and tasks
			will not be deleted.
		</p>
		{#if error}<p role="alert">{error}</p>{/if}
		<div class="confirmation-actions">
			<button disabled={busy} onclick={() => void run(remove)}>
				Confirm removal
			</button>
			<button bind:this={removalCancel} disabled={busy} onclick={cancelRemoval}>
				Cancel removal
			</button>
		</div>
	</dialog>
{/if}
{#if draft}
	<dialog
		class="source-dialog"
		bind:this={addDialog}
		aria-labelledby="add-source-title"
		oncancel={(event) => {
			event.preventDefault();
			if (!busy) cancelAdd();
		}}
	>
		<form
			onsubmit={(event) => {
				event.preventDefault();
				void run(save);
			}}
		>
			<h2 id="add-source-title">Add CalDAV connection</h2>
			{#if error}<p role="alert">{error}</p>{/if}
			{#if notice}<p role="status">{notice}</p>{/if}
			<label>
				Connection name<input
					required
					bind:this={addNameInput}
					bind:value={draft.name}
					disabled={busy}
				/>
			</label>
			<label>
				CalDAV URL<input
					type="url"
					required
					bind:value={draft.url}
					disabled={busy}
				/>
			</label>
			<label>
				Authentication<select bind:value={draft.authMethod} disabled={busy}>
					<option>Basic</option><option>Digest</option><option>Bearer</option>
				</select>
			</label>
			<label>
				Username<input
					bind:value={draft.username}
					disabled={busy}
					autocomplete="off"
				/>
			</label>
			{#if draft.authMethod !== 'Bearer'}
				<label>
					Password<input
						type="password"
						bind:value={password}
						disabled={busy}
						autocomplete="new-password"
					/>
				</label>
			{:else}
				<label>
					Bearer token action<select bind:value={tokenAction} disabled={busy}>
						<option value="keep">Keep stored token</option><option
							value="replace"
						>
							Replace token
						</option><option value="clear">Clear token</option>
					</select>
				</label>
				{#if tokenAction === 'replace'}<label>
						Bearer token<input
							type="password"
							required
							bind:value={accessToken}
							disabled={busy}
							autocomplete="off"
						/>
					</label>{/if}
			{/if}
			<button
				type="button"
				disabled={busy}
				onclick={() =>
					void run(async () => {
						await api('/api/sources/test', {
							revision: settings?.revision,
							draft: currentDraft()
						});
						notice = 'CalDAV connection test succeeded. No changes were saved.';
					})}
			>
				Test connection
			</button>
			<button type="submit" disabled={busy}>Save connection</button>
			<button type="button" disabled={busy} onclick={cancelAdd}>
				Cancel
			</button>
		</form>
	</dialog>
{/if}

<style>
	h3 {
		margin-top: 0;
	}
	h4 {
		margin: 12px 0 8px;
		font-size: 13px;
	}
	p,
	small {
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
	.connection {
		position: relative;
		margin-top: 12px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
	}
	.connection-title {
		display: flex;
		align-items: center;
		gap: 4px;
		padding-right: 32px;
	}
	.connection-title strong {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.inline-rename {
		width: 180px;
		max-width: 100%;
	}
	.rename,
	.remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 5px;
		margin: 0;
		border: 0;
		background: transparent;
	}
	.remove {
		position: absolute;
		top: 8px;
		right: 8px;
	}
	.rename {
		flex-shrink: 0;
	}
	.rename svg,
	.remove svg,
	.calendar-trigger svg,
	.calendar-check {
		width: 14px;
		height: 14px;
		flex-shrink: 0;
	}
	.calendar-picker {
		width: 100%;
		min-width: 0;
	}
	.calendar-trigger {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		text-align: left;
	}
	.calendar-options {
		margin-top: 6px;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
	}
	.calendar-list {
		max-height: 240px;
		overflow-y: auto;
		overscroll-behavior: none;
	}
	.calendar-option {
		position: relative;
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 8px;
		border-radius: var(--radius-small);
		color: var(--text);
		cursor: pointer;
	}
	.calendar-option:hover,
	.calendar-option:focus-within {
		background: var(--surface-raised);
	}
	.calendar-option:focus-within {
		outline: 2px solid var(--accent);
	}
	.calendar-option input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.calendar-dot {
		width: 10px;
		height: 10px;
		flex-shrink: 0;
		border-radius: 50%;
		background: var(--calendar-color);
	}
	.calendar-name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.calendar-check {
		color: var(--accent);
	}
	small {
		display: block;
		margin: 4px 0;
		overflow-wrap: anywhere;
	}
	button,
	input,
	select {
		color: inherit;
		font: inherit;
		background: transparent;
		border: 0;
		border-radius: 4px;
		min-height: 30px;
		padding: 6px;
		font-size: 12px;
	}
	button {
		cursor: pointer;
		margin: 3px 3px 3px 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		padding: 6px 12px;
	}
	input:focus,
	select:focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}
	button:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: 6px;
	}
	.actions button {
		margin: 0;
	}
	.confirmation,
	.source-dialog {
		position: fixed;
		inset: 0;
		margin: auto;
		width: min(360px, calc(100vw - 32px));
		box-sizing: border-box;
		height: fit-content;
		max-height: calc(100dvh - 32px);
		overflow: auto;
		overscroll-behavior: none;
		padding: 20px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		font-size: 14px;
	}
	.confirmation[open] {
		display: grid;
		gap: 16px;
	}
	.confirmation::backdrop,
	.source-dialog::backdrop {
		background: rgb(0 0 0 / 35%);
	}
	.confirmation h2,
	.confirmation p,
	.source-dialog h2 {
		margin: 0;
	}
	.confirmation h2,
	.source-dialog h2 {
		font-size: 1rem;
	}
	.confirmation p {
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.confirmation-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.confirmation-actions button {
		margin: 0;
	}
	.source-dialog {
		width: min(400px, calc(100vw - 32px));
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 12px 0;
		font-size: 12px;
		color: var(--text-muted);
	}
	input,
	select {
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		color: var(--text);
	}
</style>
