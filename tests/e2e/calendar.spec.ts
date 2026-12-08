import { expect, test } from '@playwright/test';
import { Temporal } from 'temporal-polyfill';

test.describe('time axis labels', () => {
	test.use({ locale: 'en-CA' });

	test('uses uppercase AM and PM without locale-specific punctuation', async ({
		page
	}) => {
		await page.goto('/');
		const labels = page.locator('.hour-label');
		await expect(labels).toHaveCount(24);
		await expect(labels.nth(0)).toHaveText('');
		await expect(labels.nth(1)).toHaveText('1 AM');
		await expect(labels.nth(11)).toHaveText('11 AM');
		await expect(labels.nth(12)).toHaveText('12 PM');
		await expect(labels.nth(13)).toHaveText('1 PM');
		await expect(labels.nth(23)).toHaveText('11 PM');
	});
});

test('collapses the desktop sidebar without changing calendar state', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	let writes = 0;
	await page.route(/\/api\/items(?:\?.*)?$/, async (route) => {
		if (route.request().method() !== 'GET') writes += 1;
		await route.continue();
	});
	await page.goto('/');
	const sidebar = page.getByRole('complementary', { name: 'Calendars' });
	await expect(
		sidebar.getByRole('link', { name: 'ZKoyomi home' })
	).toBeVisible();
	const sidebarBox = (await sidebar.boundingBox())!;
	const panelBox = (await page.locator('.calendar-panel').boundingBox())!;
	const toolbarBox = (await page.locator('.toolbar').boundingBox())!;
	expect(sidebarBox.y).toBe(0);
	expect(sidebarBox.x + sidebarBox.width).toBeCloseTo(toolbarBox.x, 0);
	expect(panelBox.x).toBeCloseTo(toolbarBox.x, 0);
	const toggleBox = (await page
		.getByRole('button', { name: 'Close sidebar' })
		.boundingBox())!;
	const dateBox = (await page.locator('.toolbar h1').boundingBox())!;
	expect(toggleBox.x - toolbarBox.x).toBeCloseTo(
		dateBox.x - toggleBox.x - toggleBox.width,
		0
	);
	for (const selector of [
		'.sidebar-toggle',
		'.date-navigation',
		'.view-select',
		'.settings-button',
		'.view-switch'
	]) {
		expect((await page.locator(selector).boundingBox())!.height).toBe(28);
	}
	const calendar = sidebar.getByRole('link', {
		name: 'Calendar',
		exact: true
	});
	const tasks = sidebar.getByRole('link', { name: 'Tasks', exact: true });
	await expect(calendar).toHaveAttribute('aria-current', 'page');
	await expect(tasks).not.toHaveAttribute('aria-current');
	await expect(tasks).toHaveAttribute('href', '/tasks/today');
	await expect(sidebar.getByRole('heading', { name: 'Calendars' })).toHaveCount(
		0
	);
	await calendar.click();
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	expect(writes).toBe(0);
	const checkbox = sidebar.getByRole('checkbox', {
		name: 'Calendar',
		exact: true
	});
	await checkbox.uncheck();
	const heading = await page.locator('.toolbar h1').innerText();
	await page.getByRole('button', { name: 'Close sidebar' }).click();
	const toggle = page.getByRole('button', { name: 'Open sidebar' });
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(sidebar).toBeHidden();
	expect(
		(await page.locator('.calendar-panel').boundingBox())!.width
	).toBeGreaterThan(panelBox.width);
	await toggle.focus();
	await page.keyboard.press('Enter');
	await expect(
		page.getByRole('button', { name: 'Close sidebar' })
	).toHaveAttribute('aria-expanded', 'true');
	await expect(checkbox).not.toBeChecked();
	await expect(page.locator('.toolbar h1')).toHaveText(heading);
	await expect(page.getByLabel('Calendar view')).toHaveValue('week');
	await checkbox.check();
});

test('opens the mobile sidebar as a dismissible drawer', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await page.goto('/');
	const sidebar = page.locator('#calendar-sidebar');
	const toggle = page.getByRole('button', { name: 'Open sidebar' });
	await expect(sidebar).toBeHidden();
	await toggle.click();
	await expect(sidebar).toBeVisible();
	const toolbarBox = (await page.locator('.toolbar').boundingBox())!;
	const drawerBox = (await sidebar.boundingBox())!;
	const toggleBox = (await page
		.getByRole('button', { name: 'Close sidebar' })
		.boundingBox())!;
	const dateBox = (await page.locator('.toolbar h1').boundingBox())!;
	expect(toggleBox.x - toolbarBox.x).toBeCloseTo(
		dateBox.x - toggleBox.x - toggleBox.width,
		0
	);
	expect(drawerBox.y).toBeGreaterThanOrEqual(toolbarBox.y + toolbarBox.height);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth)
	).toBeLessThanOrEqual(375);
	const checkbox = sidebar.getByRole('checkbox', {
		name: 'Calendar',
		exact: true
	});
	await expect(checkbox).toBeVisible();
	await checkbox.uncheck();
	await page.keyboard.press('Escape');
	await expect(sidebar).toBeHidden();
	await expect(
		page.getByRole('button', { name: 'Open sidebar' })
	).toBeFocused();
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await expect(checkbox).not.toBeChecked();
	await checkbox.check();
	await page.getByRole('button', { name: 'Close sidebar' }).focus();
	await page.keyboard.press('c');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	await expect(sidebar).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sidebar).toBeHidden();
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await expect(sidebar).toBeHidden();
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('button', { name: 'Settings', exact: true })
	).toBeFocused();
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await page.locator('.toolbar h1').click();
	await expect(sidebar).toBeHidden();
	await page.setViewportSize({ width: 1280, height: 800 });
	await expect(sidebar).toBeVisible();
	await checkbox.focus();
	await page.setViewportSize({ width: 375, height: 800 });
	await expect(sidebar).toBeHidden();
	await expect(
		page.getByRole('button', { name: 'Open sidebar' })
	).toBeFocused();
});

test('scrolls long calendar lists within the mobile drawer', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 600 });
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'source', provider: 'caldav', name: 'Source' }],
				calendars: Array.from({ length: 20 }, (_, index) => ({
					id: `calendar-${index}`,
					sourceId: 'source',
					name: `Calendar ${index}`,
					color: '#345678',
					readOnly: false,
					supports: { events: true, tasks: true },
					visible: true
				}))
			}
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({ json: [] })
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	const sidebar = page.locator('#calendar-sidebar');
	await expect(
		sidebar.getByRole('checkbox', { name: 'Calendar 19' })
	).toBeVisible();
	expect(
		await sidebar.evaluate(
			(element) => element.scrollHeight > element.clientHeight
		)
	).toBe(true);
	await sidebar
		.getByRole('checkbox', { name: 'Calendar 19' })
		.scrollIntoViewIfNeeded();
	expect(
		await sidebar.evaluate((element) => element.scrollTop)
	).toBeGreaterThan(0);
	await expect(
		page.getByRole('button', { name: 'Close sidebar' })
	).toBeVisible();
});

test('renders the seeded calendar and switches between calendar views', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/');
	await expect(page).toHaveTitle('ZKoyomi');
	await expect(page.locator('.day-heading')).toHaveCount(7);
	const calendarList = page.getByRole('complementary', { name: 'Calendars' });
	await expect(calendarList.getByRole('checkbox')).toHaveCount(1);
	await expect(
		calendarList.getByRole('checkbox', { name: 'Calendar' })
	).toBeChecked();
	await expect(page.getByText('Planning session')).toBeVisible();
	await expect(page.getByText('Design review')).toBeVisible();
	await expect(page.getByText('Weekly team sync').first()).toBeVisible();
	await expect(page.getByText('Project offsite')).toBeVisible();
	await expect(page.getByText('Prepare agenda')).toBeVisible();
	await expect(page.getByText('Confirm venue')).toBeVisible();
	const timedTitle = page
		.getByRole('button', { name: /Planning session/ })
		.locator('.timed-title');
	const allDayTitle = page.getByRole('button', { name: 'Project offsite' });
	for (const title of [timedTitle, allDayTitle]) {
		await expect(title).toHaveCSS('font-size', '11px');
		await expect(title).toHaveCSS('font-weight', '400');
	}

	const planning = page.getByRole('button', { name: /Planning session/ });
	const review = page.getByRole('button', { name: /Design review/ });
	const planningBox = await planning.boundingBox();
	const reviewBox = await review.boundingBox();
	expect(planningBox).not.toBeNull();
	expect(reviewBox).not.toBeNull();
	expect(planningBox!.x).not.toBe(reviewBox!.x);

	const view = page.getByLabel('Calendar view');
	await expect(view).toHaveValue('week');
	const weekWidth = (await view.boundingBox())!.width;
	const toggleBounds = (await page
		.getByRole('button', { name: 'Close sidebar' })
		.boundingBox())!;
	const panelBounds = (await page.locator('.calendar-panel').boundingBox())!;
	expect(toggleBounds.x).toBeGreaterThan(panelBounds.x);
	await view.selectOption('day');
	await expect(page.locator('.day-heading')).toHaveCount(1);
	const dayWidth = (await view.boundingBox())!.width;
	await view.selectOption('three-day');
	await expect(page.locator('.day-heading')).toHaveCount(3);
	await expect(page).toHaveTitle('ZKoyomi');
	const threeDayWidth = (await view.boundingBox())!.width;
	expect(dayWidth).toBeLessThan(weekWidth);
	expect(weekWidth).toBeLessThan(threeDayWidth);
	await view.focus();
	await page.keyboard.press('ArrowDown');
	await expect(view).toHaveValue('week');
	await expect(page.locator('.day-heading')).toHaveCount(7);
	await view.selectOption('week');

	await view.evaluate((element) => (element as HTMLElement).blur());
	const initialHeading = await page.locator('h1').innerText();
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('h1')).not.toHaveText(initialHeading);
	await expect(page).toHaveTitle('ZKoyomi');
	const movedHeading = await page.locator('h1').innerText();
	await view.focus();
	await page.keyboard.press('t');
	await expect(page.locator('h1')).toHaveText(movedHeading);
	await expect(page.getByRole('button', { name: 'Today' })).toHaveText('Today');
	await view.evaluate((element) => (element as HTMLElement).blur());
	await page.keyboard.press('w');
	await expect(page.locator('.day-heading')).toHaveCount(7);
});

test('three-day navigation advances by three dates and Today preserves the view', async ({
	page
}) => {
	await page.clock.install({ time: new Date('2026-03-08T12:00:00Z') });
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 15
			})
		)
	);
	const requestedRanges: Array<{ from: string; to: string }> = [];
	await page.route(/\/api\/items(?:\?.*)?$/, (route) => {
		const url = new URL(route.request().url());
		const from = url.searchParams.get('from');
		const to = url.searchParams.get('to');
		if (from && to) requestedRanges.push({ from, to });
		return route.fulfill({ json: [] });
	});
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	const view = page.getByLabel('Calendar view');
	await view.selectOption('three-day');
	await expect(page.locator('.day-heading')).toHaveCount(3);
	await expect
		.poll(() =>
			requestedRanges.some(
				({ from, to }) =>
					from.startsWith('2026-03-05') && to.startsWith('2026-03-14')
			)
		)
		.toBe(true);
	await expect(page.locator('.day-heading strong')).toHaveText([
		'8',
		'9',
		'10'
	]);
	await page.getByRole('button', { name: 'Next range' }).click();
	await expect(page.locator('.day-heading strong')).toHaveText([
		'11',
		'12',
		'13'
	]);
	await page.getByRole('button', { name: 'Today' }).click();
	await expect(view).toHaveValue('three-day');
	await expect(page.locator('.day-heading strong')).toHaveText([
		'8',
		'9',
		'10'
	]);
});

test('three-day view preserves multi-day all-day bars and overflow', async ({
	page
}) => {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 15
			})
		)
	);
	const calendar = {
		id: 'all-day-calendar',
		sourceId: 'all-day-source',
		name: 'All day',
		color: '#345678',
		readOnly: false,
		supports: { events: true, tasks: false },
		visible: true
	};
	const item = (id: string, title: string, start: string, end: string) => ({
		id,
		calendarId: calendar.id,
		kind: 'event',
		title,
		allDay: true,
		start,
		end,
		etag: null,
		readOnly: false,
		recurrence: null,
		task: null
	});
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'all-day-source', provider: 'caldav', name: 'All day' }
				],
				calendars: [calendar]
			}
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: [
				item('span', 'Multi-day item', '2026-12-06', '2026-12-11'),
				item('one', 'First item', '2026-12-07', '2026-12-08'),
				item('two', 'Second item', '2026-12-07', '2026-12-08'),
				item('three', 'Overflow item', '2026-12-07', '2026-12-08')
			]
		})
	);
	await page.goto('/');
	await expect(
		page.getByRole('checkbox', { name: 'All day', exact: true })
	).toBeVisible();
	await page.getByLabel('Calendar view').selectOption('three-day');
	await expect(page.locator('.day-heading')).toHaveCount(3);

	const span = page.getByRole('button', { name: /Multi-day item/ });
	await expect(span).toBeVisible();
	await expect(span).toContainText('‹');
	await expect(span).toContainText('›');
	await expect(span).not.toContainText(/\d:\d{2}/);
	const overflowButton = page.locator('.overflow-button');
	await expect(overflowButton).toBeVisible();
	await overflowButton.click();
	await expect(page.locator('.overflow-popover')).toContainText(
		'Overflow item'
	);
});

for (const mode of ['week', 'three-day', 'day'] as const) {
	test(`keeps a creation gutter beside occupied items in ${mode} view`, async ({
		page
	}) => {
		await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
		await page.addInitScript(() =>
			localStorage.setItem(
				'zkoyomi.general',
				JSON.stringify({
					version: 1,
					firstDayOfWeek: 1,
					theme: 'system',
					timeZone: 'UTC',
					snapMinutes: 15
				})
			)
		);
		if (mode === 'three-day') {
			await page.setViewportSize({ width: 375, height: 800 });
		}
		const calendar = {
			id: 'gutter-calendar',
			sourceId: 'gutter-source',
			name: 'Gutter',
			color: '#345678',
			readOnly: false,
			supports: { events: true, tasks: true },
			visible: true
		};
		const occupiedItem = {
			id: 'occupied-item',
			calendarId: calendar.id,
			kind: 'event',
			title: 'Occupied time',
			allDay: false,
			start: '2026-12-07T09:00:00+00:00[UTC]',
			end: '2026-12-07T10:00:00+00:00[UTC]',
			etag: null,
			readOnly: false,
			recurrence: null,
			task: null
		};
		const occupiedTask = {
			...occupiedItem,
			id: 'occupied-task',
			kind: 'task',
			title: 'Occupied task',
			task: {
				status: 'NEEDS-ACTION',
				completedAt: null,
				timing: 'start-duration'
			}
		};
		const nextEvent = {
			...occupiedItem,
			id: 'next-event',
			title: 'Next event',
			start: '2026-12-07T10:00:00+00:00[UTC]',
			end: '2026-12-07T11:00:00+00:00[UTC]'
		};
		let writes = 0;
		await page.route('**/api/calendars', (route) =>
			route.fulfill({
				json: {
					sources: [
						{ id: 'gutter-source', provider: 'caldav', name: 'Gutter' }
					],
					calendars: [calendar]
				}
			})
		);
		await page.route(/\/api\/items(?:\?.*)?$/, (route) => {
			if (route.request().method() !== 'GET') writes += 1;
			return route.fulfill({ json: [occupiedItem, occupiedTask, nextEvent] });
		});

		await page.goto('/');
		await expect(
			page.getByRole('button', { name: /^Occupied time, / })
		).toBeVisible();
		if (mode !== 'week') {
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-heading')).toHaveCount(
				mode === 'day' ? 1 : 3
			);
		}
		if (mode === 'three-day') {
			const panelBounds = await page.locator('.calendar-panel').boundingBox();
			expect(panelBounds?.width).toBe(375);
			const toggleBounds = await page
				.getByRole('button', { name: 'Open sidebar' })
				.boundingBox();
			expect(toggleBounds?.x).toBeCloseTo(panelBounds!.x + 10, 0);
			await expect(
				page
					.getByRole('button', { name: /^Occupied task, / })
					.locator('.time-range')
			).toBeHidden();
		}
		await page.locator('.time-scroll').evaluate((element) => {
			element.scrollTop = 480;
		});
		const column = page.locator('.day-column').first();
		const item = page.getByRole('button', { name: /^Occupied time, / });
		await expect(column).toBeVisible();
		await expect(item).toBeVisible();
		const columnBounds = (await column.boundingBox())!;
		const areaBounds = (await column
			.locator('.timed-content-area')
			.boundingBox())!;
		expect(
			columnBounds.x + columnBounds.width - areaBounds.x - areaBounds.width
		).toBeCloseTo(16, 0);
		for (const title of ['Occupied time', 'Occupied task']) {
			const bounds = await page
				.getByRole('button', { name: new RegExp(`^${title}, `) })
				.boundingBox();
			expect(bounds).not.toBeNull();
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
				areaBounds.x + areaBounds.width
			);
		}
		const itemBounds = (await item.boundingBox())!;
		const nextEventBounds = (await page
			.getByRole('button', { name: /^Next event, / })
			.boundingBox())!;
		expect(nextEventBounds.y - (itemBounds.y + itemBounds.height)).toBeCloseTo(
			2,
			0
		);

		if (mode === 'three-day') {
			await page.setViewportSize({ width: 1280, height: 800 });
			await expect(
				page.getByRole('complementary', { name: 'Calendars' })
			).toBeVisible();
			await page.locator('.time-scroll').evaluate((element) => {
				element.scrollTop = 480;
			});
		}
		const interactionBounds = (await column.boundingBox())!;
		const gutterX = interactionBounds.x + interactionBounds.width - 8;
		const startY = interactionBounds.y + 555;
		await page.mouse.click(gutterX, startY);
		await expect(
			page.getByRole('complementary', { name: 'Entry editor' })
		).toBeVisible();
		await expect(page.getByLabel('Starts')).toHaveValue('2026-12-07T09:15');
		await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(
			'2026-12-07T09:45'
		);
		await page.keyboard.press('Escape');

		await page.mouse.move(gutterX, startY);
		await page.mouse.down();
		await page.mouse.move(gutterX, startY + 30, { steps: 3 });
		await page.mouse.up();

		await expect(
			page.getByRole('complementary', { name: 'Entry editor' })
		).toBeVisible();
		await expect(page.getByLabel('Starts')).toHaveValue('2026-12-07T09:15');
		await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(
			'2026-12-07T09:45'
		);
		expect(writes).toBe(0);
	});
}

test('keeps long Google and CalDAV calendar names from shrinking color markers', async ({
	page
}) => {
	const names = [
		'Google calendar with a very long name that wraps across the sidebar',
		'CalDAV collection with a very long name that wraps across the sidebar'
	];
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'google-source', provider: 'google', name: 'Google' },
					{ id: 'caldav-source', provider: 'caldav', name: 'CalDAV' }
				],
				calendars: names.map((name, index) => ({
					id: `calendar-${index}`,
					sourceId: index === 0 ? 'google-source' : 'caldav-source',
					name,
					color: index === 0 ? '#345678' : '#987654',
					readOnly: false,
					supports: { events: true, tasks: false },
					visible: true
				}))
			}
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({ json: [] })
	);
	await page.goto('/');

	for (const name of names) {
		const checkbox = page.getByRole('checkbox', { name, exact: true });
		await expect(checkbox).toBeVisible();
		const label = checkbox.locator('xpath=..');
		const dot = label.locator('.calendar-dot');
		const bounds = await dot.boundingBox();
		expect(bounds?.width).toBe(9);
		expect(bounds?.height).toBe(9);
		await checkbox.uncheck();
		await expect(checkbox).not.toBeChecked();
	}
});

test('creates, edits, and deletes an entry through the calendar editor', async ({
	page
}) => {
	const title = `Playwright entry ${Date.now()}`;
	const editedTitle = `${title} updated`;
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await page.keyboard.press('c');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	await page.getByLabel('Title').fill(title);
	await page
		.getByLabel('Calendar Calendar')
		.selectOption({ label: 'Calendar' });
	await page.getByLabel('Location').fill('Boardroom');
	await page
		.getByLabel('Description', { exact: true })
		.fill('Bring the project update');
	await page.getByRole('button', { name: 'Save' }).click();

	const created = page.getByRole('button', { name: title }).first();
	await expect(created).toBeVisible();
	await created.click();
	await expect(page.getByLabel('Location')).toHaveValue('Boardroom');
	await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
		'Bring the project update'
	);
	await page.getByLabel('Title').fill(editedTitle);
	await page.getByLabel('Location').fill('Conference room');
	await page.getByLabel('Description', { exact: true }).fill('');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);

	const edited = page.getByRole('button', { name: editedTitle }).first();
	await expect(edited).toBeVisible();
	await edited.click();
	await expect(page.getByLabel('Location')).toHaveValue('Conference room');
	await expect(page.getByLabel('Description', { exact: true })).toHaveValue('');
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await expect(edited).toHaveCount(0);
});

test('exposes Google event availability and visibility controls and saves them', async ({
	page
}) => {
	let createPayload: Record<string, unknown> | null = null;
	let patchPayload: Record<string, unknown> | null = null;
	let createdItem: Record<string, unknown> = {};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'google-source', provider: 'google', name: 'Google' },
					{ id: 'caldav-source', provider: 'caldav', name: 'CalDAV' }
				],
				calendars: [
					{
						id: 'google-calendar',
						sourceId: 'google-source',
						name: 'Google events',
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: false },
						capabilities: {
							location: 'read-write',
							description: 'read-write',
							timeZone: 'read-write',
							recurrence: 'read-write',
							reminders: 'read-write',
							availability: 'read-write',
							visibility: 'read-write',
							participants: 'read-only',
							participantNotifications: 'controllable'
						},
						visible: true
					},
					{
						id: 'caldav-tasks',
						sourceId: 'caldav-source',
						name: 'CalDAV tasks',
						color: '#546e7a',
						readOnly: false,
						supports: { events: false, tasks: true },
						capabilities: {
							location: 'read-write',
							description: 'read-write',
							timeZone: 'read-only',
							recurrence: 'read-only',
							reminders: 'unsupported',
							availability: 'unsupported',
							visibility: 'unsupported',
							participants: 'unsupported',
							participantNotifications: 'uncontrolled'
						},
						visible: true
					}
				]
			}
		})
	);
	await page.route('**/api/items**', async (route) => {
		if (route.request().method() === 'POST') {
			const payload = route.request().postDataJSON();
			createPayload = payload;
			createdItem = {
				...payload,
				id: 'google-entry',
				timeZone: 'America/New_York',
				readOnly: false,
				etag: '"v1"',
				recurrence: null,
				task: null
			};
			await route.fulfill({
				status: 201,
				json: createdItem
			});
			return;
		}
		if (route.request().method() === 'PATCH') {
			const payload = route.request().postDataJSON();
			patchPayload = payload;
			createdItem = { ...createdItem, ...payload, etag: '"v2"' };
			await route.fulfill({ json: createdItem });
			return;
		}
		await route.fulfill({ json: [] });
	});

	await page.goto('/');
	await expect(
		page.getByRole('checkbox', { name: 'Google events' })
	).toBeVisible();
	await page.keyboard.press('c');
	await page.getByLabel('Title').fill('Google event');
	await page.getByLabel('Availability').selectOption('free');
	await page.getByLabel('Visibility').selectOption('private');
	await page.getByLabel('Type').selectOption('task');
	await expect(page.getByLabel('Availability')).toHaveCount(0);
	await expect(page.getByLabel('Visibility')).toHaveCount(0);
	await expect(page.getByLabel('Completed')).toBeVisible();
	await page.getByLabel('Type').selectOption('event');
	await expect(page.getByLabel('Availability')).toBeVisible();
	await expect(page.getByLabel('Visibility')).toBeVisible();
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(
		page.getByRole('button', { name: 'Google event' }).first()
	).toBeVisible();
	expect(createPayload).toMatchObject({
		availability: 'free',
		visibility: 'private'
	});

	await page.getByRole('button', { name: 'Google event' }).first().click();
	const originalStart = Temporal.ZonedDateTime.from(String(createdItem.start));
	await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue(
		'America/New_York'
	);
	await expect(page.getByLabel('Starts')).toHaveValue(
		originalStart
			.withTimeZone('America/New_York')
			.toPlainDateTime()
			.toString()
			.slice(0, 16)
	);
	for (const timeZone of ['UTC', 'America/Vancouver', 'UTC']) {
		await page.getByLabel('Time zone', { exact: true }).selectOption(timeZone);
		await expect(page.getByLabel('Starts')).toHaveValue(
			originalStart
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16)
		);
	}
	await expect(page.getByLabel('Availability')).toHaveValue('free');
	await expect(page.getByLabel('Visibility')).toHaveValue('private');
	await page.getByLabel('Availability').selectOption('busy');
	await page.getByLabel('Visibility').selectOption('public');
	await page.getByRole('button', { name: 'Save' }).click();
	expect(patchPayload).toMatchObject({
		availability: 'busy',
		visibility: 'public',
		timeZone: 'UTC'
	});
	expect(
		Temporal.ZonedDateTime.from(String(createdItem.start)).epochNanoseconds
	).toBe(originalStart.epochNanoseconds);
});

test('keeps the editor draft visible and closes it from an outside click', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');

	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	const draft = page.locator('[data-draft-preview]').first();
	await expect(editor).toBeVisible();
	await expect(draft).toBeVisible();
	await expect(draft).toHaveText('Draft');
	await page.getByLabel('Title').fill('Visible unsaved draft');
	await expect(draft).toHaveText('Visible unsaved draft');
	const validStart = await page.getByLabel('Starts').inputValue();
	const validEnd = await page.getByLabel('Ends').inputValue();
	await page.getByLabel('Starts').fill(validEnd);
	await expect(page.getByRole('alert')).toHaveText(
		'End time must be after start time.'
	);
	await expect(draft).toHaveText('Visible unsaved draft');
	await page.getByLabel('Starts').fill(validStart);
	await expect(page.getByRole('alert')).toHaveCount(0);

	const editorBounds = await editor.boundingBox();
	expect(editorBounds).not.toBeNull();
	expect(editorBounds!.width).toBeLessThanOrEqual(380);
	expect(
		await editor.evaluate(
			(element) => element.scrollWidth <= element.clientWidth
		)
	).toBe(true);
	expect(editorBounds!.height).toBeLessThanOrEqual(620);
	expect(editorBounds!.x).toBeGreaterThanOrEqual(0);
	expect(editorBounds!.y).toBeGreaterThanOrEqual(0);

	await page.locator('h1').click();
	await expect(editor).toHaveCount(0);
	await expect(draft).toHaveCount(0);
});

test('uses a centered fallback for off-screen keyboard drafts and restores focus', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.getByRole('button', { name: 'Previous range' }).click();
	await page.locator('.time-scroll').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	const trigger = page.getByRole('button', { name: 'Previous range' });
	await trigger.focus();
	await page.keyboard.press('c');

	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	await expect(editor).toHaveAttribute('data-position-mode', 'fallback');
	const bounds = await editor.boundingBox();
	const viewport = page.viewportSize();
	expect(bounds).not.toBeNull();
	expect(viewport).not.toBeNull();
	expect(
		Math.abs(bounds!.x + bounds!.width / 2 - viewport!.width / 2)
	).toBeLessThan(2);
	await page.keyboard.press('Escape');
	await expect(editor).toHaveCount(0);
	await expect(trigger).toBeFocused();
});

test('uses a viewport fallback when an anchored entry scrolls away', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.getByRole('button', { name: /Planning session/ }).click();

	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	await expect(editor).toHaveAttribute('data-position-mode', 'anchored');
	await page.locator('.time-scroll').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	await expect(editor).toHaveAttribute('data-position-mode', 'fallback');

	await page.setViewportSize({ width: 600, height: 700 });
	const bounds = await editor.boundingBox();
	expect(bounds).not.toBeNull();
	expect(bounds!.x).toBeGreaterThanOrEqual(0);
	expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(600);
	expect(bounds!.y).toBeGreaterThanOrEqual(0);
	expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(700);
});

test('rejects a draft type when no writable destination calendar supports it', async ({
	page
}) => {
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'events-source', provider: 'caldav', name: 'Calendar' }
				],
				calendars: [
					{
						id: 'events-calendar',
						sourceId: 'events-source',
						name: 'Calendar',
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: false },
						visible: true
					}
				]
			}
		})
	);
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');
	await page.getByLabel('Type').selectOption('task');
	await expect(page.getByRole('alert')).toHaveText(
		'No writable calendar supports tasks.'
	);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		'Choose a writable calendar that supports tasks.'
	);
});

test('keeps the editor open and shows an API error when creation fails', async ({
	page
}) => {
	await page.route(/\/api\/items(?:\?.*)?$/, async (route) => {
		if (route.request().method() === 'POST') {
			await route.fulfill({
				status: 403,
				json: { error: 'Calendar is read-only' }
			});
			return;
		}
		await route.continue();
	});

	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');
	await page.getByLabel('Title').fill('Rejected entry');
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(page.getByRole('alert')).toHaveText('Calendar is read-only');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
});

test('keeps read-only item controls disabled and closes the editor on Escape', async ({
	page
}) => {
	const start = new Date();
	start.setHours(10, 0, 0, 0);
	const end = new Date(start.getTime() + 60 * 60_000);
	const calendarId = 'readonly-calendar';
	const zoned = (value: Date) =>
		value.toISOString().replace(/Z$/, '+00:00[UTC]');

	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'readonly-source', provider: 'caldav', name: 'Read only' }
				],
				calendars: [
					{
						id: calendarId,
						sourceId: 'readonly-source',
						name: 'Read-only',
						color: '#123456',
						readOnly: true,
						supports: { events: true, tasks: false },
						visible: true
					}
				]
			}
		})
	);
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: [
				{
					id: 'readonly-item',
					calendarId,
					kind: 'event',
					title: 'Read-only item',
					allDay: false,
					start: zoned(start),
					end: zoned(end),
					readOnly: true,
					etag: null,
					recurrence: null,
					task: null
				}
			]
		})
	);

	await page.goto('/');
	const item = page.getByRole('button', { name: 'Read-only item' });
	await expect(item).toBeVisible();
	await item.click();

	await expect(page.getByLabel('Title')).toBeDisabled();
	await expect(page.locator('#entry-calendar')).toBeDisabled();
	await expect(page.getByLabel('All day')).toBeDisabled();
	await expect(page.getByLabel('Starts')).toBeDisabled();
	await expect(page.getByLabel('Ends')).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Delete entry' })).toHaveCount(
		0
	);
	await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
});

test('saves entries scheduled more than a day in the past', async ({
	page
}) => {
	const title = `Backdated event ${Date.now()}`;
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');
	const dates = await page.evaluate(() => {
		const start = new Date();
		start.setDate(start.getDate() - 3);
		start.setHours(17, 30, 0, 0);
		const end = new Date(start);
		end.setHours(20, 30, 0, 0);
		const inputValue = (date: Date) =>
			new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
				.toISOString()
				.slice(0, 16);
		return { start: inputValue(start), end: inputValue(end) };
	});
	await page.getByLabel('Title').fill(title);
	await page.getByLabel('Starts').fill(dates.start);
	await page.getByLabel('Ends').fill(dates.end);

	const createResponse = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' &&
			response.url().endsWith('/api/items')
	);
	await page.getByRole('button', { name: 'Save' }).click();
	const response = await createResponse;
	expect(response.status()).toBe(201);
	const created = (await response.json()) as { id: string; title: string };
	expect(created.title).toBe(title);
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	const backdatedEvent = page.getByRole('button', { name: title });
	if (!(await backdatedEvent.isVisible())) {
		await page.getByRole('button', { name: 'Previous range' }).click();
	}
	await expect(backdatedEvent).toBeVisible();
	await backdatedEvent.click();
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await expect(backdatedEvent).toHaveCount(0);
});

test('persists calendar visibility and zoom preferences', async ({ page }) => {
	await page.goto('/');
	const tasks = page.getByRole('checkbox', { name: 'Calendar' });
	await expect(tasks).toBeVisible();
	await tasks.uncheck();
	await page.locator('.time-scroll').dispatchEvent('wheel', {
		deltaY: 1000,
		ctrlKey: true,
		cancelable: true
	});
	const grid = page.locator('.time-grid');
	await expect(grid).toHaveCSS('--px-per-min', '0.5');

	await page.reload();
	await expect(
		page.getByRole('checkbox', { name: 'Calendar' })
	).not.toBeChecked();
	await expect(grid).toHaveCSS('--px-per-min', '0.5');
	await expect(page.locator('.hour-label')).toHaveCount(12);
});

test('click and keyboard shortcuts open default-length drafts', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	const allDayLabel = await page
		.locator('.all-day-cell')
		.first()
		.getAttribute('aria-label');
	expect(allDayLabel).not.toBeNull();
	const allDayDate = allDayLabel!.replace('Create all-day entry on ', '');
	await page.locator('.all-day-cell').first().click();
	await expect(page.getByLabel('All day')).toBeChecked();
	const allDayStart = await page.getByLabel('Starts').inputValue();
	const allDayEnd = await page.getByLabel('Ends (exclusive)').inputValue();
	expect(allDayStart).toBe(allDayDate);
	expect(
		new Date(`${allDayEnd}T00:00:00Z`).getTime() -
			new Date(`${allDayStart}T00:00:00Z`).getTime()
	).toBe(24 * 60 * 60_000);
	await page.keyboard.press('Escape');

	const scroll = await page.locator('.time-scroll').boundingBox();
	const day = await page.locator('.day-column').nth(0).boundingBox();
	expect(scroll).not.toBeNull();
	expect(day).not.toBeNull();
	await page.mouse.click(day!.x + day!.width / 2, scroll!.y + 120);

	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	const start = await page.getByLabel('Starts').inputValue();
	const end = await page.getByLabel('Ends').inputValue();
	expect(new Date(end).getTime() - new Date(start).getTime()).toBe(30 * 60_000);
	const title = page.getByLabel('Title');
	const rangeTitle = await page.locator('h1').innerText();
	await title.fill('Shortcut is ignored while typing');
	await title.focus();
	await page.keyboard.press('t');
	await expect(page.locator('h1')).toHaveText(rangeTitle);
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);

	await page.locator('h1').click();
	await page.keyboard.press('c');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	await page.keyboard.press('Escape');
});

test('completes and deletes a task through the calendar', async ({ page }) => {
	const title = `Playwright task ${Date.now()}`;

	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.keyboard.press('c');
	await page.getByLabel('Title').fill(title);
	await page.getByLabel('Type').selectOption('task');
	await page
		.getByLabel('Calendar Calendar')
		.selectOption({ label: 'Calendar' });
	await page.getByRole('button', { name: 'Save' }).click();

	const completion = page.getByRole('checkbox', {
		name: `Complete ${title}`
	});
	await expect(completion).toBeVisible();
	const taskBlock = page.getByRole('button', {
		name: new RegExp(`^${title}, `)
	});
	await expect(taskBlock.locator('.time-range')).toBeHidden();
	await expect(taskBlock).toHaveAttribute(
		'aria-label',
		new RegExp(`^${title}, \\d{1,2}:\\d{2}(am|pm) - \\d{1,2}:\\d{2}(am|pm)$`)
	);
	await completion.check();
	await expect(completion).toBeChecked();
	await page.reload();
	await expect(
		page.getByRole('checkbox', { name: `Complete ${title}` })
	).toBeChecked();

	const refreshedTaskBlock = page
		.locator('.timed-item')
		.filter({ has: page.getByRole('checkbox', { name: `Complete ${title}` }) });
	await refreshedTaskBlock.focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('#entry-kind')).toHaveCount(0);
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await expect(page.getByText(title)).toHaveCount(0);
});

for (const kind of ['event', 'task'] as const) {
	test(`preserves a dragged ${kind}'s time when adding a description in a non-UTC zone`, async ({
		page
	}) => {
		await page.addInitScript(() =>
			localStorage.setItem(
				'zkoyomi.general',
				JSON.stringify({
					version: 1,
					firstDayOfWeek: 1,
					theme: 'system',
					timeZone: 'America/Vancouver',
					snapMinutes: 15
				})
			)
		);
		await page.goto('/');
		await expect(
			page.getByRole('checkbox', { name: 'Calendar', exact: true })
		).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Planning session' })
		).toHaveCount(1);
		await expect(page.getByRole('status')).toHaveCount(0);
		const scroll = (await page.locator('.time-scroll').boundingBox())!;
		const day = (await page.locator('.day-column').first().boundingBox())!;
		const x = day.x + day.width - 8;
		const y = scroll.y + 140;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y + 45, { steps: 4 });
		await page.mouse.up();
		const start = await page.getByLabel('Starts').inputValue();
		const end = await page.getByLabel('Ends', { exact: true }).inputValue();
		const title = `Zone drag ${kind} ${Date.now()}`;
		await page.getByLabel('Title').fill(title);
		if (kind === 'task') await page.getByLabel('Type').selectOption('task');
		const response = page.waitForResponse(
			(result) =>
				result.request().method() === 'POST' &&
				result.url().endsWith('/api/items')
		);
		await page.getByRole('button', { name: 'Save' }).click();
		const saved = await response;
		expect(saved.status()).toBe(201);
		const created = await saved.json();
		try {
			const draft = saved.request().postDataJSON();
			expect(draft.start).toMatch(
				new RegExp(`^${start}:00.*\\[America/Vancouver\\]$`)
			);
			expect(draft.end).toMatch(
				new RegExp(`^${end}:00.*\\[America/Vancouver\\]$`)
			);
			await page.reload();
			const item =
				kind === 'task'
					? page.locator('.timed-item').filter({
							has: page.getByRole('checkbox', { name: `Complete ${title}` })
						})
					: page.getByRole('button', { name: new RegExp(`^${title}, `) });
			await expect(item).toBeVisible();
			await item.focus();
			await page.keyboard.press('Enter');
			await expect(page.getByLabel('Starts')).toHaveValue(start);
			await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(end);
			const description = 'Added after creation\nKeep the original schedule.';
			await page.getByLabel('Description', { exact: true }).fill(description);
			const updateResponse = page.waitForResponse(
				(result) =>
					result.request().method() === 'PATCH' &&
					result.url().endsWith(`/api/items/${encodeURIComponent(created.id)}`)
			);
			await page.getByRole('button', { name: 'Save' }).click();
			const updated = await updateResponse;
			expect(updated.status()).toBe(200);
			expect(await updated.json()).toMatchObject({
				id: created.id,
				start: created.start,
				end: created.end,
				description
			});
			await expect(item).toBeVisible();
			await page.reload();
			await expect(item).toBeVisible();
			await item.focus();
			await page.keyboard.press('Enter');
			await expect(page.getByLabel('Description', { exact: true })).toHaveValue(
				description
			);
			await expect(page.getByLabel('Starts')).toHaveValue(start);
			await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(end);
		} finally {
			const deleted = await page.request.delete(
				`/api/items/${encodeURIComponent(created.id)}`
			);
			expect(deleted.status()).toBe(204);
		}
	});
}

for (const mode of ['week', 'three-day'] as const) {
	test(`drag-creates, moves, and resizes a timed entry in ${mode} view`, async ({
		page
	}) => {
		const title = `Playwright drag ${Date.now()}`;
		await page.goto('/');
		await expect(
			page.getByRole('checkbox', { name: 'Calendar' })
		).toBeVisible();
		if (mode === 'three-day') {
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-heading')).toHaveCount(3);
		}

		const scroll = await page.locator('.time-scroll').boundingBox();
		const firstDay = await page.locator('.day-column').nth(0).boundingBox();
		expect(scroll).not.toBeNull();
		expect(firstDay).not.toBeNull();
		const startX = firstDay!.x + firstDay!.width / 2;
		const startY = scroll!.y + 140;
		await page.mouse.move(startX, startY);
		await page.mouse.down();
		await page.mouse.move(startX, startY + 45, { steps: 4 });
		await page.mouse.up();

		await expect(
			page.getByRole('complementary', { name: 'Entry editor' })
		).toBeVisible();
		await page.getByLabel('Title').fill(title);
		await page.getByRole('button', { name: 'Save' }).click();

		const firstDayItem = page
			.locator('.day-column')
			.nth(0)
			.getByRole('button', { name: new RegExp(`^${title}, `) });
		await expect(firstDayItem).toBeVisible();
		const beforeResize = await firstDayItem.boundingBox();
		const secondDay = await page.locator('.day-column').nth(1).boundingBox();
		expect(beforeResize).not.toBeNull();
		expect(secondDay).not.toBeNull();
		const moveStartX = beforeResize!.x + beforeResize!.width / 2;
		const moveStartY = beforeResize!.y + beforeResize!.height / 2;
		await page.mouse.move(moveStartX, moveStartY);
		await page.mouse.down();
		await page.mouse.move(secondDay!.x + secondDay!.width / 2, moveStartY, {
			steps: 5
		});
		const moveResponse = page.waitForResponse(
			(response) =>
				response.request().method() === 'PATCH' &&
				response.url().includes('/api/items/')
		);
		await page.mouse.up();
		expect((await moveResponse).status()).toBe(200);

		const movedItem = page
			.locator('.day-column')
			.nth(1)
			.getByRole('button', { name: new RegExp(`^${title}, `) });
		await expect(movedItem).toBeVisible();
		await movedItem.click();
		const oldEnd = await page.getByLabel('Ends').inputValue();
		await page.keyboard.press('Escape');

		const movedBox = await movedItem.boundingBox();
		expect(movedBox).not.toBeNull();
		const resizeX = movedBox!.x + movedBox!.width / 2;
		const resizeY = movedBox!.y + movedBox!.height - 2;
		await page.mouse.move(resizeX, resizeY);
		await page.mouse.down();
		await page.mouse.move(resizeX, resizeY + 15, { steps: 2 });
		const resizeResponse = page.waitForResponse(
			(response) =>
				response.request().method() === 'PATCH' &&
				response.url().includes('/api/items/')
		);
		await page.mouse.up();
		expect((await resizeResponse).status()).toBe(200);
		await movedItem.click();
		const newEnd = await page.getByLabel('Ends').inputValue();
		expect(new Date(newEnd).getTime()).toBeGreaterThan(
			new Date(oldEnd).getTime()
		);
		await page.getByRole('button', { name: 'Delete entry' }).click();
		await expect(movedItem).toHaveCount(0);
	});
}
