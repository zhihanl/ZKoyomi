import { expect, test } from './fixtures.js';

test('shows the app and follows the system color scheme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'ZKoyomi home' })).toBeVisible();
	const font = await page.evaluate(async () => {
		const faces = await document.fonts.load('13px "Varela Round"');
		return {
			loaded:
				faces.length > 0 && faces.every((face) => face.status === 'loaded'),
			family: getComputedStyle(document.body).fontFamily
		};
	});
	expect(font.loaded).toBe(true);
	expect(font.family).toContain('Varela Round');
	const lightCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	await page.emulateMedia({ colorScheme: 'dark' });
	const darkCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	expect(darkCanvas).not.toBe(lightCanvas);
});

test('applies and persists each explicit Catppuccin theme', async ({
	page
}) => {
	await page.clock.install({ time: new Date('2026-12-07T12:00:00Z') });
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		Object.defineProperty(window, '__failPreferenceSave', {
			value: false,
			writable: true
		});
		const setItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			const testWindow = window as Window & {
				__failPreferenceSave?: boolean;
			};
			if (key === 'zkoyomi.general' && testWindow.__failPreferenceSave)
				throw new Error('Storage denied');
			setItem.call(this, key, value);
		};
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const theme = page.getByLabel('Theme', { exact: true });
	const cases = [
		[
			'catppuccin-latte',
			'rgb(230, 233, 239)',
			'light',
			'#ffffff',
			'rgb(210, 15, 57)'
		],
		[
			'catppuccin-frappe',
			'rgb(41, 44, 60)',
			'dark',
			'#303446',
			'rgb(231, 130, 132)'
		],
		[
			'catppuccin-macchiato',
			'rgb(30, 32, 48)',
			'dark',
			'#24273a',
			'rgb(237, 135, 150)'
		],
		[
			'catppuccin-mocha',
			'rgb(24, 24, 37)',
			'dark',
			'#1e1e2e',
			'rgb(243, 139, 168)'
		]
	] as const;
	for (const systemScheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: systemScheme });
		for (const [
			value,
			canvas,
			colorScheme,
			accentForeground,
			danger
		] of cases) {
			await theme.selectOption(value);
			await expect(page.locator('html')).toHaveAttribute('data-theme', value);
			await expect(page.locator('body')).toHaveCSS('background-color', canvas);
			expect(
				await page.evaluate(
					() => getComputedStyle(document.documentElement).colorScheme
				)
			).toBe(colorScheme);
			expect(
				await page.evaluate(() =>
					getComputedStyle(document.documentElement)
						.getPropertyValue('--accent-foreground')
						.trim()
				)
			).toBe(accentForeground);
			const currentTime = page.locator('.current-time.today');
			await expect(currentTime).toHaveCSS('background-color', danger);
			expect(
				await currentTime.evaluate(
					(element) => getComputedStyle(element, '::before').backgroundColor
				)
			).toBe(danger);
		}
	}

	await page.evaluate(() => {
		(
			window as Window & { __failPreferenceSave?: boolean }
		).__failPreferenceSave = true;
	});
	await theme.selectOption('catppuccin-latte');
	const preferenceError = page
		.getByRole('region', { name: 'General settings' })
		.getByRole('alert');
	await expect(preferenceError).toHaveText('Storage denied');
	await expect(theme).toHaveValue('catppuccin-mocha');
	await expect(page.locator('html')).toHaveAttribute(
		'data-theme',
		'catppuccin-mocha'
	);
	await expect(preferenceError).toHaveCSS('color', 'rgb(243, 139, 168)');

	await page.evaluate(() => {
		(
			window as Window & { __failPreferenceSave?: boolean }
		).__failPreferenceSave = false;
	});
	await page.reload();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await expect(page.getByLabel('Theme', { exact: true })).toHaveValue(
		'catppuccin-mocha'
	);
});
