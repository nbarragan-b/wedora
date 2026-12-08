import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MAX_WIDTH, radius, space, useColors, useIsDesktop } from './theme';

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

/**
 * Pantalla con scroll, márgenes y ancho máximo (en web no se estira de lado a lado).
 * Adentro de las pestañas el header del Stack y la barra de pestañas ya cubren los bordes: edges = [].
 * Las pantallas sin header (login, bienvenida, confirmación pública) piden ['top', 'bottom'].
 */
export function Screen({
  children,
  scroll = true,
  edges = [],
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
  const fg = variant === 'primary' ? c.onPrimary : variant === 'danger' ? c.bg : variant === 'link' ? c.primary : c.text;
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

/** Acción principal de una pantalla ("Agregar proveedor"): va en el header, siempre en el mismo lugar. */
export function HeaderButton({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  // En escritorio el encabezado ya tiene el margen del contenido (AppHeader): sin margen propio.
  const desktop = useIsDesktop();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.headerButton,
        desktop && { marginHorizontal: 0 },
        { backgroundColor: c.primary, opacity: pressed ? 0.8 : 1 },
      ]}>
      <RNText style={{ color: c.onPrimary, fontSize: 15, fontWeight: '600' }}>{title}</RNText>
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
        // El lector de pantalla (y los tests) encuentran el campo por su etiqueta.
        accessibilityLabel={label}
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
  disabled,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={styles.field}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              role="radio"
              aria-checked={on}
              aria-disabled={disabled}
              disabled={disabled}
              onPress={() => onChange(o.value)}
              style={[
                styles.chip,
                { borderColor: on ? c.text : c.border, backgroundColor: on ? c.text : 'transparent' },
                disabled && !on && { opacity: 0.4 },
              ]}>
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
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={base}>{children}</View>
  );
}

export function Row({ children, style, ...props }: ViewProps & { children: ReactNode; style?: ViewStyle }) {
  return (
    <View {...props} style={[styles.row, style]}>
      {children}
    </View>
  );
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
    // Se lee junto: "Por pagar, US$ 1.500, pagado US$ 1.500".
    <View style={styles.stat} accessible accessibilityLabel={[label, value, hint?.replace(/\n/g, ', ')].filter(Boolean).join(', ')}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      {/* En web no existe adjustsFontSizeToFit: los montos largos van más chicos para no cortarse. */}
      <Text variant="big" tone={tone} numberOfLines={1} adjustsFontSizeToFit style={value.length > 9 ? { fontSize: 24 } : undefined}>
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

/** Lugar reservado mientras cargan los datos: misma altura que la tarjeta real, así nada salta al llegar. */
export function SkeletonCard({ height = 88 }: { height?: number }) {
  const c = useColors();
  return (
    <View
      accessibilityLabel="Cargando"
      style={[styles.card, { height, justifyContent: 'center', backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={{ height: 14, width: '55%', borderRadius: 7, backgroundColor: c.border }} />
      <View style={{ height: 12, width: '35%', borderRadius: 6, backgroundColor: c.border, marginTop: 10 }} />
    </View>
  );
}

export function SkeletonList({ count = 3, height }: { count?: number; height?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} height={height} />
      ))}
    </>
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

/** Errores para mostrar. El de edición simultánea no: lo muestra ConflictNotice. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error || (error instanceof Error && error.name === 'ConflictError')) return null;
  return (
    <Text tone="accent" variant="small">
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}

/** Se muestra cuando otro guardó el mismo registro mientras se editaba: el formulario ya se recargó. */
export function ConflictNotice({ show }: { show: boolean }) {
  const c = useColors();
  if (!show) return null;
  return (
    <View accessibilityRole="alert" style={[styles.card, { borderColor: c.warn, backgroundColor: c.surface }]}>
      <Text tone="warn" style={{ fontWeight: '600' }}>
        Otra persona cambió esto mientras lo editabas.
      </Text>
      <Text variant="small" tone="muted">
        No se guardó lo tuyo para no pisarlo. Te mostramos lo último guardado: revisalo y volvé a guardar.
      </Text>
    </View>
  );
}

/** Botón con solo un ícono. El nombre (para el lector de pantalla) va en `label`. */
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={26} color={color ?? c.primary} />
    </Pressable>
  );
}

/** Algo plegado que se abre al tocarlo ("Avanzado"). */
export function Disclosure({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={onToggle} style={styles.disclosure}>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={c.muted} aria-hidden />
        <Text style={{ fontWeight: '600' }}>{title}</Text>
      </Pressable>
      {open ? children : null}
    </View>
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
  headerButton: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    justifyContent: 'center',
    marginHorizontal: Platform.OS === 'web' ? space.md : 0,
  },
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
  iconButton: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40, alignSelf: 'flex-start' },
  section: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderBottomWidth: 1.5,
    paddingBottom: 6,
    marginTop: space.sm,
  },
});
