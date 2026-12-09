import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.js';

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
	recurrenceRule?: {
		frequency: 'daily' | 'weekly' | 'none';
		custom?: string;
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
		visible: true,
		capabilities: { recurrence: 'read-write', reminders: 'read-write' }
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
			: null,
		recurrenceRule: options.series ? { frequency: 'daily' as const } : null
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
	confirmRepeat: boolean;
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
		completedPages: [],
		confirmRepeat: false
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
		const base = task(
			`created-${backend.requests.length}`,
			String(body.title),
			start === null || body.allDay
				? start === null
					? { undated: true }
					: { date: start }
				: { undated: true },
			{ calendarId: String(body.calendarId) }
		);
		const created: Wire =
			start !== null && !body.allDay
				? {
						...base,
						allDay: false,
						start,
						end: String(body.end),
						task: {
							...base.task!,
							timing: 'start-due',
							start,
							due: String(body.end)
						}
					}
				: base;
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
			const selected = backend.tasks[index]!;
			const series = selected.recurrence?.seriesId;
			backend.tasks = backend.tasks.filter((item) => {
				if (!series || item.recurrence?.seriesId !== series)
					return item.id !== id;
				if (body.scope === 'series') return false;
				if (body.scope === 'future')
					return (
						item.task?.status === 'COMPLETED' ||
						String(item.recurrence.recurrenceId) <
							String(selected.recurrence?.recurrenceId)
					);
				return item.id !== id;
			});
			return route.fulfill({ status: 204 });
		}
		const current = backend.tasks[index]!;
		if (
			backend.confirmRepeat &&
			'recurrenceRule' in body &&
			!body.confirmRecurrenceChange
		)
			return route.fulfill({
				status: 409,
				json: {
					error: 'Confirm removal of history',
					affectedOccurrences: ['2026-12-06 (completed)']
				}
			});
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
		if ('recurrenceRule' in body)
			next.recurrenceRule = body.recurrenceRule as Wire['recurrenceRule'];
		if (typeof body.calendarId === 'string') next.calendarId = body.calendarId;
		if (
			body.scope === 'occurrence' &&
			current.recurrence &&
			(body.status === 'COMPLETED' ||
				Object.keys(body).some(
					(key) => !['scope', 'etag', 'seriesEtag', 'status'].includes(key)
				))
		)
			next = {
				...next,
				id: `${id}-independent`,
				recurrence: null,
				recurrenceRule: null
			};
		if (body.scope === 'series' && current.recurrence) {
			backend.tasks = backend.tasks.map((item) =>
				item.recurrence?.seriesId === current.recurrence?.seriesId
					? {
							...item,
							...(typeof body.title === 'string' ? { title: body.title } : {})
						}
					: item
			);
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
	await page.addInitScript((extra) => {
		if (localStorage.getItem('zkoyomi.general') !== null) return;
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
		);
	}, general);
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
		calendars.getByRole('button', { name: 'Work visibility', exact: true })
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
		.getByRole('button', { name: 'Work visibility', exact: true })
		.click();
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
	).toHaveCount(0);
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
		calendars.getByRole('button', { name: 'Work visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'false');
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

test('shows the overdue count on the Tasks switch and hides it at zero', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/');
	const tasksLink = page
		.getByRole('navigation', { name: 'Application views' })
		.getByRole('link', { name: 'Tasks', exact: true });
	const badge = tasksLink.locator('.badge');
	await expect(badge).toBeVisible();
	await expect(badge).toHaveText('2');
	await expect(tasksLink).toHaveAccessibleDescription('2 overdue tasks');

	await tasksLink.click();
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await expect(badge).toHaveText('2');
	await page.getByRole('checkbox', { name: 'Complete File expenses' }).click();
	await expect(badge).toHaveText('1');
	await expect(tasksLink).toHaveAccessibleDescription('1 overdue task');
	await page.getByRole('checkbox', { name: 'Complete Call plumber' }).click();
	await expect(badge).toHaveCount(0);
	await expect(tasksLink).toHaveAccessibleDescription('');
});

test('updates the installed Home Screen badge only after permission is granted', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await useFixedClock(page);
	await mockBackend(page);
	const counts: number[] = [];
	await page.exposeFunction('recordHomeScreenBadge', (count: number) => {
		counts.push(count);
	});
	await page.addInitScript(() => {
		const matchMedia = window.matchMedia.bind(window);
		window.matchMedia = (query) =>
			matchMedia(query === '(display-mode: standalone)' ? 'all' : query);
		Object.defineProperty(navigator, 'setAppBadge', {
			value: Reflect.get(window, 'recordHomeScreenBadge')
		});
		let permission: NotificationPermission = 'default';
		Object.defineProperty(window, 'Notification', {
			value: {
				get permission() {
					return permission;
				},
				async requestPermission() {
					permission = 'granted';
					return permission;
				}
			}
		});
	});

	await page.goto('/tasks/today');
	await expect(
		page.getByRole('button', { name: 'Overdue 2', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const enableBadge = page.getByRole('button', {
		name: 'Enable Home Screen badge'
	});
	await expect(enableBadge).toBeVisible();
	expect(counts).toEqual([]);
	await enableBadge.click();
	await expect.poll(() => counts.at(-1)).toBe(2);
	await page.keyboard.press('Escape');
	await page.getByRole('checkbox', { name: 'Complete File expenses' }).click();
	await expect.poll(() => counts.at(-1)).toBe(1);
	await page.getByRole('checkbox', { name: 'Complete Call plumber' }).click();
	await expect.poll(() => counts.at(-1)).toBe(0);
});

test('applies and restores the selected time format for task ranges', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks/today');
	const time = page.locator('[data-task-id="report"] .task-when');
	await expect(time).toHaveText('2:00 PM - 3:00 PM');
	await expect(page.locator('[data-task-id="plumber"] .task-when')).toHaveText(
		'Today, 8:00 AM - 9:00 AM'
	);

	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByLabel('Time format').selectOption('24-hour');
	await expect(page.getByLabel('Time format')).toHaveValue('24-hour');
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					JSON.parse(localStorage.getItem('zkoyomi.general') ?? '{}').timeFormat
			)
		)
		.toBe('24-hour');
	await expect(time).toHaveText('14:00 - 15:00');
	await page.keyboard.press('Escape');
	await page.reload();
	await expect(time).toHaveText('14:00 - 15:00');
});

test('shows both local dates for overnight tasks and omits synthetic times', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await useFixedClock(page, { timeZone: 'America/New_York' });
	const dueOnly = task('due-only', 'Due only', { due: '2026-12-08T14:00:00Z' });
	const duration = task('duration', 'Duration', {
		due: '2026-12-08T16:00:00Z'
	});
	await mockBackend(page, {
		tasks: [
			task('overnight', 'Overnight upload', { due: '2026-12-08T05:15:00Z' }),
			{
				...dueOnly,
				task: { ...dueOnly.task!, timing: 'due-only', start: null }
			},
			{
				...duration,
				task: { ...duration.task!, timing: 'start-duration', due: null }
			},
			{
				...duration,
				id: 'start-only',
				title: 'Start only',
				task: { ...duration.task!, timing: 'start-only', due: null }
			}
		]
	});
	await page.goto('/tasks/tomorrow');
	const overnight = page.locator('[data-task-id="overnight"]');
	await expect(overnight.locator('.task-when')).toHaveText(
		'Today, 11:15 PM - Tomorrow, 12:15 AM'
	);
	const rowFits = await overnight.evaluate(
		(row) => row.scrollWidth <= row.clientWidth
	);
	expect(rowFits).toBe(true);
	await expect(page.locator('[data-task-id="due-only"] .task-when')).toHaveText(
		'9:00 AM'
	);
	await expect(page.locator('[data-task-id="duration"] .task-when')).toHaveText(
		'10:00 AM - 11:00 AM'
	);
	await expect(
		page.locator('[data-task-id="start-only"] .task-when')
	).toHaveText('10:00 AM');
});

test('uses Catppuccin surfaces and overdue highlights on a dark operating system', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/tasks/today');
	await expect(page.locator('.overdue-label').first()).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	for (const [theme, surface, danger] of [
		['catppuccin-latte', 'rgb(239, 241, 245)', 'rgb(210, 15, 57)'],
		['catppuccin-frappe', 'rgb(48, 52, 70)', 'rgb(231, 130, 132)'],
		['catppuccin-macchiato', 'rgb(36, 39, 58)', 'rgb(237, 135, 150)'],
		['catppuccin-mocha', 'rgb(30, 30, 46)', 'rgb(243, 139, 168)']
	] as const) {
		await page.getByLabel('Theme', { exact: true }).selectOption(theme);
		await expect(page.locator('.task-view')).toHaveCSS(
			'background-color',
			surface
		);
		await expect(page.locator('.overdue-section .section-toggle')).toHaveCSS(
			'color',
			danger
		);
		await expect(page.locator('.overdue-label').first()).toHaveCSS(
			'color',
			danger
		);
		await expect(page.locator('.overdue-when').first()).toHaveCSS(
			'color',
			danger
		);
		await expect(
			taskSidebar(page)
				.getByRole('link', { name: 'Tasks', exact: true })
				.locator('.badge')
		).toHaveCSS('background-color', danger);
	}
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
	await expect(
		sidebar.getByRole('link', { name: /^Today/ }).locator('.badge.overdue')
	).toBeVisible();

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
	const recurringRow = page.getByRole('button', { name: /^Daily review/ });
	const repeatBox = (await recurringRow.getByLabel('Repeats').boundingBox())!;
	const rowBox = (await recurringRow.boundingBox())!;
	const rightGap = rowBox.x + rowBox.width - (repeatBox.x + repeatBox.width);
	expect(rightGap).toBeCloseTo(0, 0);
	expect(repeatBox.y + repeatBox.height / 2).toBeCloseTo(
		rowBox.y + rowBox.height / 2,
		0
	);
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
	const independent = backend.tasks.find(
		(item) => item.id === 'daily@20261207-independent'
	)!;
	expect(independent.recurrence).toBeNull();
	expect(independent.recurrenceRule).toBeNull();
	await expect(
		page.locator('.completed-section').getByLabel('Repeats')
	).toHaveCount(0);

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
	await expect(
		page
			.locator('.task-section:not(.completed-section)')
			.getByRole('button', { name: /^Daily review/ })
	).toHaveCount(1);
	await page.getByRole('button', { name: /^Completed/ }).click();
	await expect(
		page
			.locator('.completed-section')
			.getByRole('button', { name: /^Daily review/ })
	).toHaveCount(1);
	await page
		.getByRole('checkbox', { name: 'Mark Daily review as not completed' })
		.click();
	await expect(
		page.getByRole('checkbox', { name: 'Complete Daily review' })
	).toHaveCount(2);
	const reopened = backend.tasks.find((item) => item.id === independent.id)!;
	expect(reopened.recurrence).toBeNull();
	expect(reopened.recurrenceRule).toBeNull();
	expect(reopened.task?.status).toBe('NEEDS-ACTION');
	const reopening = backend.requests
		.filter((request) => request.method === 'PATCH')
		.at(-1)!;
	expect(decodeURIComponent(reopening.url.pathname)).toMatch(
		/\/daily@20261207-independent$/
	);
	expect(reopening.body).toMatchObject({
		status: 'NEEDS-ACTION',
		scope: 'series'
	});
});

test('combines editor completion and other edits into one independent save without a series prompt', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Daily review/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor.getByLabel('Title').fill('Completed review');
	await editor.getByLabel('Starts').fill('2026-12-07');
	await editor
		.getByLabel('Ends (exclusive)', { exact: true })
		.fill('2026-12-09');
	await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
	await page.getByRole('menuitemradio', { name: /^Every week on / }).click();
	await editor
		.getByLabel('Calendar Work', { exact: true })
		.selectOption('errands');
	await editor
		.getByRole('checkbox', { name: 'Completed', exact: true })
		.check();
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toBeDisabled();
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Does not repeat');
	await expect(editor).toContainText(
		'Other edits apply only to this task, not the series.'
	);
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	const writes = backend.requests.filter(
		(request) => request.method === 'PATCH'
	);
	expect(writes).toHaveLength(1);
	expect(writes[0].body).toMatchObject({
		scope: 'occurrence',
		status: 'COMPLETED',
		title: 'Completed review',
		start: '2026-12-07',
		end: '2026-12-09',
		calendarId: 'errands'
	});
	expect(writes[0].body).not.toHaveProperty('recurrenceRule');
	const independent = backend.tasks.find(
		(item) => item.title === 'Completed review'
	)!;
	expect(independent.id).toBe('daily@20261207-independent');
	expect(independent.recurrence).toBeNull();
	expect(independent.recurrenceRule).toBeNull();
	expect(independent.calendarId).toBe('errands');
	expect(independent.task?.status).toBe('COMPLETED');
	expect(independent.task?.completedAt).toBe(NOW);
	expect(
		backend.tasks.filter((item) => item.recurrence?.seriesId === 'daily')
	).toMatchObject([
		{
			id: 'daily@20261208',
			title: 'Daily review',
			start: '2026-12-08',
			end: '2026-12-09',
			recurrenceRule: { frequency: 'daily' },
			task: { status: 'NEEDS-ACTION' }
		}
	]);
});

for (const width of [1200, 390]) {
	test(`uses a date-based repeat menu and validates custom repeats at ${width}px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 850 });
		await useFixedClock(page);
		const backend = await mockBackend(page);
		await page.goto('/tasks/today');
		await page.getByRole('button', { name: /^Daily review/ }).click();
		const editor = page.getByRole('complementary', { name: 'Entry editor' });
		const repeat = editor.getByRole('button', { name: 'Repeat', exact: true });
		await repeat.click();
		const menu = page.getByRole('menu', { name: 'Repeat options' });
		await expect(menu.getByRole('menuitemradio')).toHaveCount(9);
		const menuGeometry = await menu.evaluate((element) => {
			const bounds = element.getBoundingClientRect();
			const style = getComputedStyle(element);
			return {
				width: bounds.width,
				height: bounds.height,
				padding: [
					style.paddingTop,
					style.paddingRight,
					style.paddingBottom,
					style.paddingLeft
				],
				fontSize: style.fontSize,
				rows: Array.from(element.querySelectorAll('button')).map((button) => {
					const style = getComputedStyle(button);
					return {
						height: button.getBoundingClientRect().height,
						padding: [
							style.paddingTop,
							style.paddingRight,
							style.paddingBottom,
							style.paddingLeft
						]
					};
				})
			};
		});
		expect(menuGeometry.width).toBeLessThanOrEqual(280);
		expect(menuGeometry.height).toBeLessThanOrEqual(300);
		expect(menuGeometry.padding).toEqual(['6px', '6px', '6px', '6px']);
		expect(menuGeometry.fontSize).toBe(
			await editor
				.getByLabel('Starts', { exact: true })
				.evaluate((element) => getComputedStyle(element).fontSize)
		);
		for (const row of menuGeometry.rows) {
			expect(row.height).toBeLessThanOrEqual(32);
			expect(row.padding).toEqual(['6px', '8px', '6px', '8px']);
		}
		await expect(
			menu.getByRole('menuitemradio', { name: 'Every day', exact: true })
		).toHaveAttribute('aria-checked', 'true');
		for (const name of [
			'Every weekday Mon - Fri',
			'Every week on Mon',
			'Every 2 weeks on Mon',
			'Every month on the 7th',
			'Every month on the 1st Mon',
			'Every year on Dec 7'
		])
			await expect(
				menu.getByRole('menuitemradio', { name, exact: true })
			).toBeVisible();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Escape');
		await expect(editor).toBeVisible();
		await expect(repeat).toBeFocused();
		await repeat.click();
		await menu
			.getByRole('menuitemradio', { name: 'Custom...', exact: true })
			.click();
		const popup = page.getByRole('dialog', { name: 'Repeat', exact: true });
		await expect(popup.getByLabel('Repeat interval')).toBeFocused();
		await popup.getByLabel('Repeat unit').selectOption('weekly');
		const geometry = await popup.evaluate((element) => {
			const bounds = element.getBoundingClientRect();
			const style = getComputedStyle(element);
			return {
				x: bounds.x,
				y: bounds.y,
				width: bounds.width,
				height: bounds.height,
				windowWidth: window.innerWidth,
				windowHeight: window.innerHeight,
				scrollWidth: element.scrollWidth,
				clientWidth: element.clientWidth,
				padding: [
					style.paddingTop,
					style.paddingRight,
					style.paddingBottom,
					style.paddingLeft
				],
				fontSize: style.fontSize
			};
		});
		expect(
			Math.abs(geometry.x + geometry.width / 2 - geometry.windowWidth / 2)
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(geometry.y + geometry.height / 2 - geometry.windowHeight / 2)
		).toBeLessThanOrEqual(1);
		expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
		expect(geometry.width).toBeLessThanOrEqual(320);
		expect(geometry.height).toBeLessThanOrEqual(350);
		expect(geometry.padding).toEqual(['12px', '12px', '12px', '12px']);
		expect(geometry.fontSize).toBe(
			await editor.evaluate((element) => getComputedStyle(element).fontSize)
		);
		const controlStyle = (element: Element) => {
			const style = getComputedStyle(element);
			return {
				fontSize: style.fontSize,
				padding: style.padding,
				borderRadius: style.borderRadius
			};
		};
		expect(
			await popup.getByLabel('Repeat interval').evaluate(controlStyle)
		).toEqual(
			await editor.getByLabel('Starts', { exact: true }).evaluate(controlStyle)
		);
		await popup.getByLabel('Repeat interval').fill('0');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup.getByRole('alert')).toContainText('positive integer');
		await popup.getByLabel('Repeat interval').fill('2');
		await popup.getByLabel('Repeat unit').selectOption('weekly');
		await popup.getByRole('button', { name: 'Monday', exact: true }).click();
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup.getByRole('alert')).toContainText('weekdays');
		for (const day of ['Monday', 'Wednesday', 'Friday'])
			await popup.getByRole('button', { name: day, exact: true }).click();
		await popup.getByRole('radio', { name: 'On', exact: true }).check();
		await popup.getByLabel('Repeat end date').fill('2026-12-06');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup.getByRole('alert')).toContainText('before the start');
		await popup.getByRole('radio', { name: 'After', exact: true }).check();
		await popup.getByLabel('Occurrence count').fill('10');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup).toHaveCount(0);
		expect(
			backend.requests.filter((request) => request.method === 'PATCH')
		).toHaveLength(0);
		await repeat.click();
		await menu
			.getByRole('menuitemradio', { name: 'Custom...', exact: true })
			.click();
		await expect(popup.getByLabel('Repeat interval')).toHaveValue('2');
		await expect(
			popup.getByRole('button', { name: 'Wednesday', exact: true })
		).toHaveAttribute('aria-pressed', 'true');
		await page.keyboard.press('Escape');
		await expect(editor).toBeVisible();
		await expect(repeat).toBeFocused();
		await editor.getByRole('button', { name: 'Save' }).click();
		const scope = page.getByRole('dialog', { name: 'Edit recurring entry' });
		await expect(
			scope.getByRole('button', { name: 'This occurrence' })
		).toBeDisabled();
		await scope.getByRole('button', { name: 'All occurrences' }).click();
		await expect(editor).toHaveCount(0);
		expect(
			backend.requests.filter((request) => request.method === 'PATCH').at(-1)
				?.body
		).toMatchObject({
			scope: 'series',
			recurrenceRule: {
				frequency: 'weekly',
				interval: 2,
				byDay: ['MO', 'WE', 'FR'],
				count: 10
			}
		});
	});
}

test('preserves imported recurrence the custom popup cannot represent', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	const item = backend.tasks.find((task) => task.id === 'daily@20261207')!;
	item.recurrenceRule = {
		frequency: 'weekly',
		custom: 'RRULE:FREQ=WEEKLY;BYHOUR=9'
	};
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Daily review/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
	await page
		.getByRole('menuitemradio', { name: 'Custom...', exact: true })
		.click();
	const popup = page.getByRole('dialog', { name: 'Repeat', exact: true });
	await expect(popup.getByRole('status')).toContainText('It will be preserved');
	await expect(popup.getByLabel('Repeat interval')).toBeDisabled();
	await popup.getByRole('button', { name: 'Done' }).click();
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	expect(
		backend.requests.filter((request) => request.method === 'PATCH')
	).toHaveLength(0);
	expect(item.recurrenceRule.custom).toBe('RRULE:FREQ=WEEKLY;BYHOUR=9');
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

test('quick-add applies the default task reminder only to dated tasks', async ({
	page
}) => {
	await useFixedClock(page, { defaultTaskReminderMinutes: 1440 });
	const backend = await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	await input.fill('Undated chore');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: /^Undated chore/ })
	).toBeVisible();
	expect(backend.requests.at(-1)?.body).toMatchObject({ start: null });
	expect(backend.requests.at(-1)?.body).not.toHaveProperty('reminders');

	await taskSidebar(page)
		.getByRole('link', { name: /^Today/ })
		.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Today');
	await input.fill('Dated chore');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: /^Dated chore/ })
	).toBeVisible();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		start: '2026-12-07',
		reminders: [{ method: 'popup', minutes: 1440 }]
	});

	// The Reminder button shows the Settings default and can decline it.
	await input.fill('Quiet chore');
	const reminderButton = page
		.locator('[data-quick-entry]')
		.getByRole('button', { name: /^Reminder/ });
	await expect(reminderButton).toHaveAttribute('title', /^1 day before/);
	await reminderButton.click();
	await page
		.getByRole('menu', { name: 'Reminder options' })
		.getByRole('menuitemradio', { name: /No reminder/ })
		.click();
	await expect(reminderButton).toHaveAttribute('title', 'No reminder');
	await expect(
		page.locator('[data-quick-entry] .chip[data-field="reminder"]')
	).toHaveText(/None/);
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: /^Quiet chore/ })
	).toBeVisible();
	expect(backend.requests.at(-1)?.body).toMatchObject({ start: '2026-12-07' });
	expect(backend.requests.at(-1)?.body).not.toHaveProperty('reminders');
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
	await expect(editor.getByRole('checkbox', { name: 'No date' })).toHaveCount(
		0
	);
	const starts = editor.getByLabel('Starts');
	const ends = editor.getByLabel('Ends');
	await expect(starts).not.toHaveValue('');
	await starts.fill('');
	await expect(ends).toHaveValue('');
	await expect(ends).toBeDisabled();
	await expect(editor.getByRole('button', { name: 'Repeat' })).toBeDisabled();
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
	await expect(starts).toHaveValue('');
	await expect(ends).toHaveValue('');
	await expect(ends).toBeDisabled();
	await starts.fill('2026-12-07T09:00');
	await expect(ends).toHaveValue('2026-12-07T09:30');
	await expect(ends).toBeEnabled();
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

test('keeps the duration when the start changes and aligns the title with the fields', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Submit report/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	const starts = editor.getByLabel('Starts');
	const ends = editor.getByLabel('Ends');
	const textLeft = (element: HTMLElement) =>
		element.getBoundingClientRect().left +
		parseFloat(getComputedStyle(element).paddingLeft);
	expect(await editor.getByLabel('Title').evaluate(textLeft)).toBe(
		await starts.evaluate(textLeft)
	);

	const startBefore = await starts.inputValue();
	const [date] = startBefore.split('T');
	await starts.fill(`${date}T14:00`);
	await expect(ends).toHaveValue(`${date}T15:00`);
	await ends.fill(`${date}T16:30`);
	await starts.fill('2026-12-09T08:00');
	await expect(ends).toHaveValue('2026-12-09T10:30');
	await editor.getByRole('button', { name: 'Close entry editor' }).click();

	await page.goto('/tasks/calendar/work');
	await page.getByRole('button', { name: /^Plan trip/ }).click();
	await expect(starts).toHaveValue('2026-12-10');
	await ends.fill('2026-12-13');
	await starts.fill('2026-12-01');
	await expect(ends).toHaveValue('2026-12-04');
});

test('keeps the completion checkbox on the title line when rows wrap', async ({
	page
}) => {
	await useFixedClock(page);
	await mockBackend(page);
	await page.goto('/tasks/today');
	await expect(
		page.getByRole('button', { name: /^Submit report/ })
	).toBeVisible();
	const offsets = () =>
		page.locator('.task-row').evaluateAll((rows) =>
			rows.map((row) => {
				const range = document.createRange();
				range.selectNodeContents(row.querySelector('.task-title')!);
				const line = range.getClientRects()[0]!;
				const lineCentre = line.y + line.height / 2;
				const centre = (element: Element | null) => {
					const box = element!.getBoundingClientRect();
					return box.y + box.height / 2;
				};
				return {
					check: centre(row.querySelector('.task-check')) - lineCentre,
					dot: centre(row.querySelector('.calendar-dot')) - lineCentre,
					lines: Math.round(
						(row.querySelector('.task-open')!.getBoundingClientRect().height -
							20) /
							21
					)
				};
			})
		);
	const wide = await offsets();
	expect(wide.length).toBeGreaterThan(0);
	for (const row of wide) {
		expect(Math.abs(row.check)).toBeLessThanOrEqual(1);
		expect(Math.abs(row.dot)).toBeLessThanOrEqual(1);
	}
	await page.setViewportSize({ width: 390, height: 800 });
	const narrow = await offsets();
	expect(narrow.some((row) => row.lines > 1)).toBe(true);
	for (const row of narrow) {
		expect(Math.abs(row.check)).toBeLessThanOrEqual(1);
		expect(Math.abs(row.dot)).toBeLessThanOrEqual(1);
	}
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

test('prompts for recurring editor scope and keeps completion occurrence-only', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Daily review/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Every day');
	await editor.getByLabel('Title').fill('Renamed review');
	await editor.getByRole('button', { name: 'Save' }).click();
	const dialog = page.getByRole('dialog', { name: 'Edit recurring entry' });
	await expect(dialog).toBeVisible();
	expect(
		backend.requests.filter((request) => request.method === 'PATCH')
	).toHaveLength(0);
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(editor.getByLabel('Title')).toHaveValue('Renamed review');
	await editor.getByRole('button', { name: 'Save' }).click();
	await dialog.getByRole('button', { name: 'This occurrence' }).click();
	await expect(editor).toHaveCount(0);
	expect(
		backend.requests.find((request) => request.method === 'PATCH')?.body
	).toMatchObject({ scope: 'occurrence', title: 'Renamed review' });
	const independent = page.getByRole('button', { name: /^Renamed review/ });
	await expect(independent.locator('.task-repeat')).toHaveCount(0);
	await independent.click();
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Does not repeat');
	await editor.getByLabel('Title').fill('Independent review');
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(dialog).toHaveCount(0);
	expect(
		backend.requests.filter((request) => request.method === 'PATCH').at(-1)
			?.body
	).toMatchObject({ scope: 'series', title: 'Independent review' });
	expect(
		backend.tasks.find((item) => item.title === 'Independent review')
			?.recurrence
	).toBeNull();
	await taskSidebar(page)
		.getByRole('link', { name: /^Tomorrow/ })
		.click();
	await expect(
		page.getByRole('button', { name: /^Daily review/ })
	).toBeVisible();
	await page.getByRole('checkbox', { name: 'Complete Daily review' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	expect(
		backend.requests.filter((request) => request.method === 'PATCH').at(-1)
			?.body
	).toMatchObject({ scope: 'occurrence', status: 'COMPLETED' });
});

for (const scope of ['occurrence', 'series', 'future'] as const) {
	test(`deletes ${scope} from the recurring editor with appropriate history preservation`, async ({
		page
	}) => {
		await useFixedClock(page);
		const historical = task(
			'daily@20261206',
			'Daily review',
			{ date: '2026-12-06' },
			{ series: 'daily', completedAt: '2026-12-06T12:00:00Z' }
		);
		const backend = await mockBackend(page, {
			tasks: [...seedTasks(), historical]
		});
		await page.goto('/tasks/today');
		await page.getByRole('button', { name: /^Daily review/ }).click();
		const editor = page.getByRole('complementary', { name: 'Entry editor' });
		await editor.getByRole('button', { name: 'Delete entry' }).click();
		const dialog = page.getByRole('dialog', { name: 'Delete recurring entry' });
		await expect(dialog).toContainText('completed-task history');
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		expect(
			backend.requests.some((request) => request.method === 'DELETE')
		).toBe(false);
		await editor.getByRole('button', { name: 'Delete entry' }).click();
		await dialog
			.getByRole('button', {
				name:
					scope === 'future'
						? 'This and future occurrences'
						: scope === 'series'
							? 'All occurrences'
							: 'This occurrence',
				exact: true
			})
			.click();
		await expect(editor).toHaveCount(0);
		expect(
			backend.requests.find((request) => request.method === 'DELETE')?.body
				.scope
		).toBe(scope);
		if (scope !== 'series')
			expect(backend.tasks.some((item) => item.id === historical.id)).toBe(
				true
			);
		await taskSidebar(page)
			.getByRole('link', { name: /^Tomorrow/ })
			.click();
		await expect(
			page.getByRole('button', { name: /^Daily review/ })
		).toHaveCount(scope === 'occurrence' ? 1 : 0);
	});
}

test('requires explicit confirmation before an incompatible repeat change', async ({
	page
}) => {
	await useFixedClock(page);
	const tasks = seedTasks().map((item) => ({ ...item, etag: '"v1"' }));
	const backend = await mockBackend(page, { tasks });
	backend.confirmRepeat = true;
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Daily review/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
	await page.getByRole('menuitemradio', { name: /^Every week on / }).click();
	await editor.getByRole('button', { name: 'Save' }).click();
	const scope = page.getByRole('dialog', { name: 'Edit recurring entry' });
	await expect(
		scope.getByRole('button', { name: 'This occurrence' })
	).toBeDisabled();
	await scope.getByRole('button', { name: 'All occurrences' }).click();
	const impact = page.getByRole('dialog', {
		name: 'Confirm recurrence change'
	});
	await expect(impact).toContainText('2026-12-06 (completed)');
	await impact.getByRole('button', { name: 'Cancel' }).click();
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Every week');
	expect(
		backend.requests.some((request) => request.body.confirmRecurrenceChange)
	).toBe(false);
	await editor.getByRole('button', { name: 'Save' }).click();
	await scope.getByRole('button', { name: 'All occurrences' }).click();
	await impact.getByRole('button', { name: 'Confirm change' }).click();
	await expect(editor).toHaveCount(0);
	expect(
		backend.requests.filter((request) => request.method === 'PATCH').at(-1)
			?.body
	).toMatchObject({
		confirmRecurrenceChange: true,
		recurrenceRule: { frequency: 'weekly' },
		etag: '"v1"'
	});
});

test('saves all occurrences, reconciles failed refreshes and keeps editor completion prompt-free', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/today');
	await page.getByRole('button', { name: /^Daily review/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor.getByLabel('Title').fill('Shared review');
	await editor.getByRole('button', { name: 'Save' }).click();
	backend.failTasks = 1;
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'All occurrences' })
		.click();
	await expect(editor).toHaveCount(0);
	await expect(
		page.getByText(/Saved on the provider, but refreshing occurrences failed/)
	).toBeVisible();
	await page.getByRole('button', { name: 'Retry refresh' }).click();
	await expect(
		page.getByText(/Saved on the provider, but refreshing occurrences failed/)
	).toHaveCount(0);
	await taskSidebar(page)
		.getByRole('link', { name: /^Tomorrow/ })
		.click();
	await page.getByRole('button', { name: /^Shared review/ }).click();
	await editor
		.getByRole('checkbox', { name: 'Completed', exact: true })
		.check();
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	expect(
		backend.requests.filter((request) => request.method === 'PATCH').at(-1)
			?.body
	).toMatchObject({ scope: 'occurrence', status: 'COMPLETED' });
});

test('shows repeat context in overdue, completed, read-only and older history rows', async ({
	page
}) => {
	await useFixedClock(page);
	const old = task(
		'old@20260101',
		'Historical repeat',
		{ date: '2026-01-01' },
		{ series: 'old', completedAt: '2026-01-01T12:00:00Z' }
	);
	const backend = await mockBackend(page, {
		tasks: [
			...seedTasks(),
			task(
				'overdue@20261201',
				'Overdue repeat',
				{ date: '2026-12-01' },
				{ series: 'overdue' }
			),
			task(
				'done@20261207',
				'Completed repeat',
				{ date: '2026-12-07' },
				{ series: 'done', completedAt: NOW }
			),
			task(
				'shared@20261207',
				'Read-only repeat',
				{ date: '2026-12-07' },
				{ series: 'shared', readOnly: true, calendarId: 'shared' }
			)
		]
	});
	backend.completedPages = [[old], []];
	await page.goto('/tasks/today');
	for (const title of ['Overdue repeat', 'Read-only repeat', 'Daily review']) {
		await expect(
			page
				.getByRole('button', { name: new RegExp(`^${title}`) })
				.locator('.task-repeat[aria-label="Repeats"]')
		).toBeVisible();
	}
	// The indicator is centred on the title and lines up with other rows' dots.
	const recurringRow = page.locator('.task-row', {
		has: page.locator('.task-repeat')
	});
	const plainRow = page.locator('.task-row:not(:has(.task-repeat))', {
		has: page.locator('.calendar-dot')
	});
	const [iconBox, titleBox, plainDotBox] = await Promise.all([
		recurringRow.first().locator('.task-repeat').boundingBox(),
		recurringRow.first().locator('.task-title').boundingBox(),
		plainRow.first().locator('.calendar-dot').boundingBox()
	]);
	expect(iconBox!.y + iconBox!.height / 2).toBeCloseTo(
		titleBox!.y + titleBox!.height / 2,
		0
	);
	expect(iconBox!.x + iconBox!.width).toBeCloseTo(
		plainDotBox!.x + plainDotBox!.width,
		0
	);
	await page.locator('[aria-controls="completed-tasks"]').click();
	await expect(
		page
			.getByRole('button', { name: /^Completed repeat/ })
			.locator('.task-repeat[aria-label="Repeats"]')
	).toBeVisible();
	await taskSidebar(page)
		.getByRole('link', { name: 'Work', exact: true })
		.click();
	await expect(
		page.getByRole('region', { name: 'Work tasks', exact: true })
	).toBeVisible();
	const completedToggle = page.locator('[aria-controls="completed-tasks"]');
	if ((await completedToggle.getAttribute('aria-expanded')) === 'false')
		await completedToggle.click();
	await page.locator('.completed-section').scrollIntoViewIfNeeded();
	await expect(
		page
			.getByRole('button', { name: /^Historical repeat/ })
			.locator('.task-repeat[aria-label="Repeats"]')
	).toBeVisible();
	await page.getByRole('button', { name: /^Historical repeat/ }).click();
	await expect(
		page
			.getByRole('complementary', { name: 'Entry editor' })
			.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Every day');
	await page.getByRole('button', { name: 'Close entry editor' }).click();
	backend.completedPages = [[old], []];
	await page.getByRole('button', { name: /^Daily review/ }).click();
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await page
		.getByRole('dialog', { name: 'Delete recurring entry' })
		.getByRole('button', { name: 'This and future occurrences' })
		.click();
	await expect(page.getByRole('button', { name: /^Daily review/ })).toHaveCount(
		0
	);
	await page.locator('.completed-section').scrollIntoViewIfNeeded();
	await expect(
		page.getByRole('button', { name: /^Historical repeat/ })
	).toHaveCount(1);
});

test('quick-add parses natural language with highlighted tokens and chips', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	await input.fill('Gym tomorrow 7am every mon, wed');
	const preview = page.locator('[data-quick-entry] .preview');
	await expect(preview.locator('.title')).toHaveText('Gym');
	const chips = preview.locator('.chip');
	await expect(chips).toHaveText([
		/Date\s*Tomorrow/,
		/Time\s*7:00 AM/,
		/Repeat\s*Weekly on Mon, Wed/
	]);
	const marks = page.locator('[data-quick-entry] mark');
	await expect(marks).toHaveText(['tomorrow', '7am', 'every mon, wed']);
	await expect(marks.nth(0)).toHaveAttribute('data-field', 'date');
	await expect(marks.nth(1)).toHaveAttribute('data-field', 'time');
	await expect(marks.nth(2)).toHaveAttribute('data-field', 'repeat');
	// The mirror's marks sit exactly where the textarea draws the same words.
	const offsets = await input.evaluate((element, markText) => {
		const textarea = element as HTMLTextAreaElement;
		const mark = textarea.parentElement!.querySelector('mark')!;
		const style = getComputedStyle(textarea);
		const context = document.createElement('canvas').getContext('2d')!;
		context.font = style.font;
		const prefix = textarea.value.slice(0, textarea.value.indexOf(markText));
		return {
			expected: context.measureText(prefix).width,
			actual:
				mark.getBoundingClientRect().left -
				textarea.getBoundingClientRect().left -
				parseFloat(style.paddingLeft),
			sameBox:
				textarea.getBoundingClientRect().width ===
					mark.parentElement!.getBoundingClientRect().width &&
				textarea.getBoundingClientRect().top ===
					mark.parentElement!.getBoundingClientRect().top
		};
	}, 'tomorrow');
	expect(offsets.sameBox).toBe(true);
	expect(Math.abs(offsets.actual - offsets.expected)).toBeLessThan(1.5);

	await chips.filter({ hasText: 'Repeat' }).click();
	await expect(input).toHaveValue('Gym tomorrow 7am');
	await expect(chips).toHaveCount(2);

	await input.fill('Order 3 chairs');
	await expect(marks).toHaveCount(0);
	await expect(preview).toHaveCount(0);

	const before = backend.requests.length;
	await input.fill('tomorrow 3pm');
	await expect(preview.locator('.title')).toHaveText('Title needed');
	await input.press('Enter');
	await expect(page.locator('[data-task-view] [role="alert"]')).toContainText(
		'Enter a title'
	);
	expect(backend.requests.length).toBe(before);
	await expect(input).toHaveValue('tomorrow 3pm');
});

test('quick-add overrides the view defaults from the text', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	await input.fill('Dentist tomorrow 3pm #Errands');
	await expect(
		page.locator('[data-quick-entry] .chip[data-field="calendar"]')
	).toContainText('Errands');
	await input.press('Enter');
	await expect
		.poll(() => backend.requests.filter((r) => r.method === 'POST').length)
		.toBe(1);
	expect(backend.requests.at(-1)?.body).toMatchObject({
		calendarId: 'errands',
		kind: 'task',
		allDay: false,
		start: '2026-12-08T15:00:00+00:00[UTC]',
		end: '2026-12-08T15:30:00+00:00[UTC]'
	});
	await expect(input).toHaveValue('');
	await expect(
		page.locator('[data-task-view]').getByRole('button', { name: /^Dentist/ })
	).toHaveCount(0);
});

test('quick-add field buttons set fields and win over typed text', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page);
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	const entry = page.locator('[data-quick-entry]');
	const chips = entry.locator('.chip');
	await input.fill('Dentist tomorrow');
	await expect(chips).toHaveText([/Date\s*Tomorrow/]);

	const setNative = (selector: string, value: string) =>
		entry.locator(selector).evaluate((element, next) => {
			const control = element as HTMLInputElement;
			control.value = next;
			control.dispatchEvent(new Event('change', { bubbles: true }));
		}, value);
	await setNative('.tool input[type="date"]', '2026-12-18');
	await expect(chips.filter({ hasText: 'Date' })).toContainText('Fri, Dec 18');
	await expect(entry.locator('mark[data-field="date"]')).toHaveClass(
		/overridden/
	);
	await expect(
		entry.getByRole('button', { name: /^Date: Fri, Dec 18/ })
	).toHaveClass(/active/);

	await chips.filter({ hasText: 'Date' }).click();
	await expect(chips.filter({ hasText: 'Date' })).toContainText('Tomorrow');
	await expect(entry.locator('mark[data-field="date"]')).not.toHaveClass(
		/overridden/
	);

	await setNative('.tool input[type="date"]', '2026-12-18');
	await setNative('.tool input[type="time"]', '15:00');
	await expect(chips.filter({ hasText: 'Time' })).toContainText('3:00 PM');

	await entry.getByRole('button', { name: /^Repeat/ }).click();
	const menu = page.getByRole('menu', { name: 'Repeat options' });
	await expect(menu).toBeVisible();
	await menu.getByRole('menuitemradio', { name: /Every weekday/ }).click();
	await expect(chips.filter({ hasText: 'Repeat' })).toContainText(
		'Weekly on Mon, Tue, Wed, Thu, Fri'
	);

	await input.press('Enter');
	await expect
		.poll(() => backend.requests.filter((r) => r.method === 'POST').length)
		.toBe(1);
	expect(backend.requests.at(-1)?.body).toMatchObject({
		title: 'Dentist',
		start: '2026-12-18T15:00:00+00:00[UTC]',
		end: '2026-12-18T15:30:00+00:00[UTC]',
		recurrenceRule: {
			frequency: 'weekly',
			byDay: ['MO', 'TU', 'WE', 'TH', 'FR']
		}
	});
	await expect(input).toHaveValue('');
	await expect(chips).toHaveCount(0);
});

test('quick-add suggests calendars and types for # and ! and explains its symbols', async ({
	page
}) => {
	await useFixedClock(page);
	const backend = await mockBackend(page, {
		calendars: [...CALENDARS, calendar('work-tasks', 'Work tasks')]
	});
	await page.goto('/tasks/inbox');
	const input = page.locator('[data-quick-add]');
	const entry = page.locator('[data-quick-entry]');
	await input.fill('Plan trip #wo');
	const listbox = entry.getByRole('listbox', { name: 'Calendars' });
	await expect(listbox).toBeVisible();
	await expect(listbox.getByRole('option')).toHaveText([
		/Work\s*#Work/,
		/Work tasks/
	]);
	await expect(input).toHaveAttribute('aria-expanded', 'true');
	await input.press('ArrowDown');
	await expect(listbox.getByRole('option').nth(1)).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await input.press('Enter');
	await expect(input).toHaveValue('Plan trip #"Work tasks" ');
	await expect(listbox).toHaveCount(0);
	await expect(entry.locator('.chip[data-field="calendar"]')).toContainText(
		'Work tasks'
	);
	expect(backend.requests.filter((r) => r.method === 'POST')).toHaveLength(0);

	await input.fill('Standup !');
	const kinds = entry.getByRole('listbox', { name: 'Entry types' });
	await expect(kinds.getByRole('option')).toHaveText([/task/, /event/]);
	await input.press('Enter');
	await expect(input).toHaveValue('Standup !task ');
	expect(backend.requests.filter((r) => r.method === 'POST')).toHaveLength(0);

	await input.fill('Standup !ev');
	await expect(kinds.getByRole('option')).toHaveText([/event/]);
	await input.press('Escape');
	await expect(kinds).toHaveCount(0);
	await expect(input).toHaveValue('Standup !ev');

	await expect(entry.getByRole('button', { name: 'Calendar' })).toHaveAttribute(
		'title',
		/#name/
	);
	await entry.getByRole('button', { name: 'Quick add help' }).click();
	const legend = entry.locator('.legend');
	await expect(legend).toBeVisible();
	await expect(legend).toContainText('#');
	await expect(legend).toContainText('!');
	await expect(legend).toContainText('Calendar');
	await expect(legend).toContainText('Type');
	await expect(legend).toContainText('remind');
});
