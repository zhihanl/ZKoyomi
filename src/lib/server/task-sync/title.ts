import type { TaskInfo } from '../../calendar/types.js';

type TaskStatus = TaskInfo['status'];

/** Cancelled tasks are not mirrored, so they never need a prefix. */
const prefixes: Record<Exclude<TaskStatus, 'CANCELLED'>, string> = {
	'NEEDS-ACTION': '⬜',
	'IN-PROCESS': '🔄',
	COMPLETED: '✅'
};

export function formatTaskEventTitle(
	title: string,
	status: TaskStatus
): string {
	if (status === 'CANCELLED')
		throw new TypeError('Cancelled tasks are not mirrored');
	return `${prefixes[status]} ${title}`;
}
