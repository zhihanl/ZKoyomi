import type { Page } from '@playwright/test';
import { deleteItem, expect, test } from './fixtures';

const GENERAL = {
	version: 1,
	firstDayOfWeek: 1,
	theme: 'system',
	timeZone: 'UTC',
	snapMinutes: 15
};

async function fixedClock(
	page: Page,
	general: Record<string, unknown> = {}
): Promise<void> {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.addInitScript(
		(value) => {
			if (localStorage.getItem('zkoyomi.general') !== null) return;
			localStorage.setItem('zkoyomi.general', JSON.stringify(value));
		},
		{ ...GENERAL, ...general }
	);
}

async function openDraft(page: Page) {
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Calendar visibility', exact: true })
	).toBeVisible();
	await page.keyboard.press('c');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor
		.getByLabel('Calendar Calendar')
		.selectOption({ label: 'Calendar' });
	return editor;
}

const reminderButton = (page: Page) =>
	page
		.getByRole('complementary', { name: 'Entry editor' })
		.getByRole('button', { name: 'Reminder', exact: true });

async function readItems(page: Page, title: string) {
	const result = await page.request.get(
		'/api/items?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z'
	);
	expect(result.ok()).toBe(true);
	return (
		(await result.json()) as {
			id: string;
			title: string;
			reminders?: { method: string; minutes: number }[];
		}[]
	).filter((item) => item.title === title);
}

test('sets preset and custom reminders on a CalDAV event and keeps them through moves @radicale', async ({
	page
}) => {
	await fixedClock(page);
	const editor = await openDraft(page);
	const title = `Reminder browser ${Date.now()}`;
	await editor.getByLabel('Title').fill(title);
	await editor.getByLabel('Starts').fill('2026-12-09T09:00');
	await editor.getByLabel('Ends', { exact: true }).fill('2026-12-09T10:00');
	await expect(reminderButton(page)).toHaveText(/No reminder/);
	await reminderButton(page).focus();
	await page.keyboard.press('ArrowDown');
	const menu = page.getByRole('menu', { name: 'Reminder options' });
	await expect(menu).toBeVisible();
	await expect(
		menu.getByRole('menuitemradio', { name: 'No reminder' })
	).toHaveAttribute('aria-checked', 'true');
	await expect(menu.getByRole('menuitemradio')).toHaveCount(8);
	for (const name of [
		'At time of event',
		'5 minutes before',
		'10 minutes before',
		'30 minutes before',
		'1 hour before',
		'1 day before',
		'Custom...'
	])
		await expect(
			menu.getByRole('menuitemradio', { name, exact: true })
		).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(reminderButton(page)).toBeFocused();
	await reminderButton(page).click();
	await menu.getByRole('menuitemradio', { name: 'At time of event' }).click();
	await expect(reminderButton(page)).toHaveText(/At time of event/);
	await reminderButton(page).click();
	await expect(
		menu.getByRole('menuitemradio', { name: 'At time of event' })
	).toHaveAttribute('aria-checked', 'true');
	await menu.getByRole('menuitemradio', { name: '1 hour before' }).click();
	await expect(reminderButton(page)).toHaveText(/1 hour before/);
	const creation = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' &&
			response.url().endsWith('/api/items')
	);
	await editor.getByRole('button', { name: 'Save' }).click();
	const created = await (await creation).json();
	try {
		await expect(editor).toHaveCount(0);
		expect((await readItems(page, title))[0]?.reminders).toEqual([
			{ method: 'popup', minutes: 60 }
		]);

		await page
			.getByRole('button', { name: new RegExp(`^${title}, `) })
			.first()
			.click();
		await expect(reminderButton(page)).toHaveText(/1 hour before/);
		await reminderButton(page).click();
		await menu.getByRole('menuitemradio', { name: 'Custom...' }).click();
		const popup = page.getByRole('dialog', { name: 'Custom reminder' });
		await expect(popup.getByLabel('Reminder amount')).toHaveValue('1');
		await expect(popup.getByLabel('Reminder unit')).toHaveValue('hours');
		await popup.getByLabel('Reminder amount').fill('0');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup.getByRole('alert')).toContainText('greater than zero');
		await popup.getByLabel('Reminder amount').fill('3');
		await popup.getByLabel('Reminder unit').selectOption('days');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(popup).toBeHidden();
		await expect(reminderButton(page)).toHaveText(/3 days before/);
		await editor.getByRole('button', { name: 'Save' }).click();
		await expect(editor).toHaveCount(0);
		expect((await readItems(page, title))[0]?.reminders).toEqual([
			{ method: 'popup', minutes: 4320 }
		]);

		// Moving the entry keeps the lead time.
		await page
			.getByRole('button', { name: new RegExp(`^${title}, `) })
			.first()
			.click();
		await editor.getByLabel('Starts').fill('2026-12-10T09:00');
		await editor.getByLabel('Ends', { exact: true }).fill('2026-12-10T10:00');
		await expect(reminderButton(page)).toHaveText(/3 days before/);
		await editor.getByRole('button', { name: 'Save' }).click();
		await expect(editor).toHaveCount(0);
		expect((await readItems(page, title))[0]?.reminders).toEqual([
			{ method: 'popup', minutes: 4320 }
		]);

		await page
			.getByRole('button', { name: new RegExp(`^${title}, `) })
			.first()
			.click();
		await reminderButton(page).click();
		await menu.getByRole('menuitemradio', { name: 'Custom...' }).click();
		await popup.getByLabel('Reminder amount').fill('1');
		await popup.getByLabel('Reminder unit').selectOption('months');
		await popup.getByRole('button', { name: 'Done' }).click();
		await expect(reminderButton(page)).toHaveText(/1 month before/);
		await reminderButton(page).click();
		await menu.getByRole('menuitemradio', { name: 'No reminder' }).click();
		await expect(reminderButton(page)).toHaveText(/No reminder/);
		await editor.getByRole('button', { name: 'Save' }).click();
		await expect(editor).toHaveCount(0);
		expect((await readItems(page, title))[0]?.reminders).toEqual([]);
	} finally {
		await deleteItem(page, created.id);
	}
});

test('counts task reminders back from the start @radicale', async ({
	page
}) => {
	await fixedClock(page);
	const editor = await openDraft(page);
	const title = `Task reminder ${Date.now()}`;
	await editor.getByLabel('Type').selectOption('task');
	await editor.getByLabel('Title').fill(title);
	await editor.getByLabel('Starts').fill('2026-12-30T23:00');
	await editor.getByLabel('Ends', { exact: true }).fill('2026-12-31T01:00');
	await reminderButton(page).click();
	const menu = page.getByRole('menu', { name: 'Reminder options' });
	await menu.getByRole('menuitemradio', { name: 'Custom...' }).click();
	const popup = page.getByRole('dialog', { name: 'Custom reminder' });
	await popup.getByLabel('Reminder amount').fill('1');
	await popup.getByLabel('Reminder unit').selectOption('months');
	await popup.getByRole('button', { name: 'Done' }).click();
	await expect(reminderButton(page)).toHaveText(/1 month before/);
	const creation = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' &&
			response.url().endsWith('/api/items')
	);
	await editor.getByRole('button', { name: 'Save' }).click();
	const created = await (await creation).json();
	try {
		await expect(editor).toHaveCount(0);
		// One month before the December 30 start is November 30: 30 days, not
		// the 31 days a December 31 due anchor would give.
		expect((await readItems(page, title))[0]?.reminders).toEqual([
			{ method: 'popup', minutes: 30 * 1440 }
		]);
		await page.goto('/?date=2026-12-30');
		await page
			.getByRole('button', { name: new RegExp(`^${title}, `) })
			.first()
			.click();
		await expect(reminderButton(page)).toHaveText(/1 month before/);
	} finally {
		await deleteItem(page, created.id);
	}
});

test('all-day tasks describe the all-day reminder time and disable reminders without a date', async ({
	page
}) => {
	await fixedClock(page, { allDayReminderTime: '07:30' });
	const editor = await openDraft(page);
	await editor.getByLabel('Type').selectOption('task');
	await editor.getByLabel('All day').click();
	await expect(editor.getByLabel('All day')).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await reminderButton(page).click();
	const menu = page.getByRole('menu', { name: 'Reminder options' });
	await expect(
		menu.getByRole('menuitemradio', { name: /At time of task/ })
	).toContainText('7:30 AM on the day');
	await expect(
		menu.getByRole('menuitemradio', { name: /10 minutes before/ })
	).toContainText('7:30 AM on the day');
	await expect(
		menu.getByRole('menuitemradio', { name: /1 day before/ })
	).toContainText('7:30 AM day before');
	await menu.getByRole('menuitemradio', { name: /10 minutes before/ }).click();
	await expect(reminderButton(page)).toHaveText(
		/10 minutes before · 7:30 AM on the day/
	);
	await reminderButton(page).click();
	await menu.getByRole('menuitemradio', { name: 'Custom...' }).click();
	const popup = page.getByRole('dialog', { name: 'Custom reminder' });
	await expect(popup.getByLabel('Reminder unit').locator('option')).toHaveText([
		'days before',
		'months before'
	]);
	await expect(popup).toContainText('arrive at 7:30 AM');
	await popup.getByRole('button', { name: 'Close custom reminder' }).click();
	await expect(reminderButton(page)).toHaveText(/10 minutes before/);
	const starts = editor.getByLabel('Starts');
	const dateBefore = await starts.inputValue();
	await starts.fill('');
	await expect(editor.getByLabel('Ends (exclusive)')).toBeDisabled();
	await expect(reminderButton(page)).toBeDisabled();
	await expect(reminderButton(page)).toHaveText(/No reminder/);
	await starts.fill(dateBefore);
	await expect(reminderButton(page)).toBeEnabled();
});

test('enforces the Google four-week limit and applies default reminders to drafts', async ({
	page
}) => {
	await fixedClock(page, {
		defaultEventReminderMinutes: 10,
		defaultTaskReminderMinutes: 1440
	});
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
							reminderLimitMinutes: 40320,
							availability: 'read-write',
							visibility: 'read-write',
							participants: 'read-only',
							participantNotifications: 'controllable'
						},
						visible: true
					},
					{
						id: 'plain',
						sourceId: 'google-source',
						name: 'No reminders',
						color: '#546e7a',
						readOnly: false,
						supports: { events: true, tasks: true },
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
	let createPayload: Record<string, unknown> | null = null;
	await page.route('**/api/items**', async (route) => {
		if (route.request().method() === 'POST') {
			createPayload = route.request().postDataJSON();
			await route.fulfill({
				status: 201,
				json: {
					...createPayload,
					id: 'google-entry',
					readOnly: false,
					etag: '"v1"',
					recurrence: null,
					task: null
				}
			});
			return;
		}
		await route.fulfill({ json: [] });
	});
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Google events visibility' })
	).toBeVisible();
	await page.keyboard.press('c');
	const editor = page.getByRole('complementary', { name: 'Entry editor' });
	await editor.getByLabel('Title').fill('Google reminder');
	await expect(reminderButton(page)).toHaveText(/10 minutes before/);
	await reminderButton(page).click();
	await page.getByRole('menuitemradio', { name: 'Custom...' }).click();
	const popup = page.getByRole('dialog', { name: 'Custom reminder' });
	await popup.getByLabel('Reminder amount').fill('2');
	await popup.getByLabel('Reminder unit').selectOption('months');
	await popup.getByRole('button', { name: 'Done' }).click();
	await expect(popup.getByRole('alert')).toContainText('4 weeks');
	await popup.getByLabel('Reminder amount').fill('4');
	await popup.getByLabel('Reminder unit').selectOption('days');
	await popup.getByRole('button', { name: 'Done' }).click();
	await expect(reminderButton(page)).toHaveText(/4 days before/);
	// A calendar without reminder support hides the control and drops the reminder on save.
	await editor.getByLabel('Calendar Google events').selectOption('plain');
	await expect(reminderButton(page)).toHaveCount(0);
	await editor
		.getByLabel('Calendar No reminders')
		.selectOption('google-calendar');
	await expect(reminderButton(page)).toHaveText(/4 days before/);
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	expect(createPayload).toMatchObject({
		reminders: [{ method: 'popup', minutes: 5760 }]
	});
});

test('General settings persist default reminders and the all-day reminder time @radicale', async ({
	page
}) => {
	await fixedClock(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog.getByLabel('Default event reminder')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await expect(
		dialog.getByRole('region', { name: 'Reminder settings' })
	).toBeVisible();
	await expect(dialog.getByLabel('Default event reminder')).toHaveValue('');
	await expect(dialog.getByLabel('Default task reminder')).toHaveValue('');
	await expect(dialog.getByLabel('All-day reminder time')).toHaveValue('08:00');
	await expect(
		dialog.getByLabel('All-day reminder time').locator('option[value="08:00"]')
	).toHaveText('8:00 AM');
	await expect(
		dialog.getByLabel('Default event reminder').locator('option[value="0"]')
	).toHaveText('At time of event');
	await expect(
		dialog.getByLabel('Default task reminder').locator('option[value="0"]')
	).toHaveText('At time of task');
	await dialog.getByLabel('Default event reminder').selectOption('10');
	await dialog.getByLabel('Default task reminder').selectOption('1440');
	await dialog.getByLabel('All-day reminder time').selectOption('07:30');
	await dialog.getByRole('button', { name: 'General', exact: true }).click();
	await dialog.getByLabel('Time format').selectOption('24-hour');
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await expect(
		dialog.getByLabel('All-day reminder time').locator('option[value="07:30"]')
	).toHaveText('07:30');
	await page.reload();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await expect(dialog.getByLabel('Default event reminder')).toHaveValue('10');
	await expect(dialog.getByLabel('Default task reminder')).toHaveValue('1440');
	await expect(dialog.getByLabel('All-day reminder time')).toHaveValue('07:30');
	expect(
		JSON.parse(
			await page.evaluate(() => localStorage.getItem('zkoyomi.general') ?? '{}')
		)
	).toMatchObject({
		defaultEventReminderMinutes: 10,
		defaultTaskReminderMinutes: 1440,
		allDayReminderTime: '07:30'
	});
	await page.keyboard.press('Escape');
	await page.keyboard.press('c');
	await expect(reminderButton(page)).toHaveText(/10 minutes before/);
});

async function mockPushSupport(page: Page, permission: NotificationPermission) {
	const registrations: Record<string, unknown>[] = [];
	await page.route('**/api/notifications/key', (route) =>
		route.fulfill({ json: { publicKey: 'B'.repeat(87) } })
	);
	await page.route('**/api/notifications/test', (route) => {
		registrations.push({ test: route.request().postDataJSON() });
		return route.fulfill({ json: { sent: true } });
	});
	await page.route('**/api/notifications/subscriptions', (route) => {
		if (route.request().method() === 'POST') {
			registrations.push(route.request().postDataJSON());
			return route.fulfill({
				status: 201,
				json: {
					...route.request().postDataJSON(),
					createdAt: '',
					lastSeenAt: ''
				}
			});
		}
		registrations.push({ deleted: route.request().postDataJSON() });
		return route.fulfill({ json: { removed: true } });
	});
	await page.addInitScript(
		(state) => {
			let subscribed =
				sessionStorage.getItem('mock-push-subscribed') === 'true' ||
				state.subscribed;
			const subscription = {
				endpoint: 'https://push.example.test/send/browser',
				toJSON: () => ({
					endpoint: 'https://push.example.test/send/browser',
					keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
				}),
				unsubscribe: async () => {
					subscribed = false;
					sessionStorage.removeItem('mock-push-subscribed');
					return true;
				}
			};
			const registration = {
				pushManager: {
					getSubscription: async () => (subscribed ? subscription : null),
					subscribe: async () => {
						subscribed = true;
						sessionStorage.setItem('mock-push-subscribed', 'true');
						return subscription;
					}
				}
			};
			Object.defineProperty(navigator, 'serviceWorker', {
				configurable: true,
				value: {
					getRegistration: async () => registration,
					register: async () => registration,
					ready: Promise.resolve(registration)
				}
			});
			Object.defineProperty(window, 'PushManager', {
				configurable: true,
				value: function PushManager() {}
			});
			let current = state.permission;
			Object.defineProperty(Notification, 'permission', {
				configurable: true,
				get: () => current
			});
			Notification.requestPermission = async () => {
				if (current === 'default') current = 'granted';
				return current;
			};
		},
		{ permission, subscribed: false }
	);
	return registrations;
}

test('chooses push calendars per device with enabled defaults and persistent selections @radicale', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await fixedClock(page);
	const registrations = await mockPushSupport(page, 'default');
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await dialog.getByText('Choose calendars', { exact: true }).click();
	const choices = dialog.getByRole('group', {
		name: 'Calendars with push notifications'
	});
	const checkboxes = choices.getByRole('checkbox');
	await expect(checkboxes.first()).toBeVisible();
	for (const checkbox of await checkboxes.all())
		await expect(checkbox).toBeChecked();
	await checkboxes.first().uncheck();
	const muted = await page.evaluate(
		() =>
			JSON.parse(localStorage.getItem('zkoyomi.general') ?? '{}')
				.mutedCalendarIds
	);
	expect(muted).toHaveLength(1);
	expect(registrations).toHaveLength(0);
	await dialog
		.getByRole('button', { name: 'Enable reminder notifications' })
		.click();
	await expect
		.poll(() => registrations.at(-1))
		.toMatchObject({ mutedCalendarIds: muted });
	await dialog
		.getByRole('button', { name: 'Disable reminder notifications' })
		.click();
	await expect(checkboxes.first()).not.toBeChecked();
	await dialog
		.getByRole('button', { name: 'Enable reminder notifications' })
		.click();
	await expect
		.poll(() => registrations.at(-1))
		.toMatchObject({ mutedCalendarIds: muted });
	const beforeReload = registrations.length;
	await page.reload();
	await expect.poll(() => registrations.length).toBeGreaterThan(beforeReload);
	expect(registrations.at(-1)).toMatchObject({ mutedCalendarIds: muted });
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await dialog.getByText('Choose calendars', { exact: true }).click();
	await expect(checkboxes.first()).not.toBeChecked();
	await checkboxes.first().check();
	await expect
		.poll(() => registrations.at(-1))
		.toMatchObject({ mutedCalendarIds: [] });
	await expect(checkboxes.first()).toBeEnabled();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth
		)
	).toBe(true);
	await dialog.getByRole('button', { name: 'Close settings' }).click();
	await page.getByRole('button', { name: 'Open sidebar', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Calendar visibility', exact: true })
	).toBeVisible();
});

test('reports and retries failed calendar notification updates without overlapping edits @radicale', async ({
	page
}) => {
	await fixedClock(page);
	const registrations = await mockPushSupport(page, 'default');
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await dialog
		.getByRole('button', { name: 'Enable reminder notifications' })
		.click();
	await expect(
		dialog.getByRole('button', { name: 'Disable reminder notifications' })
	).toBeVisible();
	await dialog.getByText('Choose calendars', { exact: true }).click();
	let finish: (() => void) | undefined;
	await page.route(
		'**/api/notifications/subscriptions',
		async (route) => {
			await new Promise<void>((resolve) => (finish = resolve));
			await route.fulfill({
				status: 503,
				json: { error: 'Registration storage unavailable' }
			});
		},
		{ times: 1 }
	);
	const checkbox = dialog
		.getByRole('group', { name: 'Calendars with push notifications' })
		.getByRole('checkbox')
		.first();
	await checkbox.uncheck();
	await expect(checkbox).toBeDisabled();
	await expect.poll(() => Boolean(finish)).toBe(true);
	finish?.();
	await expect(dialog.getByRole('alert')).toContainText(
		'could not be applied on the server'
	);
	await expect(dialog.getByRole('alert')).toContainText(
		'Registration storage unavailable'
	);
	await expect(checkbox).not.toBeChecked();
	await dialog
		.getByRole('button', { name: 'Retry calendar notification settings' })
		.click();
	await expect(dialog.getByRole('alert')).toHaveCount(0);
	await expect(checkbox).toBeEnabled();
	expect(registrations.at(-1)?.mutedCalendarIds).toHaveLength(1);
	await dialog.getByRole('button', { name: 'Send test notification' }).click();
	await expect(dialog.getByRole('status')).toContainText(
		'Test notification sent'
	);
	const count = registrations.length;
	await page.evaluate(() => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key === 'zkoyomi.general')
				throw new Error('Preference storage denied');
			original.call(this, key, value);
		};
	});
	await checkbox.click();
	await expect(dialog.getByRole('alert')).toContainText(
		'Preference storage denied'
	);
	await expect(checkbox).not.toBeChecked();
	expect(registrations).toHaveLength(count);
});

test('enables, refreshes, and disables reminder notifications on this device @radicale', async ({
	page
}) => {
	await fixedClock(page, { allDayReminderTime: '08:00' });
	const registrations = await mockPushSupport(page, 'default');
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await dialog
		.getByRole('button', { name: 'Enable reminder notifications' })
		.click();
	await expect(
		dialog.getByRole('button', { name: 'Disable reminder notifications' })
	).toBeVisible();
	expect(registrations.at(-1)).toMatchObject({
		endpoint: 'https://push.example.test/send/browser',
		keys: { p256dh: 'B'.repeat(87) },
		timeZone: 'UTC',
		allDayReminderTime: '08:00'
	});
	await dialog.getByRole('button', { name: 'Send test notification' }).click();
	await expect(dialog.getByRole('status')).toContainText(
		'Test notification sent'
	);
	expect(registrations.at(-1)).toEqual({
		test: { endpoint: 'https://push.example.test/send/browser' }
	});
	await dialog.getByLabel('All-day reminder time').selectOption('07:30');
	await expect
		.poll(() => registrations.at(-1))
		.toMatchObject({ allDayReminderTime: '07:30' });
	await dialog.getByRole('button', { name: 'General', exact: true }).click();
	await dialog.getByLabel('Display time zone').selectOption('Asia/Tokyo');
	await expect
		.poll(() => registrations.at(-1))
		.toMatchObject({ timeZone: 'Asia/Tokyo', allDayReminderTime: '07:30' });
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await dialog
		.getByRole('button', { name: 'Disable reminder notifications' })
		.click();
	await expect(
		dialog.getByRole('button', { name: 'Enable reminder notifications' })
	).toBeVisible();
	expect(registrations.at(-1)).toEqual({
		deleted: { endpoint: 'https://push.example.test/send/browser' }
	});
});

test('explains blocked notification permission @radicale', async ({ page }) => {
	await fixedClock(page);
	await mockPushSupport(page, 'denied');
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await dialog.getByRole('button', { name: 'Reminders', exact: true }).click();
	await expect(dialog).toContainText('Notifications are blocked for ZKoyomi');
	await expect(
		dialog.getByRole('button', { name: 'Enable reminder notifications' })
	).toHaveCount(0);
});

test('opens the date carried by a notification and cleans the address @radicale', async ({
	page
}) => {
	await fixedClock(page);
	await page.goto('/?date=2026-12-23');
	await expect(page.locator('h1')).toContainText('Dec');
	await expect(page.locator('.day-heading.today')).toHaveCount(0);
	await expect(page.locator('.day-heading')).toContainText(['21']);
	await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
});
