export type NotificationSupport =
	'supported' | 'unsupported' | 'install-required';

export type NotificationStatus =
	'enabled' | 'disabled' | 'blocked' | 'unsupported' | 'install-required';

export interface DeviceRegistration {
	timeZone: string;
	allDayReminderTime: string;
	mutedCalendarIds?: string[];
}

export function isMutedCalendarIds(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.every((id) => typeof id === 'string' && id.trim().length > 0)
	);
}

type FetchLike = typeof fetch;

function isApplePlatform(): boolean {
	const agent = navigator.userAgent;
	return (
		/iP(hone|ad|od)/.test(agent) ||
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
	);
}

/** Whether this browser can receive pushes, or needs installing first (iOS). */
export function notificationSupport(): NotificationSupport {
	if (typeof window === 'undefined') return 'unsupported';
	const capable =
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		typeof Notification !== 'undefined';
	if (capable) return 'supported';
	return isApplePlatform() &&
		!window.matchMedia('(display-mode: standalone)').matches
		? 'install-required'
		: 'unsupported';
}

function applicationServerKey(base64url: string): Uint8Array<ArrayBuffer> {
	const padded = `${base64url}${'='.repeat((4 - (base64url.length % 4)) % 4)}`
		.replaceAll('-', '+')
		.replaceAll('_', '/');
	const raw = atob(padded);
	const bytes = new Uint8Array(new ArrayBuffer(raw.length));
	for (let index = 0; index < raw.length; index += 1)
		bytes[index] = raw.charCodeAt(index);
	return bytes;
}

async function readError(
	response: Response,
	fallback: string
): Promise<string> {
	try {
		const body = (await response.json()) as {
			message?: unknown;
			error?: unknown;
		};
		return typeof body.message === 'string'
			? body.message
			: typeof body.error === 'string'
				? body.error
				: fallback;
	} catch {
		return fallback;
	}
}

async function workerRegistration(): Promise<ServiceWorkerRegistration> {
	const existing = await navigator.serviceWorker.getRegistration();
	if (existing) return existing;
	// The built worker is a single bundled file, so module registration works in dev and production.
	return navigator.serviceWorker.register('/service-worker.js', {
		type: 'module'
	});
}

async function currentSubscription(): Promise<PushSubscription | null> {
	if (notificationSupport() !== 'supported') return null;
	const registration = await navigator.serviceWorker.getRegistration();
	return (await registration?.pushManager.getSubscription()) ?? null;
}

async function registerOnServer(
	fetcher: FetchLike,
	subscription: PushSubscription,
	device: DeviceRegistration
): Promise<void> {
	const json = subscription.toJSON();
	const response = await fetcher('/api/notifications/subscriptions', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			endpoint: json.endpoint,
			keys: json.keys,
			timeZone: device.timeZone,
			allDayReminderTime: device.allDayReminderTime,
			mutedCalendarIds: device.mutedCalendarIds ?? []
		})
	});
	if (!response.ok)
		throw new Error(
			await readError(response, 'Could not register this device for reminders')
		);
}

/** The current state for the Settings control. */
export async function notificationStatus(): Promise<NotificationStatus> {
	const support = notificationSupport();
	if (support !== 'supported') return support;
	if (Notification.permission === 'denied') return 'blocked';
	return (await currentSubscription()) ? 'enabled' : 'disabled';
}

/** Requests permission, registers the worker, subscribes, and tells the server. */
export async function enableReminderNotifications(
	device: DeviceRegistration,
	fetcher: FetchLike = fetch
): Promise<NotificationStatus> {
	const support = notificationSupport();
	if (support !== 'supported') return support;
	const permission = await Notification.requestPermission();
	if (permission !== 'granted')
		return permission === 'denied' ? 'blocked' : 'disabled';
	const registration = await workerRegistration();
	await navigator.serviceWorker.ready;
	let subscription = await registration.pushManager.getSubscription();
	if (!subscription) {
		const response = await fetcher('/api/notifications/key');
		if (!response.ok)
			throw new Error(
				await readError(
					response,
					'Notifications are not available on this server'
				)
			);
		const { publicKey } = (await response.json()) as { publicKey: string };
		subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: applicationServerKey(publicKey)
		});
	}
	await registerOnServer(fetcher, subscription, device);
	return 'enabled';
}

/** Removes the server registration first so no further pushes are attempted. */
export async function disableReminderNotifications(
	fetcher: FetchLike = fetch
): Promise<NotificationStatus> {
	const subscription = await currentSubscription();
	if (!subscription) return notificationStatus();
	const response = await fetcher('/api/notifications/subscriptions', {
		method: 'DELETE',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ endpoint: subscription.endpoint })
	});
	if (!response.ok)
		throw new Error(await readError(response, 'Could not disable reminders'));
	await subscription.unsubscribe();
	return 'disabled';
}

/** Re-sends device reminder preferences when already registered. */
export async function refreshReminderRegistration(
	device: DeviceRegistration,
	fetcher: FetchLike = fetch
): Promise<boolean> {
	const subscription = await currentSubscription();
	if (!subscription) return false;
	await registerOnServer(fetcher, subscription, device);
	return true;
}

/** Asks the server to push a sample reminder to this device. */
export async function sendTestReminderNotification(
	fetcher: FetchLike = fetch
): Promise<void> {
	const subscription = await currentSubscription();
	if (!subscription)
		throw new Error('Enable reminder notifications on this device first');
	const response = await fetcher('/api/notifications/test', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ endpoint: subscription.endpoint })
	});
	if (!response.ok)
		throw new Error(
			await readError(response, 'Could not send a test notification')
		);
}
