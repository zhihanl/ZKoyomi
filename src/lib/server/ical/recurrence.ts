import ICAL from 'ical.js';
import { Temporal } from 'temporal-polyfill';
import type { CalendarDateTime, RecurrenceRule } from '../../calendar/types.js';
import {
	recurrenceRuleError,
	sameRecurrenceRule
} from '../../calendar/recurrence.js';
import { HttpError, RecurrenceConfirmationError } from '../errors.js';
import { getValue, isTime } from './shared.js';

const ITERATION_LIMIT = 10_000;

function recurrenceDate(value: unknown): ICAL.Time | null {
	return isTime(value)
		? value
		: value instanceof ICAL.Period
			? value.start
			: null;
}

export function readRecurrenceRule(
	component: ICAL.Component
): RecurrenceRule | null {
	const rule = component.getFirstPropertyValue('rrule');
	const dates = component.getAllProperties('rdate');
	if (!(rule instanceof ICAL.Recur))
		return dates.length
			? {
					frequency: 'none',
					custom: [...dates, ...component.getAllProperties('exdate')]
						.map((date) => date.toICALString())
						.join('\n')
				}
			: null;
	const frequency = String(rule.freq).toLowerCase();
	const common = ['daily', 'weekly', 'monthly', 'yearly'].includes(frequency);
	const complex =
		!common ||
		rule.count ||
		rule.until ||
		Object.keys(rule.parts ?? {}).length ||
		component.getAllProperties('rrule').length > 1 ||
		dates.length;
	return {
		frequency: common ? (frequency as RecurrenceRule['frequency']) : 'none',
		interval: rule.interval || 1,
		...(complex
			? {
					custom: [
						...component.getAllProperties('rrule'),
						...dates,
						...component.getAllProperties('exdate')
					]
						.map((property) => property.toICALString())
						.join('\n')
				}
			: {})
	};
}

export function commonRule(
	rule: RecurrenceRule,
	start?: CalendarDateTime | ICAL.Time,
	timeZone?: string
): ICAL.Recur {
	if (rule.custom)
		throw new HttpError(
			400,
			'Custom recurrence can be preserved, but not newly authored'
		);
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(rule.frequency))
		throw new HttpError(400, 'Unsupported recurrence frequency');
	const error = recurrenceRuleError(rule);
	if (error) throw new HttpError(400, error);
	const result = ICAL.Recur.fromString(
		`FREQ=${rule.frequency.toUpperCase()};INTERVAL=${rule.interval ?? 1}`
	);
	if (rule.byDay) result.setComponent('BYDAY', rule.byDay);
	if (rule.bySetPos !== undefined)
		result.setComponent('BYSETPOS', [rule.bySetPos]);
	if (rule.count !== undefined) result.count = rule.count;
	if (rule.until) {
		if (!start)
			throw new HttpError(
				400,
				'A recurrence end date requires a start schedule'
			);
		const until = Temporal.PlainDate.from(rule.until);
		if (
			Temporal.PlainDate.compare(
				until,
				Temporal.PlainDate.from(start.toString().slice(0, 10))
			) < 0
		)
			throw new HttpError(
				400,
				'Recurrence end date cannot be before its start'
			);
		const allDay =
			start instanceof Temporal.PlainDate || (isTime(start) && start.isDate);
		if (allDay) result.until = ICAL.Time.fromDateString(rule.until);
		else {
			const zone =
				timeZone ??
				(start instanceof Temporal.ZonedDateTime
					? start.timeZoneId
					: isTime(start)
						? start.zone.tzid
						: 'UTC');
			result.until =
				zone === 'floating'
					? ICAL.Time.fromDateTimeString(`${rule.until}T23:59:59`)
					: ICAL.Time.fromDateTimeString(
							until
								.toZonedDateTime({ timeZone: zone, plainTime: '23:59:59' })
								.toInstant()
								.toString({ smallestUnit: 'second' })
						);
		}
	}
	return result;
}

function includesDate(component: ICAL.Component, date: ICAL.Time): boolean {
	const iterator = new ICAL.Event(component).iterator();
	for (let count = 0; count < ITERATION_LIMIT; count++) {
		const next = recurrenceDate(iterator.next());
		if (!next || next.compare(date) > 0) return false;
		if (next.compare(date) === 0) return true;
	}
	throw new HttpError(400, 'Recurrence is too large to reconcile safely');
}

export function replaceRecurrence(
	root: ICAL.Component,
	master: ICAL.Component,
	rule: RecurrenceRule | null,
	confirmed = false
): boolean {
	if (sameRecurrenceRule(readRecurrenceRule(master), rule)) return false;
	const start = getValue(master, 'dtstart');
	const timeZone = master.getFirstProperty('dtstart')?.getParameter('tzid');
	if (timeZone !== undefined && typeof timeZone !== 'string')
		throw new HttpError(400, 'Stored recurrence has an invalid time zone');
	if (rule && (rule.frequency !== 'none' || rule.custom) && !isTime(start))
		throw new HttpError(
			400,
			'Recurring entries require an explicit start schedule'
		);
	const proposed = new ICAL.Component(
		JSON.parse(JSON.stringify(master.toJSON())) as unknown[]
	);
	for (const name of ['rrule', 'rdate', 'exdate'])
		proposed.removeAllProperties(name);
	const repeating = rule !== null && rule.frequency !== 'none';
	if (repeating)
		proposed.addPropertyWithValue(
			'rrule',
			commonRule(rule, isTime(start) ? start : undefined, timeZone)
		);
	else if (rule?.custom)
		throw new HttpError(
			400,
			'Custom recurrence can be preserved, but not newly authored'
		);
	const uid = getValue(master, 'uid');
	const exceptions = root
		.getAllSubcomponents()
		.filter(
			(entry) =>
				getValue(entry, 'uid') === uid && entry.hasProperty('recurrence-id')
		);
	const invalid = exceptions.filter((entry) => {
		const date = getValue(entry, 'recurrence-id');
		return !repeating || !isTime(date) || !includesDate(proposed, date);
	});
	const affected = invalid.map((entry) =>
		String(getValue(entry, 'recurrence-id'))
	);
	for (const name of ['rdate', 'exdate']) {
		for (const property of master.getAllProperties(name)) {
			for (const value of property.getValues()) {
				const date = recurrenceDate(value);
				if (!repeating || !date || !includesDate(proposed, date))
					affected.push(`${name.toUpperCase()}: ${String(value)}`);
			}
		}
	}
	if (affected.length && !confirmed)
		throw new RecurrenceConfirmationError([...new Set(affected)]);
	for (const entry of invalid) root.removeSubcomponent(entry);
	master.removeAllProperties('rrule');
	if (repeating)
		master.addPropertyWithValue(
			'rrule',
			proposed.getFirstPropertyValue('rrule')
		);
	for (const name of ['rdate', 'exdate']) {
		for (const property of master.getAllProperties(name)) {
			const kept = property.getValues().filter((value) => {
				const date = recurrenceDate(value);
				return repeating && date && includesDate(proposed, date);
			});
			if (kept.length) property.setValues(kept);
			else master.removeProperty(property);
		}
	}
	return true;
}

/** Bounds the generated recurrence set while leaving completed overrides readable. */
export function truncateRecurrence(
	root: ICAL.Component,
	master: ICAL.Component,
	cutoff: ICAL.Time
): void {
	const start = getValue(master, 'dtstart');
	if (!isTime(start))
		throw new HttpError(400, 'Recurring entry has no DTSTART');
	for (const property of master.getAllProperties('rrule')) {
		const rule = property.getFirstValue();
		if (!(rule instanceof ICAL.Recur))
			throw new HttpError(400, 'Invalid stored recurrence');
		const iterator = rule.iterator(start);
		let before = 0;
		let ended = false;
		for (let count = 0; count < ITERATION_LIMIT; count++) {
			const next = iterator.next();
			if (!next || next.compare(cutoff) >= 0) {
				ended = true;
				break;
			}
			before++;
		}
		if (!ended)
			throw new HttpError(400, 'Recurrence is too large to truncate safely');
		if (!before) master.removeProperty(property);
		else {
			rule.until = null;
			rule.count = before;
			property.setValue(rule);
		}
	}
	for (const name of ['rdate', 'exdate']) {
		for (const property of master.getAllProperties(name)) {
			const kept = property.getValues().filter((value) => {
				const date = recurrenceDate(value);
				if (!date)
					throw new HttpError(400, 'Unsupported stored recurrence date');
				return date.compare(cutoff) < 0;
			});
			if (kept.length) property.setValues(kept);
			else master.removeProperty(property);
		}
	}
	for (const entry of root.getAllSubcomponents()) {
		if (getValue(entry, 'uid') !== getValue(master, 'uid')) continue;
		const original = getValue(entry, 'recurrence-id');
		if (
			isTime(original) &&
			original.compare(cutoff) >= 0 &&
			getValue(entry, 'status') !== 'COMPLETED'
		)
			root.removeSubcomponent(entry);
	}
	if (start.compare(cutoff) >= 0)
		master.updatePropertyWithValue('status', 'CANCELLED');
}
