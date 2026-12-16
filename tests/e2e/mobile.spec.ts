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

test('mobile layout keeps one toolbar row and raises the dock above the safe area', async ({
	page
}) => {
	await setup(page);
	await page.goto('/');
	await expect(dock(page)).toBeVisible();
	for (const { width, height, top, bottom, side } of [
		{ width: 320, height: 568, top: 0, bottom: 0, side: 0 },
		{ width: 390, height: 844, top: 47, bottom: 34, side: 0 },
		{ width: 390, height: 650, top: 47, bottom: 34, side: 20 }
	]) {
		await page.setViewportSize({ width, height });
		await page.evaluate(
			({ top, bottom, side }) => {
				const style = document.documentElement.style;
				style.setProperty('--safe-area-top', `${top}px`);
				style.setProperty('--safe-area-bottom', `${bottom}px`);
				style.setProperty('--safe-area-left', `${side}px`);
				style.setProperty('--safe-area-right', `${side}px`);
			},
			{ top, bottom, side }
		);
		await expect
			.poll(() =>
				page
					.locator('.time-scroll')
					.evaluate((element) => element.getBoundingClientRect().bottom)
			)
			.toBe(height);
		const layout = await page.evaluate(() => {
			const rect = (selector: string) =>
				document.querySelector(selector)!.getBoundingClientRect().toJSON();
			const heading = document.querySelector<HTMLElement>('.toolbar h1')!;
			return {
				app: rect('.calendar-app'),
				toolbar: rect('.toolbar'),
				heading: rect('.toolbar-heading'),
				controls: rect('.toolbar-controls'),
				date: rect('.toolbar h1'),
				buttons: Array.from(document.querySelectorAll('.toolbar button')).map(
					(button) => button.getBoundingClientRect().toJSON()
				),
				dateClip: getComputedStyle(heading).clipPath,
				pageOverflow:
					document.documentElement.scrollWidth > innerWidth ||
					document.documentElement.scrollHeight > innerHeight,
				rootBackground: getComputedStyle(document.documentElement)
					.backgroundColor,
				bodyBackground: getComputedStyle(document.body).backgroundColor
			};
		});
		expect(layout.app.top).toBe(0);
		expect(layout.app.bottom).toBe(height);
		expect(layout.app.width).toBe(width);
		expect(layout.heading.top).toBeGreaterThanOrEqual(top + 8);
		expect(layout.toolbar.height).toBe(64 + top);
		expect(
			Math.abs(layout.heading.top - layout.controls.top)
		).toBeLessThanOrEqual(1);
		expect(layout.date.width).toBeLessThanOrEqual(1);
		expect(layout.date.height).toBeLessThanOrEqual(1);
		expect(layout.dateClip).toBe('inset(50%)');
		expect(layout.pageOverflow).toBe(false);
		expect(layout.rootBackground).toBe(layout.bodyBackground);
		for (const [index, button] of layout.buttons.entries()) {
			expect(button.height).toBeGreaterThanOrEqual(40);
			expect(button.left).toBeGreaterThanOrEqual(side);
			expect(button.right).toBeLessThanOrEqual(width - side);
			expect(button.bottom).toBeLessThanOrEqual(layout.toolbar.bottom);
			for (const other of layout.buttons.slice(index + 1)) {
				expect(
					button.right <= other.left ||
						other.right <= button.left ||
						button.bottom <= other.top ||
						other.bottom <= button.top
				).toBe(true);
			}
		}
		await expect
			.poll(async () => {
				const dockBox = (await dock(page).boundingBox())!;
				return Math.abs(height - bottom - (dockBox.y + dockBox.height) - 32);
			})
			.toBeLessThan(0.1);
		for (const control of [
			dock(page).getByRole('group', { name: 'Application views' }),
			dock(page).getByRole('button', { name: 'Add entry' })
		]) {
			const box = (await control.boundingBox())!;
			expect(height - bottom - (box.y + box.height)).toBeCloseTo(32, 0);
		}
		await page.getByRole('button', { name: 'Open sidebar' }).click();
		await expect
			.poll(async () => {
				const drawer = (await page.locator('.sidebar-shell').boundingBox())!;
				const toolbar = (await page.locator('.toolbar').boundingBox())!;
				return Math.abs(drawer.y - (toolbar.y + toolbar.height));
			})
			.toBeLessThanOrEqual(1);
		await page.getByRole('button', { name: 'Close sidebar' }).click();
	}
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Monday, December 7, 2026'
	);
	await page.getByRole('button', { name: 'Next range' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Tuesday, December 8, 2026'
	);
	await expect(page.locator('.day-heading')).toContainText('8');
	await dock(page)
		.getByRole('link', { name: /^Tasks/ })
		.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Today');
	expect(
		(await page.locator('.toolbar h1').boundingBox())!.width
	).toBeGreaterThan(1);
});

test.describe('touchscreen calendar zoom', () => {
	test.use({ hasTouch: true, isMobile: true });

	async function touch(
		page: Page,
		type: string,
		points: { id: number; x: number; y: number }[]
	) {
		return page
			.locator('.day-column')
			.first()
			.evaluate(
				(element, { type, points }) => {
					const scroll = element.closest('.time-scroll')!;
					const bounds = scroll.getBoundingClientRect();
					const touches = points.map((point) => ({
						identifier: point.id,
						target: element,
						clientX: bounds.left + point.x,
						clientY: bounds.top + point.y
					}));
					// WebKit does not expose a constructible Touch on all platforms.
					const event = new Event(type, {
						bubbles: true,
						cancelable: true
					});
					Object.defineProperties(event, {
						touches: { value: touches },
						targetTouches: { value: touches },
						changedTouches: { value: touches }
					});
					element.dispatchEvent(event);
					return event.defaultPrevented;
				},
				{ type, points }
			);
	}

	async function geometry(page: Page) {
		return page.locator('.time-scroll').evaluate((scroll) => {
			const labels = scroll.querySelectorAll<HTMLElement>('.hour-label');
			const first = labels[0];
			const second = labels[1];
			const rowHeight =
				(second.getBoundingClientRect().top -
					first.getBoundingClientRect().top) /
				(Number(second.dataset.hour) - Number(first.dataset.hour));
			return {
				rowHeight,
				scrollTop: scroll.scrollTop,
				height: scroll.clientHeight,
				zoom: Number(localStorage.getItem('zkoyomi.pxPerMin')),
				pageScale: window.visualViewport!.scale
			};
		});
	}

	test('pinch resizes hour rows around its moving midpoint and persists within limits', async ({
		page
	}) => {
		await setup(page);
		await page.goto('/');
		await expect(dock(page)).toBeVisible();
		const grid = page.locator('.time-grid');
		await expect(grid).toHaveCSS('--px-per-min', '1');
		const scroll = page.locator('.time-scroll');
		await scroll.evaluate((element) => (element.scrollTop = 300));
		const start = await geometry(page);
		expect(
			await touch(page, 'touchstart', [
				{ id: 1, x: 150, y: 150 },
				{ id: 2, x: 150, y: 250 }
			])
		).toBe(true);
		await touch(page, 'touchmove', [
			{ id: 1, x: 150, y: 125 },
			{ id: 2, x: 150, y: 275 }
		]);
		await touch(page, 'touchmove', [
			{ id: 1, x: 150, y: 130 },
			{ id: 2, x: 150, y: 330 }
		]);
		await expect(grid).toHaveCSS('--px-per-min', '2');
		const enlarged = await geometry(page);
		expect(enlarged.rowHeight).toBeCloseTo(start.rowHeight * 2);
		expect((enlarged.scrollTop + 230) / 2).toBeCloseTo(
			start.scrollTop + 200,
			0
		);
		expect(enlarged.pageScale).toBe(start.pageScale);
		await expect(page.locator('.day-column').first()).toHaveCSS(
			'background-image',
			/120px\)$/
		);
		await touch(page, 'touchend', []);
		await page.reload();
		await expect(dock(page)).toBeVisible();
		await expect(grid).toHaveCSS('--px-per-min', '2');
		expect((await geometry(page)).rowHeight).toBeCloseTo(120);

		await touch(page, 'touchstart', [
			{ id: 3, x: 150, y: 200 },
			{ id: 4, x: 150, y: 201 }
		]);
		await touch(page, 'touchmove', [
			{ id: 3, x: 150, y: 100 },
			{ id: 4, x: 150, y: 400 }
		]);
		await expect(grid).toHaveCSS('--px-per-min', '4');
		await touch(page, 'touchmove', [
			{ id: 3, x: 150, y: 249 },
			{ id: 4, x: 150, y: 251 }
		]);
		await expect
			.poll(async () => {
				const value = await geometry(page);
				return Math.abs(value.rowHeight * 24 - value.height);
			})
			.toBeLessThan(1);
		await touch(page, 'touchend', []);
	});

	test('pinch cancels long-press editing and rebaselines replaced or cancelled fingers', async ({
		page
	}) => {
		const backend = await setup(page);
		await page.goto('/');
		await expect(dock(page)).toBeVisible();
		const grid = page.locator('.time-grid');
		await expect(grid).toHaveCSS('--px-per-min', '1');
		const column = page.locator('.day-column').first();
		const scroll = page.locator('.time-scroll');
		const bounds = (await scroll.boundingBox())!;
		const pointer = {
			pointerId: 1,
			pointerType: 'touch',
			button: 0,
			clientX: bounds.x + 150,
			clientY: bounds.y + 200
		};
		await column.dispatchEvent('pointerdown', pointer);
		expect(await touch(page, 'touchstart', [{ id: 1, x: 150, y: 200 }])).toBe(
			false
		);
		await column.dispatchEvent('pointerdown', { ...pointer, pointerId: 2 });
		await touch(page, 'touchstart', [
			{ id: 1, x: 150, y: 200 },
			{ id: 2, x: 250, y: 200 }
		]);
		await page.clock.runFor(350);
		await touch(page, 'touchmove', [
			{ id: 1, x: 100, y: 200 },
			{ id: 2, x: 300, y: 200 }
		]);
		await expect(grid).toHaveCSS('--px-per-min', '2');
		await touch(page, 'touchend', [{ id: 1, x: 100, y: 200 }]);
		await touch(page, 'touchmove', [{ id: 1, x: 100, y: 300 }]);
		await expect(grid).toHaveCSS('--px-per-min', '2');
		await touch(page, 'touchstart', [
			{ id: 1, x: 100, y: 300 },
			{ id: 3, x: 200, y: 300 }
		]);
		await touch(page, 'touchmove', [
			{ id: 1, x: 100, y: 300 },
			{ id: 3, x: 150, y: 300 }
		]);
		await expect(grid).toHaveCSS('--px-per-min', '1');
		await touch(page, 'touchcancel', []);
		for (const pointerId of [1, 2, 3])
			await column.dispatchEvent('pointerup', { ...pointer, pointerId });
		await page.clock.runFor(350);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.locator('.timed-ghost')).toHaveCount(0);
		expect(backend.requests).toEqual([]);
		expect(await touch(page, 'touchstart', [{ id: 4, x: 150, y: 200 }])).toBe(
			false
		);
		expect(await touch(page, 'touchmove', [{ id: 4, x: 150, y: 100 }])).toBe(
			false
		);
		await expect(grid).toHaveCSS('--px-per-min', '1');
		await expect(scroll).toHaveCSS('touch-action', 'pan-y');
		await touch(page, 'touchend', []);
	});

	test('swipes between days without scrolling, ignores vertical drags, and navigates once per gesture', async ({
		page
	}) => {
		await setup(page);
		await page.goto('/');
		await expect(dock(page)).toBeVisible();
		const heading = page.getByRole('heading', { level: 1 });
		await expect(heading).toHaveText('Monday, December 7, 2026');
		const scroll = page.locator('.time-scroll');
		await expect(scroll).toHaveCSS('touch-action', 'pan-y');
		await scroll.evaluate((element) => (element.scrollTop = 300));

		await touch(page, 'touchstart', [{ id: 1, x: 200, y: 200 }]);
		expect(await touch(page, 'touchmove', [{ id: 1, x: 194, y: 202 }])).toBe(
			false
		);
		expect(await touch(page, 'touchmove', [{ id: 1, x: 170, y: 204 }])).toBe(
			true
		);
		await expect(heading).toHaveText('Monday, December 7, 2026');
		expect(await touch(page, 'touchmove', [{ id: 1, x: 130, y: 206 }])).toBe(
			true
		);
		await expect(heading).toHaveText('Tuesday, December 8, 2026');
		await touch(page, 'touchmove', [{ id: 1, x: 40, y: 206 }]);
		await touch(page, 'touchend', []);
		await expect(heading).toHaveText('Tuesday, December 8, 2026');

		await touch(page, 'touchstart', [{ id: 2, x: 200, y: 200 }]);
		expect(await touch(page, 'touchmove', [{ id: 2, x: 206, y: 240 }])).toBe(
			false
		);
		expect(await touch(page, 'touchmove', [{ id: 2, x: 120, y: 260 }])).toBe(
			false
		);
		await touch(page, 'touchend', []);
		await expect(heading).toHaveText('Tuesday, December 8, 2026');

		await touch(page, 'touchstart', [{ id: 3, x: 100, y: 200 }]);
		await touch(page, 'touchmove', [{ id: 3, x: 170, y: 200 }]);
		await touch(page, 'touchend', []);
		await expect(heading).toHaveText('Monday, December 7, 2026');
		await expect(page.locator('.time-grid')).toHaveCSS('--px-per-min', '1');
		expect((await geometry(page)).pageScale).toBe(1);
	});

	test('locks page zoom outside the grid and keeps quick add at 16px', async ({
		page
	}) => {
		await setup(page);
		await page.goto('/');
		await expect(dock(page)).toBeVisible();
		const lock = await page.evaluate(() => {
			const gesture = new Event('gesturestart', {
				bubbles: true,
				cancelable: true
			});
			document.body.dispatchEvent(gesture);
			return {
				viewport: document
					.querySelector('meta[name="viewport"]')
					?.getAttribute('content'),
				rootTouchAction: getComputedStyle(document.body).touchAction,
				gesturePrevented: gesture.defaultPrevented
			};
		});
		expect(lock.viewport).toContain('maximum-scale=1');
		expect(lock.viewport).toContain('user-scalable=no');
		expect(lock.rootTouchAction).toBe('pan-x pan-y');
		expect(lock.gesturePrevented).toBe(true);
		await dock(page).getByRole('button', { name: 'Add entry' }).click();
		const field = page
			.getByRole('dialog', { name: 'Add entry' })
			.locator('[data-quick-add]');
		await expect(field).toBeFocused();
		await expect(field).toHaveCSS('font-size', '16px');
		expect(
			await field.evaluate((element) => {
				const mirror = element.parentElement!.querySelector('.mirror')!;
				const own = getComputedStyle(element);
				const other = getComputedStyle(mirror);
				return (
					own.fontSize === other.fontSize && own.lineHeight === other.lineHeight
				);
			})
		).toBe(true);
		expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
	});

	test('native touch input scrolls and switches an active long press to pinch without editing', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(
			browserName !== 'chromium',
			'Native multi-touch injection requires CDP'
		);
		const backend = await setup(page);
		await page.goto('/');
		await expect(dock(page)).toBeVisible();
		const scroll = page.locator('.time-scroll');
		await scroll.evaluate((element) => (element.scrollTop = 100));
		const bounds = (await scroll.boundingBox())!;
		const session = await context.newCDPSession(page);
		const dispatch = (
			type: 'touchStart' | 'touchMove' | 'touchEnd',
			points: { id: number; x: number; y: number }[]
		) =>
			session.send('Input.dispatchTouchEvent', {
				type,
				touchPoints: points.map((point) => ({
					...point,
					x: bounds.x + point.x,
					y: bounds.y + point.y
				}))
			});
		await dispatch('touchStart', [{ id: 1, x: 150, y: 300 }]);
		for (const y of [280, 250, 220, 180])
			await dispatch('touchMove', [{ id: 1, x: 150, y }]);
		await dispatch('touchEnd', []);
		await expect
			.poll(() => scroll.evaluate((element) => element.scrollTop))
			.toBeGreaterThan(100);
		const grid = page.locator('.time-grid');
		await expect(grid).toHaveCSS('--px-per-min', '1');

		await dispatch('touchStart', [{ id: 2, x: 150, y: 200 }]);
		await page.clock.runFor(350);
		await dispatch('touchMove', [{ id: 2, x: 150, y: 210 }]);
		await expect(page.locator('.timed-ghost')).toBeVisible();
		await dispatch('touchStart', [
			{ id: 2, x: 150, y: 210 },
			{ id: 3, x: 250, y: 210 }
		]);
		await expect(page.locator('.timed-ghost')).toHaveCount(0);
		await dispatch('touchMove', [
			{ id: 2, x: 100, y: 210 },
			{ id: 3, x: 300, y: 210 }
		]);
		await expect(grid).toHaveCSS('--px-per-min', '2');
		await dispatch('touchEnd', []);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		expect(backend.requests).toEqual([]);
		expect((await geometry(page)).pageScale).toBe(1);
		await session.detach();
	});
});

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
	await expect
		.poll(async () => (await dock(page).boundingBox())!.y)
		.toBeGreaterThanOrEqual(page.viewportSize()!.height);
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

test('the last task remains reachable above the raised dock', async ({
	page
}) => {
	const backend = await setup(page);
	backend.items = Array.from({ length: 30 }, (_, index) => ({
		id: `task-${index}`,
		calendarId: CALENDARS[0].id,
		kind: 'task',
		title: `Task ${String(index).padStart(2, '0')}`,
		allDay: true,
		start: '2026-12-07',
		end: '2026-12-08',
		readOnly: false,
		etag: null,
		recurrence: null,
		recurrenceRule: null,
		task: {
			status: 'NEEDS-ACTION',
			completedAt: null,
			timing: 'date',
			start: '2026-12-07',
			due: null
		}
	}));
	await page.goto('/tasks/today');
	await expect(page.locator('.task-row')).toHaveCount(30);
	await dock(page).getByRole('button', { name: 'Add entry' }).focus();
	await page.locator('.workspace').evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	await expect
		.poll(async () => {
			const taskBox = (await page.locator('.task-row').last().boundingBox())!;
			const dockBox = (await dock(page).boundingBox())!;
			return taskBox.y + taskBox.height - dockBox.y;
		})
		.toBeLessThanOrEqual(0);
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

test('opens on the chosen task view at startup while deep links keep the calendar', async ({
	page
}) => {
	await setup(page);
	await page.addInitScript(() => {
		const saved = JSON.parse(localStorage.getItem('zkoyomi.general') ?? '{}');
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({ ...saved, startScreen: 'today' })
		);
	});
	await page.goto('/');
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await expect(page.locator('.toolbar h1')).toHaveText('Today');
	await expect(
		dock(page).getByRole('link', { name: /^Tasks/ })
	).toHaveAttribute('aria-current', 'page');
	await dock(page).getByRole('link', { name: 'Calendar' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('.day-heading')).toHaveCount(1);

	await page.goto('/?date=2026-12-10');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Thursday, December 10, 2026'
	);
	await expect(page).toHaveURL(/\/$/);

	await page.goto('/');
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const startScreen = page.getByLabel('Startup screen');
	await expect(startScreen).toHaveValue('today');
	await startScreen.selectOption('calendar');
	await page.keyboard.press('Escape');
	await page.goto('/');
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('.day-heading')).toHaveCount(1);
});

test('shows raw provider data in the editor only while the debugging preference is on', async ({
	page
}) => {
	const backend = await setup(page);
	const ics =
		'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:weekly\r\nSUMMARY:Weekly report\r\nDTSTART:20261207T090000Z\r\nDUE:20261207T100000Z\r\nRRULE:FREQ=WEEKLY\r\nEND:VTODO\r\nEND:VCALENDAR\r\n';
	backend.items.push({
		id: 'weekly-item',
		calendarId: 'caldav:one:YQ',
		kind: 'task',
		title: 'Weekly report',
		allDay: false,
		start: '2026-12-07T09:00:00+00:00[UTC]',
		end: '2026-12-07T10:00:00+00:00[UTC]',
		readOnly: false,
		etag: '"v1"',
		recurrence: null,
		recurrenceRule: { frequency: 'weekly' },
		task: {
			status: 'NEEDS-ACTION',
			completedAt: null,
			timing: 'start-due',
			start: '2026-12-07T09:00:00+00:00[UTC]',
			due: '2026-12-07T10:00:00+00:00[UTC]'
		}
	});
	let sourceRequests = 0;
	await page.route('**/api/items/*/source', (route) => {
		sourceRequests += 1;
		return route.fulfill({
			json: {
				provider: 'caldav',
				contentType: 'text/calendar',
				href: 'https://calendar.example/tasks/weekly.ics',
				etag: '"v1"',
				data: ics
			}
		});
	});
	await page.goto('/');
	await page.getByRole('button', { name: /^Weekly report/ }).click();
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await expect(editor).toBeVisible();
	await expect(editor.locator('details.raw-data')).toHaveCount(0);
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByLabel('Show raw entry data').check();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: /^Weekly report/ }).click();
	const raw = editor.locator('details.raw-data');
	await expect(raw).toBeVisible();
	expect(sourceRequests).toBe(0);
	await raw.locator('summary').click();
	await expect(raw.locator('pre')).toContainText('RRULE:FREQ=WEEKLY');
	await expect(raw).toContainText('CalDAV · text/calendar');
	await expect(raw).toContainText('ETag "v1"');
	expect(sourceRequests).toBe(1);
	await expect(raw.getByRole('button', { name: 'Copy' })).toBeVisible();
	await page.keyboard.press('Escape');

	await dock(page).getByRole('button', { name: 'Add entry' }).click();
	await expect(
		page.getByRole('dialog', { name: 'Add entry' }).locator('details.raw-data')
	).toHaveCount(0);
});

test('completed and editing styles reach all-day chips and timed blocks alike', async ({
	page
}) => {
	const backend = await setup(page);
	const task = (id: string, allDay: boolean) => ({
		id,
		calendarId: 'caldav:one:YQ',
		kind: 'task',
		title: id,
		allDay,
		start: allDay ? '2026-12-07' : '2026-12-07T09:00:00+00:00[UTC]',
		end: allDay ? '2026-12-08' : '2026-12-07T10:00:00+00:00[UTC]',
		readOnly: false,
		etag: '"v1"',
		recurrence: null,
		recurrenceRule: null,
		task: {
			status: 'COMPLETED',
			completedAt: '2026-12-06T00:00:00Z',
			timing: allDay ? 'date' : 'start-due',
			start: allDay ? '2026-12-07' : '2026-12-07T09:00:00+00:00[UTC]',
			due: allDay ? null : '2026-12-07T10:00:00+00:00[UTC]'
		}
	});
	backend.items.push(task('All-day done', true), task('Timed done', false));
	await page.goto('/');
	const chip = page.locator('.item-chip.completed', {
		hasText: 'All-day done'
	});
	const block = page.locator('.timed-item.completed', {
		hasText: 'Timed done'
	});
	// Shared rules live in more than one component; both must still apply.
	for (const element of [chip, block]) {
		await expect(element).toHaveCSS('opacity', '0.55');
		await expect(element).toHaveCSS('text-decoration-line', 'line-through');
	}
	const background = (locator: typeof chip) =>
		locator.evaluate((element) => getComputedStyle(element).backgroundColor);
	const chipIdle = await background(chip);
	await chip.click();
	await expect(chip).toHaveClass(/editing/);
	expect(await background(chip)).not.toBe(chipIdle);
	await page.keyboard.press('Escape');
	const blockIdle = await background(block);
	await block.click();
	await expect(block).toHaveClass(/editing/);
	expect(await background(block)).not.toBe(blockIdle);
});
