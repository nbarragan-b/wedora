import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { formatLongDate, parseDate, toISO } from '@/lib/dates';
import { useScheme } from '@/providers/ThemePreferenceProvider';

import { Button, Row, Text } from './components';
import { radius, space, useColors } from './theme';

export { dateOrNull } from '@/lib/dates';

/**
 * Fecha con el selector nativo (en web: DateField.web.tsx). Puede quedar vacía: value = "".
 * En Android abre el diálogo del sistema; en iOS despliega el calendario debajo del campo.
 */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const c = useColors();
  const scheme = useScheme();
  const [open, setOpen] = useState(false);
  const date = parseDate(value) ?? new Date();

  const show = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: date, mode: 'date', onValueChange: (_e, d) => onChange(toISO(d)) });
    } else {
      setOpen((o) => !o);
    }
  };

  return (
    <View style={styles.field}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Row>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? formatLongDate(value) : 'sin fecha'}`}
          accessibilityHint="Elegir fecha"
          onPress={show}
          style={[styles.input, { borderColor: open ? c.text : c.border, backgroundColor: c.bg }]}>
          <Text tone={value ? undefined : 'muted'}>{value ? formatLongDate(value) : 'Sin fecha'}</Text>
        </Pressable>
        {value ? (
          <Button
            title="Quitar"
            variant="link"
            onPress={() => {
              onChange('');
              setOpen(false);
            }}
          />
        ) : null}
      </Row>
      {open && Platform.OS === 'ios' ? (
        <View>
          <DateTimePicker
            value={date}
            mode="date"
            display="inline"
            themeVariant={scheme}
            accentColor={c.primary}
            onValueChange={(_e, d) => onChange(toISO(d))}
          />
          <Button title="Listo" variant="link" onPress={() => setOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
});
