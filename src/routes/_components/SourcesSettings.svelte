<script lang="ts">
	import { onMount } from 'svelte';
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
	let password = $state('');
	let accessToken = $state('');
	let passwordAction = $state<CredentialChange['action']>('keep');
	let tokenAction = $state<CredentialChange['action']>('keep');
	let pendingRemoval = $state<SourceMetadata | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);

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
		if ('notice' in value && typeof value.notice === 'string')
			notice = value.notice;
		return {
			revision: value.revision,
			sources,
			googleEnabled: value.googleEnabled
		};
	}
	async function run(operation: () => Promise<void>): Promise<void> {
		busy = true;
		error = null;
		onError(null);
		try {
			await operation();
		} catch (failure) {
			error =
				failure instanceof Error ? failure.message : 'Source settings failed';
			onError(error);
		} finally {
			busy = false;
		}
	}
	async function reload(): Promise<void> {
		settings = parseSettings(await api('/api/sources'));
	}
	onMount(() => {
		void run(reload);
	});

	function edit(source?: SourceMetadata): void {
		error = null;
		notice = null;
		pendingRemoval = null;
		password = '';
		accessToken = '';
		passwordAction = 'keep';
		tokenAction = 'keep';
		draft = {
			id: source?.id,
			provider: source?.provider ?? 'caldav',
			name: source?.name ?? '',
			url: source?.url ?? '',
			username: source?.username ?? '',
			authMethod: source?.authMethod ?? 'Basic',
			password: { action: 'keep' },
			accessToken: { action: 'keep' }
		};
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
			password: credential(passwordAction, password),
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
		draft = null;
		password = '';
		accessToken = '';
		notice = 'Connection saved.';
		const changedId =
			value.id ??
			settings.sources.find((source) => !previousIds.has(source.id))?.id;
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
	async function remove(): Promise<void> {
		if (!settings || !pendingRemoval) throw new Error('No connection selected');
		const id = pendingRemoval.id;
		settings = parseSettings(
			await api('/api/sources', { revision: settings.revision, removeId: id })
		);
		pendingRemoval = null;
		draft = null;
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
{#each ['caldav', 'google'] as provider (provider)}
	<section
		aria-label={provider === 'caldav'
			? 'CalDAV connections'
			: 'Google Calendar connections'}
	>
		<h4>{provider === 'caldav' ? 'CalDAV' : 'Google Calendar'}</h4>
		{#each settings?.sources.filter((source) => source.provider === provider) ?? [] as source (source.id)}
			<div class="connection">
				<strong>{source.name}</strong>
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
					<button disabled={busy} onclick={() => edit(source)}>
						Edit {source.name}
					</button>
					{#if provider === 'google'}<button
							disabled={busy}
							onclick={() => void run(() => signIn(source.id))}
						>
							Reconnect {source.name}
						</button>{/if}
					<button disabled={busy} onclick={() => (pendingRemoval = source)}>
						Remove {source.name}
					</button>
				</div>
			</div>
		{/each}
		{#if provider === 'caldav'}
			<button disabled={busy || !settings} onclick={() => edit()}>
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
					Deployment OAuth configuration is required for new Google connections.
				</p>{/if}
		{/if}
	</section>
{/each}
{#if pendingRemoval}
	<div
		class="confirmation"
		role="group"
		aria-label="Confirm connection removal"
	>
		<p>
			Remove {pendingRemoval.name} from this app? Remote calendars, events, and tasks
			will not be deleted.
		</p>
		<button disabled={busy} onclick={() => void run(remove)}>
			Confirm removal
		</button>
		<button disabled={busy} onclick={() => (pendingRemoval = null)}>
			Cancel removal
		</button>
	</div>
{/if}
{#if draft}
	<form
		onsubmit={(event) => {
			event.preventDefault();
			void run(save);
		}}
	>
		<h4>{draft.id ? 'Edit connection' : 'Add CalDAV connection'}</h4>
		<label>
			Connection name<input required bind:value={draft.name} disabled={busy} />
		</label>
		{#if draft.provider === 'caldav'}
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
					Password action<select bind:value={passwordAction} disabled={busy}>
						<option value="keep">Keep stored password</option><option
							value="replace"
						>
							Replace password
						</option><option value="clear">Clear password</option>
					</select>
				</label>
				{#if passwordAction === 'replace'}<label>
						Password<input
							type="password"
							required
							bind:value={password}
							disabled={busy}
							autocomplete="new-password"
						/>
					</label>{/if}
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
		{/if}
		<button type="submit" disabled={busy}>Save connection</button>
		<button
			type="button"
			disabled={busy}
			onclick={() => {
				draft = null;
				password = '';
				accessToken = '';
			}}
		>
			Cancel edit
		</button>
	</form>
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
		color: #c34343;
	}
	section {
		border-top: 1px solid var(--border);
		margin-top: 12px;
	}
	.connection {
		margin-bottom: 12px;
	}
	small {
		display: block;
		margin: 4px 0;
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
		flex-wrap: wrap;
		gap: 6px;
	}
	.actions button {
		margin: 0;
	}
	form,
	.confirmation {
		margin-top: 12px;
		border-top: 1px solid var(--border);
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
