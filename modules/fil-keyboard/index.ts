/**
 * The Fil keyboard, app side (native code in this folder): the keyboard runs
 * apart from the app, so the app hands it what it needs (server, key, the user's
 * style and the keyboard's texts) and checks whether it is turned on.
 * Absent on the web and in tests: every call then does nothing.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';

interface FilKeyboardNative {
  setConfig(json: string): void;
  clearConfig(): void;
  isEnabled(): boolean;
  isSelected(): boolean;
  openSettings(): Promise<void>;
  showPicker(): void;
}

const Native = requireOptionalNativeModule<FilKeyboardNative>('FilKeyboard');

export const keyboardSupported = !!Native;

export function setKeyboardConfig(config: object): void {
  Native?.setConfig(JSON.stringify(config));
}

export function clearKeyboardConfig(): void {
  Native?.clearConfig();
}

export function keyboardEnabled(): boolean {
  try {
    return Native?.isEnabled() ?? false;
  } catch {
    return false;
  }
}

export function keyboardSelected(): boolean {
  try {
    return Native?.isSelected() ?? false;
  } catch {
    return false;
  }
}

export async function openKeyboardSettings(): Promise<void> {
  await Native?.openSettings();
}

export function showKeyboardPicker(): void {
  Native?.showPicker();
}
