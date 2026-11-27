import React, { useEffect, useRef } from 'react';
import { usePathname } from 'expo-router';
import { create } from 'zustand';
import { Button } from './Button';
import { Sheet, afterSheetsClose } from './Sheet';
import { Text } from './Text';
import { t } from '@/i18n';

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  /** The way out, when "Cancel" would be ambiguous (e.g. "Cancel this date?"). */
  cancelLabel?: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
}

const useConfirmStore = create<{ request: ConfirmRequest | null; set: (r: ConfirmRequest | null) => void }>()((set) => ({
  request: null,
  set: (request) => set({ request }),
}));

/** Promise-based confirmation, rendered as a sheet (works the same on every platform). */
export function confirm(options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    // Asked right after closing a menu: shown once the menu has gone (see afterSheetsClose).
    afterSheetsClose(() => {
      useConfirmStore.getState().request?.resolve(false);
      useConfirmStore.getState().set({ ...options, resolve });
    });
  });
}

export function ConfirmHost(): React.ReactElement {
  const request = useConfirmStore((s) => s.request);
  const set = useConfirmStore((s) => s.set);
  const close = (ok: boolean) => {
    request?.resolve(ok);
    set(null);
  };
  // A question left open by a screen the user already left is answered "no" and put
  // away, never shown later over another screen (or stuck, invisible, over everything).
  const pathname = usePathname();
  const shownOn = useRef(pathname);
  useEffect(() => {
    if (request && shownOn.current !== pathname) {
      request.resolve(false);
      set(null);
    }
    shownOn.current = pathname;
  }, [pathname, request, set]);
  return (
    <Sheet
      visible={!!request}
      onClose={() => close(false)}
      title={request?.title}
      scroll={false}
      footer={
        <>
          <Button testID="confirm-accept" label={request?.confirmLabel ?? 'OK'} variant={request?.destructive ? 'danger' : 'primary'} onPress={() => close(true)} full size="lg" />
          <Button testID="confirm-dismiss" label={request?.cancelLabel ?? t('common.cancel')} variant="ghost" onPress={() => close(false)} full />
        </>
      }
    >
      <Text variant="body" color="textSecondary">
        {request?.message ?? ''}
      </Text>
    </Sheet>
  );
}
