import type { TaskInfo } from '../../calendar/types.js';

type TaskStatus = TaskInfo['status'];

const prefixes: Record<TaskStatus, string> = {
	'NEEDS-ACTION': '⬜',
	'IN-PROCESS': '🔄',
	COMPLETED: '✅',
	CANCELLED: '❌'
};

export function formatTaskEventTitle(
	title: string,
	status: TaskStatus
): string {
	return `${prefixes[status]} ${title}`;
}
