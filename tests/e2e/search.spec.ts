import type { Page } from '@playwright/test';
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
	recurrenceRule?: { frequency: 'daily' | 'weekly' | 'none' } | null;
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
const CALENDARS = [
	{
		id: 'work',
		sourceId: SOURCE.id,
		name: 'Work',
		color: '#3a7bd5',
		readOnly: false,
		supports: { events: true, tasks: true },
		visible: true,
		capabilities: { recurrence: 'read-write', reminders: 'read-write' }
	},
	{
		id: 'shared',
		sourceId: SOURCE.id,
		name: 'Shared',
		color: '#d6409f',
		readOnly: true,
		supports: { events: true, tasks: true },
		visible: true,
		capabilities: { recurrence: 'read-write', reminders: 'read-write' }
	}
];

function zoned(instant: string): string {
	return `${instant.replace(/Z$/, '')}+00:00[UTC]`;
}

function event(
	id: string,
	title: string,
	start: string,
	options: { calendarId?: string; series?: string } = {}
): Wire {
	const end = new Date(new Date(start).getTime() + 60 * 60 * 1000)
		.toISOString()
		.replace('.000', '');
	return {
		id,
		calendarId: options.calendarId ?? 'work',
		kind: 'event',
		title,
		allDay: false,
		start: zoned(start),
		end: zoned(end),
		etag: '"1"',
		readOnly: options.calendarId === 'shared',
		recurrence: options.series
			? { seriesId: options.series, recurrenceId: start, isException: false }
			: null,
		recurrenceRule: options.series ? { frequency: 'weekly' } : null,
		task: null
	};
}

function task(
	id: string,
	title: string,
	when: { due: string } | { undated: true },
	options: { calendarId?: string; completedAt?: string } = {}
): Wire {
	const status = {
		status: options.completedAt
			? ('COMPLETED' as const)
			: ('NEEDS-ACTION' as const),
		completedAt: options.completedAt ?? null
	};
	const base = {
		id,
		calendarId: options.calendarId ?? 'work',
		kind: 'task' as const,
		title,
		etag: '"1"',
		readOnly: options.calendarId === 'shared',
		recurrence: null,
		recurrenceRule: null
	};
	if ('due' in when) {
		const start = new Date(new Date(when.due).getTime() - 30 * 60 * 1000)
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

function seed(): Wire[] {
	return [
		event('zhi', 'Zhi Dental Appointment', '2027-02-16T09:15:00Z'),
		event('checkup', 'Dental Checkup', '2018-12-01T10:00:00Z', {
			calendarId: 'shared'
		}),
		event('standup', 'Weekly standup', '2026-12-08T09:00:00Z', {
			series: 'standup-series'
		}),
		task('forms', 'Dental forms', { due: '2026-12-10T10:00:00Z' }),
		task('cleaning', 'Book dental cleaning', { undated: true }),
		task(
			'claim',
			'Dental insurance claim',
			{ due: '2026-12-05T15:00:00Z' },
			{ completedAt: '2026-12-05T16:00:00Z' }
		),
		task(
			'shared-task',
			'Shared dental reminder',
			{ undated: true },
			{
				calendarId: 'shared'
			}
		)
	];
}

interface Backend {
	items: Wire[];
	queries: string[];
	patches: { id: string; body: Record<string, unknown> }[];
	failedCalendars: string[];
	truncated: boolean;
	failSearch: boolean;
}

function startValue(item: Wire): number | null {
	return item.start === null
		? null
		: new Date(item.start.replace(/\[.*\]$/, '')).getTime();
}

async function mockBackend(page: Page): Promise<Backend> {
	const backend: Backend = {
		items: seed(),
		queries: [],
		patches: [],
		failedCalendars: [],
		truncated: false,
		failSearch: false
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({ json: { sources: [SOURCE], calendars: CALENDARS } })
	);
	await page.route(/\/api\/tasks(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: backend.items.filter((item) => item.task !== null)
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: backend.items.filter((item) => item.start !== null)
		})
	);
	await page.route(/\/api\/search\?/, (route) => {
		const query = new URL(route.request().url()).searchParams.get('q') ?? '';
		backend.queries.push(query);
		if (backend.failSearch)
			return route.fulfill({
				status: 502,
				json: { error: 'Search backend unavailable' }
			});
		const needle = query.trim().toLowerCase();
		const items = backend.items
			.filter((item) => item.title.toLowerCase().includes(needle))
			.sort((a, b) => {
				const aStart = startValue(a);
				const bStart = startValue(b);
				if (aStart === null || bStart === null) {
					if (aStart !== null) return 1;
					if (bStart !== null) return -1;
				} else if (aStart !== bStart) return bStart - aStart;
				return a.title.localeCompare(b.title);
			});
		return route.fulfill({
			json: {
				items,
				truncated: backend.truncated,
				failedCalendars: backend.failedCalendars
			}
		});
	});
	await page.route(/\/api\/items\/[^/?]+$/, (route) => {
		const request = route.request();
		const id = decodeURIComponent(
			new URL(request.url()).pathname.split('/').at(-1)!
		);
		const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
		backend.patches.push({ id, body });
		const index = backend.items.findIndex((item) => item.id === id);
		if (index < 0)
			return route.fulfill({ status: 404, json: { error: 'Not found' } });
		const current = backend.items[index]!;
		const next: Wire = body.status
			? {
					...current,
					task: {
						...current.task!,
						status: body.status as 'NEEDS-ACTION' | 'COMPLETED',
						completedAt: body.status === 'COMPLETED' ? NOW : null
					}
				}
			: current;
		backend.items[index] = next;
		return route.fulfill({ json: next });
	});
	return backend;
}

async function useFixedClock(page: Page): Promise<void> {
	await page.clock.install({ time: new Date(NOW) });
	await page.addInitScript(() => {
		if (localStorage.getItem('zkoyomi.general') !== null) return;
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 15
			})
		);
	});
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await expect(
		page.getByRole('button', { name: 'Settings', exact: true })
	).toBeEnabled();
}

function searchDialog(page: Page) {
	return page.getByRole('dialog', { name: 'Search entries' });
}

function searchInput(page: Page) {
	return searchDialog(page).getByRole('combobox', { name: 'Search entries' });
}

async function openSearch(page: Page, query: string) {
	await page.getByRole('button', { name: 'Search entries' }).click();
	await expect(searchInput(page)).toBeFocused();
	await searchInput(page).fill(query);
	await expect(searchDialog(page).getByRole('option').first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await useFixedClock(page);
});

test('opens from the toolbar or the slash shortcut and lists matches with type markers', async ({
	page
}) => {
	const backend = await mockBackend(page);
	await open(page, '/');
	await openSearch(page, 'dental');
	expect(backend.queries).toEqual(['dental']);
	const dialog = searchDialog(page);
	const options = dialog.getByRole('option');
	await expect(options.locator('.result-title')).toHaveText([
		'Book dental cleaning',
		'Shared dental reminder',
		'Zhi Dental Appointment',
		'Dental forms',
		'Dental insurance claim',
		'Dental Checkup'
	]);
	await expect(options.nth(0).getByRole('checkbox')).toBeEnabled();
	await expect(options.nth(0).locator('.result-when')).toHaveText('');
	await expect(options.nth(1).getByRole('checkbox')).toBeDisabled();
	await expect(options.nth(2).locator('.event-dot')).toBeVisible();
	await expect(options.nth(2).locator('.result-when')).toHaveText(
		'Feb 16, 2027, 9:15 AM'
	);
	await expect(options.nth(2)).toHaveCSS('--calendar-color', '#3a7bd5');
	await expect(options.nth(4)).toHaveClass(/completed/);
	await expect(options.nth(4).getByRole('checkbox')).toBeChecked();
	await expect(options.nth(5).locator('.result-when')).toHaveText(
		'Dec 1, 2018, 10:00 AM'
	);
	await expect(options.nth(5)).toHaveCSS('--calendar-color', '#d6409f');
	await expect(options.first()).toHaveAttribute('aria-selected', 'true');

	await searchInput(page).fill('   ');
	await expect(options).toHaveCount(0);
	await expect(dialog.getByRole('status')).toHaveCount(0);
	expect(backend.queries).toEqual(['dental']);

	await searchInput(page).fill('nothing here');
	await expect(dialog.getByRole('status')).toHaveText(
		'No entries match “nothing here”.'
	);

	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(
		page.getByRole('button', { name: 'Search entries' })
	).toBeFocused();

	await page.getByRole('heading', { level: 1 }).click();
	await page.keyboard.press('/');
	await expect(searchInput(page)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
});

test('ignores the shortcut while typing and in task views', async ({
	page
}) => {
	await mockBackend(page);
	await open(page, '/tasks/today');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today');
	await expect(
		page.getByRole('button', { name: 'Search entries' })
	).toHaveCount(0);
	await page.getByRole('heading', { level: 1 }).click();
	await page.keyboard.press('/');
	await expect(searchDialog(page)).toHaveCount(0);

	await open(page, '/');
	await expect(
		page.getByRole('button', { name: 'Search entries' })
	).toBeVisible();
	await page.getByRole('heading', { level: 1 }).click();
	await page.keyboard.press('c');
	const title = page.getByLabel('Title', { exact: true });
	await expect(title).toBeFocused();
	await page.keyboard.type('a/b');
	await expect(title).toHaveValue('a/b');
	await expect(searchDialog(page)).toHaveCount(0);
});

test('completes and reopens a task from the results without closing', async ({
	page
}) => {
	const backend = await mockBackend(page);
	await open(page, '/');
	await openSearch(page, 'dental forms');
	const dialog = searchDialog(page);
	const row = dialog.getByRole('option').first();
	await row.getByRole('checkbox', { name: 'Complete Dental forms' }).click();
	await expect(row).toHaveClass(/completed/);
	await expect(
		row.getByRole('checkbox', { name: 'Mark Dental forms as not completed' })
	).toBeChecked();
	expect(backend.patches).toEqual([
		{
			id: 'forms',
			body: expect.objectContaining({ status: 'COMPLETED', scope: 'series' })
		}
	]);
	await expect(dialog).toBeVisible();
	await expect(searchInput(page)).toHaveValue('dental forms');

	await row
		.getByRole('checkbox', { name: 'Mark Dental forms as not completed' })
		.click();
	await expect(row).not.toHaveClass(/completed/);
	expect(backend.patches.at(-1)?.body).toMatchObject({
		status: 'NEEDS-ACTION'
	});

	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('checkbox', { name: 'Complete Dental forms' })
	).toBeVisible();
});

test('navigates to a dated result in another year and opens its editor', async ({
	page
}) => {
	await mockBackend(page);
	await open(page, '/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'December 7, 2026 – December 13, 2026'
	);
	await openSearch(page, 'zhi');
	await searchInput(page).press('Enter');
	await expect(searchDialog(page)).toBeHidden();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'February 15, 2027 – February 21, 2027'
	);
	await expect(page.getByLabel('Calendar view')).toHaveValue('week');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue(
		'Zhi Dental Appointment'
	);
	await expect(page.locator('[data-item-id="zhi"]')).toBeInViewport();
});

test('navigates to a recurring result and keyboard-selected rows', async ({
	page
}) => {
	await mockBackend(page);
	await open(page, '/');
	await page.getByLabel('Calendar view').selectOption('day');
	await openSearch(page, 'e');
	const options = searchDialog(page).getByRole('option');
	const standup = options.filter({ hasText: 'Weekly standup' });
	await expect(standup.getByLabel('Repeats')).toBeVisible();
	const index = await options.evaluateAll((nodes) =>
		nodes.findIndex((node) => node.textContent?.includes('Weekly standup'))
	);
	for (let step = 0; step < index; step += 1) {
		await searchInput(page).press('ArrowDown');
	}
	await expect(standup).toHaveAttribute('aria-selected', 'true');
	await searchInput(page).press('Enter');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Tuesday, December 8, 2026'
	);
	await expect(page.getByLabel('Calendar view')).toHaveValue('day');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue(
		'Weekly standup'
	);
});

test('navigates to an undated task in Inbox', async ({ page }) => {
	await mockBackend(page);
	await open(page, '/');
	await openSearch(page, 'book dental');
	await searchDialog(page)
		.getByRole('button', { name: /Book dental cleaning/ })
		.click();
	await expect(page).toHaveURL(/\/tasks\/inbox$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor.getByRole('textbox', { name: 'Title' })).toHaveValue(
		'Book dental cleaning'
	);
	await expect(page.locator('[data-task-id="cleaning"]')).toHaveClass(
		/editing/
	);
});

test('reports partial provider failures, truncation, and errors', async ({
	page
}) => {
	const backend = await mockBackend(page);
	backend.failedCalendars = ['Shared'];
	backend.truncated = true;
	await open(page, '/');
	await openSearch(page, 'dental');
	const dialog = searchDialog(page);
	await expect(dialog.getByRole('status')).toContainText([
		'Some calendars could not be searched: Shared',
		'Showing the first 6 matches. Refine your search to see more.'
	]);
	backend.failSearch = true;
	await searchInput(page).fill('dental x');
	await expect(dialog.getByRole('alert')).toHaveText(
		'Search backend unavailable'
	);
	await expect(dialog.getByRole('option')).toHaveCount(0);
});
