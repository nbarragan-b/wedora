import { Pressable, View } from 'react-native';

import type { Guest } from '@/lib/database.types';

import { Row, Text } from './components';
import { radius, useColors } from './theme';

const ATTENDANCE = [
  { value: true, label: 'Viene', tone: 'good' },
  { value: false, label: 'No viene', tone: 'accent' },
  { value: null, label: 'Sin respuesta', tone: 'muted' },
] as const;

/** Una persona con los botones Viene / No viene / Sin respuesta y de dónde salió la respuesta. */
export function GuestRow({ g, source, onSet }: { g: Guest; source: string | null; onSet: (attending: boolean | null) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6, paddingVertical: 6 }}>
      <View>
        <Text>
          {g.name}
          {g.is_child ? ' (niño/a)' : ''}
        </Text>
        {source ? (
          <Text variant="small" tone="muted">
            {source}
          </Text>
        ) : null}
      </View>
      <Row style={{ flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup">
        {ATTENDANCE.map((o) => {
          const on = g.attending === o.value;
          const color = c[o.tone];
          return (
            <Pressable
              key={o.label}
              role="radio"
              aria-checked={on}
              accessibilityLabel={`${g.name}: ${o.label}`}
              onPress={() => !on && onSet(o.value)}
              style={{
                minHeight: 36,
                paddingHorizontal: 12,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: on ? color : c.border,
                backgroundColor: on ? color : 'transparent',
                justifyContent: 'center',
              }}>
              <Text style={{ color: on ? c.bg : c.text, fontSize: 14, fontWeight: on ? '600' : '400' }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </Row>
    </View>
  );
}
