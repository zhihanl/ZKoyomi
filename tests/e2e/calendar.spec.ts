import { expect, test } from '@playwright/test';

test('renders the seeded calendar and switches between week and day views', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('.day-heading')).toHaveCount(7);
	await expect(page.getByText('Planning session')).toBeVisible();
	await expect(page.getByText('Design review')).toBeVisible();
	await expect(page.getByText('Weekly team sync').first()).toBeVisible();
	await expect(page.getByText('Project offsite')).toBeVisible();
	await expect(page.getByText('Prepare agenda')).toBeVisible();
	await expect(page.getByText('Confirm venue')).toBeVisible();

	const planning = page.getByRole('button', { name: /Planning session/ });
	const review = page.getByRole('button', { name: /Design review/ });
	const planningBox = await planning.boundingBox();
	const reviewBox = await review.boundingBox();
	expect(planningBox).not.toBeNull();
	expect(reviewBox).not.toBeNull();
	expect(planningBox!.x).not.toBe(reviewBox!.x);

	await page.getByRole('button', { name: 'Day', exact: true }).click();
	await expect(page.locator('.day-heading')).toHaveCount(1);
	await page.getByRole('button', { name: 'Week', exact: true }).click();
	await expect(page.locator('.day-heading')).toHaveCount(7);

	const initialHeading = await page.locator('h1').innerText();
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('h1')).not.toHaveText(initialHeading);
	await page.keyboard.press('w');
	await expect(page.locator('.day-heading')).toHaveCount(7);
});

test('creates, edits, and deletes an entry through the calendar editor', async ({
	page
}) => {
	const title = `Playwright entry ${Date.now()}`;
	const editedTitle = `${title} updated`;
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Events' })).toBeVisible();
	await page.getByRole('button', { name: '＋ Create', exact: true }).click();
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toBeVisible();
	await page.getByLabel('Title').fill(title);
	await page.getByLabel('Calendar Events').selectOption({ label: 'Events' });
	await page.getByRole('button', { name: 'Save' }).click();

	const created = page.getByRole('button', { name: title });
	await expect(created).toBeVisible();
	await created.click();
	await page.getByLabel('Title').fill(editedTitle);
	await page.getByRole('button', { name: 'Save' }).click();

	const edited = page.getByRole('button', { name: editedTitle });
	await expect(edited).toBeVisible();
	await edited.click();
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await expect(edited).toHaveCount(0);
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
	await expect(page.getByRole('checkbox', { name: 'Events' })).toBeVisible();
	await page.getByRole('button', { name: '＋ Create', exact: true }).click();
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
	await expect(page.locator('.entry-form select')).toBeDisabled();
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
	await expect(page.getByRole('checkbox', { name: 'Events' })).toBeVisible();
	await page.getByRole('button', { name: '＋ Create', exact: true }).click();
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
	const backdatedEvent = page.getByRole('button', {
		name: title,
		exact: true
	});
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
	const tasks = page.getByRole('checkbox', { name: 'Tasks' });
	await expect(tasks).toBeVisible();
	await tasks.uncheck();
	for (let index = 0; index < 4; index += 1) {
		await page.getByRole('button', { name: 'Zoom out' }).click();
	}
	await expect(page.getByText('50%')).toBeVisible();

	await page.reload();
	await expect(page.getByRole('checkbox', { name: 'Tasks' })).not.toBeChecked();
	await expect(page.getByText('50%')).toBeVisible();
	await expect(page.locator('.hour-label')).toHaveCount(12);
});

test('click and keyboard shortcuts open default-length drafts', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Events' })).toBeVisible();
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

	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Tasks' })).toBeVisible();
	await page.getByRole('button', { name: '＋ Create', exact: true }).click();
	await page.getByLabel('Title').fill(title);
	await page.getByLabel('Type').selectOption('task');
	await page.getByLabel('Calendar Tasks').selectOption({ label: 'Tasks' });
	await page.getByRole('button', { name: 'Save' }).click();

	const completion = page.getByRole('checkbox', {
		name: `Complete ${title}`
	});
	await expect(completion).toBeVisible();
	await completion.check();
	await expect(completion).toBeChecked();
	await page.reload();
	await expect(
		page.getByRole('checkbox', { name: `Complete ${title}` })
	).toBeChecked();

	const taskBlock = page
		.locator('.timed-item')
		.filter({ has: page.getByRole('checkbox', { name: `Complete ${title}` }) });
	await taskBlock.focus();
	await page.keyboard.press('Enter');
	await page.getByRole('button', { name: 'Delete entry' }).click();
	await expect(page.getByText(title)).toHaveCount(0);
});

test('drag-creates, moves, and resizes a timed entry', async ({ page }) => {
	const title = `Playwright drag ${Date.now()}`;
	await page.goto('/');
	await expect(page.getByRole('checkbox', { name: 'Events' })).toBeVisible();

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
		.getByRole('button', { name: title, exact: true });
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
		.getByRole('button', { name: title, exact: true });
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
