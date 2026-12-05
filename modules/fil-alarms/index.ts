/**
 * Exact notification times on Android (native code in this folder). Elsewhere
 * (iPhone, web, tests) times are always exact and these do nothing.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';

interface FilAlarmsNative {
  canScheduleExact(): boolean;
  openExactSettings(): boolean;
}

const Native = requireOptionalNativeModule<FilAlarmsNative>('FilAlarms');

/** Scheduled notifications ring at the minute they were set for. */
export function exactAlarmsAllowed(): boolean {
  try {
    return Native ? Native.canScheduleExact() : true;
  } catch {
    return true;
  }
}

/** Opens Fil's "Alarms & reminders" setting; false when there is none to open. */
export function openExactAlarmSettings(): boolean {
  try {
    return Native ? Native.openExactSettings() : false;
  } catch {
    return false;
  }
}
