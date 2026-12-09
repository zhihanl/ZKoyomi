<script lang="ts">
	import { onMount } from 'svelte';
	import type { Calendar, Source } from '#lib/calendar/types.js';

	type SyncIssueDetail = {
		taskId: string;
		title: string | null;
		reason: string;
		url?: string;
		status?: string;
		start?: string;
		due?: string;
		duration?: string;
		occurrence?: string;
	};
	/** Locating values shown under an unsynced task, in display order. */
	const detailFields = [
		['status', 'Status'],
		['start', 'Start'],
		['due', 'Due'],
		['duration', 'Duration'],
		['occurrence', 'Occurrence'],
		['url', 'Resource']
	] as const;
	type SyncIssue = {
		id: string;
		type: 'undated' | 'unsupported';
		taskIds: string[];
		details?: SyncIssueDetail[];
	};
	type SyncConnection = {
		id: string;
		taskCalendarId: string;
		googleCalendarId: string;
		lastSuccessfulSync: string | null;
		lastError: string | null;
		issues: SyncIssue[];
	};
	let connections = $state<SyncConnection[]>([]);
	let revision = $state('');
	/** Saved full-reconciliation interval and the value being edited. */
	let reconcileMinutes = $state(15);
	let reconcileDraft = $state('15');
	let error = $state<string | null>(null);
	let busy = $state(false);
	let selectedTaskCalendar = $state('');
	let selectedGoogleCalendar = $state('');

	let { calendars, sources }: { calendars: Calendar[]; sources: Source[] } =
		$props();
	const taskCalendars = $derived(
		calendars.filter(
			(calendar) =>
				calendar.supports.tasks &&
				!connections.some(
					(connection) => connection.taskCalendarId === calendar.id
				)
		)
	);
	const googleCalendars = $derived(
		calendars.filter(
			(calendar) =>
				calendar.supports.events &&
				!calendar.readOnly &&
				sources.find((source) => source.id === calendar.sourceId)?.provider ===
					'google' &&
				!connections.some(
					(connection) => connection.googleCalendarId === calendar.id
				)
		)
	);

	function calendarName(id: string): string {
		const calendar = calendars.find((entry) => entry.id === id);
		if (!calendar) return 'Unavailable calendar';
		const source = sources.find((entry) => entry.id === calendar.sourceId);
		return `${calendar.name}${source ? ` (${source.name})` : ''}`;
	}

	async function readResponse(
		response: Response
	): Promise<Record<string, unknown>> {
		const result: unknown = await response.json();
		if (!result || typeof result !== 'object' || Array.isArray(result))
			throw new Error('Task sync returned an invalid response');
		if (!response.ok) {
			const message =
				'error' in result && typeof result.error === 'string'
					? result.error
					: 'Task sync request failed';
			throw new Error(message);
		}
		return result as Record<string, unknown>;
	}

	async function refresh(): Promise<void> {
		const result = await readResponse(
			await fetch('/api/task-sync', { cache: 'no-store' })
		);
		if (
			typeof result.revision !== 'string' ||
			!Array.isArray(result.connections)
		)
			throw new Error('Task sync returned an invalid configuration');
		revision = result.revision;
		connections = result.connections as SyncConnection[];
		applyReconcileMinutes(result.reconcileMinutes);
	}

	/** Accepts the saved interval while leaving an in-progress edit alone. */
	function applyReconcileMinutes(value: unknown): void {
		if (typeof value !== 'number') return;
		const editing = reconcileDraft !== String(reconcileMinutes);
		reconcileMinutes = value;
		if (!editing) reconcileDraft = String(value);
	}

	onMount(() => {
		void refresh().catch((cause: unknown) => {
			error =
				cause instanceof Error ? cause.message : 'Unable to load task sync';
		});
		const timer = setInterval(() => {
			if (busy) return;
			void refresh().catch((cause: unknown) => {
				error =
					cause instanceof Error
						? cause.message
						: 'Unable to refresh task sync';
			});
		}, 15_000);
		return () => clearInterval(timer);
	});

	async function mutate(body: Record<string, unknown>): Promise<void> {
		busy = true;
		error = null;
		try {
			const result = await readResponse(
				await fetch('/api/task-sync', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ ...body, revision })
				})
			);
			if (
				typeof result.revision !== 'string' ||
				!Array.isArray(result.connections)
			)
				throw new Error('Task sync returned an invalid configuration');
			revision = result.revision;
			connections = result.connections as SyncConnection[];
			applyReconcileMinutes(result.reconcileMinutes);
		} catch (cause) {
			error =
				cause instanceof Error ? cause.message : 'Task sync request failed';
			try {
				await refresh();
			} catch (refreshError) {
				error = `${error}. Unable to reload current sync state.`;
				console.error(
					'[Task sync settings] Could not refresh sync configuration',
					refreshError
				);
			}
		} finally {
			busy = false;
		}
	}

	async function createConnection(): Promise<void> {
		if (!selectedTaskCalendar || !selectedGoogleCalendar) return;
		if (
			!window.confirm(
				'Tasks in this calendar will be mirrored to Google as events with state emoji prefixes and the task reminders. Edits made to mirrored events in Google, including reminders, are overwritten. Existing Google events are not changed. Continue?'
			)
		)
			return;
		await mutate({
			action: 'create',
			taskCalendarId: selectedTaskCalendar,
			googleCalendarId: selectedGoogleCalendar
		});
		selectedTaskCalendar = '';
		selectedGoogleCalendar = '';
	}

	async function removeConnection(connection: SyncConnection): Promise<void> {
		if (
			!window.confirm(
				'Remove this sync? Mirroring stops; tasks and mirrored Google events are kept.'
			)
		)
			return;
		await mutate({
			action: 'remove',
			connectionId: connection.id,
			confirmed: true
		});
	}

	function lastSync(value: string | null): string {
		if (!value) return 'Never';
		const date = new Date(value);
		return Number.isNaN(date.valueOf()) ? 'Unknown' : date.toLocaleString();
	}

	function issueLabel(issue: SyncIssue): string {
		const count = issue.taskIds.length;
		return `${issue.type === 'undated' ? 'Task has no schedule' : 'Unsupported item or schedule'} (${count})`;
	}

	function issueDetails(issue: SyncIssue): SyncIssueDetail[] {
		return (
			issue.details ??
			issue.taskIds.map((taskId) => ({
				taskId,
				title: null,
				reason:
					issue.type === 'undated'
						? 'Task has neither a start nor a due date'
						: 'Task or schedule could not be mirrored'
			}))
		);
	}
</script>

<section class="sync-settings" aria-label="Task calendar sync">
	<h3>Task calendar sync</h3>
	<p>
		Mirror CalDAV task calendars to Google Calendar. Each calendar can be used
		once.
	</p>
	<p class="warning">
		Mirroring is one-way: changes made to mirrored events in Google, including
		reminders, are overwritten and never update tasks. Existing Google events
		are not changed. Different URLs that alias the same CalDAV calendar cannot
		be detected.
	</p>
	{#if error}<p role="alert">{error}</p>{/if}

	{#if connections.length}
		<div class="cards">
			{#each connections as connection (connection.id)}
				<article class="card" aria-label="Task sync connection">
					<h4>
						{calendarName(connection.taskCalendarId)} → {calendarName(
							connection.googleCalendarId
						)}
					</h4>
					<p>Last successful sync: {lastSync(connection.lastSuccessfulSync)}</p>
					{#if connection.lastError}
						<p role="alert">
							Sync paused or failed: {connection.lastError.replaceAll('-', ' ')}
						</p>
					{/if}
					{#if connection.issues.length}
						<ul class="issues" aria-label="Items not synced">
							{#each connection.issues as issue (issue.id)}
								<li>
									<details class="issue">
										<summary>{issueLabel(issue)}</summary>
										<ul class="issue-details">
											{#each issueDetails(issue) as detail (detail.taskId)}
												<li>
													<span class="issue-task">
														{detail.title ?? detail.taskId}
													</span>
													<span class="issue-reason">{detail.reason}</span>
													{#if detail.title}<code class="issue-id">
															{detail.taskId}
														</code>{/if}
													{#if detailFields.some(([field]) => detail[field])}
														<dl class="issue-facts">
															{#each detailFields as [field, label] (field)}
																{#if detail[field]}
																	<dt>{label}</dt>
																	<dd>{detail[field]}</dd>
																{/if}
															{/each}
														</dl>
													{/if}
												</li>
											{/each}
										</ul>
									</details>
								</li>
							{/each}
						</ul>
					{/if}
					<div class="actions">
						<button
							disabled={busy}
							onclick={() =>
								mutate({ action: 'run', connectionId: connection.id })}
						>
							Sync now
						</button>
						<button
							disabled={busy}
							onclick={() => removeConnection(connection)}
						>
							Remove sync
						</button>
					</div>
				</article>
			{/each}
		</div>
	{/if}

	<h4>Google reconciliation</h4>
	<p>
		Scheduled runs check the CalDAV calendar every minute and only contact
		Google when a task changed. Changes made in Google to mirrored events are
		corrected on the next full reconciliation, which also runs at this interval.
		Sync now always reconciles fully.
	</p>
	<form
		class="reconcile"
		onsubmit={(event) => {
			event.preventDefault();
			void mutate({
				action: 'configure',
				reconcileMinutes: Number(reconcileDraft)
			});
		}}
	>
		<label>
			Reconcile with Google every
			<span class="reconcile-input">
				<input
					type="number"
					min="1"
					max="1440"
					step="1"
					required
					bind:value={reconcileDraft}
					disabled={busy}
					aria-describedby="reconcile-hint"
				/>
				minutes
			</span>
		</label>
		<button
			type="submit"
			disabled={busy || Number(reconcileDraft) === reconcileMinutes}
		>
			Save interval
		</button>
		<small id="reconcile-hint">
			1 to 1440 minutes. Longer intervals mean fewer Google API requests.
		</small>
	</form>

	<h4>Add a sync connection</h4>
	{#if taskCalendars.length && googleCalendars.length}
		<label>
			CalDAV task calendar
			<select bind:value={selectedTaskCalendar} disabled={busy}>
				<option value="">Choose a task calendar</option>
				{#each taskCalendars as calendar (calendar.id)}
					<option value={calendar.id}>{calendarName(calendar.id)}</option>
				{/each}
			</select>
		</label>
		<label>
			Google calendar
			<select bind:value={selectedGoogleCalendar} disabled={busy}>
				<option value="">Choose a Google calendar</option>
				{#each googleCalendars as calendar (calendar.id)}
					<option value={calendar.id}>{calendarName(calendar.id)}</option>
				{/each}
			</select>
		</label>
		<button
			disabled={busy || !selectedTaskCalendar || !selectedGoogleCalendar}
			onclick={createConnection}
		>
			Add connection
		</button>
	{:else}
		<p>
			Add an enabled CalDAV task calendar and a writable Google calendar in
			Sources first.
		</p>
	{/if}
</section>

<style>
	.sync-settings h3 {
		margin: 0 0 8px;
		font-size: 14px;
	}
	.sync-settings h4 {
		margin: 16px 0 8px;
		font-size: 13px;
	}
	.sync-settings p {
		margin: 0 0 10px;
		line-height: 1.5;
	}
	.sync-settings .warning {
		border-left: 3px solid var(--accent);
		padding-left: 8px;
	}
	.cards {
		display: grid;
		gap: 8px;
	}
	.card {
		min-width: 0;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface);
	}
	.card h4 {
		margin: 0 0 8px;
		overflow-wrap: anywhere;
	}
	.card p,
	.card li {
		font-size: 12px;
	}
	.card ul {
		margin: 0 0 8px;
		padding-left: 18px;
	}
	.issue summary {
		cursor: pointer;
	}
	.reconcile {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px 12px;
		margin-bottom: 12px;
	}
	.reconcile label {
		margin-bottom: 0;
	}
	.reconcile-input {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text);
	}
	.reconcile input {
		width: 5em;
	}
	.reconcile small {
		flex-basis: 100%;
		color: var(--text-muted);
		font-size: 11px;
	}
	.issue-details {
		margin-top: 4px;
	}
	.issue-details li {
		margin-bottom: 4px;
		overflow-wrap: anywhere;
	}
	.issue-task {
		font-weight: 600;
	}
	.issue-reason {
		display: block;
		color: var(--text-muted);
	}
	.issue-id {
		color: var(--text-muted);
		font-size: 11px;
	}
	.issue-facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		margin: 2px 0 0;
		column-gap: 8px;
		row-gap: 1px;
		color: var(--text-muted);
		font-size: 11px;
	}
	.issue-facts dt {
		font-weight: 600;
	}
	.issue-facts dd {
		margin: 0;
		font-family: ui-monospace, monospace;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-bottom: 10px;
		color: var(--text-muted);
		font-size: 12px;
	}
	select,
	button {
		min-height: 30px;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 12px;
	}
	button {
		cursor: pointer;
	}
	button:disabled {
		cursor: default;
		opacity: 0.6;
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	p[role='alert'] {
		color: var(--danger);
	}
</style>
