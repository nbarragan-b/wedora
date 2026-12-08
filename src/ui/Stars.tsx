import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Row, Text } from './components';
import { space, useColors } from './theme';

const LEVELS = [1, 2, 3, 4, 5];
const starsLabel = (n: number) => `${n} ${n === 1 ? 'estrella' : 'estrellas'}`;

/** "Nos gustó": de 1 a 5 estrellas. Tocar la que ya está elegida la saca. */
export function StarsInput({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Row style={{ gap: 2 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {LEVELS.map((n) => (
          <Pressable
            key={n}
            role="radio"
            aria-checked={value === n}
            aria-label={starsLabel(n)}
            hitSlop={4}
            onPress={() => onChange(value === n ? null : n)}
            style={{ padding: 4 }}>
            <Ionicons name={value != null && n <= value ? 'star' : 'star-outline'} size={28} color={c.primary} />
          </Pressable>
        ))}
      </Row>
    </View>
  );
}

/** Las estrellas para mostrar: "★★★★☆". */
export function Stars({ value }: { value: number | null }) {
  const c = useColors();
  if (value == null) {
    return (
      <Text tone="muted" accessibilityLabel="Sin estrellas">
        —
      </Text>
    );
  }
  return (
    <Row style={{ gap: 1 }} accessible accessibilityLabel={`${value} de 5 estrellas`}>
      {LEVELS.map((n) => (
        <Ionicons key={n} name={n <= value ? 'star' : 'star-outline'} size={16} color={c.primary} />
      ))}
    </Row>
  );
}
