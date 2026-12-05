/**
 * Date mode's actions on the phone: where am I, text my trusted contact, call them.
 * Messages are only ever prepared: the phone's own Messages app sends them, when
 * the user presses send. Fil never sends anything by itself.
 */
import { Linking } from 'react-native';
import * as Location from 'expo-location';
import * as SMS from 'expo-sms';
import { cleanPhone } from '@/domain/safety';
import type { TrustedContact } from '@/domain/types';
import { shareText } from './share';

export type PositionResult = { ok: true; lat: number; lng: number } | { ok: false; reason: 'denied' | 'off' | 'unavailable' };

const QUICK_MS = 6_000;

function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * The phone's position, asked when needed (permission "while using the app" only).
 * A recent known position is used at once; otherwise a fresh one, waited for 6 s at most.
 */
export async function currentPosition(): Promise<PositionResult> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { ok: false, reason: 'denied' };
    if (!(await Location.hasServicesEnabledAsync())) return { ok: false, reason: 'off' };
    const known = await Location.getLastKnownPositionAsync({ maxAge: 15 * 60_000, requiredAccuracy: 500 }).catch(() => null);
    // High: any source that answers (GPS included; Balanced never turns GPS on, so
    // a phone without network location found nothing). Never Google's "Location
    // Accuracy" dialog on Android: in an emergency it would
    // stand between the user and the message to send.
    const fix = known ?? (await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }), QUICK_MS).catch(() => null));
    if (!fix) return { ok: false, reason: 'unavailable' };
    return { ok: true, lat: fix.coords.latitude, lng: fix.coords.longitude };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Opens a text to the contact, ready to send. Without a Messages app (some tablets),
 * the share menu instead. False when the user cancelled (iPhone tells; Android can't).
 */
export async function textContact(contact: TrustedContact | undefined, message: string): Promise<boolean> {
  const phone = contact ? cleanPhone(contact.phone) : '';
  try {
    if (phone && (await SMS.isAvailableAsync())) {
      const { result } = await SMS.sendSMSAsync([phone], message);
      return result !== 'cancelled';
    }
  } catch {
    // Falls through to the share menu.
  }
  return shareText(message, { ask: false });
}

/** Calls the contact with the phone's own dialer. */
export async function callContact(contact: TrustedContact): Promise<boolean> {
  const url = `tel:${cleanPhone(contact.phone)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
