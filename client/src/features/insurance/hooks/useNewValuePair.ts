import { useState } from 'react';

import { offsetAmount } from '@/lib/money';

/** Montant à ajouter et nouvelle valeur d'un support, chacun recalculé depuis l'autre. */
export function useNewValuePair(currentValue: number) {
  const [amount, setAmount] = useState('');
  const [newValue, setNewValue] = useState('');
  return {
    amount,
    newValue,
    onAmountChange: (v: string) => {
      setAmount(v);
      setNewValue(offsetAmount(v, currentValue));
    },
    onNewValueChange: (v: string) => {
      setNewValue(v);
      setAmount(offsetAmount(v, -currentValue));
    },
  };
}
