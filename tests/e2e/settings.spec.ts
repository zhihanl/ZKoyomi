import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.js';

async function expectCompactControl(control: Locator) {
	await expect(control).toHaveCSS('font-size', '12px');
	await expect(control).toHaveCSS('padding', '6px');
	await expect(control).toHaveCSS('border-radius', '4px');
	await expect(control).toHaveCSS('border-top-width', '0px');
	const bounds = (await control.boundingBox())!;
	expect(bounds.height).toBeGreaterThanOrEqual(30);
	expect(bounds.height).toBeLessThanOrEqual(32);
}

async function expectSettingsLayout(dialog: Locator, width: number) {
	const layout = await dialog.evaluate((element) => {
		const bounds = element.getBoundingClientRect();
		const section = element.querySelector('section')!;
		const firstLabel = section.querySelector('label')!;
		const description =
			firstLabel.previousElementSibling!.getBoundingClientRect();
		const firstField = firstLabel.getBoundingClientRect();
		return {
			width: bounds.width,
			height: bounds.height,
			viewportHeight: innerHeight,
			overflow: element.scrollWidth > element.clientWidth,
			centerX: bounds.x + bounds.width / 2 - innerWidth / 2,
			centerY: bounds.y + bounds.height / 2 - innerHeight / 2,
			descriptionGap: firstField.top - description.bottom,
			padding: [...element.querySelectorAll('header, nav, section')].map(
				(part) => {
					const style = getComputedStyle(part);
					return [
						style.paddingTop,
						style.paddingRight,
						style.paddingBottom,
						style.paddingLeft
					];
				}
			)
		};
	});
	expect(layout.width).toBeCloseTo(width, 0);
	expect(layout.centerX).toBeCloseTo(0, 0);
	expect(layout.centerY).toBeCloseTo(0, 0);
	expect(layout.height).toBeLessThanOrEqual(layout.viewportHeight - 24);
	if (width === 880) expect(layout.height).toBeLessThanOrEqual(720);
	expect(layout.overflow).toBe(false);
	expect(layout.descriptionGap).toBe(12);
	for (const padding of layout.padding)
		expect(padding).toEqual(['12px', '12px', '12px', '12px']);
	await expect(dialog).toHaveCSS('font-size', '13px');
	await expect(dialog).toHaveCSS('border-radius', '10px');
	await expectCompactControl(dialog.getByLabel('First day of week'));
	const close = (await dialog
		.getByRole('button', { name: 'Close settings' })
		.boundingBox())!;
	expect(close.width).toBe(28);
	expect(close.height).toBe(28);
}

test('reports a pending connection-save failure even after settings closes @radicale', async ({
	page
}) => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			await gate;
			await route.fulfill({
				status: 500,
				json: {
					error:
						'Could not save source configuration. Previous connections are unchanged.'
				}
			});
		} else
			await route.fulfill({
				json: {
					revision: 'one',
					googleEnabled: false,
					sources: [
						{
							id: 'existing',
							provider: 'caldav',
							name: 'Existing',
							url: 'https://calendar.example/',
							hasPassword: true,
							hasAccessToken: false,
							hasRefreshToken: false
						}
					]
				}
			});
	});
	await page.goto('/');
	await expect(page.getByText('Planning session')).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await page
		.getByRole('button', { name: 'Rename Existing', exact: true })
		.click();
	await page.getByLabel('Connection name for Existing').fill('Renamed');
	const request = page.waitForRequest(
		(request) =>
			request.method() === 'POST' && request.url().endsWith('/api/sources')
	);
	await page.getByRole('button', { name: 'Close settings' }).click();
	await request;
	await expect(page.getByRole('dialog')).toHaveCount(0);
	release();
	await expect(
		page
			.getByRole('status')
			.filter({ hasText: 'Could not save source configuration' })
	).toBeVisible();
});

test('shows one-way task sync cards with health and issues', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const taskCalendarId = 'caldav:task-source:dGFza3M';
	const googleCalendarId = 'google:google-source:primary';
	const secondTaskCalendarId = 'caldav:task-source:dGFza3My';
	const secondGoogleCalendarId = 'google:google-source:secondary';
	const availableTaskCalendarId = 'caldav:task-source:YXZhaWxhYmxl';
	const availableGoogleCalendarId = 'google:google-source:available';
	const readOnlyGoogleCalendarId = 'google:google-source:shared';
	const syncConnection = {
		id: 'sync-one',
		taskCalendarId,
		googleCalendarId,
		lastSuccessfulSync: '2026-05-01T12:00:00.000Z',
		lastError: null,
		issues: [
			{ id: 'issue-undated', type: 'undated', taskIds: ['one', 'two'] },
			{
				id: 'issue-unsupported',
				type: 'unsupported',
				taskIds: ['three'],
				details: [
					{
						taskId: 'three',
						title: 'Water plants',
						reason: 'Recurring task has no start',
						url: 'https://caldav.example/tasks/three.ics',
						status: 'NEEDS-ACTION',
						start: 'none',
						due: '2026-06-01',
						duration: 'none'
					}
				]
			}
		]
	};
	const secondSyncConnection = {
		id: 'sync-two',
		taskCalendarId: secondTaskCalendarId,
		googleCalendarId: secondGoogleCalendarId,
		lastSuccessfulSync: null,
		lastError: 'google-reconnect',
		issues: []
	};
	const requests: Record<string, unknown>[] = [];
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'task-source', provider: 'caldav', name: 'Tasks' },
					{ id: 'google-source', provider: 'google', name: 'Google' }
				],
				calendars: [
					{
						id: taskCalendarId,
						sourceId: 'task-source',
						name: 'Tasks',
						readOnly: false,
						supports: { events: false, tasks: true }
					},
					{
						id: googleCalendarId,
						sourceId: 'google-source',
						name: 'Primary',
						readOnly: false,
						supports: { events: true, tasks: false }
					},
					{
						id: secondTaskCalendarId,
						sourceId: 'task-source',
						name: 'Tasks 2',
						readOnly: false,
						supports: { events: false, tasks: true }
					},
					{
						id: secondGoogleCalendarId,
						sourceId: 'google-source',
						name: 'Secondary',
						readOnly: false,
						supports: { events: true, tasks: false }
					},
					{
						id: availableTaskCalendarId,
						sourceId: 'task-source',
						name: 'Available tasks',
						readOnly: true,
						supports: { events: false, tasks: true }
					},
					{
						id: readOnlyGoogleCalendarId,
						sourceId: 'google-source',
						name: 'Shared events',
						readOnly: true,
						supports: { events: true, tasks: false }
					},
					{
						id: availableGoogleCalendarId,
						sourceId: 'google-source',
						name: 'Available events',
						readOnly: false,
						supports: { events: true, tasks: false }
					}
				]
			}
		})
	);
	await page.route('**/api/items**', (route) => route.fulfill({ json: [] }));
	await page.route('**/api/tasks', (route) => route.fulfill({ json: [] }));
	let reconcileMinutes = 15;
	await page.route('**/api/task-sync', async (route) => {
		if (route.request().method() === 'POST') {
			const body = route.request().postDataJSON() as Record<string, unknown>;
			requests.push(body);
			if (body.action === 'configure')
				reconcileMinutes = body.reconcileMinutes as number;
		}
		await route.fulfill({
			json: {
				revision: `revision-${requests.length}`,
				reconcileMinutes,
				connections: [syncConnection, secondSyncConnection]
			}
		});
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sync', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(
		dialog.getByRole('heading', { name: 'Tasks (Tasks) → Primary (Google)' })
	).toBeVisible();
	await expect(
		dialog.getByRole('heading', { name: /Tasks 2 .* Secondary/ })
	).toBeVisible();
	const cards = dialog.getByRole('article', { name: 'Task sync connection' });
	await expect(cards).toHaveCount(2);
	await expect(cards.nth(1).getByRole('alert')).toContainText(
		'google reconnect'
	);
	const mobileCard = await cards.nth(1).boundingBox();
	if (!mobileCard) throw new Error('Second sync card is not visible');
	expect(mobileCard.width).toBeLessThanOrEqual(390);
	await expect(
		cards.first().getByText('Task has no schedule (2)')
	).toBeVisible();
	await expect(
		cards.first().getByText('Unsupported item or schedule (1)')
	).toBeVisible();
	// Issues expand to name each task; issues without details fall back to IDs.
	await cards.first().getByText('Unsupported item or schedule (1)').click();
	const unsupported = cards.first().locator('.issue').nth(1);
	await expect(unsupported.locator('.issue-task')).toHaveText('Water plants');
	await expect(unsupported.locator('.issue-reason')).toHaveText(
		'Recurring task has no start'
	);
	await expect(unsupported.locator('.issue-id')).toHaveText('three');
	await expect(unsupported.locator('.issue-facts dt')).toHaveText([
		'Status',
		'Start',
		'Due',
		'Duration',
		'Resource'
	]);
	await expect(unsupported.locator('.issue-facts dd')).toHaveText([
		'NEEDS-ACTION',
		'none',
		'2026-06-01',
		'none',
		'https://caldav.example/tasks/three.ics'
	]);
	await cards.first().getByText('Task has no schedule (2)').click();
	await expect(
		cards.first().locator('.issue').first().locator('.issue-task')
	).toHaveText(['one', 'two']);
	await expect(
		cards.first().locator('.issue').first().locator('.issue-facts')
	).toHaveCount(0);
	await expect(
		dialog.getByText(/changes made to mirrored events/)
	).toBeVisible();

	const addTaskCalendar = dialog.getByLabel('CalDAV task calendar');
	const addGoogleCalendar = dialog.getByLabel('Google calendar');
	await expect(addTaskCalendar.locator('option')).toHaveCount(2);
	await expect(addGoogleCalendar.locator('option')).toHaveCount(2);
	await expect(addTaskCalendar.locator('option').nth(1)).toHaveAttribute(
		'value',
		availableTaskCalendarId
	);
	await expect(addGoogleCalendar.locator('option').nth(1)).toHaveAttribute(
		'value',
		availableGoogleCalendarId
	);
	await addTaskCalendar.selectOption(availableTaskCalendarId);
	await addGoogleCalendar.selectOption(availableGoogleCalendarId);
	let confirmation = '';
	page.once('dialog', async (dialogEvent) => {
		confirmation = dialogEvent.message();
		await dialogEvent.accept();
	});
	await dialog.getByRole('button', { name: 'Add connection' }).click();
	await expect.poll(() => requests[0]?.action).toBe('create');
	expect(confirmation).toContain(
		'Edits made to mirrored events in Google, including reminders, are overwritten'
	);
	expect(requests[0]).toMatchObject({
		taskCalendarId: availableTaskCalendarId,
		googleCalendarId: availableGoogleCalendarId
	});
	await cards.nth(1).getByRole('button', { name: 'Sync now' }).click();
	await expect
		.poll(() => requests[1])
		.toMatchObject({
			action: 'run',
			connectionId: 'sync-two'
		});
	page.once('dialog', async (dialogEvent) => {
		confirmation = dialogEvent.message();
		await dialogEvent.accept();
	});
	await cards.nth(1).getByRole('button', { name: 'Remove sync' }).click();
	await expect
		.poll(() => requests[2])
		.toMatchObject({
			action: 'remove',
			connectionId: 'sync-two',
			confirmed: true
		});
	expect(confirmation).toContain('mirrored Google events are kept');

	// The Google reconciliation interval is editable and saved explicitly.
	const interval = dialog.getByLabel('Reconcile with Google every');
	await expect(interval).toHaveValue('15');
	const saveInterval = dialog.getByRole('button', { name: 'Save interval' });
	await expect(saveInterval).toBeDisabled();
	await interval.fill('60');
	await saveInterval.click();
	await expect
		.poll(() => requests[3])
		.toMatchObject({ action: 'configure', reconcileMinutes: 60 });
	await expect(interval).toHaveValue('60');
	await expect(saveInterval).toBeDisabled();
});

test('opening settings cancels an active gesture and an unsaved entry draft @radicale', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility', exact: true })
	).toBeVisible();
	const scroll = (await page.locator('.time-scroll').boundingBox())!;
	const column = (await page.locator('.day-column').first().boundingBox())!;
	const x = column.x + column.width / 2;
	await page.mouse.move(x, scroll.y + 180);
	await page.mouse.down();
	await page.mouse.move(x, scroll.y + 215, { steps: 4 });
	await expect(page.locator('.timed-ghost')).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page.locator('.timed-ghost')).toHaveCount(0);
	await page.mouse.up();
	await page
		.getByRole('dialog')
		.getByLabel('Display time zone')
		.selectOption('America/New_York');
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	await page.keyboard.press('c');
	await page.getByLabel('Title').fill('Unsaved draft');
	await page.getByRole('button', { name: 'Settings', exact: true }).focus();
	await page.keyboard.press('Enter');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
});

test('uses non-default snapping for creation, movement, and minimum resizing', async ({
	page
}) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 30
			})
		)
	);
	const calendar = {
		id: 'snap-calendar',
		sourceId: 'snap-source',
		name: 'Snap',
		color: '#123456',
		readOnly: false,
		supports: { events: true, tasks: false },
		visible: true
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'snap-source', provider: 'caldav', name: 'Snap' }],
				calendars: [calendar]
			}
		})
	);
	let items: Record<string, unknown>[] = [];
	await page.route(/\/api\/items(?:\/[^?]+|\?.*)?$/, async (route) => {
		if (route.request().method() === 'POST') {
			const draft = route.request().postDataJSON();
			const item = {
				...draft,
				id: 'snap-item',
				etag: null,
				readOnly: false,
				recurrence: null,
				task: null
			};
			items = [item];
			await route.fulfill({ status: 201, json: item });
		} else if (route.request().method() === 'PATCH') {
			items = [{ ...items[0], ...route.request().postDataJSON() }];
			await route.fulfill({ json: items[0] });
		} else await route.fulfill({ json: items });
	});
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Snap visibility', exact: true })
	).toBeVisible();
	await page.locator('.time-scroll').evaluate((element) => {
		element.scrollTop = 480;
	});
	const first = (await page.locator('.day-column').first().boundingBox())!;
	const x = first.x + first.width / 2;
	const y = first.y + 540;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y + 32, { steps: 4 });
	await page.mouse.up();
	await expect(page.getByLabel('Starts')).toHaveValue(/T09:00$/);
	await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(/T09:30$/);
	await page.getByLabel('Title').fill('Snapped entry');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	const entry = page.getByRole('button', { name: 'Snapped entry' });
	await expect(entry).toBeVisible();
	const before = (await entry.boundingBox())!;
	const nextDay = (await page.locator('.day-column').nth(1).boundingBox())!;
	await page.mouse.move(
		before.x + before.width / 2,
		before.y + before.height / 2
	);
	await page.mouse.down();
	await page.mouse.move(
		nextDay.x + nextDay.width / 2,
		before.y + before.height / 2 + 30,
		{ steps: 4 }
	);
	await page.mouse.up();
	await entry.click();
	await expect(page.getByLabel('Starts')).toHaveValue(/T09:30$/);
	await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(/T10:00$/);
	await page.keyboard.press('Escape');
	const moved = (await entry.boundingBox())!;
	await page.mouse.move(moved.x + moved.width / 2, moved.y + moved.height - 2);
	await page.mouse.down();
	await page.mouse.move(moved.x + moved.width / 2, moved.y + 2, { steps: 4 });
	await page.mouse.up();
	await entry.click();
	await expect(page.getByLabel('Starts')).toHaveValue(/T09:30$/);
	await expect(page.getByLabel('Ends', { exact: true })).toHaveValue(/T10:00$/);
});

test('settings persists General preferences, contains focus, and suspends calendar shortcuts @radicale', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toBeVisible();
	await page.getByRole('button', { name: 'Calendar visibility' }).click();
	await page.locator('.time-scroll').dispatchEvent('wheel', {
		deltaY: 200,
		ctrlKey: true,
		cancelable: true
	});
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('zkoyomi.pxPerMin')))
		.not.toBeNull();
	const zoom = await page.evaluate(() =>
		localStorage.getItem('zkoyomi.pxPerMin')
	);
	const cog = page.getByRole('button', { name: 'Settings', exact: true });
	await expect(cog).toHaveCount(1);
	const cogBox = await cog.boundingBox();
	const toolbar = await page.locator('.toolbar').boundingBox();
	const controls = page.locator('.toolbar-controls');
	await expect(controls.locator(':scope > *')).toHaveCount(4);
	expect(cogBox!.x + cogBox!.width).toBeLessThanOrEqual(
		toolbar!.x + toolbar!.width
	);
	expect(cogBox!.y).toBeGreaterThanOrEqual(toolbar!.y);
	expect(cogBox!.y + cogBox!.height).toBeLessThanOrEqual(
		toolbar!.y + toolbar!.height
	);
	await cog.click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog).toBeVisible();
	await expectSettingsLayout(dialog, 880);
	await page.getByLabel('First day of week').selectOption('7');
	await page.getByLabel('Theme', { exact: true }).selectOption('light');
	await page
		.getByRole('dialog')
		.getByLabel('Display time zone')
		.selectOption('UTC');
	await expect(page.getByLabel('Time format')).toHaveValue('12-hour');
	await expect(
		page.locator('.hour-label[data-time-zone="UTC"][data-hour="13"]')
	).toHaveText('1 PM');
	await page.getByLabel('Time format').selectOption('24-hour');
	await expect(
		page.locator('.hour-label[data-time-zone="UTC"][data-hour="13"]')
	).toHaveText('13:00');
	// Midnight labels at the grid edges stay hidden in every time format.
	await expect(
		page.locator('.hour-label[data-time-zone="UTC"][data-hour="0"]')
	).toHaveCount(0);
	await expect(
		page.locator('.hour-label[data-time-zone="UTC"][data-hour="1"]')
	).toHaveText('01:00');
	await page.getByLabel('Time snap interval').selectOption('30');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(
		await page.evaluate(
			() => getComputedStyle(document.documentElement).colorScheme
		)
	).toBe('light');
	const heading = await page.locator('h1').textContent();
	await dialog.getByRole('button', { name: 'General', exact: true }).focus();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('c');
	await expect(page.locator('h1')).toHaveText(heading!);
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	for (let i = 0; i < 10; i += 1) await page.keyboard.press('Tab');
	const focusedElement = await page.evaluate(
		() => document.activeElement?.outerHTML ?? 'no active element'
	);
	expect(
		await dialog.evaluate((element) =>
			element.contains(document.activeElement)
		),
		`Focus escaped to ${focusedElement}`
	).toBe(true);
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(cog).toBeFocused();
	await expect(page.locator('.day-heading span').first()).toHaveText('Sun');
	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Calendar visibility' })
	).toHaveAttribute('aria-pressed', 'false');
	expect(
		await page.evaluate(() => localStorage.getItem('zkoyomi.pxPerMin'))
	).toBe(zoom);
	await cog.click();
	await expect(page.getByLabel('First day of week')).toHaveValue('7');
	await expect(page.getByLabel('Theme', { exact: true })).toHaveValue('light');
	await expect(page.getByLabel('Time format')).toHaveValue('24-hour');
	await expect(page.getByLabel('Time snap interval')).toHaveValue('30');
	await page.getByLabel('Theme', { exact: true }).selectOption('dark');
	await page.emulateMedia({ colorScheme: 'light' });
	expect(
		await page.evaluate(
			() => getComputedStyle(document.documentElement).colorScheme
		)
	).toBe('dark');
	await page.getByLabel('Theme', { exact: true }).selectOption('system');
	expect(
		await page.evaluate(
			() => getComputedStyle(document.documentElement).colorScheme
		)
	).toBe('light');
	await expect(page.getByLabel('Default calendar view')).toHaveValue('week');
	await page.getByLabel('Default calendar view').selectOption('three-day');
	await expect(page.locator('.day-heading')).toHaveCount(3);
	await page.reload();
	await expect(page.locator('.day-heading')).toHaveCount(3);
});

test('settings remains usable on mobile and reports invalid saved preferences @radicale', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 667 });
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'invalid',
				snapMinutes: 15
			})
		)
	);
	await page.goto('/');
	await expect(page.getByRole('alert')).toContainText('time zone');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog).toBeVisible();
	await expectSettingsLayout(dialog, 351);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth)
	).toBeLessThanOrEqual(375);
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Sign in with Google', exact: true })
	).toHaveCount(0);
	const googleProvider = page.getByRole('button', {
		name: 'Google Calendar',
		exact: true
	});
	await expect(googleProvider).toBeEnabled();
	await googleProvider.focus();
	await page.keyboard.press('Enter');
	await expect(
		page.getByRole('button', { name: 'Sign in with Google', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await expect(
		page.getByRole('heading', { name: 'CalDAV', exact: true })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Sign in with Google', exact: true })
	).toHaveCount(0);
	await page.getByRole('button', { name: 'Add CalDAV connection' }).click();
	const addDialog = page.getByRole('dialog', { name: 'Add CalDAV connection' });
	await expect(addDialog).toBeVisible();
	await expectCompactControl(addDialog.getByLabel('Connection name'));
	await expectCompactControl(addDialog.getByLabel('Authentication'));
	await addDialog
		.getByRole('button', { name: 'Save connection' })
		.scrollIntoViewIfNeeded();
	await expect(
		addDialog.getByRole('button', { name: 'Save connection' })
	).toBeInViewport();
	expect(
		await addDialog.evaluate((element) => {
			const bounds = element.getBoundingClientRect();
			return (
				element.scrollWidth <= element.clientWidth &&
				bounds.x >= 0 &&
				bounds.right <= innerWidth &&
				Math.abs(bounds.x + bounds.width / 2 - innerWidth / 2) < 1 &&
				Math.abs(bounds.y + bounds.height / 2 - innerHeight / 2) < 1
			);
		})
	).toBe(true);
	await addDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await page.getByRole('button', { name: 'Close settings' }).click();
	await expect(dialog).toHaveCount(0);
});

test('changes display zone across DST without writing timed instants or all-day dates', async ({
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
	const calendar = {
		id: 'zone-calendar',
		sourceId: 'zone-source',
		name: 'Zone',
		color: '#123456',
		readOnly: false,
		supports: { events: true, tasks: false },
		visible: true
	};
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [{ id: 'zone-source', provider: 'caldav', name: 'Zone' }],
				calendars: [calendar]
			}
		})
	);
	const item = {
		id: 'dst-item',
		calendarId: calendar.id,
		kind: 'event',
		title: 'DST item',
		allDay: false,
		start: '2026-03-08T07:30:00+00:00[UTC]',
		end: '2026-03-08T08:30:00+00:00[UTC]',
		etag: null,
		readOnly: false,
		recurrence: null,
		task: null
	};
	let writes = 0;
	await page.route(/\/api\/items(?:\?.*)?$/, (route) => {
		if (route.request().method() !== 'GET') writes += 1;
		return route.fulfill({
			json: [
				item,
				{
					...item,
					id: 'all-day',
					title: 'All-day date',
					allDay: true,
					start: '2026-03-08',
					end: '2026-03-09'
				}
			]
		});
	});
	await page.goto('/');
	const dstItem = page.getByRole('button', {
		name: 'DST item, 7:30am - 8:30am'
	});
	await expect(dstItem).toBeVisible();
	await expect(dstItem.locator('.time-range')).toBeVisible();
	await page.getByRole('button', { name: /^DST item, / }).click();
	await expect(page.getByLabel('Starts')).toHaveValue('2026-03-08T07:30');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page
		.getByRole('dialog')
		.getByLabel('Display time zone')
		.selectOption('America/New_York');
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('button', { name: 'DST item, 3:30am - 4:30am' })
	).toBeVisible();
	await page.getByRole('button', { name: /^DST item, / }).click();
	await expect(page.getByLabel('Starts')).toHaveValue('2026-03-08T03:30');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByLabel('Time format').selectOption('24-hour');
	await expect(
		page.getByRole('button', { name: 'DST item, 03:30 - 04:30' })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'All-day date', exact: true }).click();
	await expect(page.getByLabel('Starts')).toHaveValue('2026-03-08');
	expect(writes).toBe(0);
});

test('manages multiple connections, preserves credentials on rename, and prunes removed items on refresh failure', async ({
	page
}) => {
	let connections = [
		{
			id: 'radicale-dev',
			provider: 'caldav',
			name: 'Existing',
			url: 'http://radicale:5232/',
			username: 'dev',
			authMethod: 'Basic',
			hasPassword: true,
			hasAccessToken: false,
			hasRefreshToken: false
		}
	];
	let revision = 'one';
	let removed = false;
	let removalFailed = false;
	let removalGate: Promise<void> | null = null;
	let renameFailed = false;
	let addFailed = false;
	let testFailed = false;
	let addGate: Promise<void> | null = null;
	let renameRequests = 0;
	let testedPassword: unknown;
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			const body = route.request().postDataJSON();
			expect(body.revision).toBe(revision);
			if (body.rename) {
				renameRequests++;
				if (!body.rename.name.trim()) {
					await route.fulfill({
						status: 400,
						json: { error: 'Connection name is required' }
					});
					return;
				}
				if (renameFailed) {
					await route.fulfill({
						status: 500,
						json: { error: 'Rename failed' }
					});
					return;
				}
			}
			if (body.removeId) {
				if (removalFailed) {
					await route.fulfill({
						status: 500,
						json: { error: 'Removal failed' }
					});
					return;
				}
				if (removalGate) await removalGate;
				removed = true;
				connections = connections.filter(
					(source) => source.id !== body.removeId
				);
			} else if (body.rename) {
				connections = connections.map((source) =>
					source.id === body.rename.id
						? { ...source, name: body.rename.name }
						: source
				);
			} else {
				if (addFailed) {
					await route.fulfill({ status: 500, json: { error: 'Add failed' } });
					return;
				}
				if (addGate) await addGate;
				expect(body.draft.password).toEqual({
					action: 'replace',
					value: ' example password '
				});
				const value = {
					...body.draft,
					id: body.draft.id ?? 'second',
					hasPassword: true,
					hasAccessToken: false,
					hasRefreshToken: false
				};
				connections = body.draft.id
					? connections.map((source) =>
							source.id === value.id ? value : source
						)
					: [...connections, value];
			}
			revision += 'x';
		}
		await route.fulfill({
			json: { sources: connections, revision, googleEnabled: false }
		});
	});
	await page.route('**/api/sources/test', (route) => {
		testedPassword = route.request().postDataJSON().draft.password;
		return route.fulfill(
			testFailed
				? { status: 502, json: { error: 'Test failed' } }
				: { json: { ok: true } }
		);
	});
	await page.route('**/api/calendars', async (route) => {
		if (removed)
			await route.fulfill({
				status: 502,
				json: { error: 'Other provider unavailable' }
			});
		else await route.continue();
	});
	await page.goto('/');
	await expect(page.getByText('Planning session')).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await page
		.getByRole('button', { name: 'Rename Existing', exact: true })
		.click();
	const renameInput = page.getByLabel('Connection name for Existing');
	await expect(renameInput).toBeFocused();
	await expect(
		page.getByRole('heading', { name: 'Rename connection' })
	).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Save name' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
	await page.getByRole('heading', { name: 'CalDAV', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Rename Existing' })
	).toBeVisible();
	expect(renameRequests).toBe(0);
	await page.getByRole('button', { name: 'Rename Existing' }).click();
	await renameInput.fill('Discarded');
	await renameInput.press('Escape');
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page.getByText('Existing', { exact: true })).toBeVisible();
	expect(renameRequests).toBe(0);
	await page.getByRole('button', { name: 'Rename Existing' }).click();
	await renameInput.fill('  ');
	await page.getByRole('heading', { name: 'CalDAV', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText(
		'Connection name is required'
	);
	await expect(renameInput).toHaveValue('  ');
	await renameInput.fill('Renamed');
	renameFailed = true;
	await renameInput.press('Enter');
	await expect(page.getByRole('alert')).toContainText('Rename failed');
	await expect(renameInput).toHaveValue('Renamed');
	renameFailed = false;
	await renameInput.press('Enter');
	await expect(
		page.getByRole('button', { name: 'Rename Renamed', exact: true })
	).toBeVisible();
	await page
		.getByRole('button', { name: 'Add CalDAV connection', exact: true })
		.click();
	const addDialog = page.getByRole('dialog', { name: 'Add CalDAV connection' });
	await expect(addDialog).toBeVisible();
	await expect(addDialog.getByLabel('Connection name')).toBeFocused();
	await addDialog.getByLabel('Connection name').fill('Discarded');
	const password = addDialog.getByLabel('Password', { exact: true });
	await expect(password).toHaveAttribute('type', 'password');
	await expect(addDialog.getByLabel('Password action')).toHaveCount(0);
	await password.fill('discarded password');
	await addDialog.getByLabel('Authentication').selectOption('Bearer');
	await expect(password).toHaveCount(0);
	await addDialog.getByLabel('Bearer token action').selectOption('replace');
	await addDialog.getByLabel('Bearer token', { exact: true }).fill('temporary');
	await page.keyboard.press('Escape');
	await expect(addDialog).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Add CalDAV connection' })
	).toBeFocused();
	expect(connections).toHaveLength(1);
	await page.getByRole('button', { name: 'Add CalDAV connection' }).click();
	await expect(addDialog.getByLabel('Connection name')).toBeEmpty();
	await expect(addDialog.getByLabel('Authentication')).toHaveValue('Basic');
	await expect(password).toBeEmpty();
	await expect(
		addDialog.getByLabel('Bearer token', { exact: true })
	).toHaveCount(0);
	await addDialog.getByLabel('Connection name').fill('Second');
	await addDialog.getByLabel('CalDAV URL').fill('https://calendar.example/');
	testFailed = true;
	await addDialog.getByRole('button', { name: 'Test connection' }).click();
	await expect(addDialog.getByRole('alert')).toContainText('Test failed');
	expect(testedPassword).toEqual({ action: 'keep' });
	testFailed = false;
	await password.fill(' example password ');
	await addDialog.getByLabel('Authentication').selectOption('Digest');
	await addDialog.getByRole('button', { name: 'Test connection' }).click();
	await expect(
		addDialog.getByRole('status').filter({ hasText: 'test succeeded' })
	).toBeVisible();
	expect(testedPassword).toEqual({
		action: 'replace',
		value: ' example password '
	});
	await addDialog.getByLabel('Authentication').selectOption('Bearer');
	await addDialog.getByRole('button', { name: 'Test connection' }).click();
	await expect(
		addDialog.getByRole('button', { name: 'Test connection' })
	).toBeEnabled();
	expect(testedPassword).toEqual({ action: 'keep' });
	await addDialog.getByLabel('Authentication').selectOption('Digest');
	addFailed = true;
	await addDialog.getByRole('button', { name: 'Save connection' }).click();
	await expect(addDialog.getByRole('alert')).toContainText('Add failed');
	await expect(addDialog.getByLabel('Connection name')).toHaveValue('Second');
	addFailed = false;
	let releaseAdd!: () => void;
	addGate = new Promise<void>((resolve) => {
		releaseAdd = resolve;
	});
	await addDialog.getByRole('button', { name: 'Save connection' }).click();
	await expect(
		addDialog.getByRole('button', { name: 'Save connection' })
	).toBeDisabled();
	await page.keyboard.press('Escape');
	await expect(addDialog).toBeVisible();
	releaseAdd();
	await expect(addDialog).toHaveCount(0);
	await expect(
		page.getByRole('button', { name: 'Rename Second', exact: true })
	).toBeVisible();
	const spacing = await page
		.getByRole('region', { name: 'CalDAV connections' })
		.evaluate((section) => {
			const heading = section.querySelector('h4')!.getBoundingClientRect();
			const connections = [...section.querySelectorAll('.connection')];
			const first = connections[0].getBoundingClientRect();
			const firstTitle = connections[0]
				.querySelector('.connection-title')!
				.getBoundingClientRect();
			const firstActions = connections[0]
				.querySelector('.actions')!
				.getBoundingClientRect();
			const second = connections[1].getBoundingClientRect();
			const addButton = section
				.querySelector(':scope > button')!
				.getBoundingClientRect();
			return [
				first.top - heading.bottom,
				firstTitle.top - first.top,
				first.bottom - firstActions.bottom,
				second.top - first.bottom,
				addButton.top - second.bottom
			];
		});
	expect(spacing).toEqual([12, 13, 13, 12, 12]);
	const card = page.locator('.connection').filter({ hasText: 'Renamed' });
	await expect(card).toHaveCSS('border-top-width', '1px');
	const cardBounds = (await card.boundingBox())!;
	const removeBounds = (await card
		.getByRole('button', { name: 'Remove Renamed' })
		.boundingBox())!;
	expect(removeBounds.x + removeBounds.width).toBeLessThan(
		cardBounds.x + cardBounds.width
	);
	expect(removeBounds.y).toBeLessThan(cardBounds.y + 16);
	await page
		.getByRole('button', { name: 'Remove Renamed', exact: true })
		.click();
	const confirmation = page.getByRole('dialog', { name: 'Remove connection?' });
	await expect(confirmation).toBeVisible();
	await expect(
		confirmation.getByText(
			'Remote calendars, events, and tasks will not be deleted.'
		)
	).toBeVisible();
	await expect(
		confirmation.getByRole('button', { name: 'Cancel removal' })
	).toBeFocused();
	const centered = await confirmation.evaluate((dialog) => {
		const bounds = dialog.getBoundingClientRect();
		return [
			bounds.x + bounds.width / 2 - innerWidth / 2,
			bounds.y + bounds.height / 2 - innerHeight / 2
		];
	});
	for (const offset of centered) expect(offset).toBeCloseTo(0, 0);
	await page.keyboard.press('Escape');
	await expect(confirmation).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Remove Renamed' })
	).toBeFocused();
	expect(removed).toBe(false);
	await page.getByRole('button', { name: 'Remove Renamed' }).click();
	await confirmation.getByRole('button', { name: 'Cancel removal' }).click();
	await expect(confirmation).toHaveCount(0);
	expect(removed).toBe(false);
	await page.getByRole('button', { name: 'Remove Renamed' }).click();
	removalFailed = true;
	await confirmation.getByRole('button', { name: 'Confirm removal' }).click();
	await expect(confirmation.getByRole('alert')).toContainText('Removal failed');
	expect(removed).toBe(false);
	removalFailed = false;
	let releaseRemoval!: () => void;
	removalGate = new Promise<void>((resolve) => {
		releaseRemoval = resolve;
	});
	await confirmation.getByRole('button', { name: 'Confirm removal' }).click();
	await expect(
		confirmation.getByRole('button', { name: 'Confirm removal' })
	).toBeDisabled();
	await page.keyboard.press('Escape');
	await expect(confirmation).toBeVisible();
	releaseRemoval();
	await expect(confirmation).toHaveCount(0);
	await expect(
		page
			.getByRole('alert')
			.filter({ hasText: 'Connection removed, but calendar refresh failed' })
	).toBeVisible();
	await expect(page.getByText('Planning session')).toHaveCount(0);
});

test('renames a Google connection inline on a narrow screen', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 700 });
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let source = {
		id: 'google-one',
		provider: 'google',
		name: 'Personal',
		hasPassword: false,
		hasAccessToken: true,
		hasRefreshToken: true
	};
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			expect(route.request().postDataJSON()).toEqual({
				revision: 'one',
				rename: { id: 'google-one', name: 'Home' }
			});
			source = { ...source, name: 'Home' };
			await gate;
		}
		await route.fulfill({
			json: { sources: [source], revision: 'one', googleEnabled: true }
		});
	});
	await page.route('**/api/calendars', (route) =>
		route.fulfill({ json: { sources: [source], calendars: [] } })
	);
	await page.route('**/api/sources/calendars?*', (route) =>
		route.fulfill({
			json: {
				revision: 'one',
				calendars: Array.from({ length: 12 }, (_, index) => ({
					id: `calendar-${index}`,
					name: `A-very-long-calendar-name-without-spaces-${index}`,
					color: '#123456',
					enabled: true
				}))
			}
		})
	);
	await page.route(/\/api\/(?:items|tasks)(?:\?.*)?$/, (route) =>
		route.fulfill({ json: [] })
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page
		.getByRole('button', { name: 'Google Calendar', exact: true })
		.click();
	await page.getByRole('button', { name: 'Rename Personal' }).click();
	const input = page.getByLabel('Connection name for Personal');
	await expect(input).toBeFocused();
	await expect(page.getByRole('button', { name: 'Save name' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
	expect(
		await page
			.getByRole('region', { name: 'Google Calendar connections' })
			.evaluate((section) => section.scrollWidth <= section.clientWidth)
	).toBe(true);
	await input.fill('Home');
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await expect(
		page.getByRole('region', { name: 'CalDAV connections' })
	).toBeVisible();
	release();
	await page
		.getByRole('button', { name: 'Google Calendar', exact: true })
		.click();
	await expect(page.getByRole('button', { name: 'Rename Home' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove Home' }).click();
	const confirmation = page.getByRole('dialog', { name: 'Remove connection?' });
	expect(
		await confirmation.evaluate((dialog) => {
			const bounds = dialog.getBoundingClientRect();
			return (
				bounds.x >= 0 &&
				bounds.right <= innerWidth &&
				Math.abs(bounds.x + bounds.width / 2 - innerWidth / 2) < 1 &&
				Math.abs(bounds.y + bounds.height / 2 - innerHeight / 2) < 1
			);
		})
	).toBe(true);
	await confirmation.getByRole('button', { name: 'Cancel removal' }).click();
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	const choices = page.getByRole('group', { name: 'Calendars for Home' });
	await expect(choices.getByRole('checkbox')).toHaveCount(12);
	expect(
		await choices.evaluate((group) => {
			const list = group.querySelector('.calendar-list')!;
			return {
				scrolls: list.scrollHeight > list.clientHeight,
				fits: group.scrollWidth <= group.clientWidth
			};
		})
	).toEqual({ scrolls: true, fits: true });
	await expect(choices.getByRole('button')).toHaveCount(0);
});

test('waits for a blur rename before reloading sources', async ({ page }) => {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let reads = 0;
	let revision = 'one';
	let source = {
		id: 'one',
		provider: 'caldav',
		name: 'Work',
		hasPassword: false,
		hasAccessToken: false,
		hasRefreshToken: false
	};
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			await gate;
			source = { ...source, name: 'Office' };
			revision = 'two';
		} else reads++;
		await route.fulfill({
			json: { sources: [source], revision, googleEnabled: false }
		});
	});
	await page.route('**/api/calendars', (route) =>
		route.fulfill({ json: { sources: [source], calendars: [] } })
	);
	await page.route(/\/api\/(?:items|tasks)(?:\?.*)?$/, (route) =>
		route.fulfill({ json: [] })
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await page.getByRole('button', { name: 'Rename Work' }).click();
	await page.getByLabel('Connection name for Work').fill('Office');
	await page.getByRole('button', { name: 'Reload Sources' }).click();
	expect(reads).toBe(1);
	release();
	await expect.poll(() => reads).toBe(2);
	await expect(
		page.getByRole('button', { name: 'Rename Office' })
	).toBeVisible();
});

test('selects and re-enables connection calendars without losing browser visibility', async ({
	page
}) => {
	const source = {
		id: 'one',
		provider: 'caldav',
		name: 'Work',
		url: 'https://calendar.example/',
		authMethod: 'Basic',
		hasPassword: true,
		hasAccessToken: false,
		hasRefreshToken: false
	};
	const calendars = [
		{ id: 'caldav:one:YQ', name: 'Alpha', color: '#123456', enabled: true },
		{ id: 'caldav:one:Yg', name: 'Beta', color: '#ff8800', enabled: true }
	];
	let revision = 'one';
	let discoveryFailed = false;
	let conflict = false;
	let calendarFailure = false;
	let selectionGate: Promise<void> | null = null;
	await page.addInitScript(() =>
		localStorage.setItem(
			'zkoyomi.general',
			JSON.stringify({
				version: 1,
				firstDayOfWeek: 1,
				theme: 'system',
				timeZone: 'UTC',
				snapMinutes: 15,
				defaultTaskCalendarId: 'caldav:one:YQ'
			})
		)
	);
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			if (conflict) {
				await route.fulfill({ status: 409, json: { error: 'Conflict' } });
				return;
			}
			if (selectionGate) await selectionGate;
			const body = route.request().postDataJSON();
			expect(body.revision).toBe(revision);
			for (const entry of body.calendarSelection.calendars) {
				const calendar = calendars.find((value) => value.id === entry.id);
				if (calendar) calendar.enabled = entry.enabled;
			}
			revision += 'x';
		}
		await route.fulfill({
			json: { sources: [source], revision, googleEnabled: false }
		});
	});
	await page.route('**/api/sources/calendars?*', (route) =>
		route.fulfill(
			discoveryFailed
				? { status: 502, json: { error: 'Discovery failed' } }
				: {
						json: {
							revision,
							calendars
						}
					}
		)
	);
	await page.route('**/api/calendars', (route) =>
		route.fulfill(
			calendarFailure
				? { status: 502, json: { error: 'Other provider unavailable' } }
				: {
						json: {
							sources: [source],
							calendars: calendars
								.filter((calendar) => calendar.enabled)
								.map((calendar) => ({
									...calendar,
									sourceId: 'one',
									color: '#123456',
									readOnly: false,
									supports: { events: true, tasks: true },
									visible: true
								}))
						}
					}
		)
	);
	await page.route(/\/api\/(?:items|tasks)(?:\?.*)?$/, (route) =>
		route.fulfill({ json: [] })
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'Alpha visibility' }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	const name = page
		.getByRole('region', { name: 'CalDAV connections' })
		.getByText('Work', { exact: true });
	const rename = page.getByRole('button', { name: 'Rename Work' });
	const nameBounds = (await name.boundingBox())!;
	const iconBounds = (await rename.boundingBox())!;
	expect(iconBounds.x).toBeGreaterThanOrEqual(nameBounds.x + nameBounds.width);
	expect(iconBounds.x - (nameBounds.x + nameBounds.width)).toBeLessThan(12);
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	const choices = page.getByRole('group', { name: 'Calendars for Work' });
	await expect(
		page.getByRole('button', { name: 'Choose calendars' })
	).toHaveAttribute('aria-expanded', 'true');
	await expect(
		choices.locator('.calendar-option').first().locator('.calendar-dot')
	).toHaveCSS('background-color', 'rgb(18, 52, 86)');
	await expect(
		choices.locator('.calendar-option').last().locator('.calendar-dot')
	).toHaveCSS('background-color', 'rgb(255, 136, 0)');
	await expect(choices.locator('.calendar-check')).toHaveCount(2);
	const alpha = choices.getByRole('checkbox', { name: 'Alpha' });
	const beta = choices.getByRole('checkbox', { name: 'Beta' });
	await expect(choices.getByRole('button')).toHaveCount(0);
	await rename.click();
	const renameInput = page.getByLabel('Connection name for Work');
	await renameInput.fill('New Work');
	conflict = true;
	await alpha.click();
	await expect(page.getByRole('alert')).toContainText('Conflict');
	await expect(alpha).toBeChecked();
	conflict = false;
	await renameInput.focus();
	await renameInput.press('Escape');
	let releaseSelection!: () => void;
	selectionGate = new Promise<void>((resolve) => {
		releaseSelection = resolve;
	});
	await alpha.focus();
	await alpha.press('Space');
	await expect(beta).toBeDisabled();
	releaseSelection();
	selectionGate = null;
	await expect(alpha).toBeEnabled();
	await expect(alpha).toBeFocused();
	await expect(alpha).not.toBeChecked();
	await expect(choices.locator('.calendar-check')).toHaveCount(1);
	await alpha.press('Escape');
	await expect(choices).toHaveCount(0);
	await expect(
		page.getByRole('button', { name: 'Choose calendars' })
	).toBeFocused();
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	await expect(alpha).not.toBeChecked();
	await beta.uncheck();
	await expect(beta).toBeEnabled();
	await expect(alpha).not.toBeChecked();
	await beta.check();
	await expect(beta).toBeEnabled();
	await expect(
		page.getByRole('status').filter({ hasText: 'Calendar selection saved' })
	).toBeVisible();
	await page.getByRole('button', { name: 'General', exact: true }).click();
	await expect(page.getByLabel('Default task list')).toHaveValue(
		'caldav:one:Yg'
	);
	await page.getByRole('button', { name: 'Close settings' }).click();
	await page.getByRole('button', { name: 'Beta visibility' }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	conflict = true;
	await alpha.check();
	await expect(page.getByRole('alert')).toContainText('Conflict');
	await expect(alpha).toBeEnabled();
	await expect(alpha).not.toBeChecked();
	conflict = false;
	await alpha.check();
	await expect(alpha).toBeEnabled();
	await expect(
		page.getByRole('status').filter({ hasText: 'Calendar selection saved' })
	).toBeVisible();
	await page.getByRole('button', { name: 'General', exact: true }).click();
	await expect(page.getByLabel('Default task list')).toHaveValue(
		'caldav:one:YQ'
	);
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	discoveryFailed = true;
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	await expect(page.getByRole('alert')).toContainText('Discovery failed');
	await page.getByRole('button', { name: 'Close settings' }).click();
	await expect(
		page.getByRole('button', { name: 'Alpha visibility' })
	).toHaveAttribute('aria-pressed', 'false');
	await expect(
		page.getByRole('button', { name: 'Beta visibility' })
	).toHaveAttribute('aria-pressed', 'false');
	calendars[0].enabled = false;
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(
		page.getByRole('button', { name: 'Alpha visibility' })
	).toHaveCount(0);
	discoveryFailed = false;
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page.getByRole('button', { name: 'CalDAV', exact: true }).click();
	await page.getByRole('button', { name: 'Choose calendars' }).click();
	calendarFailure = true;
	await beta.uncheck();
	await expect(
		page.getByRole('region', { name: 'Source settings' }).getByRole('alert')
	).toContainText('Calendar selection saved, but calendar refresh failed');
	await expect(beta).not.toBeChecked();
	await page.getByRole('button', { name: 'Close settings' }).click();
	await expect(
		page.getByRole('button', { name: 'Beta visibility' })
	).toHaveCount(0);
});

test('Google sign-in reports setup failures and returns to Sources with account feedback @radicale', async ({
	page
}) => {
	let connected = false;
	let enabled = false;
	await page.route('**/api/sources', (route) =>
		route.fulfill({
			json: {
				revision: 'one',
				googleEnabled: enabled,
				notice: connected
					? 'Google Calendar connected successfully.'
					: undefined,
				sources: connected
					? [
							{
								id: 'personal',
								provider: 'google',
								name: 'Personal',
								hasPassword: false,
								hasAccessToken: true,
								hasRefreshToken: true
							},
							{
								id: 'work',
								provider: 'google',
								name: 'Work',
								hasPassword: false,
								hasAccessToken: true,
								hasRefreshToken: true
							}
						]
					: []
			}
		})
	);
	await page.route('**/api/sources/google/start', (route) =>
		route.fulfill(
			enabled
				? {
						json: {
							url: 'https://accounts.google.com/o/oauth2/v2/auth?state=test'
						}
					}
				: {
						status: 503,
						json: {
							error:
								'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google sign-in'
						}
					}
		)
	);
	await page.route('https://accounts.google.com/**', (route) => {
		connected = true;
		return route.fulfill({
			status: 302,
			headers: { Location: 'http://127.0.0.1:4173/?settings=sources' }
		});
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page
		.getByRole('button', { name: 'Google Calendar', exact: true })
		.click();
	await page
		.getByRole('button', { name: 'Sign in with Google', exact: true })
		.click();
	await expect(page.getByRole('alert')).toContainText('Configure GOOGLE');
	enabled = true;
	await page
		.getByRole('button', { name: 'Reload Sources', exact: true })
		.click();
	await page
		.getByRole('button', { name: 'Sign in with Google', exact: true })
		.click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(
		page.getByRole('status').filter({ hasText: 'connected successfully' })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Reconnect Personal', exact: true })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Reconnect Work', exact: true })
	).toBeVisible();
});

for (const notice of [
	'Google sign-in was cancelled. Connections are unchanged.',
	'Google authorization exchange failed. Connections are unchanged.'
]) {
	test(`Google return preserves existing connections: ${notice} @radicale`, async ({
		page
	}) => {
		await page.route('**/api/sources', (route) =>
			route.fulfill({
				json: {
					revision: 'one',
					googleEnabled: true,
					notice,
					sources: [
						{
							id: 'work',
							provider: 'google',
							name: 'Work',
							hasPassword: false,
							hasAccessToken: true,
							hasRefreshToken: true
						}
					]
				}
			})
		);
		await page.goto('/?settings=sources');
		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(
			page.getByRole('status').filter({ hasText: notice })
		).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Reconnect Work', exact: true })
		).toBeVisible();
	});
}

test('settings uses the available window and lists rebindable keyboard shortcuts @radicale', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.goto('/');
	await expect(page.locator('.time-grid')).toBeVisible();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await dialog.getByRole('button', { name: 'Shortcuts' }).click();
	const bounds = (await dialog.boundingBox())!;
	expect(bounds.width).toBeGreaterThanOrEqual(800);
	expect(bounds.height).toBeGreaterThanOrEqual(640);

	const table = dialog.getByRole('region', {
		name: 'Keyboard shortcut settings'
	});
	const rows = table.locator('tr[data-shortcut]');
	await expect(rows).toHaveCount(11);
	const expectKey = async (id: string, key: string) =>
		expect(table.locator(`tr[data-shortcut="${id}"] kbd`)).toHaveText(key);
	await expectKey('today', 'T');
	await expectKey('previous', '←');
	await expectKey('next', '→');
	await expectKey('view-day', 'D');
	await expectKey('view-three-day', '3');
	await expectKey('view-week', 'W');
	await expectKey('create-entry', 'C');
	await expectKey('quick-add', 'Q');
	await expectKey('search', '/');
	await expectKey('toggle-time-zones', 'Z');
	await expectKey('toggle-sidebar', 'S');
	await expect(table.getByText('Fixed keys')).toBeVisible();
	await expect(table.locator('kbd', { hasText: 'Escape' })).toBeVisible();
	// The fixed-keys table flows after the groups instead of overlaying them.
	const [lastGroup, fixed] = await Promise.all([
		table.locator('table.shortcut-table').nth(3).boundingBox(),
		table.locator('table.fixed-keys').boundingBox()
	]);
	expect(fixed!.y).toBeGreaterThanOrEqual(lastGroup!.y + lastGroup!.height);
	await expect(table).toHaveCSS('position', 'static');

	// Rebind Today to Shift+N; Escape during capture keeps Settings open.
	const todayRow = table.locator('tr[data-shortcut="today"]');
	await todayRow.getByRole('button', { name: 'Change' }).click();
	await expect(
		todayRow.getByRole('button', { name: 'Press a key…' })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeVisible();
	await expectKey('today', 'T');
	await todayRow.getByRole('button', { name: 'Change' }).click();
	await page.keyboard.press('Shift+N');
	await expectKey('today', 'Shift+N');
	await expect(
		todayRow.getByRole('button', { name: /^Reset Today/ })
	).toBeVisible();

	// A key another shortcut uses is refused.
	await todayRow.getByRole('button', { name: 'Change' }).click();
	await page.keyboard.press('/');
	await expect(table.getByRole('alert')).toContainText(
		'/ is already used by Search'
	);
	await expectKey('today', 'Shift+N');

	await dialog.getByRole('button', { name: 'Close settings' }).click();
	await page.getByRole('button', { name: 'Next range' }).click();
	await page.getByRole('button', { name: 'Next range' }).click();
	await expect(page.locator('.toolbar h1')).not.toContainText('December 7');
	await page.keyboard.press('t');
	await expect(page.locator('.toolbar h1')).not.toContainText('December 7');
	await page.keyboard.press('Shift+N');
	await expect(page.locator('.toolbar h1')).toContainText('December 7');

	await page.reload();
	await expect(page.locator('.time-grid')).toBeVisible();
	await page.getByRole('button', { name: 'Next range' }).click();
	await page.keyboard.press('Shift+N');
	await expect(page.locator('.toolbar h1')).toContainText('December 7');

	// Reset all restores T.
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await dialog.getByRole('button', { name: 'Shortcuts' }).click();
	await dialog.getByRole('button', { name: 'Reset all' }).click();
	await expectKey('today', 'T');
	await expect(
		dialog.getByRole('button', { name: 'Reset all' })
	).toBeDisabled();
	await dialog.getByRole('button', { name: 'Close settings' }).click();
	await page.getByRole('button', { name: 'Next range' }).click();
	await page.keyboard.press('t');
	await expect(page.locator('.toolbar h1')).toContainText('December 7');
});

test('keyboard shortcuts open quick add and switch views @radicale', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Settings', exact: true })
	).toBeEnabled();
	await expect(page.locator('.day-column')).toHaveCount(7);
	await page.keyboard.press('d');
	await expect(page.locator('.day-column')).toHaveCount(1);
	await page.keyboard.press('3');
	await expect(page.locator('.day-column')).toHaveCount(3);
	await page.keyboard.press('w');
	await expect(page.locator('.day-column')).toHaveCount(7);

	await page.keyboard.press('s');
	await expect(
		page.getByRole('complementary', { name: 'Calendars' })
	).toBeHidden();
	await page.keyboard.press('s');
	await expect(
		page.getByRole('complementary', { name: 'Calendars' })
	).toBeVisible();

	await page.keyboard.press('q');
	const sheet = page.getByRole('dialog', { name: 'Add entry' });
	await expect(sheet).toBeVisible();
	await expect(sheet.locator('[data-quick-add]')).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();

	await page.goto('/tasks/inbox');
	await expect(
		page.getByRole('button', { name: 'Settings', exact: true })
	).toBeEnabled();
	const field = page.locator('[data-quick-add]');
	await expect(field).toBeVisible();
	await page.keyboard.press('q');
	await expect(field).toBeFocused();
	await field.blur();
	await page.keyboard.press('c');
	await expect(field).toBeFocused();
});
