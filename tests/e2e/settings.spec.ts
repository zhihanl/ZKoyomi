import { expect, test, type Locator } from '@playwright/test';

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
	if (width === 480) expect(layout.height).toBeLessThanOrEqual(480);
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

test('reports a pending connection-save failure even after settings closes', async ({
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
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Sources', exact: true }).click();
	await page
		.getByRole('button', { name: 'Edit Existing', exact: true })
		.click();
	await page.getByLabel('Connection name').fill('Renamed');
	const request = page.waitForRequest(
		(request) =>
			request.method() === 'POST' && request.url().endsWith('/api/sources')
	);
	await page
		.getByRole('button', { name: 'Save connection', exact: true })
		.click();
	await request;
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	release();
	await expect(
		page
			.getByRole('status')
			.filter({ hasText: 'Could not save source configuration' })
	).toBeVisible();
});

test('opening settings cancels an active gesture and an unsaved entry draft', async ({
	page
}) => {
	await page.goto('/');
	await expect(
		page.getByRole('checkbox', { name: 'Calendar', exact: true })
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
	await page.getByLabel('Display time zone').selectOption('America/New_York');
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
		page.getByRole('checkbox', { name: 'Snap', exact: true })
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

test('settings persists General preferences, contains focus, and suspends calendar shortcuts', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Calendar' })).toBeVisible();
	await page.getByRole('checkbox', { name: 'Calendar' }).uncheck();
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
	await expect(controls.locator(':scope > *')).toHaveCount(3);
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
	await expectSettingsLayout(dialog, 480);
	await page.getByLabel('First day of week').selectOption('7');
	await page.getByLabel('Theme', { exact: true }).selectOption('light');
	await page.getByLabel('Display time zone').selectOption('UTC');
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
	expect(
		await dialog.evaluate((element) => element.contains(document.activeElement))
	).toBe(true);
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(cog).toBeFocused();
	await expect(page.locator('.day-heading span').first()).toHaveText('Sun');
	await page.reload();
	await expect(
		page.getByRole('checkbox', { name: 'Calendar' })
	).not.toBeChecked();
	expect(
		await page.evaluate(() => localStorage.getItem('zkoyomi.pxPerMin'))
	).toBe(zoom);
	await cog.click();
	await expect(page.getByLabel('First day of week')).toHaveValue('7');
	await expect(page.getByLabel('Theme', { exact: true })).toHaveValue('light');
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
});

test('settings remains usable on mobile and reports invalid saved preferences', async ({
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
		page.getByRole('heading', { name: 'CalDAV', exact: true })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Sign in with Google', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'Add CalDAV connection' }).click();
	await expectCompactControl(page.getByLabel('Connection name'));
	await expectCompactControl(page.getByLabel('Authentication'));
	await page
		.getByRole('button', { name: 'Save connection' })
		.scrollIntoViewIfNeeded();
	await expect(
		page.getByRole('button', { name: 'Save connection' })
	).toBeInViewport();
	expect(
		await dialog.evaluate(
			(element) => element.scrollWidth <= element.clientWidth
		)
	).toBe(true);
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
	await page.getByLabel('Display time zone').selectOption('America/New_York');
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('button', { name: 'DST item, 3:30am - 4:30am' })
	).toBeVisible();
	await page.getByRole('button', { name: /^DST item, / }).click();
	await expect(page.getByLabel('Starts')).toHaveValue('2026-03-08T03:30');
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
	await page.route('**/api/sources', async (route) => {
		if (route.request().method() === 'POST') {
			const body = route.request().postDataJSON();
			expect(body.revision).toBe(revision);
			if (body.removeId) {
				removed = true;
				connections = connections.filter(
					(source) => source.id !== body.removeId
				);
			} else {
				expect(body.draft.password).toEqual({ action: 'keep' });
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
	await page.route('**/api/sources/test', (route) =>
		route.fulfill({ json: { ok: true } })
	);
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
	await page
		.getByRole('button', { name: 'Edit Existing', exact: true })
		.click();
	await page.getByLabel('Connection name').fill('Renamed');
	await page
		.getByRole('button', { name: 'Save connection', exact: true })
		.click();
	await expect(
		page.getByRole('button', { name: 'Edit Renamed', exact: true })
	).toBeVisible();
	await page
		.getByRole('button', { name: 'Add CalDAV connection', exact: true })
		.click();
	await page.getByLabel('Connection name').fill('Second');
	await page.getByLabel('CalDAV URL').fill('https://calendar.example/');
	await page
		.getByRole('button', { name: 'Test connection', exact: true })
		.click();
	await expect(
		page.getByRole('status').filter({ hasText: 'test succeeded' })
	).toBeVisible();
	await page
		.getByRole('button', { name: 'Save connection', exact: true })
		.click();
	await expect(
		page.getByRole('button', { name: 'Edit Second', exact: true })
	).toBeVisible();
	await page
		.getByRole('button', { name: 'Remove Renamed', exact: true })
		.click();
	await page
		.getByRole('button', { name: 'Confirm removal', exact: true })
		.click();
	await expect(
		page
			.getByRole('alert')
			.filter({ hasText: 'Connection removed, but calendar refresh failed' })
	).toBeVisible();
	await expect(page.getByText('Planning session')).toHaveCount(0);
});

test('Google sign-in reports setup failures and returns to Sources with account feedback', async ({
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
	test(`Google return preserves existing connections: ${notice}`, async ({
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
