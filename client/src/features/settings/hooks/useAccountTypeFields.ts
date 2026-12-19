import type { AccountType, Availability } from '@cashctrl/types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AccountTypePayload } from '@/api/client';
import { showToast } from '@/components/ui';

export interface AccountTypeFieldValues {
  envelopeType: string;
  /** Chaîne vide : à renseigner. */
  availability: Availability | '';
}

const initialValues = (at?: AccountType): AccountTypeFieldValues => ({
  envelopeType: at?.envelope_type ?? '',
  availability: at?.availability ?? '',
});

/** Enveloppe et disponibilité, communes à la création et à la modification d'un type. */
export function useAccountTypeFields(at?: AccountType) {
  const { t } = useTranslation('settings');
  const [values, setValues] = useState(() => initialValues(at));
  const [availabilityError, setAvailabilityError] = useState(false);

  const onChange = (patch: Partial<AccountTypeFieldValues>) => {
    setAvailabilityError(false);
    setValues((v) => ({ ...v, ...patch }));
  };

  /** Champs à envoyer, ou null (erreur affichée) si la disponibilité manque ; sans objet pour un prêt. */
  const validate = (): Omit<AccountTypePayload, 'name'> | null => {
    if (values.envelopeType === 'loan') return { envelope_type: 'loan', availability: null };
    if (values.availability === '') {
      setAvailabilityError(true);
      showToast(t('account_types.err_no_availability'));
      return null;
    }
    return { envelope_type: values.envelopeType || null, availability: values.availability };
  };

  return {
    fieldProps: { values, availabilityError, onChange },
    validate,
    reset: () => setValues(initialValues()),
  };
}
