import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MAX_WIDTH, radius, space, useColors } from './theme';

type Variant = 'title' | 'heading' | 'body' | 'small' | 'label' | 'big';

export function Text({
  variant = 'body',
  tone,
  style,
  ...props
}: TextProps & { variant?: Variant; tone?: 'muted' | 'accent' | 'good' | 'warn' | 'primary' }) {
  const c = useColors();
  const color =
    tone === 'muted' ? c.muted : tone === 'accent' ? c.accent : tone === 'good' ? c.good : tone === 'warn' ? c.warn : tone === 'primary' ? c.primary : c.text;
  return <RNText {...props} style={[styles[variant], { color }, style]} />;
}

/** Pantalla con scroll, márgenes y ancho máximo (en web no se estira de lado a lado). */
export function Screen({
  children,
  scroll = true,
  edges = ['top'],
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const c = useColors();
  const inner = <View style={styles.inner}>{children}</View>;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const c = useColors();
  const bg = variant === 'primary' ? c.primary : variant === 'danger' ? c.accent : 'transparent';
  const fg = variant === 'primary' ? c.onPrimary : variant === 'danger' ? '#fff' : variant === 'link' ? c.primary : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        variant === 'link' && styles.link,
        { backgroundColor: bg, borderColor: variant === 'secondary' ? c.border : bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : <RNText style={[styles.buttonText, { color: fg }]}>{title}</RNText>}
    </Pressable>
  );
}

export function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[
          styles.input,
          { borderColor: error ? c.accent : c.border, color: c.text, backgroundColor: c.bg },
          props.multiline && { minHeight: 88, textAlignVertical: 'top', paddingTop: 10 },
          style,
        ]}
      />
      {error ? (
        <Text variant="small" tone="accent">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Selector de opciones como chips (reemplaza a un <select>). */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={styles.field}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <View style={styles.chips}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              style={[styles.chip, { borderColor: on ? c.text : c.border, backgroundColor: on ? c.text : 'transparent' }]}>
              <RNText style={{ color: on ? c.bg : c.text, fontSize: 15 }}>{o.label}</RNText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  const c = useColors();
  const base = [styles.card, { backgroundColor: c.surface, borderColor: c.border }, style];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={base}>{children}</View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'good' | 'warn' | 'muted' | 'accent' }) {
  const c = useColors();
  const color = tone === 'good' ? c.good : tone === 'warn' ? c.warn : tone === 'accent' ? c.accent : tone === 'muted' ? c.muted : c.text;
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <RNText style={{ color, fontSize: 13 }}>{text}</RNText>
    </View>
  );
}

/** Figura grande con etiqueta, para los números del resumen. */
export function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'accent' | 'good' }) {
  return (
    <View style={styles.stat}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text variant="big" tone={tone} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Meter({ parts }: { parts: { value: number; color: string }[] }) {
  const c = useColors();
  return (
    <View style={[styles.meter, { backgroundColor: c.border }]}>
      {parts.map((p, i) => (
        <View key={i} style={{ width: `${Math.max(0, Math.min(100, p.value))}%`, backgroundColor: p.color }} />
      ))}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={[styles.empty, { borderColor: c.border }]}>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator color={c.primary} />
    </View>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Text tone="accent" variant="small">
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.section, { borderBottomColor: c.text }]}>
      <Text variant="heading">{title}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  heading: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  label: { fontSize: 14 },
  big: { fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  scroll: { flexGrow: 1, paddingBottom: space.xl },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.md, gap: space.md },
  button: {
    minHeight: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { minHeight: 40, paddingHorizontal: space.xs },
  buttonText: { fontSize: 16, fontWeight: '600' },
  field: { gap: space.xs },
  input: { minHeight: 46, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
  card: { borderRadius: radius.md, borderWidth: 1, padding: space.md, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' },
  stat: { flexGrow: 1, flexBasis: 150, gap: 2, paddingVertical: space.sm },
  meter: { height: 8, borderRadius: radius.pill, overflow: 'hidden', flexDirection: 'row' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.md, padding: space.lg },
  section: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderBottomWidth: 1.5,
    paddingBottom: 6,
    marginTop: space.sm,
  },
});
