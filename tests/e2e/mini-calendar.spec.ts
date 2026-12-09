import { expect, test } from './fixtures.js';
import type { Page } from '@playwright/test';

async function setup(page: Page, firstDayOfWeek = 1, timeZone = 'UTC') {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.addInitScript(
		({ firstDay, zone }) =>
			localStorage.setItem(
				'zkoyomi.general',
				JSON.stringify({
					version: 1,
					firstDayOfWeek: firstDay,
					theme: 'light',
					timeZone: zone,
					snapMinutes: 15
				})
			),
		{ firstDay: firstDayOfWeek, zone: timeZone }
	);
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'source', provider: 'caldav', name: 'Source' }],
				calendars: [
					{
						id: 'calendar',
						sourceId: 'source',
						name: 'Calendar',
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: true },
						visible: true
					}
				]
			}
		})
	);
	await page.route('**/api/tasks**', (route) => route.fulfill({ json: [] }));
}

async function dragToDate(page: Page, id: string, date: string) {
	const from = (await page
		.locator(`[data-item-id="${id}"]`)
		.first()
		.boundingBox())!;
	const to = (await page.locator(`[data-mini-date="${date}"]`).boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
		steps: 8
	});
}

test('navigates independently and jumps to a date', async ({ page }) => {
	await setup(page, 7);
	await page.route('**/api/items**', (route) => route.fulfill({ json: [] }));
	await page.goto('/');
	const mini = page.getByRole('region', { name: 'Month calendar' });
	await expect(mini).toBeVisible();
	await expect(mini.locator('.weekday').first()).toHaveAttribute(
		'aria-label',
		'Sun'
	);
	const heading = await page.locator('.toolbar h1').innerText();
	await mini.getByRole('button', { name: 'Next month' }).click();
	await expect(
		mini.getByRole('button', { name: /January 2027/ })
	).toBeVisible();
	await expect(page.locator('.toolbar h1')).toHaveText(heading);
	await page.getByLabel('Calendar view').selectOption('three-day');
	await mini.locator('[data-mini-date="2027-01-15"]').focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('.toolbar h1')).toContainText('January 15, 2027');
	await expect(page.locator('.day-heading')).toHaveCount(3);
	await mini.getByRole('button', { name: /Choose a date/ }).click();
	await mini.getByLabel('Jump to date').fill('2028-04-04');
	await expect(page.locator('.toolbar h1')).toContainText('April 4, 2028');
	await expect(mini.getByRole('button', { name: /April 2028/ })).toBeVisible();
	await page.getByRole('button', { name: 'Today' }).click();
	await expect(
		mini.getByRole('button', { name: /December 2026/ })
	).toBeVisible();
	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	await expect(mini).toHaveCount(0);
});

for (const kind of ['event', 'task', 'all-day'] as const) {
	test(`moves a ${kind} to a sidebar date preserving its schedule`, async ({
		page
	}) => {
		await setup(page);
		const allDay = kind === 'all-day';
		const item = {
			id: 'item',
			calendarId: 'calendar',
			kind: kind === 'task' ? 'task' : 'event',
			title: 'Move me',
			allDay,
			start: allDay ? '2026-12-07' : '2026-12-07T10:00:00+00:00[UTC]',
			end: allDay ? '2026-12-10' : '2026-12-07T11:00:00+00:00[UTC]',
			readOnly: false,
			etag: '"v1"',
			recurrence: null,
			task:
				kind === 'task'
					? {
							status: 'NEEDS-ACTION',
							completedAt: null,
							timing: 'start-due',
							start: '2026-12-07T10:00:00+00:00[UTC]',
							due: '2026-12-07T11:00:00+00:00[UTC]'
						}
					: null
		};
		let patch: Record<string, unknown> | null = null;
		await page.route('**/api/items**', (route) => {
			if (route.request().method() === 'PATCH') {
				patch = route.request().postDataJSON();
				return route.fulfill({ json: { ...item, ...patch } });
			}
			return route.fulfill({ json: [item] });
		});
		await page.goto('/');
		await expect(page.locator('[data-item-id="item"]').first()).toBeVisible();
		await dragToDate(page, 'item', '2026-12-20');
		await expect(page.locator('[data-mini-date="2026-12-20"]')).toHaveClass(
			/drop-target/
		);
		await page.mouse.up();
		await expect.poll(() => patch).not.toBeNull();
		expect(patch).toMatchObject({
			allDay,
			scope: 'series',
			start: allDay ? '2026-12-20' : '2026-12-20T10:00:00+00:00[UTC]',
			end: allDay ? '2026-12-23' : '2026-12-20T11:00:00+00:00[UTC]'
		});
	});
}

test('cancels a recurring sidebar move without a provider write', async ({
	page
}) => {
	await setup(page);
	let writes = 0;
	const item = {
		id: 'recurring',
		calendarId: 'calendar',
		kind: 'event',
		title: 'Recurring',
		allDay: false,
		start: '2026-12-07T10:00:00+00:00[UTC]',
		end: '2026-12-07T11:00:00+00:00[UTC]',
		readOnly: false,
		etag: '"v1"',
		recurrence: {
			seriesId: 'series',
			recurrenceId: '2026-12-07T10:00:00Z',
			isException: false
		},
		task: null
	};
	await page.route('**/api/items**', (route) => {
		if (route.request().method() === 'PATCH') writes++;
		return route.fulfill({ json: [item] });
	});
	await page.goto('/');
	const block = page.locator('[data-item-id="recurring"]').first();
	await expect(block).toBeVisible();
	await dragToDate(page, 'recurring', '2026-12-20');
	await page.keyboard.press('Escape');
	await page.mouse.up();
	expect(writes).toBe(0);
	await dragToDate(page, 'recurring', '2026-12-20');
	await page.mouse.up();
	const dialog = page.getByRole('dialog', { name: 'Edit recurring entry' });
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	expect(writes).toBe(0);
	await expect(block).toBeVisible();
});

for (const readOnly of [false, true]) {
	test(`${readOnly ? 'rejects read-only' : 'rolls back failed'} sidebar moves`, async ({
		page
	}) => {
		await setup(page);
		let writes = 0;
		const item = {
			id: 'item',
			calendarId: 'calendar',
			kind: 'event',
			title: 'Original',
			allDay: false,
			start: '2026-12-07T10:00:00+00:00[UTC]',
			end: '2026-12-07T11:00:00+00:00[UTC]',
			readOnly,
			etag: '"v1"',
			recurrence: null,
			task: null
		};
		await page.route('**/api/items**', (route) => {
			if (route.request().method() === 'PATCH') {
				writes++;
				return route.fulfill({
					status: 500,
					json: { error: 'Save failed' }
				});
			}

			return route.fulfill({ json: [item] });
		});
		await page.goto('/');
		const block = page.locator('[data-item-id="item"]').first();
		await expect(block).toBeVisible();
		await dragToDate(page, 'item', '2026-12-20');
		await page.mouse.up();
		if (readOnly) {
			expect(writes).toBe(0);
		} else {
			await expect(page.getByRole('status')).toContainText('Save failed');
			expect(writes).toBe(1);
		}
		await expect(block).toBeVisible();
	});
}

test('keeps the narrow drawer open while dragging from the grid', async ({
	page
}) => {
	await setup(page);
	await page.setViewportSize({ width: 650, height: 900 });
	const item = {
		id: 'item',
		calendarId: 'calendar',
		kind: 'event',
		title: 'Drawer move',
		allDay: false,
		// Narrow screens show only the focused day, so the item sits on today.
		start: '2026-12-07T10:00:00+00:00[UTC]',
		end: '2026-12-07T11:00:00+00:00[UTC]',
		readOnly: false,
		etag: '"v1"',
		recurrence: null,
		task: null
	};
	let patch: Record<string, unknown> | null = null;
	await page.route('**/api/items**', (route) => {
		if (route.request().method() === 'PATCH') {
			patch = route.request().postDataJSON();
			return route.fulfill({ json: { ...item, ...patch } });
		}
		return route.fulfill({ json: [item] });
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await expect(page.locator('[data-item-id="item"]').first()).toBeVisible();
	await dragToDate(page, 'item', '2026-12-20');
	await expect(page.locator('#calendar-sidebar')).toBeVisible();
	await page.mouse.up();
	await expect.poll(() => patch).not.toBeNull();
	expect(patch).toMatchObject({
		start: '2026-12-20T10:00:00+00:00[UTC]',
		end: '2026-12-20T11:00:00+00:00[UTC]'
	});
});

test('preserves local start and elapsed duration across a daylight-saving change', async ({
	page
}) => {
	await setup(page, 1, 'America/New_York');
	const item = {
		id: 'item',
		calendarId: 'calendar',
		kind: 'event',
		title: 'DST move',
		allDay: false,
		start: '2026-12-07T10:00:00-05:00[America/New_York]',
		end: '2026-12-07T11:00:00-05:00[America/New_York]',
		readOnly: false,
		etag: '"v1"',
		recurrence: null,
		task: null
	};
	let patch: Record<string, unknown> | null = null;
	await page.route('**/api/items**', (route) => {
		if (route.request().method() === 'PATCH') {
			patch = route.request().postDataJSON();
			return route.fulfill({ json: { ...item, ...patch } });
		}
		return route.fulfill({ json: [item] });
	});
	await page.goto('/');
	await expect(page.locator('[data-item-id="item"]').first()).toBeVisible();
	const next = page.getByRole('button', { name: 'Next month' });
	await next.click();
	await next.click();
	await next.click();
	await dragToDate(page, 'item', '2027-03-15');
	await page.mouse.up();
	await expect.poll(() => patch).not.toBeNull();
	expect(patch).toMatchObject({
		start: '2027-03-15T10:00:00-04:00[America/New_York]',
		end: '2027-03-15T11:00:00-04:00[America/New_York]'
	});
});
