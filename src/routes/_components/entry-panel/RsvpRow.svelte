<script lang="ts">
	import type { InvitationResponse, Participant } from '#lib/calendar/types.js';

	/** Yes / No / Maybe for the signed-in attendee of a Google invitation. */
	let {
		selfParticipant,
		onRespond
	}: {
		selfParticipant: Participant;
		onRespond: (response: InvitationResponse) => Promise<void>;
	} = $props();

	let responding = $state(false);
	const responses: { value: InvitationResponse; label: string }[] = [
		{ value: 'accepted', label: 'Yes' },
		{ value: 'declined', label: 'No' },
		{ value: 'tentative', label: 'Maybe' }
	];
	async function respond(response: InvitationResponse): Promise<void> {
		if (responding) return;
		responding = true;
		try {
			await onRespond(response);
		} finally {
			responding = false;
		}
	}
</script>

<section class="field-group rsvp-group" aria-label="Invitation">
	<div class="field-row rsvp-row" role="group" aria-label="Going?">
		<span class="field-icon" aria-hidden="true">✉</span>
		<span class="rsvp-label">Going?</span>
		<span class="rsvp-choices">
			{#each responses as choice (choice.value)}
				<button
					type="button"
					class="rsvp-choice"
					aria-pressed={selfParticipant.responseStatus === choice.value}
					disabled={responding}
					onclick={() => void respond(choice.value)}
				>
					{choice.label}
				</button>
			{/each}
		</span>
	</div>
</section>

<style>
	.rsvp-row {
		color: var(--text);
	}

	.rsvp-label {
		padding-left: var(--field-padding);
	}

	.rsvp-choices {
		display: inline-flex;
		margin-left: auto;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
	}

	.rsvp-choice {
		border: 0;
		padding: 4px 10px;
		background: transparent;
		color: var(--text-muted);
		font-size: 12px;
		cursor: pointer;
	}

	.rsvp-choice + .rsvp-choice {
		border-left: 1px solid var(--border);
	}

	.rsvp-choice:hover:not(:disabled) {
		background: var(--surface);
	}

	.rsvp-choice[aria-pressed='true'] {
		background: color-mix(in srgb, var(--accent) 20%, transparent);
		color: var(--accent);
		font-weight: 600;
	}

	.rsvp-choice:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.rsvp-choice:disabled {
		cursor: progress;
	}
</style>
