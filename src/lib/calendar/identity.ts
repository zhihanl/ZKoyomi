import type { ItemId } from './types.js';

export type ItemObjectRef = string | { href: string; uid: string };

export interface ItemLocator {
	calendarId: string;
	objectRef: ItemObjectRef;
	recurrenceId: string | null;
}

export interface SeriesLocator {
	calendarId: string;
	objectRef: ItemObjectRef;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseObjectRef(value: unknown): ItemObjectRef {
	if (typeof value === 'string' && value.length > 0) return value;
	if (
		isRecord(value) &&
		typeof value.href === 'string' &&
		value.href.length > 0 &&
		typeof value.uid === 'string' &&
		value.uid.length > 0
	) {
		return { href: value.href, uid: value.uid };
	}
	throw new TypeError('Encoded locator has an invalid object reference');
}

function validateLocator(value: unknown): ItemLocator {
	if (!isRecord(value)) {
		throw new TypeError('Encoded item locator must contain an object');
	}
	const locator = value;
	if (typeof locator.c !== 'string' || locator.c.length === 0) {
		throw new TypeError('Encoded item locator has an invalid calendar id');
	}
	if (locator.r !== null && typeof locator.r !== 'string') {
		throw new TypeError('Encoded item locator has an invalid recurrence id');
	}
	return {
		calendarId: locator.c,
		objectRef: parseObjectRef(locator.o),
		recurrenceId: locator.r
	};
}

function encode(payload: object): string {
	const bytes = new TextEncoder().encode(JSON.stringify(payload));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary)
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

function decode(encoded: string): unknown {
	if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
		throw new TypeError('Encoded locator is not valid base64url');
	}
	const base64 = encoded.replaceAll('-', '+').replaceAll('_', '/');
	const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
	try {
		const binary = atob(padded);
		const bytes = Uint8Array.from(binary, (character) =>
			character.charCodeAt(0)
		);
		return JSON.parse(
			new TextDecoder('utf-8', { fatal: true }).decode(bytes)
		) as unknown;
	} catch (error) {
		throw new TypeError('Encoded locator does not contain valid JSON', {
			cause: error
		});
	}
}

export function encodeItemId(locator: ItemLocator): ItemId {
	if (!locator.calendarId) {
		throw new TypeError(
			'Item locator requires a calendar id and object reference'
		);
	}
	if (
		locator.recurrenceId !== null &&
		typeof locator.recurrenceId !== 'string'
	) {
		throw new TypeError('Item locator recurrence id must be a string or null');
	}
	return encode({
		c: locator.calendarId,
		o: parseObjectRef(locator.objectRef),
		r: locator.recurrenceId
	});
}

export function decodeItemId(id: ItemId): ItemLocator {
	return validateLocator(decode(id));
}

export function encodeSeriesId(locator: SeriesLocator): string {
	if (!locator.calendarId) {
		throw new TypeError(
			'Series locator requires a calendar id and object reference'
		);
	}
	return encode({
		c: locator.calendarId,
		o: parseObjectRef(locator.objectRef)
	});
}

export function decodeSeriesId(id: string): SeriesLocator {
	const decoded = decode(id);
	if (!isRecord(decoded)) {
		throw new TypeError('Encoded series locator must contain an object');
	}
	const locator = decoded;
	if (typeof locator.c !== 'string' || locator.c.length === 0) {
		throw new TypeError('Encoded series locator has an invalid calendar id');
	}
	return { calendarId: locator.c, objectRef: parseObjectRef(locator.o) };
}
