import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.js';

const NOW = '2026-12-07T12:00:00Z';
const CALENDARS = [
	{
		id: 'caldav:one:YQ',
		sourceId: 'one',
		name: 'Work',
		color: '#4266a8',
		readOnly: false,
		supports: { events: true, tasks: true },
		visible: true,
		capabilities: { recurrence: 'read-write', reminders: 'read-write' }
	}
];

interface Backend {
	requests: { method: string; body: Record<string, unknown> }[];
	items: Record<string, unknown>[];
}

async function setup(page: Page): Promise<Backend> {
	const backend: Backend = { requests: [], items: [] };
	await page.setViewportSize({ width: 390, height: 844 });
	await page.clock.install({ time: new Date(NOW) });
	await page.addInitScript(() => {
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 15,
				defaultView: 'week'
			})
		);
	});
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'one', provider: 'caldav', name: 'Home server' }],
				calendars: CALENDARS
			}
		})
	);
	await page.route(/\/api\/tasks(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: backend.items.filter((item) => item.kind === 'task')
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) => {
		const request = route.request();
		if (request.method() === 'GET') {
			return route.fulfill({
				json: backend.items.filter((item) => item.start !== null)
			});
		}
		const body = request.postDataJSON() as Record<string, unknown>;
		backend.requests.push({ method: request.method(), body });
		const created = {
			id: `created-${backend.requests.length}`,
			calendarId: body.calendarId,
			kind: body.kind,
			title: body.title,
			allDay: body.allDay,
			start: body.start,
			end: body.end,
			readOnly: false,
			etag: null,
			recurrence: null,
			recurrenceRule: null,
			task:
				body.kind === 'task'
					? {
							status: 'NEEDS-ACTION',
							completedAt: null,
							timing: body.allDay ? 'date' : 'start-due',
							start: body.allDay ? body.start : body.start,
							due: body.allDay ? null : body.end
						}
					: null
		};
		backend.items.push(created);
		return route.fulfill({ status: 201, json: created });
	});
	return backend;
}

const dock = (page: Page) =>
	page.getByRole('navigation', { name: 'Quick access' });

test('the dock switches views, hides while scrolling down, and keeps the last hour reachable', async ({
	page
}) => {
	await setup(page);
	await page.goto('/');
	await expect(dock(page)).toBeVisible();
	await expect(
		dock(page).getByRole('link', { name: 'Calendar' })
	).toHaveAttribute('aria-current', 'page');
	await expect(page.locator('#calendar-sidebar .view-switch')).toBeHidden();

	await dock(page)
		.getByRole('link', { name: /^Tasks/ })
		.click({ timeout: 4000 });
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await expect(
		dock(page).getByRole('link', { name: /^Tasks/ })
	).toHaveAttribute('aria-current', 'page');
	await expect(page.locator('#calendar-sidebar')).toBeHidden();
	await dock(page)
		.getByRole('link', { name: 'Calendar' })
		.click({ timeout: 4000 });
	await expect(page).toHaveURL(/\/$/);

	const scroll = page.locator('.time-scroll');
	await scroll.hover({ position: { x: 200, y: 300 } });
	await page.mouse.wheel(0, 300);
	await expect(dock(page)).toHaveAttribute('data-hidden', 'true');
	await page.mouse.wheel(0, -150);
	await expect(dock(page)).not.toHaveAttribute('data-hidden', 'true');

	await page
		.getByRole('button', { name: 'Open sidebar' })
		.click({ timeout: 4000 });
	await expect(dock(page)).toHaveAttribute('data-hidden', 'true');
	await page
		.getByRole('button', { name: 'Close sidebar' })
		.click({ timeout: 4000 });
	await expect(dock(page)).not.toHaveAttribute('data-hidden', 'true');

	await scroll.hover({ position: { x: 200, y: 300 } });

	await page.mouse.wheel(0, 5000);
	await expect(dock(page)).toHaveAttribute('data-hidden', 'true');
	await expect
		.poll(() =>
			scroll.evaluate(
				(element) =>
					element.scrollHeight - element.clientHeight - element.scrollTop
			)
		)
		.toBe(0);
	await dock(page)
		.getByRole('button', { name: 'Add entry' })
		.focus({ timeout: 4000 });
	await expect(dock(page)).not.toHaveAttribute('data-hidden', 'true');
	const [label, dockBox] = await Promise.all([
		page.locator('.hour-label[data-hour="23"]').boundingBox(),
		dock(page).boundingBox()
	]);
	expect(label!.y + label!.height).toBeLessThanOrEqual(dockBox!.y);
});

test('the add sheet creates an event from the calendar and a task from Today', async ({
	page
}) => {
	const backend = await setup(page);
	await page.goto('/');
	await dock(page).getByRole('button', { name: 'Add entry' }).click();
	const sheet = page.getByRole('dialog', { name: 'Add entry' });
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('heading')).toHaveText('Add an event');
	const field = sheet.locator('[data-quick-add]');
	await expect(field).toBeFocused();
	await expect(dock(page)).toHaveAttribute('data-hidden', 'true');
	await field.fill('Lunch tomorrow 12:30 for 1h');
	await expect(sheet.locator('.chip')).toHaveText([
		/Date\s*Tomorrow/,
		/Time\s*12:30 PM/,
		/Duration\s*1 hour/
	]);
	await field.press('Enter');
	await expect(sheet).toBeHidden();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		calendarId: 'caldav:one:YQ',
		kind: 'event',
		title: 'Lunch',
		allDay: false,
		start: '2026-12-08T12:30:00+00:00[UTC]',
		end: '2026-12-08T13:30:00+00:00[UTC]'
	});
	await expect(page.locator('.day-heading')).toHaveCount(1);
	await expect(page.locator('.day-heading')).toContainText('8');
	await expect(page.getByRole('button', { name: /^Lunch/ })).toBeVisible();
	await expect(
		dock(page).getByRole('button', { name: 'Add entry' })
	).toBeFocused();

	await dock(page)
		.getByRole('link', { name: /^Tasks/ })
		.click();
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await dock(page).getByRole('button', { name: 'Add entry' }).click();
	await expect(sheet.getByRole('heading')).toHaveText('Add a task');
	await sheet.locator('[data-quick-add]').fill('Call plumber');
	await sheet.locator('[data-quick-add]').press('Enter');
	await expect(sheet).toBeHidden();
	expect(backend.requests.at(-1)?.body).toMatchObject({
		kind: 'task',
		title: 'Call plumber',
		allDay: true,
		start: '2026-12-07',
		end: '2026-12-08'
	});
	await expect(
		page
			.locator('[data-task-view]')
			.getByRole('button', { name: /^Call plumber/ })
	).toBeVisible();
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth)
	).toBeLessThanOrEqual(390);
});

test('the page never scrolls and no scroller rubber-bands', async ({
	page
}) => {
	await setup(page);
	await page.goto('/');
	await expect(page.locator('.time-grid')).toBeVisible();
	const check = () =>
		page.evaluate(() => {
			const root = document.scrollingElement!;
			const behaviour = (selector: string) => {
				const element = document.querySelector(selector);
				return element
					? getComputedStyle(element).getPropertyValue('overscroll-behavior-y')
					: 'absent';
			};
			return {
				pageScroll: root.scrollHeight - root.clientHeight,
				html: getComputedStyle(document.documentElement).getPropertyValue(
					'overscroll-behavior-y'
				),
				body: getComputedStyle(document.body).getPropertyValue(
					'overscroll-behavior-y'
				),
				sidebar: behaviour('.sidebar-shell'),
				workspace: behaviour('.workspace'),
				grid: behaviour('.time-scroll')
			};
		});
	const calendar = await check();
	expect(calendar.pageScroll).toBe(0);
	expect(calendar.html).toBe('none');
	expect(calendar.body).toBe('none');
	expect(calendar.sidebar).toBe('none');
	expect(calendar.workspace).toBe('none');
	expect(calendar.grid).toBe('none');

	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await expect(page.locator('#calendar-sidebar')).toBeVisible();
	expect((await check()).pageScroll).toBe(0);
	await page.getByRole('button', { name: 'Close sidebar' }).click();

	await dock(page)
		.getByRole('link', { name: /^Tasks/ })
		.click({ timeout: 4000 });
	await expect(page).toHaveURL(/\/tasks\/today$/);
	expect((await check()).pageScroll).toBe(0);
});
