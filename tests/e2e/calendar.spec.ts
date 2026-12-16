import { deleteItem, expect, test } from './fixtures.js';
import { Temporal } from 'temporal-polyfill';
import type { Locator, Page } from '@playwright/test';

/**
 * Waits until the scroll container's visible height has stopped changing,
 * so late-loading all-day rows cannot shift the fit after it is measured.
 */
async function settledClientHeight(scroll: Locator): Promise<number> {
	let previous = -1;
	let stableReads = 0;
	await expect
		.poll(
			async () => {
				const height = await scroll.evaluate((element) => element.clientHeight);
				stableReads = height === previous ? stableReads + 1 : 0;
				previous = height;
				return stableReads;
			},
			{ intervals: [150], timeout: 15_000 }
		)
		.toBeGreaterThanOrEqual(3);
	return previous;
}

/**
 * Resizes the viewport so the time grid's visible height is `minZoom * 1440`,
 * making the fit-to-height zoom floor exactly `minZoom`.
 */
async function fitViewportForMinZoom(page: Page, minZoom: number) {
	const scroll = page.locator('.time-scroll');
	await expect(scroll).toBeVisible();
	const viewport = page.viewportSize()!;
	const target = Math.round(minZoom * 1440);
	await expect
		.poll(
			async () => {
				const settled = await settledClientHeight(scroll);
				if (settled === target) return target;
				const fixedHeight = await scroll.evaluate(
					(element, height) => window.innerHeight - height,
					settled
				);
				await page.setViewportSize({
					width: viewport.width,
					height: fixedHeight + target
				});
				return settledClientHeight(scroll);
			},
			{ timeout: 30_000 }
		)
		.toBe(target);
}

test.describe('time axis labels', () => {
	test.use({ locale: 'en-CA', timezoneId: 'UTC' });

	test('shows live clocks for all configured zones below the month calendar @radicale', async ({
		page
	}) => {
		await page.clock.install({ time: new Date('2026-01-15T12:34:00Z') });
		await page.addInitScript(() => {
			localStorage.setItem(
				'zkoyomi.timeAxis',
				JSON.stringify({
					version: 1,
					timeZones: ['Asia/Tokyo'],
					collapsed: true
				})
			);
		});
		await page.goto('/');
		const card = page.getByRole('region', { name: 'Current times' });
		await expect(page.locator('.mini-calendar + .clock-card')).toBeVisible();
		await expect(page.locator('.display-zone')).toHaveAttribute(
			'aria-expanded',
			'false'
		);
		await expect(card.locator('dt')).toHaveText(['JST', 'UTC']);
		await expect(card.locator('dd')).toHaveText(['9:34 PM', '12:34 PM']);
		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		await page.getByLabel('Time format').selectOption('24-hour');
		await page.keyboard.press('Escape');
		await expect(card.locator('dd')).toHaveText(['21:34', '12:34']);
		await page.clock.fastForward(60_000);
		await expect(card.locator('dd')).toHaveText(['21:35', '12:35']);
	});

	test('uses uppercase AM and PM without locale-specific punctuation @radicale', async ({
		page
	}) => {
		await page.goto('/');
		const labels = page.locator('.hour-label');
		await expect(labels).toHaveCount(23);
		await expect(labels.nth(0)).toHaveText('1 AM');
		await expect(labels.nth(10)).toHaveText('11 AM');
		await expect(labels.nth(11)).toHaveText('12 PM');
		await expect(labels.nth(12)).toHaveText('1 PM');
		await expect(labels.nth(22)).toHaveText('11 PM');
	});

	test('stops at midnight with hidden edge labels and hourly dividers @radicale', async ({
		page
	}) => {
		await page.goto('/');
		await expect(page.getByRole('button', { name: 'Settings' })).toBeEnabled();
		await expect(
			page.locator('.all-day-grid').getByText('All day', { exact: true })
		).toHaveCount(0);
		const scroll = page.locator('.time-scroll');
		const labels = page.locator('.hour-label');
		const column = page.locator('.day-column').first();
		await fitViewportForMinZoom(page, 0.5);
		for (const zoomOut of [false, true]) {
			if (zoomOut) {
				await scroll.dispatchEvent('wheel', {
					deltaY: 1000,
					ctrlKey: true,
					cancelable: true
				});
				await expect(page.locator('.time-grid')).toHaveCSS(
					'--px-per-min',
					'0.5'
				);
			}
			await scroll.evaluate((element) => {
				element.scrollTop = 120;
			});
			await scroll.hover();
			await page.mouse.wheel(0, -2000);
			await expect
				.poll(() => scroll.evaluate((element) => element.scrollTop))
				.toBe(0);
			await expect(page.locator('.hour-label[data-hour="0"]')).toHaveCount(0);
			await expect(page.locator('.hour-label[data-hour="24"]')).toHaveCount(0);
			const hourHeight = zoomOut ? 30 : 60;
			await expect(column).toHaveCSS(
				'background-image',
				new RegExp(`${hourHeight}px\\)$`)
			);
			const [scrollBox, labelBox, columnBox] = await Promise.all([
				scroll.boundingBox(),
				labels.first().boundingBox(),
				column.boundingBox()
			]);
			expect(columnBox!.y).toBeCloseTo(scrollBox!.y, 0);
			expect(labelBox!.y).toBeGreaterThan(scrollBox!.y);
			expect(labelBox!.y + labelBox!.height).toBeLessThan(
				scrollBox!.y + scrollBox!.height
			);
			await scroll.evaluate((element) => {
				element.scrollTop = element.scrollHeight;
			});
			await expect(labels.last()).toBeInViewport({ ratio: 1 });
		}
	});

	test('reports a time-zone save failure without changing the collapse option @radicale', async ({
		page
	}) => {
		await page.addInitScript(() => {
			const setItem = Storage.prototype.setItem;
			Storage.prototype.setItem = function (key, value) {
				if (key === 'zkoyomi.timeAxis')
					throw new Error('Time-zone storage is full');
				return setItem.call(this, key, value);
			};
		});
		await page.goto('/');
		await expect(page.getByRole('button', { name: 'Settings' })).toBeEnabled();
		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		const settings = page.getByRole('dialog', {
			name: 'Settings',
			exact: true
		});
		await settings
			.getByRole('button', { name: 'Time zones', exact: true })
			.click();
		const collapse = settings.getByLabel('Collapse secondary time zones');
		await collapse.click();
		await expect(collapse).not.toBeChecked();
		await expect(settings.getByRole('alert')).toHaveText(
			'Time-zone storage is full'
		);
		await expect(page.locator('.display-zone')).toHaveAttribute(
			'aria-expanded',
			'true'
		);
	});

	test('adds, reorders, collapses, removes, and restores secondary time zones @radicale', async ({
		page
	}) => {
		await page.clock.setFixedTime(new Date('2026-01-15T12:00Z'));
		await page.goto('/');
		await expect(page.getByRole('button', { name: 'Settings' })).toBeEnabled();
		await expect(page.locator('.calendar-panel svg')).toHaveCount(0);
		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		const picker = page.getByRole('dialog', { name: 'Settings', exact: true });
		await picker
			.getByRole('button', { name: 'Time zones', exact: true })
			.click();
		const search = picker.getByRole('searchbox', { name: 'Search time zones' });

		await search.press('z');
		await expect(
			picker.getByLabel('Collapse secondary time zones')
		).not.toBeChecked();
		await search.fill('Tokyo');
		const tokyoResult = picker.getByRole('button', {
			name: 'GMT+09:00, Japan Standard Time, Tokyo',
			exact: true
		});
		await tokyoResult.click();
		await expect(
			picker.getByRole('button', {
				name: /Japan Standard Time, Tokyo, already added/
			})
		).toBeDisabled();
		await search.fill('Los Angeles');
		const losAngelesResult = picker.getByRole('button', {
			name: /GMT-08:00, Pacific Standard Time, Los Angeles/
		});
		await losAngelesResult.click();
		await picker.getByRole('button', { name: 'Close settings' }).click();

		const tokyoLabel = page.locator('.zone-label[title*="Asia/Tokyo"]');
		const losAngelesLabel = page.locator(
			'.zone-label[title*="America/Los_Angeles"]'
		);
		await expect(page.locator('.zone-label')).toHaveText(['JST', 'PST', 'UTC']);
		await expect(
			page.locator('.hour-label[data-time-zone="Asia/Tokyo"][data-hour="15"]')
		).toHaveText('12 AM');
		await expect(
			page.locator('.hour-label[data-time-zone="Asia/Tokyo"]')
		).toHaveCount(23);
		await expect(
			page.locator('.hour-label[data-time-zone="America/Los_Angeles"]')
		).toHaveCount(23);

		const tokyoNoon = page.locator(
			'.hour-label[data-time-zone="Asia/Tokyo"][data-hour="12"]'
		);
		const losAngelesNoon = page.locator(
			'.hour-label[data-time-zone="America/Los_Angeles"][data-hour="12"]'
		);
		const [tokyoY, losAngelesY] = await Promise.all([
			tokyoNoon.evaluate((element) => element.getBoundingClientRect().y),
			losAngelesNoon.evaluate((element) => element.getBoundingClientRect().y)
		]);
		expect(tokyoY).toBe(losAngelesY);

		const displayLabel = page.locator('.display-zone');
		const [tokyoBox, tokyoText, displayText, tokyoHour] = await Promise.all([
			tokyoLabel.boundingBox(),
			tokyoLabel.locator('span').boundingBox(),
			displayLabel.locator('span').boundingBox(),
			tokyoNoon.boundingBox()
		]);
		expect(tokyoBox!.width).toBeLessThanOrEqual(46);
		expect(tokyoBox!.width).toBeCloseTo(tokyoHour!.width, 1);
		expect(tokyoBox!.x).toBeCloseTo(tokyoHour!.x, 1);
		expect(tokyoText!.y).toBe(displayText!.y);
		const headerBox = (await page.locator('.axis-heading').boundingBox())!;
		const firstInset = tokyoText!.x - headerBox.x;
		const lastInset =
			headerBox.x + headerBox.width - displayText!.x - displayText!.width;
		expect(Math.abs(firstInset - lastInset)).toBeLessThan(2);
		expect(headerBox.height).toBeLessThanOrEqual(36);
		const noonAlignment = await tokyoNoon.evaluate((element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			const text = range.getBoundingClientRect();
			const box = element.getBoundingClientRect();
			return Math.abs(text.x + text.width / 2 - box.x - box.width / 2);
		});
		expect(noonAlignment).toBeLessThan(1);
		const clocksFit = () =>
			page
				.locator('.hour-label')
				.evaluateAll((labels) =>
					labels.every((label) => label.scrollWidth <= label.clientWidth)
				);
		expect(await clocksFit()).toBe(true);

		for (const [mode, days] of [
			['week', 7],
			['three-day', 3],
			['day', 1]
		] as const) {
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-column')).toHaveCount(days);
			const [headingX, allDayX, timedX] = await Promise.all([
				page
					.locator('.day-heading')
					.first()
					.evaluate((element) => element.getBoundingClientRect().x),
				page
					.locator('.all-day-cell')
					.first()
					.evaluate((element) => element.getBoundingClientRect().x),
				page
					.locator('.day-column')
					.first()
					.evaluate((element) => element.getBoundingClientRect().x)
			]);
			expect(Math.abs(headingX - allDayX)).toBeLessThan(1);
			expect(Math.abs(headingX - timedX)).toBeLessThan(1);
		}

		await tokyoLabel.click();
		await expect(page.getByRole('menu')).toHaveCount(0);
		await displayLabel.click();
		await expect(
			page.locator('.hour-label[data-time-zone="Asia/Tokyo"]')
		).toHaveCount(0);
		await expect(displayLabel).toHaveAttribute('aria-expanded', 'false');
		await page.reload();
		await expect(page.getByRole('button', { name: 'Settings' })).toBeEnabled();
		await expect(page.locator('.zone-label')).toHaveText(['UTC']);
		await page.keyboard.press('z');
		await expect(displayLabel).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Control+z');
		await expect(displayLabel).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('c');
		await page.getByLabel('Title', { exact: true }).fill('z');
		await expect(displayLabel).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');

		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		await picker
			.getByRole('button', { name: 'Time zones', exact: true })
			.click();
		await picker.getByLabel('Collapse secondary time zones').check();
		await expect(page.locator('.zone-label')).toHaveText(['UTC']);
		await picker.getByLabel('Collapse secondary time zones').uncheck();
		await picker.getByRole('button', { name: 'General', exact: true }).click();
		await page.getByLabel('Time format').selectOption('24-hour');
		await page.keyboard.press('Escape');
		await expect(tokyoNoon).toHaveText('21:00');
		expect(await clocksFit()).toBe(true);

		await losAngelesLabel.dragTo(tokyoLabel);
		await expect(page.locator('.zone-label')).toHaveText(['PST', 'JST', 'UTC']);
		await tokyoLabel.press('Alt+ArrowLeft');
		await expect(page.locator('.zone-label')).toHaveText(['JST', 'PST', 'UTC']);
		await tokyoLabel.press('Alt+ArrowRight');
		const saved = await page.evaluate(() =>
			JSON.parse(localStorage.getItem('zkoyomi.timeAxis') ?? '{}')
		);
		expect(saved.timeZones).toEqual(['America/Los_Angeles', 'Asia/Tokyo']);
		expect(saved.collapsed).toBe(false);

		await page.setViewportSize({ width: 620, height: 640 });
		await page.reload();
		await expect(page.getByRole('button', { name: 'Settings' })).toBeEnabled();
		await expect(
			page.locator('.zone-label[title*="America/Los_Angeles"]')
		).toBeVisible();
		await expect(
			page.locator('.zone-label[title*="Asia/Tokyo"]')
		).toBeVisible();
		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		await picker
			.getByRole('button', { name: 'Time zones', exact: true })
			.click();
		expect(
			await picker.evaluate(
				(element) => element.scrollWidth > element.clientWidth
			)
		).toBe(false);
		await picker.getByRole('button', { name: 'Remove Tokyo' }).click();
		await picker.getByRole('button', { name: 'Close settings' }).click();
		await expect(
			page.locator('.hour-label[data-time-zone="Asia/Tokyo"]')
		).toHaveCount(0);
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
	// The view dropdown never clips its label, keeps one width for every option,
	// and stays in place while focused or open.
	const view = page.getByLabel('Calendar view');
	const viewMetrics = () =>
		view.evaluate((element) => {
			const box = element.getBoundingClientRect();
			return {
				x: box.x,
				y: box.y,
				width: box.width,
				clips: element.scrollWidth > element.clientWidth
			};
		});
	const restingView = await viewMetrics();
	for (const mode of ['day', 'three-day', 'week']) {
		await view.selectOption(mode);
		await expect(view).toHaveValue(mode);
		expect(await viewMetrics()).toEqual({ ...restingView, clips: false });
	}
	await view.focus();
	expect(await viewMetrics()).toEqual({ ...restingView, clips: false });
	await page.keyboard.press('Alt+ArrowDown');
	expect(await viewMetrics()).toEqual({ ...restingView, clips: false });
	await page.keyboard.press('Escape');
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
	const checkbox = sidebar.getByRole('button', {
		name: 'Calendar visibility',
		exact: true
	});
	await checkbox.click();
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
	await expect(checkbox).toHaveAttribute('aria-pressed', 'false');
	await expect(page.locator('.toolbar h1')).toHaveText(heading);
	await expect(page.getByLabel('Calendar view')).toHaveValue('week');
	await checkbox.click();
});

test('opens the mobile sidebar as a dismissible drawer @radicale', async ({
	page
}) => {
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
	const settingsBox = (await page
		.getByRole('button', { name: 'Settings', exact: true })
		.boundingBox())!;
	expect(toggleBox.x - toolbarBox.x).toBeCloseTo(
		toolbarBox.x + toolbarBox.width - settingsBox.x - settingsBox.width,
		0
	);
	expect(drawerBox.y).toBeGreaterThanOrEqual(toolbarBox.y + toolbarBox.height);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth)
	).toBeLessThanOrEqual(375);
	const checkbox = sidebar.getByRole('button', {
		name: 'Calendar visibility',
		exact: true
	});
	await expect(checkbox).toBeVisible();
	await checkbox.click();
	await page.keyboard.press('Escape');
	await expect(sidebar).toBeHidden();
	await expect(
		page.getByRole('button', { name: 'Open sidebar' })
	).toBeFocused();
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	await expect(checkbox).toHaveAttribute('aria-pressed', 'false');
	await checkbox.click();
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
	await page.locator('.toolbar').click({ position: { x: 60, y: 10 } });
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
		sidebar.getByRole('button', { name: 'Calendar 19 visibility' })
	).toBeVisible();
	expect(
		await sidebar.evaluate(
			(element) => element.scrollHeight > element.clientHeight
		)
	).toBe(true);
	await sidebar
		.getByRole('button', { name: 'Calendar 19 visibility' })
		.scrollIntoViewIfNeeded();
	expect(
		await sidebar.evaluate((element) => element.scrollTop)
	).toBeGreaterThan(0);
	await expect(
		page.getByRole('button', { name: 'Close sidebar' })
	).toBeVisible();
});

test('renders the seeded calendar and switches between calendar views @radicale', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/');
	await expect(page).toHaveTitle('ZKoyomi');
	await expect(page.locator('.day-heading')).toHaveCount(7);
	const calendarList = page.getByRole('complementary', { name: 'Calendars' });
	await expect(
		calendarList.getByRole('button', { name: / visibility$/ })
	).toHaveCount(1);
	await expect(
		calendarList.getByRole('button', { name: 'Calendar visibility' })
	).toHaveAttribute('aria-pressed', 'true');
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
	// The dropdown is sized to its longest option, so it never changes width.
	expect(dayWidth).toBe(weekWidth);
	expect(threeDayWidth).toBe(weekWidth);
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

test('three-day navigation advances by one date and Today preserves the view', async ({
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
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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
		'9',
		'10',
		'11'
	]);
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.day-heading strong')).toHaveText([
		'10',
		'11',
		'12'
	]);
	await page.getByRole('button', { name: 'Previous range' }).click();
	await expect(page.locator('.day-heading strong')).toHaveText([
		'9',
		'10',
		'11'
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
		page.getByRole('button', { name: 'All day visibility', exact: true })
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
		if (mode === 'day') {
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-heading')).toHaveCount(1);
		}
		if (mode === 'three-day') {
			// Narrow screens force the Day view and offer no view dropdown.
			await expect(page.locator('.day-heading')).toHaveCount(1);
			await expect(page.getByLabel('Calendar view')).toHaveCount(0);
			const panelBounds = await page.locator('.calendar-panel').boundingBox();
			expect(panelBounds?.width).toBe(375);
			const toggleBounds = await page
				.getByRole('button', { name: 'Open sidebar' })
				.boundingBox();
			expect(toggleBounds?.x).toBeCloseTo(panelBounds!.x + 10, 0);
			// The single day column is wide enough to keep the task's time range.
			await expect(
				page
					.getByRole('button', { name: /^Occupied task, / })
					.locator('.time-range')
			).toBeVisible();
			await page.setViewportSize({ width: 820, height: 800 });
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-heading')).toHaveCount(3);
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
		).toBeCloseTo(7, 0); // 6px gutter plus the 1px column divider.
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
		const gutterX = interactionBounds.x + interactionBounds.width - 5;
		const startY = interactionBounds.y + 555;
		await page.mouse.dblclick(gutterX, startY);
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
		const checkbox = page.getByRole('button', {
			name: `${name} visibility`,
			exact: true
		});
		await expect(checkbox).toBeVisible();
		const label = checkbox.locator('xpath=ancestor::li[1]');
		const dot = label.locator('.calendar-dot');
		const bounds = await dot.boundingBox();
		expect(bounds?.width).toBe(9);
		expect(bounds?.height).toBe(9);
		await checkbox.click();
		await expect(checkbox).toHaveAttribute('aria-pressed', 'false');
	}
});

test('creates, edits, and deletes an entry through the calendar editor @radicale', async ({
	page
}) => {
	const title = `Playwright entry ${Date.now()}`;
	const editedTitle = `${title} updated`;
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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
		page.getByRole('button', { name: 'Google events visibility' })
	).toBeVisible();
	await page.keyboard.press('c');
	await page.getByLabel('Title').fill('Google event');
	await page.getByLabel('Availability').selectOption('free');
	await page.getByLabel('Visibility', { exact: true }).selectOption('private');
	await page.getByLabel('Type').selectOption('task');
	await expect(page.getByLabel('Availability')).toHaveCount(0);
	await expect(page.getByLabel('Visibility', { exact: true })).toHaveCount(0);
	await expect(page.getByLabel('Completed')).toBeVisible();
	await page.getByLabel('Type').selectOption('event');
	await expect(page.getByLabel('Availability')).toBeVisible();
	await expect(page.getByLabel('Visibility', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(
		page
			.locator('.calendar-panel')
			.getByRole('button', { name: 'Google event' })
			.first()
	).toBeVisible();
	expect(createPayload).toMatchObject({
		availability: 'free',
		visibility: 'private'
	});

	await page
		.locator('.calendar-panel')
		.getByRole('button', { name: 'Google event' })
		.first()
		.click();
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
	await expect(page.getByLabel('Visibility', { exact: true })).toHaveValue(
		'private'
	);
	await page.getByLabel('Availability').selectOption('busy');
	await page.getByLabel('Visibility', { exact: true }).selectOption('public');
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

test('wraps a long location and links it to Google Maps @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
	await page.keyboard.press('c');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	const location = editor.getByLabel('Location');
	const mapsLink = editor.getByRole('link', { name: 'Open in Google Maps' });
	await expect(mapsLink).toHaveCount(0);
	const address =
		'1600 Amphitheatre Parkway, Mountain View, CA 94043, United States of America';
	await location.fill(address);
	const metrics = await location.evaluate((element) => ({
		height: element.getBoundingClientRect().height,
		overflows: element.scrollWidth > element.clientWidth
	}));
	expect(metrics.height).toBeGreaterThan(40);
	expect(metrics.overflows).toBe(false);
	await expect(mapsLink).toHaveAttribute(
		'href',
		`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
	);
	await expect(mapsLink).toHaveAttribute('target', '_blank');
	await expect(mapsLink).toHaveAttribute('rel', /noopener/);
	await page
		.context()
		.route('https://www.google.com/**', (route) =>
			route.fulfill({ body: 'maps', contentType: 'text/plain' })
		);
	const [popup] = await Promise.all([
		page.context().waitForEvent('page'),
		mapsLink.click()
	]);
	await expect
		.poll(() => popup.url())
		.toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
	await popup.close();
	await expect(editor).toBeVisible();
	await expect(location).toHaveValue(address);
	await location.fill('');
	await expect(mapsLink).toHaveCount(0);
	await page.keyboard.press('Escape');
});

test('responds to a Google invitation without editing the event', async ({
	page
}) => {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	const patches: Record<string, unknown>[] = [];
	let failNext = false;
	const invite = {
		id: 'google-invite',
		calendarId: 'google-calendar',
		kind: 'event',
		title: 'Team offsite',
		allDay: true,
		start: '2026-12-08',
		end: '2026-12-09',
		readOnly: true,
		etag: '"v1"',
		recurrence: null,
		task: null,
		participants: [
			{ email: 'boss@example.test', responseStatus: 'accepted' },
			{ email: 'me@example.test', responseStatus: 'needsAction', self: true }
		]
	};
	const ownEvent = {
		...invite,
		id: 'own-event',
		title: 'My own event',
		readOnly: false,
		participants: [{ email: 'guest@example.test', responseStatus: 'accepted' }]
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'google-source', provider: 'google', name: 'Google' }],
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
							participants: 'read-write',
							participantNotifications: 'controllable'
						},
						visible: true
					}
				]
			}
		})
	);
	await page.route('**/api/items**', async (route) => {
		if (route.request().method() === 'PATCH') {
			const payload = route.request().postDataJSON() as Record<string, unknown>;
			patches.push(payload);
			if (failNext) {
				failNext = false;
				await route.fulfill({
					status: 502,
					json: { error: 'Google rejected the response' }
				});
				return;
			}
			invite.etag = `"v${patches.length + 1}"`;
			invite.participants[1].responseStatus = String(payload.responseStatus);
			await route.fulfill({ json: invite });
			return;
		}
		await route.fulfill({ json: [invite, ownEvent] });
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Team offsite' }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	const going = editor.getByRole('group', { name: 'Going?' });
	const yes = going.getByRole('button', { name: 'Yes' });
	const no = going.getByRole('button', { name: 'No' });
	const maybe = going.getByRole('button', { name: 'Maybe' });
	await expect(yes).toHaveAttribute('aria-pressed', 'false');
	await expect(editor.getByLabel('Title')).toBeDisabled();
	await yes.click();
	await expect(yes).toHaveAttribute('aria-pressed', 'true');
	expect(patches).toEqual([
		{ scope: 'series', etag: '"v1"', responseStatus: 'accepted' }
	]);
	await no.click();
	await expect(no).toHaveAttribute('aria-pressed', 'true');
	await expect(yes).toHaveAttribute('aria-pressed', 'false');
	expect(patches[1]).toMatchObject({
		etag: '"v2"',
		responseStatus: 'declined'
	});
	failNext = true;
	await maybe.click();
	await expect(editor.getByRole('alert')).toContainText(
		'Google rejected the response'
	);
	await expect(no).toHaveAttribute('aria-pressed', 'true');
	await expect(maybe).toHaveAttribute('aria-pressed', 'false');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'My own event' }).click();
	await expect(editor).toBeVisible();
	await expect(editor.getByRole('group', { name: 'Going?' })).toHaveCount(0);
});

test('keeps the editor draft visible and closes it from an outside click @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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
	await page.getByLabel('Ends').fill(validStart);
	await expect(page.getByRole('alert')).toHaveText(
		'End time must be after start time.'
	);
	await expect(draft).toHaveText('Visible unsaved draft');
	await page.getByLabel('Ends').fill(validEnd);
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

test('uses a centered fallback for off-screen keyboard drafts and restores focus @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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

test('uses a viewport fallback when an anchored entry scrolls away @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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

test('saves entries scheduled more than a day in the past @radicale', async ({
	page
}) => {
	const title = `Backdated event ${Date.now()}`;
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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

test('persists calendar visibility and zoom preferences @radicale', async ({
	page
}) => {
	// A fixed midday clock keeps the current-time dot clear of the grid's end.
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.goto('/');
	const tasks = page.getByRole('button', { name: 'Calendar visibility' });
	await expect(tasks).toBeVisible();
	await tasks.click();
	await fitViewportForMinZoom(page, 0.5);
	await page.locator('.time-scroll').dispatchEvent('wheel', {
		deltaY: 1000,
		ctrlKey: true,
		cancelable: true
	});
	const grid = page.locator('.time-grid');
	await expect(grid).toHaveCSS('--px-per-min', '0.5');
	expect(
		await page
			.locator('.time-scroll')
			.evaluate((element) => element.scrollHeight - element.clientHeight)
	).toBe(0);

	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toHaveAttribute('aria-pressed', 'false');
	await expect(grid).toHaveCSS('--px-per-min', '0.5');
	await expect(page.locator('.hour-label')).toHaveCount(11);

	// Growing the grid past the fit raises and remembers the zoom.
	await fitViewportForMinZoom(page, 0.7);
	await expect(grid).toHaveCSS('--px-per-min', '0.7');
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('zkoyomi.pxPerMin')))
		.toBe('0.7');

	// A remembered zoom below the fit is raised on load.
	await page.evaluate(() => localStorage.setItem('zkoyomi.pxPerMin', '0.25'));
	await page.reload();
	await expect(grid).toHaveCSS('--px-per-min', '0.7');
});

test('fills the viewport and scrolls a long desktop sidebar on its own', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	const calendarId = 'caldav:long:YQ';
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'long', provider: 'caldav', name: 'Long source' }],
				calendars: [
					{
						id: calendarId,
						sourceId: 'long',
						name: 'Calendar 0',
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: true },
						visible: true
					},
					...Array.from({ length: 39 }, (_, index) => ({
						id: `caldav:long:${index + 1}`,
						sourceId: 'long',
						name: `Calendar ${index + 1}`,
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: true },
						visible: true
					}))
				]
			}
		})
	);
	let allDayCount = 1;
	await page.route(/\/api\/items(?:\?.*)?$/, (route) =>
		route.fulfill({
			json: Array.from({ length: allDayCount }, (_, index) => ({
				id: `all-day-${index}`,
				calendarId,
				kind: 'event',
				title: `All day ${index}`,
				allDay: true,
				start: '2026-12-08',
				end: '2026-12-09',
				readOnly: false,
				etag: null,
				recurrence: null,
				task: null
			}))
		})
	);
	await page.goto('/');
	await expect(page.getByRole('button', { name: /^All day 0/ })).toBeVisible();
	const geometry = () =>
		page.evaluate(() => {
			const scroll = document.querySelector('.time-scroll')!;
			return {
				bottom: Math.round(scroll.getBoundingClientRect().bottom),
				height: scroll.clientHeight,
				innerHeight: window.innerHeight,
				pageOverflow:
					document.documentElement.scrollHeight -
					document.documentElement.clientHeight
			};
		});
	const single = await geometry();
	expect(single.bottom).toBe(single.innerHeight);
	expect(single.pageOverflow).toBe(0);

	const sidebar = page.locator('#calendar-sidebar');
	await expect(
		sidebar.getByRole('button', { name: 'Calendar 39 visibility' })
	).toBeAttached();
	expect(
		await sidebar.evaluate(
			(element) => element.scrollHeight > element.clientHeight
		)
	).toBe(true);
	const headingBefore = (await page.locator('.toolbar h1').boundingBox())!;
	const dayHeadingBefore = (await page
		.locator('.day-heading-grid')
		.boundingBox())!;
	await sidebar
		.getByRole('button', { name: 'Calendar 39 visibility' })
		.scrollIntoViewIfNeeded();
	expect(
		await sidebar.evaluate((element) => element.scrollTop)
	).toBeGreaterThan(0);
	expect((await page.locator('.toolbar h1').boundingBox())!.y).toBe(
		headingBefore.y
	);
	expect((await page.locator('.day-heading-grid').boundingBox())!.y).toBe(
		dayHeadingBefore.y
	);

	allDayCount = 4;
	await page.reload();
	await expect(page.getByRole('button', { name: '+2 more' })).toBeVisible();
	const stacked = await geometry();
	expect(stacked.bottom).toBe(stacked.innerHeight);
	expect(stacked.pageOverflow).toBe(0);
	expect(stacked.height).toBeLessThan(single.height);

	await page.setViewportSize({ width: 1280, height: 700 });
	await expect.poll(async () => (await geometry()).bottom).toBe(700);
	expect((await geometry()).pageOverflow).toBe(0);
});

test('click and keyboard shortcuts open default-length drafts @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
	const allDayLabel = await page
		.locator('.all-day-cell')
		.first()
		.getAttribute('aria-label');
	expect(allDayLabel).not.toBeNull();
	const allDayDate = allDayLabel!.replace('Create all-day entry on ', '');
	await page
		.locator('.all-day-cell')
		.first()
		.dblclick({ position: { x: 1, y: 1 } });
	await expect(page.getByLabel('All day')).toHaveAttribute(
		'aria-pressed',
		'true'
	);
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
	await page.mouse.click(day!.x + day!.width - 4, scroll!.y + 60);
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeHidden();
	await page.mouse.dblclick(day!.x + day!.width - 4, scroll!.y + 120);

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

test('remembers the last draft type for new drafts @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	const type = editor.getByLabel('Type');
	await page.locator('h1').click();
	await page.keyboard.press('c');
	await expect(type).toHaveValue('event');
	await type.selectOption('task');
	await page.keyboard.press('Escape');
	await expect(editor).toHaveCount(0);

	// Keyboard, double-click, and drag-created drafts all start as tasks now.
	await page.keyboard.press('c');
	await expect(type).toHaveValue('task');
	await expect(editor.locator('#entry-calendar')).toHaveValue(/./);
	await page.keyboard.press('Escape');
	await page
		.locator('.all-day-cell')
		.first()
		.dblclick({ position: { x: 1, y: 1 } });
	await expect(type).toHaveValue('task');
	await page.keyboard.press('Escape');
	const scroll = (await page.locator('.time-scroll').boundingBox())!;
	const day = (await page.locator('.day-column').nth(3).boundingBox())!;
	await page.mouse.move(day.x + day.width - 4, scroll.y + 100);
	await page.mouse.down();
	await page.mouse.move(day.x + day.width - 4, scroll.y + 160, { steps: 4 });
	await page.mouse.up();
	await expect(type).toHaveValue('task');
	await page.keyboard.press('Escape');

	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
	await page.locator('h1').click();
	await page.keyboard.press('c');
	await expect(type).toHaveValue('task');
	await type.selectOption('event');
	await page.keyboard.press('Escape');
	await page.keyboard.press('c');
	await expect(type).toHaveValue('event');
	await page.keyboard.press('Escape');
});

test('completes and deletes a task through the calendar @radicale', async ({
	page
}) => {
	const title = `Playwright task ${Date.now()}`;

	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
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

test('dragging a later all-day occurrence to the timed grid converts all occurrences without re-anchoring @radicale', async ({
	page
}) => {
	const title = `All-day series drag ${Date.now()}`;
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'America/New_York',
				snapMinutes: 15
			})
		)
	);
	await page.route(/\/api\/items\?/, async (route) => {
		const response = await route.fetch();
		const items = await response.json();
		await route.fulfill({
			response,
			json: items.filter((item: { title: string }) => item.title === title)
		});
	});
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility', exact: true })
	).toBeVisible();
	const calendars = await (await page.request.get('/api/calendars')).json();
	const calendar = calendars.calendars.find(
		(entry: { readOnly: boolean; supports: { events: boolean } }) =>
			!entry.readOnly && entry.supports.events
	);
	const creation = await page.request.post('/api/items', {
		data: {
			calendarId: calendar.id,
			kind: 'event',
			title,
			allDay: true,
			start: '2026-12-07',
			end: '2026-12-08',
			recurrenceRule: { frequency: 'daily' }
		}
	});
	expect(creation.status()).toBe(201);
	const created = await creation.json();
	try {
		await page.reload();
		const allDay = page
			.locator('.all-day-grid')
			.getByRole('button', { name: new RegExp(`^${title}`) });
		await expect(allDay).toHaveCount(7);
		await page.locator('.time-scroll').evaluate((element) => {
			element.scrollTop = 8 * 60;
		});
		const origin = (await allDay.nth(2).boundingBox())!;
		const column = page.locator('.day-column').nth(2);
		const target = (await column.boundingBox())!;
		const scale = await column.evaluate((element) =>
			Number(getComputedStyle(element).getPropertyValue('--px-per-min'))
		);
		await page.mouse.move(
			origin.x + origin.width / 2,
			origin.y + origin.height / 2
		);
		await page.mouse.down();
		await page.mouse.move(
			target.x + target.width / 2,
			target.y + 9 * 60 * scale,
			{ steps: 5 }
		);
		const dropColumn = (await column.boundingBox())!;
		await page.mouse.move(
			dropColumn.x + dropColumn.width / 2,
			dropColumn.y + 9 * 60 * scale
		);
		await page.mouse.up();
		const dialog = page.getByRole('dialog', { name: 'Edit recurring entry' });
		await expect(dialog).toBeVisible();
		const saving = page.waitForResponse(
			(response) =>
				response.request().method() === 'PATCH' &&
				response.url().includes('/api/items/')
		);
		await dialog.getByRole('button', { name: 'All occurrences' }).click();
		const response = await saving;
		expect(response.status()).toBe(200);
		expect(response.request().postDataJSON()).toMatchObject({
			scope: 'series',
			allDay: false,
			start: '2026-12-09T09:00:00-05:00[America/New_York]',
			end: '2026-12-09T09:30:00-05:00[America/New_York]'
		});
		await expect(allDay).toHaveCount(0);
		const timed = page
			.locator('.day-column')
			.getByRole('button', { name: new RegExp(`^${title}, .*Repeats$`) });
		await expect(timed).toHaveCount(7);
		const editor = page.getByRole('complementary', { name: 'Entry editor' });
		await timed.nth(2).click();
		await expect(editor.getByLabel('Starts')).toHaveValue('2026-12-09T09:00');
		await expect(editor.getByLabel('Ends', { exact: true })).toHaveValue(
			'2026-12-09T09:30'
		);
		await page.keyboard.press('Escape');
		await timed.first().click();
		await expect(editor.getByLabel('Starts')).toHaveValue('2026-12-07T09:00');
		await expect(editor.getByLabel('All day')).toHaveAttribute(
			'aria-pressed',
			'false'
		);
		await page.keyboard.press('Escape');
		await page.reload();
		await expect(timed).toHaveCount(7);
		await expect(allDay).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/items/${encodeURIComponent(created.id)}`, {
			data: { scope: 'series' }
		});
	}
});

test.describe('timed entry labels and multi-day bars', () => {
	const zone = 'America/New_York';
	const general = (timeFormat: '12-hour' | '24-hour') => ({
		version: 1,
		firstDayOfWeek: 1,
		theme: 'system',
		timeZone: zone,
		snapMinutes: 15,
		timeFormat
	});

	async function prepare(
		page: Page,
		titles: string[],
		timeFormat: '12-hour' | '24-hour' = '12-hour'
	) {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
		await page.addInitScript((settings) => {
			localStorage.setItem('zkoyomi.general', JSON.stringify(settings));
			localStorage.setItem('zkoyomi.pxPerMin', '1');
		}, general(timeFormat));
		await page.route(/\/api\/items\?/, async (route) => {
			const response = await route.fetch();
			const items: { title: string }[] = await response.json();
			await route.fulfill({
				response,
				json: items.filter((item) => titles.includes(item.title))
			});
		});
		await page.goto('/');
		await expect(
			page.getByRole('button', { name: 'Calendar visibility', exact: true })
		).toBeVisible();
		const calendars = await (await page.request.get('/api/calendars')).json();
		return calendars.calendars.find(
			(entry: { readOnly: boolean; supports: { events: boolean } }) =>
				!entry.readOnly && entry.supports.events
		).id as string;
	}

	async function createItem(
		page: Page,
		data: Record<string, unknown>
	): Promise<{ id: string }> {
		const creation = await page.request.post('/api/items', { data });
		expect(creation.status()).toBe(201);
		return creation.json();
	}

	async function remove(page: Page, ids: string[]) {
		for (const id of ids) {
			await deleteItem(page, id);
		}
	}

	for (const timeFormat of ['12-hour', '24-hour'] as const) {
		test(`short blocks append the start time in ${timeFormat} format @radicale`, async ({
			page
		}) => {
			const stamp = Date.now();
			const short = `Short block ${stamp}`;
			const tall = `Tall block ${stamp}`;
			const calendarId = await prepare(page, [short, tall], timeFormat);
			const created = [
				await createItem(page, {
					calendarId,
					kind: 'event',
					title: short,
					allDay: false,
					start: `2026-12-08T10:00:00-05:00[${zone}]`,
					end: `2026-12-08T10:20:00-05:00[${zone}]`
				}),
				await createItem(page, {
					calendarId,
					kind: 'event',
					title: tall,
					allDay: false,
					start: `2026-12-09T13:00:00-05:00[${zone}]`,
					end: `2026-12-09T14:30:00-05:00[${zone}]`
				})
			];
			try {
				await page.reload();
				const start = timeFormat === '12-hour' ? '10:00am' : '10:00';
				const shortBlock = page.getByRole('button', {
					name: new RegExp(`^${short}, `)
				});
				await expect(shortBlock.locator('.timed-title')).toHaveText(
					`${short}, ${start}`
				);
				await expect(shortBlock.locator('.time-range')).toBeHidden();
				await expect(shortBlock).toHaveAttribute(
					'aria-label',
					timeFormat === '12-hour'
						? `${short}, 10:00am - 10:20am`
						: `${short}, 10:00 - 10:20`
				);

				const tallBlock = page.getByRole('button', {
					name: new RegExp(`^${tall}, `)
				});
				await expect(tallBlock.locator('.timed-title')).toHaveText(tall, {
					useInnerText: true
				});
				await expect(tallBlock.locator('.start-suffix')).toBeHidden();
				await expect(tallBlock.locator('.time-range')).toHaveText(
					timeFormat === '12-hour' ? '1:00pm - 2:30pm' : '13:00 - 14:30'
				);

				// Zooming out makes the tall block short enough to need the suffix.
				await fitViewportForMinZoom(page, 0.25);
				await page.locator('.time-scroll').dispatchEvent('wheel', {
					deltaY: 3000,
					ctrlKey: true,
					cancelable: true
				});
				await expect(page.locator('.time-grid')).toHaveCSS(
					'--px-per-min',
					'0.25'
				);
				await expect(tallBlock.locator('.time-range')).toBeHidden();
				await expect(tallBlock.locator('.timed-title')).toHaveText(
					timeFormat === '12-hour' ? `${tall}, 1:00pm` : `${tall}, 13:00`
				);
			} finally {
				await remove(
					page,
					created.map((item) => item.id)
				);
			}
		});
	}

	test('timed entries spanning three dates live in the all-day row and drag by whole days @radicale', async ({
		page
	}) => {
		const stamp = Date.now();
		const trip = `Trip ${stamp}`;
		const longTask = `Long task ${stamp}`;
		const overnight = `Overnight ${stamp}`;
		const single = `Single ${stamp}`;
		const calendarId = await prepare(page, [trip, longTask, overnight, single]);
		const created = [
			await createItem(page, {
				calendarId,
				kind: 'event',
				title: trip,
				allDay: false,
				start: `2026-12-07T15:00:00-05:00[${zone}]`,
				end: `2026-12-09T11:00:00-05:00[${zone}]`
			}),
			await createItem(page, {
				calendarId,
				kind: 'task',
				title: longTask,
				allDay: false,
				start: `2026-12-08T09:00:00-05:00[${zone}]`,
				end: `2026-12-10T17:00:00-05:00[${zone}]`
			}),
			await createItem(page, {
				calendarId,
				kind: 'event',
				title: overnight,
				allDay: false,
				start: `2026-12-11T22:00:00-05:00[${zone}]`,
				end: `2026-12-13T00:00:00-05:00[${zone}]`
			}),
			await createItem(page, {
				calendarId,
				kind: 'event',
				title: single,
				allDay: false,
				start: `2026-12-11T10:00:00-05:00[${zone}]`,
				end: `2026-12-11T11:00:00-05:00[${zone}]`
			})
		];
		const patched = () =>
			page.waitForResponse(
				(response) =>
					response.request().method() === 'PATCH' &&
					response.url().includes('/api/items/')
			);
		try {
			await page.reload();
			const allDay = page.locator('.all-day-grid');
			const tripBar = allDay.getByRole('button', {
				name: new RegExp(`^${trip}, `)
			});
			await expect(tripBar).toHaveAttribute(
				'aria-label',
				`${trip}, Mon, Dec 7 3:00pm - Wed, Dec 9 11:00am`
			);
			await expect(tripBar).toHaveAttribute(
				'title',
				`${trip}, Mon, Dec 7 3:00pm - Wed, Dec 9 11:00am`
			);
			await expect(tripBar.locator('.bar-time-start')).toHaveText('3:00pm');
			await expect(tripBar.locator('.bar-time-end')).toHaveText('11:00am');
			await expect(tripBar).toHaveCSS('grid-column-start', '2');
			await expect(tripBar).toHaveCSS('grid-column-end', '5');
			const tripBox = (await tripBar.boundingBox())!;
			const startBox = (await tripBar
				.locator('.bar-time-start')
				.boundingBox())!;
			const endBox = (await tripBar.locator('.bar-time-end').boundingBox())!;
			expect(startBox.x - tripBox.x).toBeLessThan(40);
			expect(
				tripBox.x + tripBox.width - (endBox.x + endBox.width)
			).toBeLessThan(40);
			await expect(
				page.locator('.day-column').getByRole('button', {
					name: new RegExp(`^${trip}`)
				})
			).toHaveCount(0);

			const taskBar = allDay.getByRole('button', {
				name: new RegExp(`^${longTask}, `)
			});
			await expect(
				taskBar.getByRole('checkbox', { name: `Complete ${longTask}` })
			).toBeVisible();
			await expect(taskBar.locator('.bar-time-start')).toHaveText('9:00am');
			await expect(taskBar.locator('.bar-time-end')).toHaveText('5:00pm');

			// Two touched dates (end exactly at midnight) stay in the timed grid.
			await expect(
				allDay.getByRole('button', { name: new RegExp(`^${overnight}`) })
			).toHaveCount(0);
			await expect(
				page
					.locator('.day-column')
					.getByRole('button', { name: new RegExp(`^${overnight}, `) })
			).toHaveCount(2);

			// Moving the bar along the all-day row keeps clock times.
			const tuesdayCell = (await page
				.locator('.all-day-cell[data-day-index="1"]')
				.boundingBox())!;
			await page.mouse.move(tripBox.x + 30, tripBox.y + tripBox.height / 2);
			await page.mouse.down();
			await page.mouse.move(tripBox.x + 50, tripBox.y + tripBox.height / 2, {
				steps: 3
			});
			await page.mouse.move(
				tuesdayCell.x + tuesdayCell.width / 2,
				tripBox.y + tripBox.height / 2,
				{ steps: 6 }
			);
			await expect(page.locator('.all-day-ghost')).toHaveCount(1);
			await expect(page.locator('.all-day-ghost')).toHaveClass(/all-day-bar/);
			await expect(page.locator('.all-day-ghost .chip-title')).toHaveText(trip);
			await expect(page.locator('.all-day-ghost .bar-time-start')).toHaveText(
				'3:00pm'
			);
			await expect(page.locator('.all-day-ghost')).toHaveCSS(
				'border-left-style',
				'solid'
			);
			await expect(page.locator('.timed-ghost')).toHaveCount(0);
			let saving = patched();
			await page.mouse.up();
			expect((await saving).request().postDataJSON()).toMatchObject({
				allDay: false,
				start: `2026-12-08T15:00:00-05:00[${zone}]`,
				end: `2026-12-10T11:00:00-05:00[${zone}]`
			});
			await expect(tripBar).toHaveAttribute(
				'aria-label',
				`${trip}, Tue, Dec 8 3:00pm - Thu, Dec 10 11:00am`
			);

			// Resizing the right edge changes the end date and keeps the end time.
			const movedBox = (await tripBar.boundingBox())!;
			const fridayCell = (await page
				.locator('.all-day-cell[data-day-index="4"]')
				.boundingBox())!;
			await page.mouse.move(
				movedBox.x + movedBox.width - 3,
				movedBox.y + movedBox.height / 2
			);
			await page.mouse.down();
			await page.mouse.move(
				fridayCell.x + fridayCell.width / 2,
				movedBox.y + movedBox.height / 2,
				{ steps: 6 }
			);
			saving = patched();
			await page.mouse.up();
			expect((await saving).request().postDataJSON()).toMatchObject({
				allDay: false,
				start: `2026-12-08T15:00:00-05:00[${zone}]`,
				end: `2026-12-11T11:00:00-05:00[${zone}]`
			});
			await expect(tripBar).toHaveAttribute(
				'aria-label',
				`${trip}, Tue, Dec 8 3:00pm - Fri, Dec 11 11:00am`
			);

			// Dropping the bar into a day column makes a default-length timed item.
			const resizedBox = (await tripBar.boundingBox())!;
			const column = page.locator('.day-column[data-day-index="3"]');
			const scale = await column.evaluate((element) =>
				Number(getComputedStyle(element).getPropertyValue('--px-per-min'))
			);
			await page.locator('.time-scroll').evaluate((element) => {
				element.scrollTop = 9 * 60;
			});
			const dropPoint = async () => {
				const box = (await column.boundingBox())!;
				return { x: box.x + box.width / 2, y: box.y + 13 * 60 * scale };
			};
			await page.mouse.move(
				resizedBox.x + 30,
				resizedBox.y + resizedBox.height / 2
			);
			await page.mouse.down();
			await page.mouse.move(
				resizedBox.x + 50,
				resizedBox.y + resizedBox.height / 2,
				{ steps: 3 }
			);
			// Jump straight into the column so the edge auto-scroll never engages.
			let drop = await dropPoint();
			await page.mouse.move(drop.x, drop.y);
			await expect(page.locator('.timed-ghost')).toHaveCount(1);
			drop = await dropPoint();
			await page.mouse.move(drop.x, drop.y);
			saving = patched();
			await page.mouse.up();
			expect((await saving).request().postDataJSON()).toMatchObject({
				allDay: false,
				start: `2026-12-10T13:00:00-05:00[${zone}]`,
				end: `2026-12-10T13:30:00-05:00[${zone}]`
			});
			await expect(tripBar).toHaveCount(0);
			await expect(
				page
					.locator('.day-column')
					.getByRole('button', { name: `${trip}, 1:00pm - 1:30pm` })
			).toBeVisible();

			// An ordinary timed block dropped into the all-day row still becomes all-day.
			const singleBlock = page
				.locator('.day-column')
				.getByRole('button', { name: `${single}, 10:00am - 11:00am` });
			const singleBox = (await singleBlock.boundingBox())!;
			const thursdayCell = (await page
				.locator('.all-day-cell[data-day-index="3"]')
				.boundingBox())!;
			await page.mouse.move(
				singleBox.x + singleBox.width / 2,
				singleBox.y + singleBox.height / 2
			);
			await page.mouse.down();
			await page.mouse.move(
				singleBox.x + singleBox.width / 2,
				singleBox.y + singleBox.height / 2 + 12,
				{ steps: 3 }
			);
			await page.mouse.move(
				thursdayCell.x + thursdayCell.width / 2,
				thursdayCell.y + thursdayCell.height / 2,
				{ steps: 6 }
			);
			saving = patched();
			await page.mouse.up();
			expect((await saving).request().postDataJSON()).toMatchObject({
				allDay: true,
				start: '2026-12-10',
				end: '2026-12-11'
			});
			await expect(
				allDay.getByRole('button', { name: single, exact: true })
			).toBeVisible();
		} finally {
			await remove(
				page,
				created.map((item) => item.id)
			);
		}
	});
});

test('persists custom CalDAV weekdays, intervals and end conditions through the repeat popup @radicale', async ({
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
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility', exact: true })
	).toBeVisible();
	await page.keyboard.press('c');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	const title = `Custom browser ${Date.now()}`;
	await editor.getByLabel('Title').fill(title);
	await editor
		.getByLabel('Calendar Calendar')
		.selectOption({ label: 'Calendar' });
	await editor.getByLabel('Starts').fill('2026-12-07T09:00');
	await editor.getByLabel('Ends', { exact: true }).fill('2026-12-07T10:00');
	await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
	await page
		.getByRole('menuitemradio', { name: 'Custom...', exact: true })
		.click();
	const popup = page.getByRole('dialog', { name: 'Repeat', exact: true });
	await popup.getByLabel('Repeat interval').fill('2');
	for (const day of ['Wednesday', 'Friday'])
		await popup.getByRole('button', { name: day, exact: true }).click();
	await popup.getByRole('radio', { name: 'After', exact: true }).check();
	await popup.getByLabel('Occurrence count').fill('4');
	await popup.getByRole('button', { name: 'Done' }).click();
	const creation = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' &&
			response.url().endsWith('/api/items')
	);
	await editor.getByRole('button', { name: 'Save' }).click();
	const response = await creation;
	expect(response.status()).toBe(201);
	const created = await response.json();
	const read = async () => {
		const result = await page.request.get(
			'/api/items?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z'
		);
		expect(result.ok()).toBe(true);
		return ((await result.json()) as { title: string; start: string }[]).filter(
			(item) => item.title === title
		);
	};
	try {
		await expect(editor).toHaveCount(0);
		expect((await read()).map((item) => item.start)).toEqual([
			'2026-12-07T09:00:00+00:00[UTC]',
			'2026-12-09T09:00:00+00:00[UTC]',
			'2026-12-11T09:00:00+00:00[UTC]',
			'2026-12-21T09:00:00+00:00[UTC]'
		]);
		await page
			.getByRole('button', { name: new RegExp(`^${title}, .*Repeats$`) })
			.first()
			.click();
		await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
		await page
			.getByRole('menuitemradio', { name: 'Custom...', exact: true })
			.click();
		await expect(popup.getByLabel('Repeat interval')).toHaveValue('2');
		await expect(popup.getByLabel('Occurrence count')).toHaveValue('4');
		await expect(
			popup.getByRole('button', { name: 'Friday', exact: true })
		).toHaveAttribute('aria-pressed', 'true');
		let patches = 0;
		page.on('request', (request) => {
			if (request.method() === 'PATCH' && request.url().includes('/api/items/'))
				patches++;
		});
		await popup.getByRole('button', { name: 'Done' }).click();
		await editor.getByRole('button', { name: 'Save' }).click();
		await expect(editor).toHaveCount(0);
		expect(patches).toBe(0);
		await page
			.getByRole('button', { name: new RegExp(`^${title}, .*Repeats$`) })
			.first()
			.click();
		await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
		await page
			.getByRole('menuitemradio', { name: 'Custom...', exact: true })
			.click();
		await popup.getByRole('radio', { name: 'On', exact: true }).check();
		await popup.getByLabel('Repeat end date').fill('2026-12-11');
		await popup.getByRole('button', { name: 'Done' }).click();
		await editor.getByRole('button', { name: 'Save' }).click();
		await page
			.getByRole('dialog', { name: 'Edit recurring entry' })
			.getByRole('button', { name: 'All occurrences' })
			.click();
		await expect(editor).toHaveCount(0);
		expect((await read()).map((item) => item.start.slice(0, 10))).toEqual([
			'2026-12-07',
			'2026-12-09',
			'2026-12-11'
		]);
	} finally {
		await page.request.delete(`/api/items/${encodeURIComponent(created.id)}`, {
			data: { scope: 'series' }
		});
	}
});

for (const kind of ['event', 'task'] as const) {
	test(`preserves a dragged ${kind}'s time when adding a description in a non-UTC zone @radicale`, async ({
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
			page.getByRole('button', { name: 'Calendar visibility', exact: true })
		).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Planning session' })
		).toHaveCount(1);
		await expect(page.getByRole('status')).toHaveCount(0);
		const scroll = (await page.locator('.time-scroll').boundingBox())!;
		const day = (await page.locator('.day-column').first().boundingBox())!;
		const x = day.x + day.width - 4;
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
			const deleted = await deleteItem(page, created.id);
			expect(deleted.status()).toBe(204);
		}
	});
}

for (const mode of ['week', 'three-day'] as const) {
	test(`drag-creates, moves, and resizes a timed entry in ${mode} view @radicale`, async ({
		page
	}) => {
		const title = `Playwright drag ${Date.now()}`;
		await page.goto('/');
		await expect(
			page.getByRole('button', { name: 'Calendar visibility' })
		).toBeVisible();
		if (mode === 'three-day') {
			await page.getByLabel('Calendar view').selectOption(mode);
			await expect(page.locator('.day-heading')).toHaveCount(3);
		}

		const scroll = await page.locator('.time-scroll').boundingBox();
		const firstDay = await page.locator('.day-column').nth(0).boundingBox();
		expect(scroll).not.toBeNull();
		expect(firstDay).not.toBeNull();
		const startX = firstDay!.x + firstDay!.width - 4;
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
		// The drag preview is drawn like the block itself, not a dashed ghost.
		const ghost = page.locator('.timed-ghost');
		await expect(ghost).toHaveClass(/timed-item/);
		await expect(ghost.locator('.timed-title')).toContainText(title);
		await expect(ghost).toHaveCSS('border-left-style', 'solid');
		await expect(ghost).toHaveCSS(
			'border-left-color',
			await firstDayItem.evaluate(
				(element) => getComputedStyle(element).borderLeftColor
			)
		);
		await expect(ghost).toHaveCSS(
			'background-color',
			await firstDayItem.evaluate(
				(element) => getComputedStyle(element).backgroundColor
			)
		);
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

for (const kind of ['event', 'task'] as const) {
	test(`creates a CalDAV repeating ${kind} and detaches a single edit from its series @radicale`, async ({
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
		await page.goto('/');
		await expect(
			page.getByRole('button', { name: 'Calendar visibility', exact: true })
		).toBeVisible();
		await page.keyboard.press('c');
		const editor = page.getByRole('complementary', { name: 'Entry editor' });
		const title = `Repeat browser ${kind} ${Date.now()}`;
		await editor.getByLabel('Title').fill(title);
		if (kind === 'task') await editor.getByLabel('Type').selectOption('task');
		await editor
			.getByLabel('Calendar Calendar')
			.selectOption({ label: 'Calendar' });
		await editor.getByLabel('Starts').fill('2026-12-07T09:00');
		await editor.getByLabel('Ends', { exact: true }).fill('2026-12-07T10:00');
		await editor.getByRole('button', { name: 'Repeat', exact: true }).click();
		await page
			.getByRole('menuitemradio', { name: 'Every day', exact: true })
			.click();
		await expect(
			page.locator('[data-draft-preview] .repeat-indicator').first()
		).toBeVisible();
		const creation = page.waitForResponse(
			(response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/items')
		);
		await editor.getByRole('button', { name: 'Save' }).click();
		const created = await (await creation).json();
		let independentId: string | undefined;
		let completedId: string | undefined;
		let seriesDeleted = false;
		try {
			await expect(editor).toHaveCount(0);
			const blocks = page.getByRole('button', {
				name: new RegExp(`^${title}, .*Repeats$`)
			});
			await expect(blocks).toHaveCount(7);
			await blocks.nth(2).click();
			const originalStart = await editor.getByLabel('Starts').inputValue();
			await editor.getByLabel('Title').fill(`${title} exception`);
			const saved = page.waitForResponse(
				(response) =>
					response.request().method() === 'PATCH' &&
					response.url().includes('/api/items/')
			);
			await editor.getByRole('button', { name: 'Save' }).click();
			await page
				.getByRole('dialog', { name: 'Edit recurring entry' })
				.getByRole('button', { name: 'This occurrence' })
				.click();
			const response = await saved;
			expect(response.status()).toBe(200);
			const independent = await response.json();
			independentId = independent.id;
			expect(independentId).not.toBe(created.id);
			expect(independent.recurrence).toBeNull();
			expect(independent.recurrenceRule).toBeNull();
			const payload = response.request().postDataJSON();
			expect(payload.scope).toBe('occurrence');
			expect(payload).not.toHaveProperty('start');
			expect(payload).not.toHaveProperty('end');
			expect(payload).not.toHaveProperty('recurrenceRule');
			await expect(editor).toHaveCount(0);
			const exception = page.getByRole('button', {
				name: new RegExp(`^${title} exception,`)
			});
			await exception.click();
			await expect(editor.getByLabel('Starts')).toHaveValue(originalStart);
			await expect(
				editor.getByRole('button', { name: 'Repeat', exact: true })
			).toContainText('Does not repeat');
			await editor.getByLabel('Description').fill('Independent second edit');
			await editor.getByRole('button', { name: 'Save' }).click();
			await expect(page.getByRole('dialog')).toHaveCount(0);
			await expect(editor).toHaveCount(0);
			await expect(blocks).toHaveCount(6);
			await blocks.first().click();
			await editor.getByLabel('Description').fill('Original series edit');
			await editor.getByRole('button', { name: 'Save' }).click();
			await page
				.getByRole('dialog', { name: 'Edit recurring entry' })
				.getByRole('button', { name: 'All occurrences' })
				.click();
			await expect(editor).toHaveCount(0);
			await exception.click();
			await expect(editor.getByLabel('Description')).toHaveValue(
				'Independent second edit'
			);
			await page.keyboard.press('Escape');
			if (kind === 'task') {
				const completion = page.waitForResponse(
					(response) =>
						response.request().method() === 'PATCH' &&
						response.url().includes('/api/items/')
				);
				await page
					.getByRole('checkbox', { name: `Complete ${title}`, exact: true })
					.first()
					.click();
				const completed = await (await completion).json();
				completedId = completed.id;
				expect(completed.recurrence).toBeNull();
				expect(completed.recurrenceRule).toBeNull();
				await expect(page.getByRole('dialog')).toHaveCount(0);
				await expect
					.poll(
						async () =>
							await page
								.getByRole('checkbox', {
									name: `Complete ${title}`,
									exact: true
								})
								.evaluateAll(
									(inputs) =>
										inputs.filter(
											(input) => (input as HTMLInputElement).checked
										).length
								)
					)
					.toBe(1);
			}
			const deleted = await page.request.delete(
				`/api/items/${encodeURIComponent(created.id)}`,
				{ data: { scope: 'series' } }
			);
			expect(deleted.ok()).toBe(true);
			seriesDeleted = true;
			await page.reload();
			await expect(blocks).toHaveCount(0);
			await expect(exception).toHaveCount(1);
			if (completedId) {
				const history = await page.request.get(
					'/api/items?from=2026-12-07T00:00:00Z&to=2026-12-14T00:00:00Z'
				);
				expect(
					(await history.json()).some(
						(item: { id: string }) => item.id === completedId
					)
				).toBe(true);
			}
		} finally {
			if (completedId) await deleteItem(page, completedId);
			if (independentId) await deleteItem(page, independentId);
			if (!seriesDeleted)
				await page.request.delete(
					`/api/items/${encodeURIComponent(created.id)}`,
					{ data: { scope: 'series' } }
				);
		}
	});
}

test('prompts for recurring grid moves and resizes even with Control, and cancel restores geometry', async ({
	page
}) => {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	let patchPayload: Record<string, unknown> | null = null;
	let item = {
		id: 'google-instance',
		calendarId: 'google-calendar',
		kind: 'event',
		title: 'Recurring Google',
		allDay: false,
		start: '2026-12-07T10:00:00+00:00[UTC]',
		end: '2026-12-07T11:00:00+00:00[UTC]',
		timeZone: 'UTC',
		readOnly: false,
		etag: '"instance-v1"',
		seriesEtag: '"master-v1"',
		recurrence: {
			seriesId: 'series',
			recurrenceId: '2026-12-07T10:00:00Z',
			isException: false
		},
		recurrenceRule: {
			frequency: 'daily',
			custom: 'RRULE:FREQ=DAILY;COUNT=5\nEXDATE:20261208T100000Z'
		},
		task: null
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'google', provider: 'google', name: 'Google' }],
				calendars: [
					{
						id: item.calendarId,
						sourceId: 'google',
						name: 'Google',
						color: '#345678',
						readOnly: false,
						supports: { events: true, tasks: false },
						visible: true,
						capabilities: { recurrence: 'read-write', timeZone: 'read-write' }
					}
				]
			}
		})
	);
	await page.route('**/api/tasks**', (route) => route.fulfill({ json: [] }));
	await page.route('**/api/items**', (route) => {
		if (route.request().method() === 'PATCH') {
			patchPayload = route.request().postDataJSON();
			item = { ...item, ...patchPayload };
			return route.fulfill({ json: item });
		}
		return route.fulfill({ json: [item] });
	});
	await page.goto('/');
	const block = page.getByRole('button', {
		name: /^Recurring Google, .*Repeats$/
	});
	await expect(block).toBeVisible();
	await block.click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor.locator('.recurrence-summary')).toHaveCount(0);
	await expect(
		editor.getByRole('button', { name: 'Repeat', exact: true })
	).toContainText('Daily for 5 occurrences');
	await editor.getByLabel('Title').fill('Recurring Google renamed');
	await editor.getByRole('button', { name: 'Save' }).click();
	const dialog = page.getByRole('dialog', { name: 'Edit recurring entry' });
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
	const viewport = page.viewportSize()!;
	for (const size of [viewport, { width: 375, height: 800 }]) {
		await page.setViewportSize(size);
		const bounds = (await dialog.boundingBox())!;
		const description = (await dialog.locator('p').boundingBox())!;
		const firstOption = (await dialog
			.getByRole('button', { name: 'This occurrence' })
			.boundingBox())!;
		expect(
			Math.abs(bounds.x + bounds.width / 2 - size.width / 2)
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(bounds.y + bounds.height / 2 - size.height / 2)
		).toBeLessThanOrEqual(1);
		expect(bounds.width).toBeLessThanOrEqual(360);
		expect(
			firstOption.y - description.y - description.height
		).toBeGreaterThanOrEqual(16);
		const padding = await dialog.evaluate((element) => {
			const style = getComputedStyle(element);
			return [
				style.paddingTop,
				style.paddingRight,
				style.paddingBottom,
				style.paddingLeft
			];
		});
		expect(new Set(padding).size).toBe(1);
	}
	await page.setViewportSize(viewport);
	await dialog.getByRole('button', { name: 'All occurrences' }).click();
	await expect(editor).toHaveCount(0);
	expect(patchPayload).toMatchObject({
		title: 'Recurring Google renamed',
		scope: 'series',
		seriesEtag: '"master-v1"'
	});
	expect(patchPayload).not.toHaveProperty('recurrenceRule');
	expect(patchPayload).not.toHaveProperty('start');
	patchPayload = null;
	const renamed = page.getByRole('button', {
		name: /^Recurring Google renamed, .*Repeats$/
	});
	const before = (await renamed.boundingBox())!;
	await page.keyboard.down('Control');
	await page.mouse.move(
		before.x + before.width / 2,
		before.y + before.height / 2
	);
	await page.mouse.down();
	await page.mouse.move(
		before.x + before.width / 2,
		before.y + before.height / 2 + 30,
		{ steps: 3 }
	);
	await page.mouse.up();
	await page.keyboard.up('Control');
	await expect(dialog).toBeVisible();
	expect(patchPayload).toBeNull();
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	expect((await renamed.boundingBox())!.y).toBeCloseTo(before.y, 0);
	const resized = (await renamed.boundingBox())!;
	await page.mouse.move(
		resized.x + resized.width / 2,
		resized.y + resized.height - 2
	);
	await page.mouse.down();
	await page.mouse.move(
		resized.x + resized.width / 2,
		resized.y + resized.height + 28,
		{ steps: 3 }
	);
	await page.mouse.up();
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'This occurrence' }).click();
	await expect(dialog).toHaveCount(0);
	await expect.poll(() => patchPayload).toMatchObject({ scope: 'occurrence' });
	await renamed.click();
	await renamed.focus();
	await page.keyboard.press('Delete');
	const deletion = page.getByRole('dialog', { name: 'Delete recurring entry' });
	await expect(
		deletion.getByRole('button', { name: 'This and future occurrences' })
	).toBeVisible();
	await deletion.getByRole('button', { name: 'Cancel' }).click();
	await expect(renamed).toBeVisible();
});

for (const theme of ['light', 'dark']) {
	test(`right-aligns repeat indicators in short crowded blocks and all-day overflow in ${theme} theme`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
		await page.addInitScript(
			(theme) =>
				localStorage.setItem(
					'zkoyomi.general',
					JSON.stringify({
						version: 1,
						firstDayOfWeek: 1,
						theme,
						timeZone: 'UTC',
						snapMinutes: 15
					})
				),
			theme
		);
		const recurrence = {
			seriesId: 'series',
			recurrenceId: '2026-12-07',
			isException: true
		};
		const recurring = {
			calendarId: 'calendar',
			kind: 'event',
			readOnly: true,
			etag: '"v1"',
			recurrence,
			recurrenceRule: { frequency: 'daily' },
			task: null
		};
		const items = [
			...Array.from({ length: 3 }, (_, i) => ({
				...recurring,
				id: `timed-${i}`,
				kind: i === 1 ? 'task' : 'event',
				task:
					i === 1
						? {
								status: 'NEEDS-ACTION',
								timing: 'start-due',
								start: '2026-12-07T10:00:00+00:00[UTC]',
								due: '2026-12-07T10:15:00+00:00[UTC]',
								completedAt: null
							}
						: null,
				title: `Very long recurring title ${i} that should not hide its indicator`,
				allDay: false,
				start: '2026-12-07T10:00:00+00:00[UTC]',
				end: '2026-12-07T10:15:00+00:00[UTC]'
			})),
			...Array.from({ length: 4 }, (_, i) => ({
				...recurring,
				id: `all-${i}`,
				kind: i === 1 ? 'task' : 'event',
				task:
					i === 1
						? {
								status: 'COMPLETED',
								timing: 'date',
								start: '2026-12-07',
								due: null,
								completedAt: '2026-12-07T12:00:00Z'
							}
						: null,
				title: `All day repeat ${i}`,
				allDay: true,
				start: '2026-12-07',
				end: '2026-12-08'
			}))
		];
		await page.route('**/api/calendars', (route) =>
			route.fulfill({
				json: {
					sources: [{ id: 'source', provider: 'caldav', name: 'Read-only' }],
					calendars: [
						{
							id: 'calendar',
							sourceId: 'source',
							name: 'Read-only',
							color: '#345678',
							readOnly: true,
							supports: { events: true, tasks: true },
							visible: true,
							capabilities: { recurrence: 'read-only' }
						}
					]
				}
			})
		);
		await page.route('**/api/items**', (route) =>
			route.fulfill({ json: items })
		);
		await page.goto('/');
		await expect(
			page.getByRole('button', {
				name: 'Read-only visibility',
				exact: true,
				includeHidden: true
			})
		).toBeAttached();
		// Narrow screens show the Day view without a dropdown.
		await expect(page.locator('.day-heading')).toHaveCount(1);
		await expect(page.locator('.timed-item .repeat-indicator')).toHaveCount(3);
		await expect(
			page.locator('.all-day-bar .repeat-indicator')
		).not.toHaveCount(0);
		await page.locator('.overflow-button').click();
		await expect(
			page.locator('.overflow-popover .repeat-indicator').first()
		).toBeVisible();
		for (const indicator of await page
			.locator(
				'.timed-item .repeat-indicator, .all-day-bar .repeat-indicator, .overflow-popover .repeat-indicator'
			)
			.all()) {
			await expect(indicator).toBeVisible();
			const box = (await indicator.boundingBox())!;
			const parent = (await indicator.locator('..').boundingBox())!;
			expect(box.width).toBeGreaterThan(0);
			const rightGap = parent.x + parent.width - (box.x + box.width);
			const topGap = box.y - parent.y;
			expect(rightGap).toBeGreaterThanOrEqual(0);
			expect(rightGap).toBeCloseTo(3, 0);
			expect(topGap).toBeCloseTo(rightGap, 0);
			expect(box.y + box.height).toBeLessThanOrEqual(parent.y + parent.height);
		}
		await page.locator('.overflow-popover .item-chip').first().click();
		const editor = page.getByRole('complementary', { name: 'Entry editor' });
		await expect(editor).toContainText('Daily');
		await expect(
			editor.getByRole('button', { name: 'Repeat', exact: true })
		).toHaveCount(0);
		await expect(
			editor.getByRole('button', { name: 'Delete entry' })
		).toHaveCount(0);
	});
}

test('shows a width-fitted Day view on narrow screens and restores the saved view when widened', async ({
	page
}) => {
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
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await expect(page.locator('.day-column')).toHaveCount(1);
	await expect(page.locator('.toolbar select')).toHaveCount(0);
	const panel = page.locator('.calendar-panel');
	await expect
		.poll(() =>
			panel.evaluate((element) => element.scrollWidth - element.clientWidth)
		)
		.toBe(0);
	const widths = await page.evaluate(() => {
		const panel = document.querySelector('.calendar-panel')!;
		const measure = (selector: string) =>
			Math.round(
				document.querySelector(selector)!.getBoundingClientRect().width
			);
		return {
			panel: Math.round(panel.getBoundingClientRect().width),
			headings: measure('.day-heading-grid'),
			allDay: measure('.all-day-grid'),
			grid: measure('.time-grid'),
			document: document.documentElement.scrollWidth,
			viewport: window.innerWidth
		};
	});
	expect(widths.headings).toBe(widths.panel);
	expect(widths.allDay).toBe(widths.panel);
	expect(widths.grid).toBe(widths.panel);
	expect(widths.document).toBe(widths.viewport);

	await page.keyboard.press('w');
	await expect(page.locator('.day-column')).toHaveCount(1);

	const controls = page.locator('.toolbar button, .toolbar select');
	await expect(controls).toHaveCount(6);
	for (const height of await controls.evaluateAll((elements) =>
		elements.map((element) => element.getBoundingClientRect().height)
	))
		expect(height).toBeGreaterThanOrEqual(40);
	const heading = page.locator('.toolbar h1');
	await expect(heading).toHaveCSS('clip-path', 'inset(50%)');

	await page.setViewportSize({ width: 1280, height: 900 });
	await expect(page.locator('.day-column')).toHaveCount(7);
	await expect(page.locator('.toolbar select')).toHaveValue('week');
	await expect(heading).toHaveCSS('clip-path', 'none');
	expect((await heading.boundingBox())!.width).toBeGreaterThan(1);
	expect(
		await page.evaluate(
			() => JSON.parse(localStorage.getItem('zkoyomi.general')!).defaultView
		)
	).toBe('week');
});

test('centres the Today label within its toolbar button', async ({ page }) => {
	await page.goto('/');
	const button = page.getByRole('button', { name: 'Today' });
	await expect(button).toBeVisible();
	const offsets = await button.evaluate((element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		const text = range.getBoundingClientRect();
		const box = element.getBoundingClientRect();
		return {
			horizontal: text.left - box.left - (box.right - text.right),
			vertical: text.top - box.top - (box.bottom - text.bottom)
		};
	});
	expect(Math.abs(offsets.horizontal)).toBeLessThanOrEqual(1);
	expect(Math.abs(offsets.vertical)).toBeLessThanOrEqual(2);
});
