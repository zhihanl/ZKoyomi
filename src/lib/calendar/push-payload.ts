/** Shapes the push payload the server sends into what the service worker shows. */
export interface ReminderPushPayload {
	title: string;
	body: string;
	url: string;
	tag: string;
}

export function parseReminderPayload(data: unknown): ReminderPushPayload {
	const record =
		typeof data === 'object' && data !== null && !Array.isArray(data)
			? (data as Record<string, unknown>)
			: {};
	const title =
		typeof record.title === 'string' && record.title.trim()
			? record.title
			: 'Reminder';
	const body = typeof record.body === 'string' ? record.body : '';
	const url =
		typeof record.url === 'string' && record.url.startsWith('/')
			? record.url
			: '/';
	const tag =
		typeof record.tag === 'string' && record.tag
			? record.tag
			: `${title}|${url}`;
	return { title, body, url, tag };
}

/** The absolute in-app URL a notification opens, confined to this origin. */
export function notificationTarget(url: string, origin: string): string {
	try {
		const target = new URL(url, origin);
		return target.origin === origin ? target.toString() : `${origin}/`;
	} catch {
		return `${origin}/`;
	}
}
