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
async function settleSidebar(page: Page) {
	await page.locator('.calendar-list').evaluate(async (element) => {
		await document.fonts.ready;
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined))
		);
	});
}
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

test('restores provider colour, preserves custom names, and retains overrides if resetting fails', async ({
	page
}) => {
	const initial = grouped();
	initial.overrides[c] = { name: 'Mine', colour: 'red' };
	const state = await setup(page, backend(initial));
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	const dot = page.locator(`[data-entry-id="${c}"] .calendar-dot`);
	await expect(dot).toHaveCSS('background-color', 'rgb(180, 82, 87)');
	await openOptions(page, 'Mine');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	const provider = page.getByRole('menuitemradio', {
		name: 'Use provider colour',
		exact: true
	});
	await expect(provider).toHaveAttribute('aria-checked', 'false');
	state.fail = true;
	await provider.click();
	await expect(page.getByRole('alert')).toHaveText('Could not save sidebar');
	await expect(dot).toHaveCSS('background-color', 'rgb(180, 82, 87)');
	expect(state.presentation.overrides[c]).toEqual({
		name: 'Mine',
		colour: 'red'
	});

	state.fail = false;
	await openOptions(page, 'Mine');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await provider.focus();
	await provider.press('Enter');
	await expect(dot).toHaveCSS('background-color', 'rgb(121, 86, 163)');
	expect(state.presentation.overrides[c]).toEqual({ name: 'Mine' });
	await page.reload();
	await openOptions(page, 'Mine');
	await page
		.getByRole('menuitem', { name: 'Change colour', exact: true })
		.click();
	await expect(provider).toHaveAttribute('aria-checked', 'true');
	await expect(provider).toBeFocused();
	await expect(page.getByRole('menuitemradio', { checked: true })).toHaveCount(
		1
	);
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(dot).toHaveCSS('background-color', 'rgb(121, 86, 163)');
	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	await page.getByRole('link', { name: 'Mine', exact: true }).click();
	await expect(page.locator('.toolbar h1')).toHaveText('Mine');
	await expect(dot).toHaveCSS('background-color', 'rgb(121, 86, 163)');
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

test('empty ungrouped placement adds no gap and row drags preserve group collapse and positions', async ({
	page
}) => {
	let initial = mutatePresentation(grouped(), {
		type: 'move-calendar',
		id: c,
		groupId: 'work',
		beforeId: null
	});
	initial = mutatePresentation(initial, {
		type: 'create-group',
		id: 'other',
		name: 'Other'
	});
	const state = await setup(page, backend(initial));
	await page.goto('/');
	const first = page.locator('.group-header').first();
	await expect(first).toContainText('Together');
	await settleSidebar(page);
	const list = (await page.locator('.calendar-list').boundingBox())!;
	expect((await first.boundingBox())!.y).toBe(list.y);
	expect(
		(await page
			.getByRole('region', { name: 'Ungrouped calendars' })
			.boundingBox())!.height
	).toBe(0);
	await expect(page.locator('.drag-handle, .disclosure svg')).toHaveCount(0);

	const from = (await page
		.getByRole('button', { name: 'Together', exact: true })
		.boundingBox())!;
	const other = (await page.locator('[data-entry-id="other"]').boundingBox())!;
	await page.mouse.move(from.x + 10, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(other.x + 10, other.y + other.height - 2, { steps: 8 });
	await page.mouse.up();
	await expect
		.poll(() => state.presentation.groups.map((group) => group.id))
		.toEqual(['other', 'work']);
	await expect(page.locator('.group-header .row-target')).toHaveText([
		'Other',
		'Together'
	]);
	await settleSidebar(page);
	await expect(
		page.getByRole('button', { name: 'Move Personal', exact: true })
	).toBeEnabled();
	await expect(
		page.getByRole('button', { name: 'Together', exact: true })
	).toHaveAttribute('aria-expanded', 'true');

	const row = (await page.locator(`[data-entry-id="${c}"]`).boundingBox())!;
	const before = (await first.boundingBox())!;
	await page.mouse.move(row.x + 1, row.y + row.height / 2);
	await page.mouse.down();
	await page.mouse.move(row.x + 12, row.y + row.height / 2);
	await expect(page.locator('.empty .drop-end')).toBeVisible();
	expect((await first.boundingBox())!.y).toBe(before.y);
	await page.mouse.move(before.x + 40, before.y - 10, { steps: 8 });
	await page.mouse.up();
	await expect.poll(() => state.presentation.ungrouped).toEqual([c]);
	await expect(
		page.getByRole('button', { name: 'Personal visibility', exact: true })
	).toHaveAttribute('aria-pressed', 'true');
});

test('leaves no gap between groups and shows a drag copy with an insertion line', async ({
	page
}) => {
	let initial = mutatePresentation(grouped(), {
		type: 'create-group',
		id: 'other',
		name: 'Other'
	});
	initial = mutatePresentation(initial, {
		type: 'move-calendar',
		id: c,
		groupId: 'other',
		beforeId: null
	});
	const state = await setup(page, backend(initial));
	await page.goto('/');
	const rowA = page.locator(`[data-entry-id="${a}"]`);
	const rowB = page.locator(`[data-entry-id="${b}"]`);
	const otherHeader = page.locator('[data-entry-id="other"]');
	await expect(otherHeader).toBeVisible();
	await settleSidebar(page);
	const bBefore = (await rowB.boundingBox())!;
	const header = (await otherHeader.boundingBox())!;
	expect(header.y - (bBefore.y + bBefore.height)).toBeLessThanOrEqual(1);

	// Starting a drag shows a floating copy of the row and moves nothing.
	const aBefore = (await rowA.boundingBox())!;
	await page.mouse.move(aBefore.x + 1, aBefore.y + aBefore.height / 2);
	await page.mouse.down();
	await page.mouse.move(aBefore.x + 12, aBefore.y + aBefore.height / 2);
	const dragImage = page.locator('.drag-image');
	await expect(dragImage).toHaveText('Work');
	await expect(rowA).toHaveClass(/drag-source/);
	expect((await otherHeader.boundingBox())!.y).toBe(header.y);
	expect((await rowB.boundingBox())!.y).toBe(bBefore.y);

	// Hovering the lower half of Events marks the slot below it; rows stay put.
	await page.mouse.move(bBefore.x + 20, bBefore.y + bBefore.height * 0.75, {
		steps: 4
	});
	await expect(rowB).toHaveClass(/drop-after/);
	await expect(page.locator('.drop-before')).toHaveCount(0);
	expect((await rowB.boundingBox())!.y).toBe(bBefore.y);
	expect((await rowA.boundingBox())!.y).toBe(aBefore.y);
	const imageBox = (await dragImage.boundingBox())!;
	expect(
		Math.abs(
			imageBox.y + imageBox.height / 2 - (bBefore.y + bBefore.height * 0.75)
		)
	).toBeLessThan(2);
	expect(state.presentation.groups[0].calendarIds[0]).toBe(a);

	// Hovering the upper half of Events marks the slot above it instead.
	await page.mouse.move(bBefore.x + 20, bBefore.y + bBefore.height * 0.25, {
		steps: 2
	});
	await expect(rowB).toHaveClass(/drop-before/);
	await expect(rowB).not.toHaveClass(/drop-after/);

	await page.keyboard.press('Escape');
	await page.mouse.up();
	await expect(dragImage).toHaveCount(0);
	await expect(page.locator('.drop-before, .drop-after')).toHaveCount(0);
	expect((await rowA.boundingBox())!.y).toBe(aBefore.y);
	expect(state.presentation.groups[0].calendarIds[0]).toBe(a);

	// Dragging a group to the very end draws one line, below the last group.
	const togetherHeader = page.locator('[data-entry-id="work"]');
	const headerBox = (await togetherHeader.boundingBox())!;
	await page.mouse.move(headerBox.x + 10, headerBox.y + headerBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(headerBox.x + 20, headerBox.y + headerBox.height / 2, {
		steps: 2
	});
	const otherSection = (await page
		.locator('[data-group-id="other"]')
		.first()
		.boundingBox())!;
	await page.mouse.move(
		otherSection.x + 20,
		otherSection.y + otherSection.height * 0.8,
		{ steps: 4 }
	);
	await expect(page.locator('.drop-after')).toHaveCount(1);
	await expect(page.locator('section.drop-after')).toHaveAttribute(
		'data-group-id',
		'other'
	);
	await expect(page.locator('.drop-before')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await page.mouse.up();
});

test('row actions cannot start drags and Tasks drags reorder task lists without touching groups', async ({
	page
}) => {
	const state = await setup(page, backend(grouped()));
	await page.goto('/tasks/today');
	const workRow = page.locator(`[data-entry-id="${a}"]`);
	for (const name of ['Personal visibility', 'Options for Personal']) {
		const action = page.getByRole('button', { name, exact: true });
		await action.focus();
		const from = (await action.boundingBox())!;
		const to = (await workRow.boundingBox())!;
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 8 });
		await expect(page.locator('.calendar-list')).not.toHaveClass(/moving/);
		await page.mouse.up();
	}
	expect(state.revision).toBe(0);
	const name = page.getByRole('link', { name: 'Personal', exact: true });
	const from = (await name.boundingBox())!;
	const to = (await workRow.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + 40, to.y + to.height - 2, { steps: 8 });
	await page.mouse.up();
	// Only the task order changes (the drop at the end of the visible list lands
	// after calendars Tasks does not show); group membership is untouched.
	await expect
		.poll(() => state.presentation.taskOrder)
		.toEqual([a, b, absent, c]);
	expect(state.presentation.groups[0].calendarIds).toEqual([a, b, absent]);
	expect(state.presentation.ungrouped).toEqual([c]);
	await expect(page).toHaveURL(/\/tasks\/today$/);
	const taskNames = page
		.getByRole('region', { name: 'Task lists' })
		.locator('.calendar-name');
	await expect(taskNames).toHaveText(['Work', 'Personal']);
	await name.click();
	await expect(page.locator('.toolbar h1')).toHaveText('Personal');
	// Calendar-mode moves do not reorder Tasks, and the task order persists.
	await page.getByRole('link', { name: 'Calendar', exact: true }).click();
	const personal = page.getByRole('button', {
		name: 'Move Personal',
		exact: true
	});
	await personal.focus();
	await personal.press('Space');
	await personal.press('End');
	await personal.press('Space');
	await expect
		.poll(() => state.presentation.groups[0].calendarIds)
		.toEqual([a, b, absent, c]);
	expect(state.presentation.taskOrder).toEqual([a, b, absent, c]);
	await page.goto('/tasks/today');
	await expect(taskNames).toHaveText(['Work', 'Personal']);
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

test('reconciles another browser without sharing local visibility or collapsed state', async ({
	page,
	browser
}) => {
	const state = await setup(page, backend(grouped()));
	const otherContext = await browser.newContext({
		baseURL: test.info().project.use.baseURL
	});
	const other = await otherContext.newPage();
	try {
		await setup(other, state);
		await page.goto('/');
		await other.goto('/');
		await page.getByRole('button', { name: 'Together', exact: true }).click();
		await page
			.getByRole('button', { name: 'Together visibility', exact: true })
			.focus();
		await page
			.getByRole('button', { name: 'Together visibility', exact: true })
			.click();
		await openOptions(page, 'Together');
		await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
		await page.getByLabel('Group name', { exact: true }).fill('Shared name');
		await page.getByLabel('Group name', { exact: true }).press('Enter');
		await other.evaluate(() => window.dispatchEvent(new Event('focus')));
		await expect(
			other.getByRole('button', { name: 'Shared name', exact: true })
		).toHaveAttribute('aria-expanded', 'true');
		await expect(
			other.getByRole('button', { name: 'Work visibility', exact: true })
		).toHaveAttribute('aria-pressed', 'true');
	} finally {
		await otherContext.close();
	}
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

test('a stale focus refresh cannot undo a newer saved group name', async ({
	page
}) => {
	const state = await setup(page, backend(grouped()));
	await page.goto('/');
	await expect(
		page.getByRole('button', { name: 'Options for Together', exact: true })
	).toBeEnabled();
	let release!: () => void;
	state.readGate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const read = page.waitForRequest(
		(request) =>
			request.url().endsWith('/api/calendar-presentation') &&
			request.method() === 'GET'
	);
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await read;
	await openOptions(page, 'Together');
	await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
	await page.getByLabel('Group name', { exact: true }).fill('Newest');
	await page.getByLabel('Group name', { exact: true }).press('Enter');
	await expect(
		page.getByRole('button', { name: 'Newest', exact: true })
	).toBeVisible();
	const response = page.waitForResponse(
		(response) =>
			response.url().endsWith('/api/calendar-presentation') &&
			response.request().method() === 'GET'
	);
	state.readGate = null;
	release();
	await response;
	await expect(
		page.getByRole('button', { name: 'Newest', exact: true })
	).toBeVisible();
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
	test('keeps controls visible without hover and moves calendars by holding a row', async ({
		page
	}) => {
		const state = await setup(page, backend(grouped()));
		await page.setViewportSize({ width: 375, height: 800 });
		await page.goto('/');
		await page.getByRole('button', { name: 'Open sidebar' }).tap();
		await expect(page.locator(`[data-entry-id="${a}"] .row-actions`)).toHaveCSS(
			'opacity',
			'1'
		);
		const from = (await page
			.getByRole('button', { name: 'Move Personal', exact: true })
			.boundingBox())!;
		const to = (await page.locator('[data-entry-id="work"]').boundingBox())!;
		const session = await page.context().newCDPSession(page);
		try {
			await session.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [
					{ x: from.x + from.width / 2, y: from.y + from.height / 2 }
				]
			});
			await page.waitForTimeout(350);
			await session.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: [{ x: to.x + 40, y: to.y + to.height / 2 }]
			});
			await session.send('Input.dispatchTouchEvent', {
				type: 'touchEnd',
				touchPoints: []
			});
			await expect
				.poll(() => state.presentation.groups[0].calendarIds)
				.toEqual([a, b, absent, c]);
			await expect(page.locator('#calendar-sidebar')).toBeVisible();
		} finally {
			await session.detach();
		}
	});

	test('ordinary swipes on rows scroll without reordering or collapsing groups', async ({
		page
	}) => {
		let initial = grouped();
		for (let index = 0; index < 15; index++)
			initial = mutatePresentation(initial, {
				type: 'create-group',
				id: `extra-${index}`,
				name: `Extra ${index}`
			});
		const state = await setup(page, backend(initial));
		await page.setViewportSize({ width: 375, height: 500 });
		await page.goto('/');
		await page.getByRole('button', { name: 'Open sidebar' }).tap();
		const group = page.getByRole('button', { name: 'Together', exact: true });
		await group.scrollIntoViewIfNeeded();
		const initialScroll = await page
			.locator('.sidebar-shell')
			.evaluate((element) => element.scrollTop);
		const from = (await group.boundingBox())!;
		const session = await page.context().newCDPSession(page);
		try {
			await session.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [{ x: from.x + 10, y: from.y + from.height / 2 }]
			});
			for (let offset = 20; offset <= 100; offset += 20)
				await session.send('Input.dispatchTouchEvent', {
					type: 'touchMove',
					touchPoints: [
						{ x: from.x + 10, y: from.y + from.height / 2 - offset }
					]
				});
			await session.send('Input.dispatchTouchEvent', {
				type: 'touchEnd',
				touchPoints: []
			});
			await expect
				.poll(() =>
					page
						.locator('.sidebar-shell')
						.evaluate((element) => element.scrollTop)
				)
				.toBeGreaterThan(initialScroll);
			expect(state.revision).toBe(0);
			await expect(
				page.getByRole('button', { name: 'Together', exact: true })
			).toHaveAttribute('aria-expanded', 'true');
		} finally {
			await session.detach();
		}
	});
});
