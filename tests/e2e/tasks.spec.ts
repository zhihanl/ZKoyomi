import { expect, test, type Page, type Route } from '@playwright/test';

type Wire = {
	id: string;
	calendarId: string;
	kind: 'task' | 'event';
	title: string;
	allDay: boolean;
	start: string | null;
	end: string | null;
	etag: string | null;
	readOnly: boolean;
	recurrence: {
		seriesId: string;
		recurrenceId: string;
		isException: boolean;
	} | null;
	task: {
		status: 'NEEDS-ACTION' | 'COMPLETED';
		completedAt: string | null;
		timing: string;
		start: string | null;
		due: string | null;
	} | null;
};

const NOW = '2026-12-07T12:00:00Z';
const SOURCE = { id: 'dav', provider: 'caldav', name: 'Personal server' };

function calendar(
	id: string,
	name: string,
	options: { readOnly?: boolean; tasks?: boolean; color?: string } = {}
) {
	return {
		id,
		sourceId: SOURCE.id,
		name,
		color: options.color ?? '#3a7bd5',
		readOnly: options.readOnly ?? false,
		supports: { events: true, tasks: options.tasks ?? true },
		visible: true
	};
}

const CALENDARS = [
	calendar('work', 'Work'),
	calendar('shared', 'Shared chores', { readOnly: true, color: '#8a5cd6' }),
	calendar('errands', 'Errands', { color: '#2f9e6b' }),
	calendar('meetings', 'Meetings', { tasks: false })
];

function nextDate(date: string): string {
	const value = new Date(`${date}T00:00:00Z`);
	value.setUTCDate(value.getUTCDate() + 1);
	return value.toISOString().slice(0, 10);
}

function zoned(instant: string): string {
	return `${instant.replace(/Z$/, '')}+00:00[UTC]`;
}

function task(
	id: string,
	title: string,
	when: { date: string } | { due: string } | { undated: true },
	options: {
		calendarId?: string;
		completedAt?: string;
		readOnly?: boolean;
		series?: string;
	} = {}
): Wire {
	const base = {
		id,
		calendarId: options.calendarId ?? 'work',
		kind: 'task' as const,
		title,
		etag: null,
		readOnly: options.readOnly ?? false,
		recurrence: options.series
			? {
					seriesId: options.series,
					recurrenceId: id.split('@')[1]!,
					isException: false
				}
			: null
	};
	const status = {
		status: options.completedAt
			? ('COMPLETED' as const)
			: ('NEEDS-ACTION' as const),
		completedAt: options.completedAt ?? null
	};
	if ('date' in when) {
		return {
			...base,
			allDay: true,
			start: when.date,
			end: nextDate(when.date),
			task: { ...status, timing: 'date', start: when.date, due: null }
		};
	}
	if ('due' in when) {
		const due = new Date(when.due);
		const start = new Date(due.getTime() - 60 * 60 * 1000)
			.toISOString()
			.replace('.000', '');
		return {
			...base,
			allDay: false,
			start: zoned(start),
			end: zoned(when.due),
			task: {
				...status,
				timing: 'start-due',
				start: zoned(start),
				due: zoned(when.due)
			}
		};
	}
	return {
		...base,
		allDay: false,
		start: null,
		end: null,
		task: { ...status, timing: 'undated', start: null, due: null }
	};
}

function seedTasks(): Wire[] {
	return [
		task('stamps', 'Buy stamps', { undated: true }),
		task('expenses', 'File expenses', { date: '2026-12-05' }),
		task('plumber', 'Call plumber', { due: '2026-12-07T09:00:00Z' }),
		task('plants', 'Water plants', { date: '2026-12-07' }),
		task('report', 'Submit report', { due: '2026-12-07T15:00:00Z' }),
		task('dentist', 'Dentist prep', { due: '2026-12-08T10:00:00Z' }),
		task('trip', 'Plan trip', { date: '2026-12-10' }),
		task(
			'receipts',
			'Scan receipts',
			{ date: '2026-12-07' },
			{ completedAt: '2026-12-07T08:00:00Z' }
		),
		task(
			'dishes',
			'Do dishes',
			{ date: '2026-12-07' },
			{ calendarId: 'shared', readOnly: true }
		),
		task(
			'daily@20261207',
			'Daily review',
			{ date: '2026-12-07' },
			{ series: 'daily' }
		),
		task(
			'daily@20261208',
			'Daily review',
			{ date: '2026-12-08' },
			{ series: 'daily' }
		)
	];
}

type Request = { method: string; url: URL; body: Record<string, unknown> };

interface Backend {
	tasks: Wire[];
	requests: Request[];
	failCreate: boolean;
	failTasks: number;
	completedPages: (Wire[] | 'error')[];
}

async function mockBackend(
	page: Page,
	options: { calendars?: unknown[]; tasks?: Wire[] } = {}
): Promise<Backend> {
	const backend: Backend = {
		tasks: options.tasks ?? seedTasks(),
		requests: [],
		failCreate: false,
		failTasks: 0,
		completedPages: []
	};
	const record = (route: Route) => {
		const request = route.request();
		const entry = {
			method: request.method(),
			url: new URL(request.url()),
			body: (request.postDataJSON() ?? {}) as Record<string, unknown>
		};
		backend.requests.push(entry);
		return entry;
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: { sources: [SOURCE], calendars: options.calendars ?? CALENDARS }
		})
	);
	await page.route(/\/api\/tasks(?:\?.*)?$/, (route) => {
		record(route);
		if (backend.failTasks > 0) {
			backend.failTasks -= 1;
			return route.fulfill({
				status: 503,
				json: { error: 'Task server unavailable' }
			});
		}
		return route.fulfill({ json: backend.tasks });
	});
	await page.route(/\/api\/tasks\/completed\?/, (route) => {
		record(route);
		const next = backend.completedPages.shift() ?? [];
		return next === 'error'
			? route.fulfill({
					status: 503,
					json: { error: 'Could not reach the task server' }
				})
			: route.fulfill({ json: next });
	});
	await page.route(/\/api\/items(?:\?.*)?$/, (route) => {
		const { method, body } = record(route);
		if (method === 'GET') {
			return route.fulfill({
				json: backend.tasks.filter((item) => item.start !== null)
			});
		}
		if (backend.failCreate) {
			return route.fulfill({
				status: 502,
				json: { error: 'Task server rejected the task' }
			});
		}
		const start = (body.start as string | null) ?? null;
		const created = task(
			`created-${backend.requests.length}`,
			String(body.title),
			start === null ? { undated: true } : { date: start },
			{ calendarId: String(body.calendarId) }
		);
		backend.tasks.push(created);
		return route.fulfill({ status: 201, json: created });
	});
	await page.route(/\/api\/items\/[^/?]+$/, (route) => {
		const { method, url, body } = record(route);
		const id = decodeURIComponent(url.pathname.split('/').at(-1)!);
		const index = backend.tasks.findIndex((item) => item.id === id);
		if (index < 0) {
			return route.fulfill({ status: 404, json: { error: 'Not found' } });
		}
		if (method === 'DELETE') {
			backend.tasks.splice(index, 1);
			return route.fulfill({ status: 204 });
		}
		const current = backend.tasks[index]!;
		let next: Wire = {
			...current,
			title: typeof body.title === 'string' ? body.title : current.title
		};
		if ('start' in body) {
			const start = body.start as string | null;
			next =
				start === null
					? task(id, next.title, { undated: true })
					: /^\d{4}-\d{2}-\d{2}$/.test(start)
						? task(id, next.title, { date: start })
						: task(id, next.title, {
								due: new Date(
									String(body.end).replace(/\[.*\]$/, '')
								).toISOString()
							});
			next = { ...next, calendarId: current.calendarId };
		}
		if (body.status) {
			next = {
				...next,
				task: {
					...next.task!,
					status: body.status as 'NEEDS-ACTION' | 'COMPLETED',
					completedAt: body.status === 'COMPLETED' ? NOW : null
				}
			};
		}
		backend.tasks[index] = next;
		return route.fulfill({ json: next });
	});
	return backend;
}

async function useFixedClock(
	page: Page,
	general: Record<string, unknown> = {}
): Promise<void> {
	await page.clock.install({ time: new Date(NOW) });
	await page.addInitScript(
		(extra) =>
			localStorage.setItem(
				'zkoyomi.general',
				JSON.stringify({
					version: 1,
					firstDayOfWeek: 1,
					theme: 'system',
					timeZone: 'UTC',
					snapMinutes: 15,
					...extra
				})
			),
		general
	);
}

function taskSidebar(page: Page) {
	return page.getByRole('complementary', { name: 'Tasks' });
}

function rowTitles(page: Page, list: string | RegExp) {
	const target =
		list === 'Overdue'
			? page.locator('#overdue-tasks')
			: page.getByRole('list', { name: list });
	return target.locator('.task-title');
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
});

test('switches between the grid and addressable task views', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/');
	const calendars = page.getByRole('complementary', { name: 'Calendars' });
	await expect(
		calendars.getByRole('checkbox', { name: 'Work', exact: true })
	).toBeVisible();
	await page.getByLabel('Calendar view').selectOption('day');
	await page.getByRole('button', { name: 'Next range' }).click();
	await page.locator('.time-scroll').dispatchEvent('wheel', {
		deltaY: -200,
		ctrlKey: true,
		cancelable: true
	});
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('zkoyomi.pxPerMin')))
		.not.toBeNull();
	await calendars
		.getByRole('checkbox', { name: 'Work', exact: true })
		.uncheck();
	await page.locator('.time-scroll').evaluate((element) => {
		element.scrollTop = 300;
	});
	const heading = await page.locator('.toolbar h1').innerText();
	const zoom = await page
		.locator('.time-grid')
		.evaluate((element) => element.style.getPropertyValue('--px-per-min'));

	const tasksLink = calendars.getByRole('link', { name: 'Tasks', exact: true });
	await tasksLink.focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await expect(page).toHaveTitle('ZKoyomi');
	await expect(page.locator('.toolbar h1')).toHaveText('Today');
	await expect(page.getByRole('button', { name: 'Next range' })).toHaveCount(0);
	await expect(page.getByLabel('Calendar view')).toHaveCount(0);
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('t');
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await expect(page.locator('.toolbar h1')).toHaveText('Today');

	const sidebar = taskSidebar(page);
	await expect(
		sidebar.getByRole('link', { name: 'Tasks', exact: true })
	).toHaveAttribute('aria-current', 'page');
	await expect(sidebar.getByRole('link', { name: /^Today/ })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(sidebar.getByRole('separator')).toBeVisible();
	await expect(
		sidebar.getByRole('heading', { name: 'Personal server' })
	).toBeVisible();
	for (const name of ['Work', 'Shared chores', 'Errands']) {
		await expect(
			sidebar.getByRole('link', { name, exact: true })
		).toBeVisible();
	}
	await expect(
		sidebar.getByRole('link', { name: 'Meetings', exact: true })
	).toHaveCount(0);
	await expect(sidebar.getByRole('checkbox')).toHaveCount(0);

	await sidebar.getByRole('link', { name: /^Inbox/ }).click();
	await expect(page).toHaveURL(/\/tasks\/inbox$/);
	await sidebar.getByRole('link', { name: 'Errands', exact: true }).click();
	await expect(page).toHaveURL(/\/tasks\/calendar\/errands$/);
	await expect(page.locator('.toolbar h1')).toHaveText('Errands');
	await page.goBack();
	await expect(page.locator('.toolbar h1')).toHaveText('Inbox');
	await page.goBack();
	await expect(page.locator('.toolbar h1')).toHaveText('Today');
	await page.goForward();
	await expect(page.locator('.toolbar h1')).toHaveText('Inbox');

	await sidebar.getByRole('link', { name: 'Calendar', exact: true }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('.toolbar h1')).toHaveText(heading);
	await expect(page.getByLabel('Calendar view')).toHaveValue('day');
	await expect(page.locator('.time-grid')).toHaveCSS('--px-per-min', zoom);
	await expect(
		calendars.getByRole('checkbox', { name: 'Work', exact: true })
	).not.toBeChecked();
	expect(
		await page.locator('.time-scroll').evaluate((element) => element.scrollTop)
	).toBe(300);
	await expect(
		calendars.getByRole('link', { name: 'Tasks', exact: true })
	).toHaveAttribute('href', '/tasks/inbox');
});

test('loads task routes directly and handles unknown routes', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks');
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await page.goto('/tasks/tomorrow');
	await expect(page.locator('.toolbar h1')).toHaveText('Tomorrow');
	await expect(rowTitles(page, /^Tomorrow · /)).toHaveText([
		'Daily review',
		'Dentist prep'
	]);
	const missing = await page.goto('/tasks/someday');
	expect(missing?.status()).toBe(404);
	await page.goto('/tasks/calendar/removed');
	await expect(page.locator('.toolbar h1')).toHaveText('Task list not found');
	await expect(
		page.getByRole('heading', { level: 2, name: 'Task list not found' })
	).toBeVisible();
	await expect(page.locator('[data-quick-add]')).toHaveCount(0);
});

test('shows Today sections, badges, and completes and reopens tasks', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/today');
	const sidebar = taskSidebar(page);
	await expect(
		sidebar.getByRole('link', { name: /^Inbox/ })
	).toHaveAccessibleName('Inbox (1 task)');
	await expect(
		sidebar.getByRole('link', { name: /^Today/ })
	).toHaveAccessibleName('Today (6 tasks, 2 overdue)');
	await expect(
		sidebar.getByRole('link', { name: /^Tomorrow/ })
	).toHaveAccessibleName('Tomorrow (2 tasks)');
	await expect(sidebar.locator('.badge.overdue')).toHaveCount(1);

	const overdue = page.getByRole('button', { name: /^Overdue/ });
	await expect(overdue).toHaveAttribute('aria-expanded', 'true');
	await expect(rowTitles(page, 'Overdue')).toHaveText([
		'File expenses',
		'Call plumber'
	]);
	await expect(
		page.getByRole('button', { name: /^Call plumber/ })
	).toContainText('Overdue');
	await expect(rowTitles(page, /^Today · /)).toHaveText([
		'Daily review',
		'Do dishes',
		'Water plants',
		'Submit report'
	]);
	await overdue.click();
	await expect(overdue).toHaveAttribute('aria-expanded', 'false');
	await expect(overdue).toContainText('2');
	await expect(page.locator('#overdue-tasks')).toBeHidden();

	const completed = page.getByRole('button', { name: /^Completed/ });
	await expect(completed).toHaveAttribute('aria-expanded', 'false');
	await completed.click();
	await expect(completed).toHaveAttribute('aria-expanded', 'true');
	await expect(
		page.getByRole('checkbox', { name: 'Mark Scan receipts as not completed' })
	).toBeChecked();

	await page.getByRole('checkbox', { name: 'Complete Submit report' }).click();
	await expect(
		page.getByRole('checkbox', { name: 'Mark Submit report as not completed' })
	).toBeChecked();
	await expect(
		rowTitles(page, /^Today · /).filter({ hasText: 'Submit report' })
	).toHaveCount(0);
	await expect(
		sidebar.getByRole('link', { name: /^Today/ })
	).toHaveAccessibleName('Today (5 tasks, 2 overdue)');
	const patch = backend.requests.find(
		(request) =>
			request.method === 'PATCH' && request.url.pathname.endsWith('/report')
	);
	expect(patch?.body).toMatchObject({ status: 'COMPLETED', scope: 'series' });

	await page
		.getByRole('checkbox', { name: 'Mark Submit report as not completed' })
		.click();
	await expect(
		page.getByRole('checkbox', { name: 'Complete Submit report' })
	).toBeVisible();
	await expect(
		rowTitles(page, /^Today · /).filter({ hasText: 'Submit report' })
	).toHaveCount(1);

	await expect(
		page.getByRole('checkbox', { name: 'Complete Do dishes' })
	).toBeDisabled();
	await page.getByRole('button', { name: /^Do dishes/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	await expect(editor.getByLabel('Title')).toBeDisabled();
	await expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled();
	await expect(
		editor.getByRole('button', { name: 'Delete entry' })
	).toHaveCount(0);
});

test('completes one recurring occurrence and lists each series once', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /Completed/ }).click();
	await page.getByRole('checkbox', { name: 'Complete Daily review' }).click();
	await expect(
		page.getByRole('checkbox', { name: 'Mark Daily review as not completed' })
	).toBeVisible();
	const patch = backend.requests.find((request) => request.method === 'PATCH');
	expect(decodeURIComponent(patch!.url.pathname)).toMatch(/\/daily@20261207$/);
	expect(patch?.body).toMatchObject({
		status: 'COMPLETED',
		scope: 'occurrence'
	});

	await taskSidebar(page)
		.getByRole('link', { name: /^Tomorrow/ })
		.click();
	await expect(
		page.getByRole('checkbox', { name: 'Complete Daily review' })
	).not.toBeChecked();

	await taskSidebar(page)
		.getByRole('link', { name: 'Work', exact: true })
		.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Work');
	await expect(page.getByRole('button', { name: /^Daily review/ })).toHaveCount(
		1
	);
});

test('groups a calendar list and pages older completed history', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	backend.completedPages = [
		[
			task(
				'older-1',
				'Renew passport',
				{ date: '2026-10-01' },
				{ completedAt: '2026-10-01T10:00:00Z' }
			)
		],
		'error',
		[]
	];
	await page.goto('/tasks/calendar/work');
	const view = page.getByRole('region', { name: 'Work tasks' });
	await expect(view.getByRole('heading', { level: 3 })).toHaveText([
		'No date',
		'Sat, Dec 5',
		'Today · Mon, Dec 7',
		'Tomorrow · Tue, Dec 8',
		'Thu, Dec 10',
		/Completed/
	]);
	await expect(
		page.getByRole('button', { name: /^File expenses/ })
	).toContainText('Overdue');
	await expect(page.getByRole('button', { name: /^Do dishes/ })).toHaveCount(0);
	await expect(page.getByLabel('Add a task', { exact: true })).toBeVisible();

	const completed = page.getByRole('button', { name: /^Completed/ });
	await expect(completed).toHaveAttribute('aria-expanded', 'false');
	await completed.click();
	await expect(
		page.getByRole('checkbox', { name: 'Mark Renew passport as not completed' })
	).toBeVisible();
	await expect(page.locator('[data-task-view] [role="alert"]')).toContainText(
		'Could not reach the task server'
	);
	const pageRequests = backend.requests.filter((request) =>
		request.url.pathname.endsWith('/api/tasks/completed')
	);
	expect(pageRequests[0]!.url.searchParams.get('calendarId')).toBe('work');
	expect(pageRequests[1]!.url.searchParams.get('beforeId')).toBe('older-1');

	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.locator('[data-task-view] [role="alert"]')).toHaveCount(0);
	await expect(page.locator('.history-sentinel')).toHaveCount(0);
	await expect(page.getByText('Loading older tasks…')).toHaveCount(0);
	expect(
		backend.requests.filter((request) =>
			request.url.pathname.endsWith('/api/tasks/completed')
		)
	).toHaveLength(3);

	await page.goto('/tasks/calendar/shared');
	await expect(page.getByRole('button', { name: /^Do dishes/ })).toBeVisible();
	await expect(page.locator('[data-quick-add]')).toHaveCount(0);
});

test('quick-adds tasks in each view and recovers from a failure', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	await expect(input).toHaveAttribute('placeholder', 'Add a task to Work');
	await input.fill('Pick up parcel');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: /^Pick up parcel/ })
	).toBeVisible();
	await expect(input).toHaveValue('');
	await expect(input).toBeFocused();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		calendarId: 'work',
		kind: 'task',
		start: null,
		end: null
	});

	await taskSidebar(page)
		.getByRole('link', { name: /^Tomorrow/ })
		.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Tomorrow');
	await input.fill('Book flights');
	await input.press('Enter');
	await expect(
		page.getByRole('list', { name: /^Tomorrow · / }).getByText('Book flights')
	).toBeVisible();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		calendarId: 'work',
		allDay: true,
		start: '2026-12-08',
		end: '2026-12-09'
	});

	await taskSidebar(page)
		.getByRole('link', { name: 'Errands', exact: true })
		.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Errands');
	await input.fill('Return library books');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: /^Return library books/ })
	).toBeVisible();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		calendarId: 'errands',
		start: null
	});

	backend.failCreate = true;
	await input.fill('Never saved');
	await input.press('Enter');
	await expect(page.locator('[data-task-view] [role="alert"]')).toContainText(
		'Task server rejected the task'
	);
	await expect(input).toHaveValue('Never saved');
	await expect(page.getByRole('button', { name: /^Never saved/ })).toHaveCount(
		0
	);

	await input.blur();
	await page.keyboard.press('c');
	await expect(input).toBeFocused();
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
});

test('edits a task from a list and moves it between dated and undated', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Submit report/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	await expect(page.locator('li.editing')).toHaveAttribute(
		'data-task-id',
		'report'
	);
	await editor.getByRole('checkbox', { name: 'No date' }).check();
	await expect(editor.getByLabel('Starts')).toHaveCount(0);
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(
		page.getByRole('button', { name: /^Submit report/ })
	).toHaveCount(0);
	await taskSidebar(page)
		.getByRole('link', { name: /^Inbox/ })
		.click();
	await expect(rowTitles(page, 'Inbox tasks')).toHaveText([
		'Buy stamps',
		'Submit report'
	]);

	await page
		.getByRole('link', { name: 'Calendar', exact: true })
		.first()
		.click();
	await expect(page.getByLabel('Calendar view')).toBeVisible();
	await expect(
		page.getByRole('button', { name: /^Submit report, / })
	).toHaveCount(0);

	await page.goto('/tasks/inbox');
	await page.getByRole('button', { name: /^Buy stamps/ }).click();
	await editor.getByRole('checkbox', { name: 'No date' }).uncheck();
	await expect(editor.getByLabel('Starts')).not.toHaveValue('');
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('button', { name: /^Buy stamps/ })).toHaveCount(
		0
	);
	await page
		.getByRole('link', { name: 'Calendar', exact: true })
		.first()
		.click();
	await expect(
		page.getByRole('button', { name: /^Buy stamps, / })
	).toBeVisible();
});

test('reflects grid changes in task views and retries a failed load', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	backend.failTasks = 1;
	await page.goto('/tasks/today');
	await expect(page.locator('[data-task-view] [role="alert"]')).toContainText(
		'Task server unavailable'
	);
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(
		page.getByRole('button', { name: /^Submit report/ })
	).toBeVisible();

	await page
		.getByRole('link', { name: 'Calendar', exact: true })
		.first()
		.click();
	await page.getByRole('checkbox', { name: 'Complete Submit report' }).check();
	await expect(
		page.getByRole('checkbox', { name: 'Complete Submit report' })
	).toBeChecked();
	await page.getByRole('checkbox', { name: 'Complete Water plants' }).click();
	await expect(
		page.getByRole('checkbox', { name: 'Complete Water plants' })
	).toBeChecked();
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	await expect(
		rowTitles(page, /^Today · /).filter({
			hasText: /Submit report|Water plants/
		})
	).toHaveCount(0);
	await page.getByRole('button', { name: /^Completed/ }).click();
	await expect(
		page.getByRole('checkbox', { name: 'Mark Submit report as not completed' })
	).toBeChecked();
});

test('uses and falls back from the default task list setting', async ({
	page
}) => {
	await useFixedClock(page, { defaultTaskCalendarId: 'removed' });
	await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	await expect(input).toHaveAttribute('placeholder', 'Add a task to Work');

	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const select = page
		.getByRole('dialog', { name: 'Settings' })
		.getByLabel('Default task list');
	await expect(select).toHaveValue('work');
	await expect(select.locator('option')).toHaveText([
		'Work (Personal server)',
		'Errands (Personal server)'
	]);
	await select.selectOption('errands');
	await page.keyboard.press('Escape');
	await expect(input).toHaveAttribute('placeholder', 'Add a task to Errands');
});

test('shows an empty state without task-capable calendars', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page, {
		calendars: [calendar('meetings', 'Meetings', { tasks: false })],
		tasks: []
	});
	await page.goto('/tasks/today');
	await expect(
		page.getByRole('heading', { name: 'No task lists are available' })
	).toBeVisible();
	await expect(page.locator('[data-quick-add]')).toHaveCount(0);
	await expect(taskSidebar(page).getByRole('separator')).toHaveCount(0);
});

test('closes the narrow-screen drawer after choosing a task view', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	const drawer = page.locator('#calendar-sidebar');
	await expect(drawer).toBeVisible();
	await drawer.getByRole('link', { name: /^Inbox/ }).click();
	await expect(page).toHaveURL(/\/tasks\/inbox$/);
	await expect(drawer).toBeHidden();
	await expect(page.getByRole('button', { name: /^Buy stamps/ })).toBeVisible();
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth)
	).toBeLessThanOrEqual(375);
});
