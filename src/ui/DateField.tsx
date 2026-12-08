import { isValidISODate } from '@/lib/dates';

import { Field } from './components';

/** Fecha como texto AAAA-MM-DD. Más adelante: reemplazar por un date picker. */
export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const invalid = value.length > 0 && !isValidISODate(value);
  return (
    <Field
      label={label}
      value={value}
      onChangeText={onChange}
      placeholder="AAAA-MM-DD"
      autoCapitalize="none"
      keyboardType="numbers-and-punctuation"
      maxLength={10}
      error={invalid ? 'Usá el formato AAAA-MM-DD, por ejemplo 2027-11-13' : null}
    />
  );
}

export const dateOrNull = (v: string) => (v && isValidISODate(v) ? v : null);
