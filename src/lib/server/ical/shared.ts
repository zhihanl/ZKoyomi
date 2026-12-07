import ICAL from 'ical.js';

export function isTime(
	value: unknown
): value is InstanceType<typeof ICAL.Time> {
	return value instanceof ICAL.Time;
}

export function getValue(component: ICAL.Component, name: string): unknown {
	return component.getFirstPropertyValue(name);
}

export function getProperty(
	component: ICAL.Component,
	name: string
): ICAL.Property | null {
	return component.getFirstProperty(name);
}
