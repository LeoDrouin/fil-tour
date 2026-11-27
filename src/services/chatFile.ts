/**
 * Reads a WhatsApp "Export chat" file: a .txt on Android, a .zip holding
 * _chat.txt on iPhone. The text then goes through the same parser as a paste,
 * so every message keeps its real date and time.
 */
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { strFromU8, unzipSync } from 'fflate';

export type ChatFileResult = { ok: true; text: string; name: string } | { ok: false; reason: 'cancelled' | 'unreadable' };

const BOM = /^﻿/;

/** The chat text inside a WhatsApp zip export, or null when there is none. */
export function chatTextFromZip(bytes: Uint8Array): string | null {
  try {
    const files = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.txt') });
    const names = Object.keys(files);
    // iPhone names it _chat.txt; prefer any file that looks like the chat.
    const name = names.find((n) => /chat/i.test(n)) ?? names[0];
    const data = name ? files[name] : undefined;
    return data ? strFromU8(data).replace(BOM, '') : null;
  } catch {
    return null;
  }
}

async function readBytes(uri: string): Promise<Uint8Array> {
  if (Platform.OS === 'web') return new Uint8Array(await (await fetch(uri)).arrayBuffer());
  return new File(uri).bytes();
}

export async function pickChatFile(): Promise<ChatFileResult> {
  try {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return { ok: false, reason: 'cancelled' };
    const bytes = await readBytes(asset.uri);
    const isZip = asset.name.toLowerCase().endsWith('.zip') || (asset.mimeType ?? '').includes('zip') || (bytes[0] === 0x50 && bytes[1] === 0x4b);
    const text = isZip ? chatTextFromZip(bytes) : strFromU8(bytes).replace(BOM, '');
    if (!text || !text.trim()) return { ok: false, reason: 'unreadable' };
    return { ok: true, text, name: asset.name };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}
