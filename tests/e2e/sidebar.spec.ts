import { expect, test, type Page } from '@playwright/test';
import {
	emptyPresentation,
	mutatePresentation,
	type CalendarPresentation,
	type PresentationMutation
} from '../../src/lib/calendar/presentation.js';

const a = 'caldav:one:YQ';
const b = 'google:two:Yg';
const c = 'caldav:one:Yw';
const absent = 'caldav:one:ZA';
const calendars = [
	{
		id: a,
		sourceId: 'one',
		name: 'Work',
		color: '#4266a8',
		readOnly: false,
		supports: { events: true, tasks: true },
		visible: true
	},
	{
		id: b,
		sourceId: 'two',
		name: 'Events',
		color: '#287c80',
		readOnly: false,
		supports: { events: true, tasks: false },
		visible: true
	},
	{
		id: c,
		sourceId: 'one',
		name: 'Personal',
		color: '#7956a3',
		readOnly: true,
		supports: { events: true, tasks: true },
		visible: true
	}
];
interface Backend {
	presentation: CalendarPresentation;
	revision: number;
	fail: boolean;
	conflict: boolean;
	providerWrites: number;
	readGate: Promise<void> | null;
}
function backend(presentation = emptyPresentation()): Backend {
	return {
		presentation,
		revision: 0,
		fail: false,
		conflict: false,
		providerWrites: 0,
		readGate: null
	};
}
async function setup(page: Page, state = backend()) {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.route('**/api/calendars', (route) =>
		route.fulfill({
			json: {
				sources: [
					{ id: 'one', provider: 'caldav', name: 'Home server' },
					{ id: 'two', provider: 'google', name: 'Google account' }
				],
				calendars
			}
		})
	);
	await page.route('**/api/calendar-presentation', async (route) => {
		if (route.request().method() === 'POST') {
			const body: {
				revision: string;
				calendarIds: string[];
				mutation: PresentationMutation;
			} = route.request().postDataJSON();
			if (state.fail) {
				await route.fulfill({
					status: 500,
					json: { error: 'Could not save sidebar' }
				});
				return;
			}
			if (state.conflict || body.revision !== String(state.revision)) {
				await route.fulfill({
					status: 409,
					json: { error: 'Sidebar conflict; review and retry', conflict: true }
				});
				return;
			}
			state.presentation = mutatePresentation(
				state.presentation,
				body.mutation,
				body.calendarIds
			);
			state.revision++;
		}
		const snapshot = {
			presentation: state.presentation,
			revision: String(state.revision)
		};
		if (route.request().method() === 'GET') await state.readGate;
		await route.fulfill({ json: snapshot });
	});
	await page.route(
		/\/api\/(?:items|tasks)(?:\/completed)?(?:\?.*)?$/,
		async (route) => {
			if (route.request().method() !== 'GET') state.providerWrites++;
			await route.fulfill({ json: [] });
		}
	);
	return state;
}
function grouped(): CalendarPresentation {
	let state = mutatePresentation(
		emptyPresentation(),
		{ type: 'create-group', id: 'work', name: 'Together' },
		[a, b, c, absent]
	);
	for (const id of [a, b, absent])
		state = mutatePresentation(state, {
			type: 'move-calendar',
			id,
			groupId: 'work',
			beforeId: null
		});
	return state;
}
/**
 * Waits for the web font and any FLIP animation (rows and groups slide after
 * moves) before measuring sidebar geometry.
 */
async function openOptions(page: Page, name: string) {
	const options = page.getByRole('button', {
		name: `Options for ${name}`,
		exact: true
	});
	await options.focus();
	await options.click();
	return page.getByRole('menu', { name: `Options for ${name}`, exact: true });
}
test('creates, renames, collapses and deletes shared groups without losing calendar state', async ({
	page
}) => {
	const state = await setup(page);
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Home server' })).toHaveCount(
		0
	);
	await page.getByRole('button', { name: '+ Add group', exact: true }).click();
	await page.getByLabel('Group name', { exact: true }).fill('Projects');
	await page.getByLabel('Group name', { exact: true }).press('Enter');
	await expect(
		page.getByRole('button', { name: 'Projects', exact: true })
	).toBeVisible();
	const move = page.getByRole('button', { name: 'Move Work', exact: true });
	await move.focus();
	await move.press('Space');
	await move.press('End');
	await move.press('Space');
	await expect(
		page
			.getByRole('region', { name: 'Projects', exact: true })
			.locator('.calendar-name')
	).toHaveText('Work');
	await page
		.getByRole('button', { name: 'Work visibility', exact: true })
		.click();
	await page.getByRole('button', { name: 'Projects', exact: true }).click();
	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Projects', exact: true })
	).toHaveAttribute('aria-expanded', 'false');
	await openOptions(page, 'Projects');
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	const input = page.getByLabel('Group name', { exact: true });
	await input.fill('  ');
	await input.press('Enter');
	await expect(page.getByRole('alert')).toHaveText(
		'A nonempty name is required'
	);
	await input.fill('Renamed');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: 'Renamed', exact: true })
	).toHaveAttribute('aria-expanded', 'false');
	await openOptions(page, 'Renamed');
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	await expect(
		page.getByRole('region', { name: 'Renamed', exact: true })
	).toHaveCount(0);
	await expect(
		page
			.getByRole('region', { name: 'Ungrouped calendars' })
			.locator('.calendar-name')
	).toHaveText(['Events', 'Personal', 'Work']);
	await expect(
		page.getByRole('button', { name: 'Work visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'false');
	await expect(
		page.getByRole('button', { name: '+ Add group', exact: true })
	).toBeFocused();
	expect(state.providerWrites).toBe(0);
});

test('group eyes bulk-toggle all members while Tasks lists task calendars flat without groups', async ({
	page
}) => {
	const state = await setup(page, backend(grouped()));
	await page.goto('/');
	await page
		.getByRole('button', { name: 'Work visibility', exact: true })
		.click();
	const groupEye = page.getByRole('button', {
		name: 'Together visibility',
		exact: true
	});
	await expect(groupEye).toHaveAttribute('aria-pressed', 'true');
	await groupEye.focus();
	await groupEye.click();
	await expect(groupEye).toHaveAttribute('aria-pressed', 'false');
	await expect(
		page.getByRole('button', { name: 'Events visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'false');
	const work = page.locator(`[data-entry-id="${a}"]`);
	await expect(work.locator('.calendar-name')).toHaveCSS('opacity', '0.4');
	await expect(work.locator('.calendar-dot')).toHaveCSS('opacity', '0.4');
	await expect(work.locator('.eye-slash')).toHaveCount(1);
	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	// Tasks is a flat list: no group headers, eyes, menus, or Add group, and
	// calendars without task support are not shown.
	const sidebar = page.getByRole('complementary', { name: 'Tasks' });
	await expect(
		sidebar
			.getByRole('region', { name: 'Task lists' })
			.locator('.calendar-name')
	).toHaveText(['Personal', 'Work']);
	await expect(sidebar.getByRole('group')).toHaveCount(0);
	await expect(groupEye).toHaveCount(0);
	await expect(
		sidebar.getByRole('button', { name: 'Options for Together', exact: true })
	).toHaveCount(0);
	await expect(
		sidebar.getByRole('button', { name: '+ Add group', exact: true })
	).toHaveCount(0);
	await expect(
		page.getByRole('link', { name: 'Events', exact: true })
	).toHaveCount(0);
	await expect(work.locator('.eye-slash')).toHaveCount(1);
	await page
		.getByRole('button', { name: 'Work visibility', exact: true })
		.click();
	await expect(work.locator('.eye-slash')).toHaveCount(0);
	await expect(page).toHaveURL(/\/tasks\/today$/);
	await page.getByRole('link', { name: 'Work', exact: true }).click();
	await expect(page.locator('.toolbar h1')).toHaveText('Work');
	await page.getByRole('link', { name: 'Calendar', exact: true }).click();
	await expect(groupEye).toHaveAttribute('aria-pressed', 'true');
	await openOptions(page, 'Together');
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	expect(state.presentation.ungrouped).toEqual([c, a, b, absent]);
	await expect(
		page.getByRole('button', { name: 'Events visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'false');
});

test('right-opening calendar menus rename read-only calendars and apply semantic colours in both themes', async ({
	page
}) => {
	const state = await setup(page);
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	const menu = await openOptions(page, 'Personal');
	await expect(menu).toContainText('Connection: Home server');
	const trigger = (await page
		.getByRole('button', { name: 'Options for Personal', exact: true })
		.boundingBox())!;
	const bounds = (await menu.boundingBox())!;
	const sidebar = (await page.locator('#calendar-sidebar').boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(trigger.x + trigger.width);
	expect(bounds.x + bounds.width).toBeGreaterThan(sidebar.x + sidebar.width);
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	await page.getByLabel('Calendar name', { exact: true }).fill('Mine');
	await page.getByLabel('Calendar name', { exact: true }).press('Enter');
	await openOptions(page, 'Mine');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await expect(
		page.getByRole('menuitemradio', {
			name: 'Use provider colour',
			exact: true
		})
	).toHaveAttribute('aria-checked', 'true');
	await page.getByRole('menuitemradio', { name: 'Red', exact: true }).click();
	const dot = page.locator(`[data-entry-id="${c}"] .calendar-dot`);
	await expect(dot).toHaveCSS('background-color', 'rgb(180, 82, 87)');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(dot).toHaveCSS('background-color', 'rgb(234, 152, 158)');
	await openOptions(page, 'Mine');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await expect(
		page.getByRole('menuitemradio', { name: 'Red', exact: true })
	).toHaveAttribute('aria-checked', 'true');
	await expect(
		page
			.getByRole('menuitemradio', { name: 'Blue', exact: true })
			.locator('.swatch')
	).toHaveCSS('background-color', 'rgb(142, 175, 232)');
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('button', { name: 'Options for Mine', exact: true })
	).toBeFocused();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByLabel('Theme', { exact: true }).selectOption('light');
	await page
		.getByRole('button', { name: 'Close settings', exact: true })
		.click();
	await expect(dot).toHaveCSS('background-color', 'rgb(180, 82, 87)');
	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	await page.getByRole('link', { name: 'Mine', exact: true }).click();
	await expect(page.locator('.toolbar h1')).toHaveText('Mine');
	expect(state.presentation.overrides[c]).toEqual({
		name: 'Mine',
		colour: 'red'
	});
	expect(state.providerWrites).toBe(0);
});

test('offers all palette swatches and adapts a saved colour to Catppuccin themes', async ({
	page
}) => {
	const state = await setup(page);
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page
		.getByLabel('Theme', { exact: true })
		.selectOption('catppuccin-mocha');
	await page
		.getByRole('button', { name: 'Close settings', exact: true })
		.click();

	await openOptions(page, 'Personal');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await expect(page.getByRole('menuitemradio')).toHaveCount(15);
	await page
		.getByRole('menuitemradio', { name: 'Lavender', exact: true })
		.click();
	const dot = page.locator(`[data-entry-id="${c}"] .calendar-dot`);
	await expect(dot).toHaveCSS('background-color', 'rgb(180, 190, 254)');
	expect(state.presentation.overrides[c].colour).toBe('lavender');

	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page
		.getByLabel('Theme', { exact: true })
		.selectOption('catppuccin-latte');
	await page
		.getByRole('button', { name: 'Close settings', exact: true })
		.click();
	await expect(dot).toHaveCSS('background-color', 'rgb(114, 135, 253)');
	await openOptions(page, 'Personal');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await expect(
		page.getByRole('menuitemradio', { name: 'Lavender', exact: true })
	).toHaveAttribute('aria-checked', 'true');
});

test('pointer moves calendars across connections into collapsed groups and back to ungrouped', async ({
	page
}) => {
	let initial = mutatePresentation(grouped(), {
		type: 'create-group',
		id: 'other',
		name: 'Other'
	});
	initial = mutatePresentation(initial, {
		type: 'move-calendar',
		id: b,
		groupId: 'other',
		beforeId: null
	});
	const state = await setup(page, backend(initial));
	await page.goto('/');
	await page.getByRole('button', { name: 'Together', exact: true }).click();
	const source = page.getByRole('button', { name: 'Move Events', exact: true });
	const destination = page.locator('[data-entry-id="work"]');
	await source.focus();
	const from = (await source.boundingBox())!;
	const to = (await destination.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 8 });
	await page.mouse.up();
	await expect
		.poll(() => state.presentation.groups[0].calendarIds)
		.toEqual([a, absent, b]);
	await page.getByRole('button', { name: 'Together', exact: true }).click();
	const move = page.getByRole('button', { name: 'Move Events', exact: true });
	await move.focus();
	await move.press('Space');
	await move.press('Home');
	await move.press('Space');
	await expect(
		page
			.getByRole('region', { name: 'Ungrouped calendars' })
			.locator('.calendar-name')
	).toHaveText(['Events', 'Personal']);
	const group = page.getByRole('button', { name: 'Other', exact: true });
	await group.focus();
	await group.press('Alt+Space');
	await group.press('Home');
	await group.press('Space');
	await expect
		.poll(() => state.presentation.groups.map((entry) => entry.id))
		.toEqual(['other', 'work']);
	// Wait for the commit's announcement so it cannot overwrite the cancel one.
	await expect(page.getByText('Other moved.', { exact: true })).toHaveText(
		'Other moved.'
	);
	await move.focus();
	await move.press('Space');
	await move.press('End');
	await move.press('Escape');
	await expect(page.getByText('Move cancelled.', { exact: true })).toHaveText(
		'Move cancelled.'
	);
	expect(state.presentation.ungrouped).toEqual([b, c]);
});

test('save failures and conflicts retain committed groups and allow explicit retry', async ({
	page
}) => {
	const state = await setup(page, backend(grouped()));
	await page.goto('/');
	state.fail = true;
	await openOptions(page, 'Together');
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText('Could not save sidebar');
	await expect(
		page.getByRole('button', { name: 'Together', exact: true })
	).toBeVisible();
	state.fail = false;
	state.conflict = true;
	await openOptions(page, 'Together');
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	const input = page.getByLabel('Group name', { exact: true });
	await input.fill('Not saved');
	await input.press('Enter');
	await expect(page.getByRole('alert')).toContainText('conflict');
	await input.press('Escape');
	await expect(
		page.getByRole('button', { name: 'Together', exact: true })
	).toBeVisible();
	state.conflict = false;
	await openOptions(page, 'Together');
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	await input.fill('Saved');
	await input.press('Tab');
	await expect(
		page.getByRole('button', { name: 'Saved', exact: true })
	).toBeVisible();
});

test('touch-accessible menus fit the narrow drawer and Escape dismisses only the active layer', async ({
	page
}) => {
	await setup(page, backend(grouped()));
	await page.setViewportSize({ width: 375, height: 800 });
	await page.goto('/');
	await page.getByRole('button', { name: 'Open sidebar' }).click();
	const menu = await openOptions(page, 'Work');
	const bounds = (await menu.boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(0);
	expect(bounds.x + bounds.width).toBeLessThanOrEqual(375);
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await page.keyboard.press('c');
	await expect(
		page.getByRole('complementary', { name: 'Entry editor' })
	).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('menu', { name: 'Options for Work', exact: true })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.locator('#calendar-sidebar')).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Options for Work', exact: true })
	).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(page.locator('#calendar-sidebar')).toBeHidden();
});

test('visibility storage failures and colour save failures preserve the last committed appearance', async ({
	page
}) => {
	const state = await setup(page, backend(grouped()));
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Together visibility', exact: true })
	).toBeVisible();
	await page.evaluate(() => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key === 'zkoyomi.calendarVisibility')
				throw new Error('Storage unavailable');
			original.call(this, key, value);
		};
	});
	const eye = page.getByRole('button', {
		name: 'Together visibility',
		exact: true
	});
	await eye.focus();
	await eye.click();
	await expect(page.getByRole('alert')).toHaveText('Storage unavailable');
	await expect(eye).toHaveAttribute('aria-pressed', 'true');
	await expect(
		page.getByRole('button', { name: 'Work visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'true');
	state.fail = true;
	await openOptions(page, 'Work');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await page.getByRole('menuitemradio', { name: 'Red', exact: true }).click();
	expect(state.presentation.overrides[a]).toBeUndefined();
	await expect(page.locator(`[data-entry-id="${a}"] .calendar-dot`)).toHaveCSS(
		'background-color',
		'rgb(66, 102, 168)'
	);
	state.fail = false;
	await openOptions(page, 'Personal');
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	await page.getByLabel('Calendar name', { exact: true }).fill('Cancelled');
	await page.getByLabel('Calendar name', { exact: true }).press('Escape');
	await expect(
		page.getByRole('button', { name: 'Options for Personal', exact: true })
	).toBeFocused();
});

test.describe('touch sidebar', () => {
	test.use({ hasTouch: true });
});
