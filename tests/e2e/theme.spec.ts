import { expect, test } from './fixtures.js';

function expandHex(color: string): string {
	return /^#[0-9a-f]{3}$/i.test(color)
		? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}`.toLowerCase()
		: color.toLowerCase();
}

test('uses the app icon in the sidebar, browser tab, and iOS home screen metadata @radicale', async ({
	page
}) => {
	await page.goto('/');
	const brand = page.getByRole('link', { name: 'ZKoyomi home' }).locator('img');
	await expect(brand).toBeVisible();
	const source = await brand.evaluate(async (img: HTMLImageElement) => {
		await img.decode();
		return img.src;
	});
	const favicon = page.locator('link[rel="icon"][type="image/svg+xml"]');
	await expect(favicon).toHaveJSProperty('href', source);

	const touchIcon = page.locator(
		'link[rel="apple-touch-icon"][sizes="180x180"]'
	);
	const size = await touchIcon.evaluate(async (link: HTMLLinkElement) => {
		const icon = new Image();
		icon.src = link.href;
		await icon.decode();
		return [icon.naturalWidth, icon.naturalHeight];
	});
	expect(size).toEqual([180, 180]);

	const manifestURL = await page
		.locator('link[rel="manifest"]')
		.evaluate((link: HTMLLinkElement) => link.href);
	const response = await page.request.get(manifestURL);
	await expect(response).toBeOK();
	const manifest = await response.json();
	expect(manifest.display).toBe('standalone');
	expect(new URL(manifest.icons[0].src, manifestURL).href).toBe(
		await touchIcon.evaluate((link: HTMLLinkElement) => link.href)
	);
});

test('shows the app and follows the system color scheme @radicale', async ({
	page
}) => {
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
	await expect
		.poll(() =>
			page
				.locator('body')
				.evaluate((body) => getComputedStyle(body).backgroundColor)
		)
		.not.toBe(lightCanvas);
});

test('applies and persists each explicit Catppuccin theme @radicale', async ({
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
			// The production CSS minifier shortens hex colours, so compare expanded forms.
			expect(
				expandHex(
					await page.evaluate(() =>
						getComputedStyle(document.documentElement)
							.getPropertyValue('--accent-foreground')
							.trim()
					)
				)
			).toBe(expandHex(accentForeground));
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

test('keeps browser chrome and the Home Screen manifest in step with the theme @radicale', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	const themeColor = page.locator('meta[name="theme-color"]');
	await expect(themeColor).toHaveAttribute('content', '#f7f7f5');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const theme = page.getByLabel('Theme', { exact: true });
	await theme.selectOption('catppuccin-mocha');
	await expect(themeColor).toHaveAttribute('content', '#181825');
	await theme.selectOption('catppuccin-latte');
	await expect(themeColor).toHaveAttribute('content', '#e6e9ef');

	const viewport = page.locator('meta[name="viewport"]');
	await expect(viewport).toHaveAttribute(
		'content',
		'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no'
	);
	await expect(
		page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
	).toHaveCount(0);

	const manifestURL = await page
		.locator('link[rel="manifest"]')
		.evaluate((link: HTMLLinkElement) => link.href);
	const manifest = await (await page.request.get(manifestURL)).json();
	expect(manifest.display).toBe('standalone');
	expect(manifest.theme_color).toBe('#f7f7f5');
	expect(manifest.background_color).toBe('#f7f7f5');
	const maskable = manifest.icons.filter((icon: { purpose?: string }) =>
		icon.purpose?.includes('maskable')
	);
	expect(maskable.map((icon: { sizes: string }) => icon.sizes)).toEqual([
		'192x192',
		'512x512'
	]);
	for (const icon of maskable) {
		const response = await page.request.get(
			new URL(icon.src, manifestURL).href
		);
		await expect(response).toBeOK();
		expect(response.headers()['content-type']).toContain('image/png');
	}
});
