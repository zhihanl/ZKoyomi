import { defineParams } from '@sveltejs/kit/params';

export type TaskViewName = 'inbox' | 'today' | 'tomorrow';

function isTaskView(param: string): param is TaskViewName {
	return param === 'inbox' || param === 'today' || param === 'tomorrow';
}

export const params = defineParams({
	taskView: (param) => (isTaskView(param) ? param : undefined)
});
