/**
 * A money field that allows a minus (S-02 "Etsy balance then" may be negative); 1D's `MoneyField` has no
 * negatives. Same look as `TextField`.
 */
import { useState } from 'react';
import { Platform } from 'react-native';

import { t } from '@/i18n';
import { TextField, cleanDecimalTyping, editHundredths, formatMoneyField, parseMoney, type TextFieldProps } from '@/ui';

/**
 * Money that may be negative ("−" typed first). Same rules as `MoneyField` otherwise: saved while
 * typing (A008 B-51), "1,650.00" on blur.
 */
export function SignedMoneyField({
  cents,
  onChangeCents,
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChangeText' | 'keyboardType' | 'prefix' | 'suffix'> & { cents: number | null; onChangeCents: (c: number | null) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const neg = (cents ?? 0) < 0;
  const display = cents === null ? '' : `${neg ? '−' : ''}${formatMoneyField(Math.abs(cents))}`;
  return (
    <TextField
      {...rest}
      prefix="$"
      keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
      inputMode="decimal"
      value={editing ?? display}
      error={rest.error ?? bad}
      onFocus={() => setEditing(cents === null ? '' : `${neg ? '-' : ''}${editHundredths(Math.abs(cents))}`)}
      onBlur={() => setEditing(null)}
      onChangeText={(s) => {
        const minus = /^\s*[-−]/.test(s);
        const clean = cleanDecimalTyping(s.replace(/[-−]/g, ''));
        setEditing(`${minus ? '-' : ''}${clean}`);
        const p = parseMoney(clean);
        setBad(p.error ? t('ui:field.moneyTooLarge') : null);
        if (!p.error) onChangeCents(p.value === null ? null : minus ? -p.value : p.value);
      }}
    />
  );
}
