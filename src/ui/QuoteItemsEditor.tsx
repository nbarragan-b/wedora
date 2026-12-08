import { Switch, TextInput, View } from 'react-native';

import { itemSuggestions } from '@/lib/quotes';

import { Button, IconButton, Row, Text } from './components';
import { radius, space, useColors } from './theme';

export type EditableItem = { key: string; label: string; included: boolean };

let itemCount = 0;
export const newItem = (label = '', included = true): EditableItem => ({ key: `item-${++itemCount}`, label, included });

/**
 * "Qué incluye": cada ítem con un interruptor incluye / no incluye. Debajo, sugerencias para el rubro
 * ("Drone", "Álbum impreso") que se agregan con un toque.
 */
export function QuoteItemsEditor({
  items,
  onChange,
  categoryName,
}: {
  items: EditableItem[];
  onChange: (items: EditableItem[]) => void;
  categoryName?: string | null;
}) {
  const c = useColors();
  const suggestions = itemSuggestions(categoryName, items.map((i) => i.label));
  const update = (key: string, patch: Partial<EditableItem>) => onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  return (
    <View style={{ gap: space.sm }}>
      {items.length ? null : (
        <Text variant="small" tone="muted">
          Anotá qué incluye y qué no (horas, cantidad de fotos, álbum…): así después los pueden comparar.
        </Text>
      )}
      {items.map((it, i) => (
        <Row key={it.key} style={{ gap: space.xs }}>
          <TextInput
            value={it.label}
            onChangeText={(label) => update(it.key, { label })}
            placeholder="4 horas de cobertura"
            placeholderTextColor={c.muted}
            accessibilityLabel={`Ítem ${i + 1}`}
            style={{
              flex: 1,
              minHeight: 44,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: radius.sm,
              paddingHorizontal: 10,
              fontSize: 16,
              color: c.text,
              backgroundColor: c.bg,
            }}
          />
          <Switch
            value={it.included}
            onValueChange={(included) => update(it.key, { included })}
            accessibilityLabel={`Incluye ${it.label || `el ítem ${i + 1}`}`}
            trackColor={{ true: c.good, false: c.border }}
          />
          <Text variant="small" tone={it.included ? 'good' : 'accent'} style={{ width: 70 }}>
            {it.included ? 'Incluye' : 'No incluye'}
          </Text>
          <IconButton
            icon="close"
            label={`Quitar ${it.label || `el ítem ${i + 1}`}`}
            color={c.muted}
            onPress={() => onChange(items.filter((x) => x.key !== it.key))}
          />
        </Row>
      ))}
      <Button title="Agregar ítem" variant="secondary" onPress={() => onChange([...items, newItem()])} />
      {suggestions.length ? (
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {suggestions.map((label) => (
            <Button
              key={label}
              title={`+ ${label}`}
              variant="secondary"
              style={{ minHeight: 34, paddingHorizontal: 12 }}
              onPress={() => onChange([...items, newItem(label)])}
            />
          ))}
        </Row>
      ) : null}
    </View>
  );
}
