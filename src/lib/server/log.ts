/**
 * Server-side logging. Every line carries an ISO timestamp, the level, and a
 * scope so container logs can be read without extra tooling:
 *
 *     2026-12-09T20:00:00.000Z DEBUG [Google] Fetched events calendar=abc items=12 duration=184ms
 *
 * `LOG_LEVEL` (debug, info, warn, error; default debug) controls verbosity.
 * Messages must never include credentials, tokens, or provider URLs; use
 * `redact()` for values that may carry them.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogDetails = Record<string, unknown>;

export interface Logger {
	readonly scope: string;
	debug(message: string, details?: LogDetails): void;
	info(message: string, details?: LogDetails): void;
	warn(message: string, details?: LogDetails): void;
	error(message: string, details?: LogDetails): void;
	/** Returns a logger whose scope is `parent:child`. */
	child(scope: string): Logger;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
	debug: 10,
	info: 20,
	warn: 30,
	error: 40
};

const DEFAULT_LEVEL: LogLevel = 'debug';

const SENSITIVE_KEYS =
	/^(code|state|token|access_token|refresh_token|id_token|key|secret|password|authorization|client_secret)$/i;

export function configuredLogLevel(): LogLevel {
	const value = process.env.LOG_LEVEL?.trim().toLowerCase();
	return value && value in LEVEL_ORDER ? (value as LogLevel) : DEFAULT_LEVEL;
}

export function isLogLevelEnabled(level: LogLevel): boolean {
	return LEVEL_ORDER[level] >= LEVEL_ORDER[configuredLogLevel()];
}

/** Milliseconds elapsed since `startedAt`, formatted for a details value. */
export function elapsed(startedAt: number): string {
	return `${Math.max(0, Math.round(Date.now() - startedAt))}ms`;
}

/** A log-safe description of an error: its HTTP-ish status and message. */
export function describeError(error: unknown): LogDetails {
	if (error instanceof Error) {
		const status = (error as { status?: unknown; code?: unknown }).status;
		const code = (error as { code?: unknown }).code;
		return {
			error: error.message,
			...(typeof status === 'number' ? { status } : {}),
			...(typeof code === 'number' || typeof code === 'string' ? { code } : {}),
			...(error.cause instanceof Error ? { cause: error.cause.message } : {})
		};
	}
	if (error && typeof error === 'object') {
		const record = error as { message?: unknown; code?: unknown };
		return {
			error: typeof record.message === 'string' ? record.message : 'unknown',
			...(typeof record.code === 'number' || typeof record.code === 'string'
				? { code: record.code }
				: {})
		};
	}
	return { error: String(error) };
}

/** Replaces the values of sensitive query parameters in a URL or path. */
export function redactUrl(value: string | URL): string {
	const url = value instanceof URL ? value : new URL(value, 'http://local');
	for (const key of [...url.searchParams.keys()]) {
		if (SENSITIVE_KEYS.test(key)) url.searchParams.set(key, '***');
	}
	const path = `${url.pathname}${url.search}`;
	return value instanceof URL || /^[a-z]+:\/\//i.test(String(value))
		? `${url.origin}${path}`
		: path;
}

function formatValue(value: unknown): string {
	if (value === null) return 'null';
	if (value === undefined) return 'undefined';
	if (value instanceof Error) return quote(value.message);
	if (value instanceof Date) return value.toISOString();
	if (Array.isArray(value)) return `[${value.map(formatValue).join(',')}]`;
	if (typeof value === 'object') return quote(JSON.stringify(value));
	return quote(String(value));
}

function quote(text: string): string {
	return /[\s"=]/.test(text) || text === '' ? JSON.stringify(text) : text;
}

function formatDetails(details: LogDetails | undefined): string {
	if (!details) return '';
	const parts: string[] = [];
	for (const [key, value] of Object.entries(details)) {
		if (value === undefined) continue;
		const shown = SENSITIVE_KEYS.test(key) ? '***' : formatValue(value);
		parts.push(`${key}=${shown}`);
	}
	return parts.length ? ` ${parts.join(' ')}` : '';
}

export function formatLogLine(
	level: LogLevel,
	scope: string,
	message: string,
	details?: LogDetails,
	at: Date = new Date()
): string {
	return `${at.toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${message}${formatDetails(details)}`;
}

const sinks: Record<LogLevel, (line: string) => void> = {
	debug: (line) => console.debug(line),
	info: (line) => console.info(line),
	warn: (line) => console.warn(line),
	error: (line) => console.error(line)
};

function emit(
	level: LogLevel,
	scope: string,
	message: string,
	details?: LogDetails
): void {
	if (!isLogLevelEnabled(level)) return;
	sinks[level](formatLogLine(level, scope, message, details));
}

export function createLogger(scope: string): Logger {
	return {
		scope,
		debug: (message, details) => emit('debug', scope, message, details),
		info: (message, details) => emit('info', scope, message, details),
		warn: (message, details) => emit('warn', scope, message, details),
		error: (message, details) => emit('error', scope, message, details),
		child: (name) => createLogger(`${scope}:${name}`)
	};
}
