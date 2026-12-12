import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import { fonts, radius, space, touch, type, type Colors } from '../theme/tokens';
import { Icon } from './Icon';

/* ---------- Text ---------- */

type Variant = 'largeTitle' | 'title' | 'heading' | 'figure' | 'body' | 'label' | 'caption';

const variantStyle: Record<Variant, TextStyle> = {
  largeTitle: type.largeTitle,
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34 },
  heading: type.heading,
  figure: type.figure,
  body: type.body,
  label: type.label,
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
};

type TProps = TextProps & {
  variant?: Variant;
  color?: string;
  muted?: boolean;
  weight?: 'regular' | 'medium' | 'semibold';
  tabular?: boolean;
  size?: number;
  lineHeight?: number;
};

export function T({ variant = 'body', color, muted, weight, tabular, size, lineHeight, style, ...rest }: TProps) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        variantStyle[variant],
        { color: color ?? (muted ? colors.muted : colors.text) },
        weight && { fontFamily: fonts[weight] },
        size !== undefined && { fontSize: size },
        lineHeight !== undefined && { lineHeight },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
    />
  );
}

/** Green for bought/rising, red for sold/falling, plain text otherwise. */
export function deltaColor(colors: Colors, value: number): string {
  if (value > 0) return colors.up;
  if (value < 0) return colors.down;
  return colors.text;
}

/* ---------- Containers ---------- */

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Tile({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.tile, { backgroundColor: colors.surface2 }, style]}>{children}</View>;
}

/** Pressable with an opacity press state and a 44pt minimum target. */
export function Touchable({ style, children, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Pressable {...rest} style={({ pressed }) => [{ minHeight: touch.minHeight }, style, pressed && { opacity: 0.6 }]}>
      {children}
    </Pressable>
  );
}

export function Disclosure({ title, status, children, expanded = false }: {
  title: string;
  status?: ReactNode;
  children: ReactNode;
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(expanded);
  const { colors } = useTheme();
  return (
    <View style={{ borderBottomColor: colors.border, borderBottomWidth: 1 }}>
      <Touchable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={styles.disclosure}>
        <T weight="medium" style={{ flex: 1 }}>{title}</T>
        {status}
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon name="forward" size={18} color={colors.muted} />
        </View>
      </Touchable>
      {open ? <View style={{ paddingBottom: space.lg, gap: space.sm }}>{children}</View> : null}
    </View>
  );
}

/* ---------- Badges & chips ---------- */

/** Shown only for figures Selina has verified against a filing (verification.status === 'verified'). */
export function VerifiedBadge() {
  const { colors } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: colors.accentTint, paddingVertical: 1 }]}>
      <T variant="label" weight="semibold" color={colors.accentText}>Verified</T>
    </View>
  );
}

/** Original design badge. Verified only when a figure has verification.status "verified"; otherwise Reported (CoinGecko as-is). */
export function BadgePill({ badge }: { badge: 'verified' | 'reported' }) {
  return badge === 'verified' ? <VerifiedBadge /> : <Tag label="Reported" />;
}

/** Labels a section that shows bundled sample data because its endpoint isn't served yet. */
export function SampleNote({ snapshot }: { snapshot?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.sample, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
      <T variant="caption" muted>
        Sample data{snapshot ? ` · CoinGecko snapshot ${snapshot}` : ''}
      </T>
    </View>
  );
}

/** Neutral outlined tag, e.g. "Reported by DFDV" or "Pool-wide". */
export function Tag({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pill, { borderWidth: 1, borderColor: colors.border }]}>
      <T variant="caption" muted>{label}</T>
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      style={[
        styles.chip,
        selected
          ? { borderColor: colors.accent, backgroundColor: colors.accentTint }
          : { borderColor: colors.border, backgroundColor: 'transparent' },
      ]}
    >
      <T variant="label" weight="semibold" color={selected ? colors.accentText : colors.text}>{label}</T>
    </Pressable>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { backgroundColor: colors.surface2 }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.surface }]}
          >
            <T variant="label" weight={selected ? 'semibold' : 'medium'} color={selected ? colors.text : colors.muted}>
              {option.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- Headers ---------- */

export function ScreenHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 14, paddingHorizontal: space.xl, gap: space.xs }}>
      {eyebrow ? <T variant="label" muted>{eyebrow}</T> : null}
      <View style={styles.headerRow}>
        <T variant="largeTitle" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
    </View>
  );
}

export function BackButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Touchable accessibilityRole="link" accessibilityLabel={label === 'Back' ? 'Back' : `Back to ${label}`} onPress={onPress} style={styles.back}>
      <Icon name="back" size={22} color={colors.link} strokeWidth={2.5} />
      <T color={colors.link} size={16}>{label}</T>
    </Touchable>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.headerRow}>
      <T variant="heading" accessibilityRole="header">{title}</T>
      {action && onAction ? (
        <Touchable accessibilityRole="link" onPress={onAction} style={{ justifyContent: 'center' }}>
          <T color={colors.link}>{action}</T>
        </Touchable>
      ) : null}
    </View>
  );
}

export function Eyebrow({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <T variant="label" weight="semibold" color={color} muted={!color}>
      {children}
    </T>
  );
}

export function Footnote({ children }: { children: ReactNode }) {
  return (
    <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: 10 },
  tile: { borderRadius: radius.tile, padding: space.md, gap: 2 },
  pill: { borderRadius: radius.chip, paddingHorizontal: space.sm },
  sample: { alignSelf: 'flex-start', borderRadius: radius.chip, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: 1, justifyContent: 'center' },
  segmented: { flexDirection: 'row', padding: 2, borderRadius: 10 },
  segment: { flex: 1, minHeight: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: space.sm },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: touch.minHeight },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: space.sm, alignSelf: 'flex-start' },
});
