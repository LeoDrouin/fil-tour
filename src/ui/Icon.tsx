import React from 'react';
import Feather from '@expo/vector-icons/Feather';
import { colors, type ColorToken } from '@/design/colors';
import { size as sizes } from '@/design/layout';

export type IconName = React.ComponentProps<typeof Feather>['name'];

interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorToken;
  tint?: string;
}

export function Icon({ name, size = sizes.icon, color = 'textPrimary', tint }: IconProps): React.ReactElement {
  return <Feather name={name} size={size} color={tint ?? colors[color]} aria-hidden />;
}
