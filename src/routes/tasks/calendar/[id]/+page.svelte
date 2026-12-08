<script lang="ts">
	import type { PageProps } from './$types';
	import TaskListView from '../../../_components/TaskListView.svelte';

	let { params }: PageProps = $props();
</script>

<TaskListView view={{ kind: 'calendar', calendarId: params.id }} />
