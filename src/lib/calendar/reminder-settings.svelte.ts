import {
	disableReminderNotifications,
	enableReminderNotifications,
	notificationStatus,
	refreshReminderRegistration,
	sendTestReminderNotification,
	type NotificationStatus
} from './notifications.js';
import type { GeneralPreferences } from './preferences.js';

export interface ReminderSettingsHost {
	readonly displayZone: string;
	readonly preferences: GeneralPreferences;
	changePreferences(value: GeneralPreferences): boolean;
}

/**
 * Owns this device's reminder notification state: push enablement, the
 * server-side registration that mirrors zone and all-day time, per-calendar
 * mutes, test notifications, and Home Screen badge permission.
 */
export function createReminderSettings(host: ReminderSettingsHost) {
	let supportsHomeScreenBadge = false;
	let badgePermission = $state<typeof Notification.permission | null>(null);
	let badgePermissionPending = $state(false);
	let badgePermissionError = $state<string | null>(null);
	let reminderNotifications = $state<NotificationStatus>('unsupported');
	let reminderNotificationsPending = $state(false);
	let reminderNotificationsError = $state<string | null>(null);
	let reminderNotificationsNotice = $state<string | null>(null);
	let reminderCalendarSyncFailed = $state(false);

	async function enableHomeScreenBadge(): Promise<void> {
		if (badgePermission !== 'default' || badgePermissionPending) return;
		badgePermissionPending = true;
		badgePermissionError = null;
		try {
			badgePermission = await Notification.requestPermission();
		} catch (error) {
			badgePermissionError =
				error instanceof Error
					? error.message
					: 'Could not request badge permission';
		} finally {
			badgePermissionPending = false;
		}
	}

	function deviceRegistration() {
		return {
			timeZone: host.displayZone,
			allDayReminderTime: host.preferences.allDayReminderTime ?? '08:00',
			mutedCalendarIds: host.preferences.mutedCalendarIds ?? []
		};
	}

	async function toggleReminderNotifications(enable: boolean): Promise<void> {
		if (reminderNotificationsPending) return;
		reminderNotificationsPending = true;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		try {
			reminderNotifications = enable
				? await enableReminderNotifications(deviceRegistration())
				: await disableReminderNotifications();
			if (enable && reminderNotifications === 'enabled' && badgePermission)
				badgePermission = Notification.permission;
			reminderCalendarSyncFailed = false;
		} catch (error) {
			reminderNotificationsError =
				error instanceof Error
					? error.message
					: 'Could not change reminder notifications';
			reminderNotifications = await notificationStatus().catch(
				() => reminderNotifications
			);
		} finally {
			reminderNotificationsPending = false;
		}
	}

	async function changeReminderCalendars(
		mutedCalendarIds: string[]
	): Promise<void> {
		if (reminderNotificationsPending) return;
		if (!host.changePreferences({ ...host.preferences, mutedCalendarIds }))
			return;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		reminderCalendarSyncFailed = false;
		if (reminderNotifications !== 'enabled') return;
		reminderNotificationsPending = true;
		try {
			const refreshed = await refreshReminderRegistration(deviceRegistration());
			if (!refreshed)
				throw new Error('Enable reminder notifications on this device first');
		} catch (error) {
			reminderCalendarSyncFailed = true;
			reminderNotificationsError =
				'Calendar choices are saved in this browser but could not be applied on the server. ' +
				(error instanceof Error ? error.message : 'Could not update reminders');
		} finally {
			reminderNotificationsPending = false;
		}
	}

	async function sendTestNotification(): Promise<void> {
		if (reminderNotificationsPending) return;
		reminderNotificationsPending = true;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		try {
			await sendTestReminderNotification();
			reminderNotificationsNotice =
				'Test notification sent. It should appear on this device shortly.';
		} catch (error) {
			reminderNotificationsError =
				error instanceof Error
					? error.message
					: 'Could not send a test notification';
			reminderNotifications = await notificationStatus().catch(
				() => reminderNotifications
			);
		} finally {
			reminderNotificationsPending = false;
		}
	}

	/** Keeps the server's copy of this device's zone and all-day time current. */
	function syncReminderRegistration(): void {
		if (reminderNotifications !== 'enabled') return;
		void refreshReminderRegistration(deviceRegistration()).catch(
			(error: unknown) => {
				reminderNotificationsError =
					error instanceof Error
						? error.message
						: 'Could not update reminder registration';
			}
		);
	}

	/** Reads the badge permission and current push status once mounted. */
	function initialize(): void {
		supportsHomeScreenBadge =
			window.matchMedia('(display-mode: standalone)').matches &&
			typeof navigator.setAppBadge === 'function' &&
			typeof Notification !== 'undefined';
		refreshBadgePermission();
		void notificationStatus()
			.then((status) => {
				reminderNotifications = status;
				syncReminderRegistration();
			})
			.catch(() => undefined);
	}

	/** Re-reads the badge permission, which the user can change outside the app. */
	function refreshBadgePermission(): void {
		if (supportsHomeScreenBadge) badgePermission = Notification.permission;
	}

	return {
		get badgePermission() {
			return badgePermission;
		},
		get badgePermissionPending() {
			return badgePermissionPending;
		},
		get badgePermissionError() {
			return badgePermissionError;
		},
		get reminderNotifications() {
			return reminderNotifications;
		},
		get reminderNotificationsPending() {
			return reminderNotificationsPending;
		},
		get reminderNotificationsError() {
			return reminderNotificationsError;
		},
		get reminderNotificationsNotice() {
			return reminderNotificationsNotice;
		},
		get reminderCalendarSyncFailed() {
			return reminderCalendarSyncFailed;
		},
		initialize,
		refreshBadgePermission,
		enableHomeScreenBadge,
		toggleReminderNotifications,
		changeReminderCalendars,
		sendTestNotification,
		syncReminderRegistration
	};
}
