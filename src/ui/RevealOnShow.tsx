import React, { useContext, useEffect, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { ScreenScrollContext } from './Screen';

/**
 * Brings its content into view the first time it appears, e.g. AI results
 * that land below the button that asked for them: without it the screen
 * looks unchanged and people think nothing happened. Scrolls only if needed.
 */
export function RevealOnShow({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }): React.ReactElement {
  const screen = useContext(ScreenScrollContext);
  const ref = useRef<View>(null);
  const done = useRef(false);
  return (
    <View
      ref={ref}
      style={style}
      testID={testID}
      onLayout={() => {
        if (done.current || !screen) return;
        done.current = true;
        // After this frame's layout, so the measured position is the final one.
        setTimeout(() => screen.reveal(ref.current as never), 80);
      }}
    >
      {children}
    </View>
  );
}

/**
 * Brings its content into view each time `token` changes (not on the first
 * render), e.g. a section opened by a button far above it.
 */
export function RevealOnChange({ token, children, style }: { token: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }): React.ReactElement {
  const screen = useContext(ScreenScrollContext);
  const ref = useRef<View>(null);
  useEffect(() => {
    if (!token || !screen) return;
    // After the new content has laid out, so its final height is measured.
    const timer = setTimeout(() => screen.reveal(ref.current as never), 120);
    return () => clearTimeout(timer);
  }, [token, screen]);
  return (
    <View ref={ref} style={style}>
      {children}
    </View>
  );
}
