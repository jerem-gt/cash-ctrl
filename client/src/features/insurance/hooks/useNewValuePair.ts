import { useState } from 'react';

import { offsetAmount } from '@/lib/money';

/** Montant et nouvelle valeur d'un support : le champ saisi fait foi, l'autre en est déduit (vide si la valeur est inconnue). */
export function useNewValuePair(currentValue: number | undefined) {
  const [input, setInput] = useState<{ field: 'amount' | 'newValue'; text: string }>({
    field: 'amount',
    text: '',
  });
  const isAmount = input.field === 'amount';
  const derive = (sign: 1 | -1) =>
    currentValue === undefined ? '' : offsetAmount(input.text, sign * currentValue);
  return {
    amount: isAmount ? input.text : derive(-1),
    newValue: isAmount ? derive(1) : input.text,
    onAmountChange: (text: string) => setInput({ field: 'amount', text }),
    onNewValueChange: (text: string) => setInput({ field: 'newValue', text }),
  };
}
