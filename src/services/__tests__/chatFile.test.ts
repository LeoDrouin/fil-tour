import { strToU8, zipSync } from 'fflate';
import { parseConversation } from '@/domain/parser';
import { chatTextFromZip } from '../chatFile';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({ File: jest.fn() }));

const IPHONE_CHAT = '﻿[06/10/2026 19:02:11] Maya: Tu fais quoi ce week-end ?\n[06/10/2026 19:05:40] Leo: Rien de prévu encore, et toi ?\n';

describe('chatTextFromZip', () => {
  it('finds _chat.txt inside an iPhone export, next to media files', () => {
    const zip = zipSync({ '_chat.txt': strToU8(IPHONE_CHAT), 'IMG-0001.jpg': new Uint8Array([1, 2, 3]) });
    const text = chatTextFromZip(zip);
    expect(text?.startsWith('[06/10/2026')).toBe(true);
    const parsed = parseConversation(text ?? '');
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.timed).toBe(true);
    expect(parsed.speakers).toEqual(expect.arrayContaining(['Maya', 'Leo']));
  });

  it('returns null for a zip with no chat, or for something that isn’t a zip', () => {
    expect(chatTextFromZip(zipSync({ 'photo.jpg': new Uint8Array([1]) }))).toBeNull();
    expect(chatTextFromZip(strToU8('not a zip'))).toBeNull();
  });
});
