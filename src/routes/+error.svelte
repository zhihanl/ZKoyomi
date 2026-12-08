<script lang="ts">
	import { page } from '$app/state';
</script>

<section class="route-error" aria-labelledby="route-error-title">
	<h2 id="route-error-title">
		{page.status === 404 ? 'Page not found' : 'Something went wrong'}
	</h2>
	<p>{page.error?.message}</p>
</section>

<style>
	.route-error {
		padding: 32px 24px;
		color: var(--text);
	}

	.route-error h2 {
		margin: 0 0 8px;
		font-size: 18px;
	}

	.route-error p {
		margin: 0;
		color: var(--text-muted);
	}
</style>
