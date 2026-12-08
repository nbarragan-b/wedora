import { View } from 'react-native';

import { useScheme } from '@/providers/ThemePreferenceProvider';

import { Button, Row, Text } from './components';
import { radius, space, useColors } from './theme';

export { dateOrNull } from '@/lib/dates';

/** Fecha en web: el <input type="date"> del navegador. Puede quedar vacía: value = "". */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const c = useColors();
  const scheme = useScheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Row>
        <input
          type="date"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            flex: 1,
            minHeight: 46,
            boxSizing: 'border-box',
            border: `1px solid ${c.border}`,
            borderRadius: radius.sm,
            padding: '0 12px',
            fontSize: 16,
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
            color: value ? c.text : c.muted,
            backgroundColor: c.bg,
            colorScheme: scheme,
          }}
        />
        {value ? <Button title="Quitar" variant="link" onPress={() => onChange('')} /> : null}
      </Row>
    </View>
  );
}
