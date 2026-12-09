import { supportedTimeZones } from './time-zones.js';

export const timeAxisPreferenceKey = 'zkoyomi.timeAxis';
const supportedZones = new Set(supportedTimeZones());

export interface TimeAxisPreferences {
	version: 1;
	timeZones: string[];
	collapsed: boolean;
}

export const defaultTimeAxisPreferences: TimeAxisPreferences = {
	version: 1,
	timeZones: [],
	collapsed: false
};

export function validateTimeAxisPreferences(
	value: unknown,
	availableZones: ReadonlySet<string> = supportedZones
): TimeAxisPreferences {
	if (
		typeof value !== 'object' ||
		value === null ||
		Array.isArray(value) ||
		!('version' in value) ||
		value.version !== 1 ||
		!('timeZones' in value) ||
		!Array.isArray(value.timeZones) ||
		!value.timeZones.every((zone) => typeof zone === 'string') ||
		!('collapsed' in value) ||
		typeof value.collapsed !== 'boolean'
	) {
		throw new TypeError('Time-axis preferences are invalid');
	}

	return {
		version: 1,
		timeZones: [...new Set(value.timeZones)].filter((zone) =>
			availableZones.has(zone)
		),
		collapsed: value.collapsed
	};
}

export function readTimeAxisPreferences(
	storage: Pick<Storage, 'getItem'>,
	availableZones?: ReadonlySet<string>
): TimeAxisPreferences {
	const raw = storage.getItem(timeAxisPreferenceKey);
	return raw === null
		? { ...defaultTimeAxisPreferences }
		: validateTimeAxisPreferences(JSON.parse(raw), availableZones);
}

export function saveTimeAxisPreferences(
	storage: Pick<Storage, 'setItem'>,
	preferences: TimeAxisPreferences,
	availableZones?: ReadonlySet<string>
): void {
	storage.setItem(
		timeAxisPreferenceKey,
		JSON.stringify(validateTimeAxisPreferences(preferences, availableZones))
	);
}
