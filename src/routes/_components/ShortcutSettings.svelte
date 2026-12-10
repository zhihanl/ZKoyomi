<script lang="ts">
	import { onDestroy } from 'svelte';
	import {
		bindingFromEvent,
		findConflict,
		fixedKeys,
		formatBinding,
		isCustomised,
		resolveBindings,
		reservedKeys,
		sameBinding,
		shortcutDefinitions,
		shortcutGroups,
		definitionFor,
		type ShortcutAction,
		type ShortcutPreferences
	} from '#lib/calendar/shortcuts.js';

	let {
		preferences,
		onChange
	}: {
		preferences: ShortcutPreferences;
		onChange: (value: ShortcutPreferences) => boolean;
	} = $props();

	const resolved = $derived(resolveBindings(preferences));
	const customisedCount = $derived(Object.keys(preferences.bindings).length);

	let capturing = $state<ShortcutAction | null>(null);
	let message = $state<{ action: ShortcutAction; text: string } | null>(null);
	let triggers: Partial<Record<ShortcutAction, HTMLButtonElement>> = {};

	function update(bindings: ShortcutPreferences['bindings']): boolean {
		return onChange({ version: 1, bindings });
	}

	function startCapture(action: ShortcutAction): void {
		message = null;
		capturing = action;
		window.addEventListener('keydown', capture, { capture: true });
	}

	function stopCapture(): void {
		window.removeEventListener('keydown', capture, { capture: true });
		const action = capturing;
		capturing = null;
		if (action) triggers[action]?.focus();
	}

	function capture(event: KeyboardEvent): void {
		const action = capturing;
		if (!action) return;
		// Keep the key from reaching Settings' own Escape handling or the page.
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
		if (event.key === 'Escape') {
			stopCapture();
			return;
		}
		if (event.key === 'Backspace' || event.key === 'Delete') {
			if (update({ ...preferences.bindings, [action]: null })) stopCapture();
			return;
		}
		const binding = bindingFromEvent(event);
		if (!binding) {
			if (reservedKeys.has(event.key))
				message = {
					action,
					text: `${event.key} is reserved and cannot be used.`
				};
			return;
		}
		const conflict = findConflict(resolved, binding, action);
		if (conflict) {
			message = {
				action,
				text: `${formatBinding(binding)} is already used by ${definitionFor(conflict).label}.`
			};
			stopCapture();
			return;
		}
		const next = { ...preferences.bindings };
		if (sameBinding(binding, definitionFor(action).default))
			delete next[action];
		else next[action] = binding;
		if (update(next)) stopCapture();
	}

	function reset(action: ShortcutAction): void {
		message = null;
		const next = { ...preferences.bindings };
		delete next[action];
		update(next);
	}

	function resetAll(): void {
		message = null;
		update({});
	}

	onDestroy(() => {
		window.removeEventListener('keydown', capture, { capture: true });
	});
</script>

<div class="shortcuts">
	<div class="heading">
		<div>
			<h3>Shortcuts</h3>
			<p>
				Shortcuts work outside text fields and dialogs. Choose Change, then
				press the new key or key combination; Backspace clears it and Escape
				keeps the current key.
			</p>
		</div>
		<button
			type="button"
			class="reset-all"
			onclick={resetAll}
			disabled={customisedCount === 0}
		>
			Reset all
		</button>
	</div>

	{#each shortcutGroups as group (group)}
		<table class="shortcut-table">
			<caption>{group}</caption>
			<tbody>
				{#each shortcutDefinitions.filter((entry) => entry.group === group) as definition (definition.id)}
					{@const binding = resolved[definition.id]}
					{@const customised = isCustomised(preferences, definition.id)}
					<tr data-shortcut={definition.id} class:customised>
						<th scope="row">
							<div class="cell">
								<span class="label">{definition.label}</span>
								<span class="description">{definition.description}</span>
								{#if definition.context !== 'both'}
									<span class="context">
										{definition.context === 'calendar'
											? 'Calendar'
											: 'Task views'}
									</span>
								{/if}
							</div>
						</th>
						<td class="key">
							<kbd class:unset={binding === null}>{formatBinding(binding)}</kbd>
						</td>
						<td class="actions">
							<button
								type="button"
								bind:this={triggers[definition.id]}
								class="change"
								class:listening={capturing === definition.id}
								aria-pressed={capturing === definition.id}
								aria-describedby={message?.action === definition.id
									? `shortcut-message-${definition.id}`
									: undefined}
								onclick={() =>
									capturing === definition.id
										? stopCapture()
										: startCapture(definition.id)}
							>
								{capturing === definition.id ? 'Press a key…' : 'Change'}
							</button>
							{#if customised}
								<button
									type="button"
									class="reset"
									onclick={() => reset(definition.id)}
									aria-label={`Reset ${definition.label} to ${formatBinding(definition.default)}`}
								>
									Reset
								</button>
							{/if}
						</td>
					</tr>
					{#if message?.action === definition.id}
						<tr class="message-row">
							<td colspan="3">
								<p
									class="message"
									id={`shortcut-message-${definition.id}`}
									role="alert"
								>
									{message.text}
								</p>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	{/each}

	<table class="shortcut-table fixed-keys">
		<caption>Fixed keys</caption>
		<tbody>
			{#each fixedKeys as entry (entry.keys)}
				<tr>
					<th scope="row">
						<span class="description">{entry.description}</span>
					</th>
					<td class="key"><kbd>{entry.keys}</kbd></td>
					<td class="actions"></td>
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="live" aria-live="polite">
		{#if capturing}
			Press a key for {definitionFor(capturing).label}. Escape cancels;
			Backspace clears.
		{/if}
	</p>
</div>

<style>
	.shortcuts {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.heading {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.heading p {
		margin: 4px 0 0;
		color: var(--text-muted);
		font-size: 13px;
	}

	.shortcut-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}

	caption {
		padding: 0 0 6px;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-align: left;
		text-transform: uppercase;
	}

	tbody tr:not(.message-row) {
		border-top: 1px solid var(--border);
	}

	th,
	td {
		padding: 8px 6px;
		vertical-align: middle;
	}

	th {
		padding-left: 0;
		font-weight: 500;
		text-align: left;
	}

	.cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.description,
	.context {
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 400;
	}

	.context {
		font-size: 11px;
	}

	.key {
		width: 1%;
		white-space: nowrap;
	}

	kbd {
		display: inline-block;
		min-width: 24px;
		border: 1px solid var(--border-strong);
		border-bottom-width: 2px;
		border-radius: 5px;
		padding: 2px 7px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 12px;
		font-weight: 600;
		text-align: center;
	}

	kbd.unset {
		color: var(--text-muted);
		font-weight: 400;
		border-style: dashed;
	}

	.actions {
		width: 1%;
		padding-right: 0;
		white-space: nowrap;
		text-align: right;
	}

	.actions button,
	.reset-all {
		flex: 0 0 auto;
		white-space: nowrap;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 4px 10px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}

	.actions button + button {
		margin-left: 6px;
	}

	.change.listening {
		border-color: var(--accent);
		color: var(--accent);
	}

	.reset-all:disabled {
		cursor: default;
		opacity: 0.5;
	}

	.message {
		margin: 0;
		padding: 0 0 8px;
		color: var(--danger);
		font-size: 12px;
	}

	.live {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
	}
</style>
