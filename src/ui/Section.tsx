import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface SectionProps {
  title?: string;
  action?: { label: string; onPress: () => void };
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}

/** A titled group of content with an optional trailing action. */
export function Section({ title, action, children, style, gap = space.md }: SectionProps): React.ReactElement {
  return (
    <View style={[{ gap }, style]}>
      {title || action ? (
        <View style={styles.header}>
          {title ? (
            <Text variant="metadata" color="textTertiary" accessibilityRole="header" style={styles.headerTitle}>
              {title}
            </Text>
          ) : (
            <View />
          )}
          {action ? (
            <Pressable onPress={action.onPress} accessibilityLabel={action.label} style={styles.action} hitSlop={8}>
              <Text variant="label" color="primary">
                {action.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

interface RowProps {
  icon?: IconName;
  iconTint?: string;
  /** Colored tile behind the icon; defaults to a neutral surface. */
  iconBg?: string;
  label: string;
  value?: string;
  description?: string;
  onPress?: () => void;
  destructive?: boolean;
  trailing?: React.ReactNode;
  testID?: string;
}

/** Settings-style row. Whole row is the touch target. */
export function Row({ icon, iconTint, iconBg, label, value, description, onPress, destructive, trailing, testID }: RowProps): React.ReactElement {
  const tint = destructive ? colors.negative : iconTint ?? colors.textSecondary;
  const content = (
    <>
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: destructive ? colors.negativeSoft : iconBg ?? colors.surfaceHigh }]}>
          <Icon name={icon} size={17} tint={tint} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text variant="bodyStrong" tint={destructive ? colors.negative : undefined}>
          {label}
        </Text>
        {description ? (
          <Text variant="small" color="textSecondary">
            {description}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="small" color="textTertiary" numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {onPress && !trailing ? <Icon name="chevron-right" size={18} color="textTertiary" /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable testID={testID} depth="subtle" onPress={onPress} accessibilityLabel={label} accessibilityValue={value ? { text: value } : undefined} accessibilityHint={description} style={styles.row}>
      {content}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }): React.ReactElement {
  return <View style={[styles.divider, { marginLeft: inset }]} />;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 24 },
  // The title wraps instead of pushing the action off screen (large system text).
  headerTitle: { flexShrink: 1 },
  action: { minHeight: 32, justifyContent: 'center', flexShrink: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
