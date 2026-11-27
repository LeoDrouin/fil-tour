import React, { useEffect, useState } from 'react';
import { Text, type TextProps } from './Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Number that counts up to its value (skips animation with reduced motion). */
export function Counter({ value, ...rest }: { value: number } & Omit<TextProps, 'children'>): React.ReactElement {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce || value === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const frames = Math.min(18, Math.max(6, value * 3));
    const id = setInterval(() => {
      frame += 1;
      setShown(Math.round((value * frame) / frames));
      if (frame >= frames) clearInterval(id);
    }, 28);
    return () => clearInterval(id);
  }, [value, reduce]);
  return <Text {...rest}>{shown}</Text>;
}
