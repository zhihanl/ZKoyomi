<script lang="ts">
	import { asset } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';
	import AppShell from './_components/AppShell.svelte';
	import '../app.css';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href={favicon} />
	<link rel="manifest" href={asset('manifest.webmanifest')} />
	<link
		rel="apple-touch-icon"
		sizes="180x180"
		href={asset('apple-touch-icon.png')}
	/>
</svelte:head>

<AppShell>{@render children()}</AppShell>
