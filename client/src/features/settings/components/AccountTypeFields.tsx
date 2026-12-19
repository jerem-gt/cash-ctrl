import type { AccountType, Availability } from '@cashctrl/types';
import { useTranslation } from 'react-i18next';

import { Select } from '@/components/ui';

export interface AccountTypeFieldValues {
  envelopeType: string;
  /** Chaîne vide : à renseigner. */
  availability: Availability | '';
}

/** Un compte-prêt n'a pas de disponibilité ; ailleurs elle est obligatoire. */
export const isAvailabilityMissing = (v: AccountTypeFieldValues): boolean =>
  v.envelopeType !== 'loan' && v.availability === '';

export const toPayload = (
  v: AccountTypeFieldValues,
): Pick<AccountType, 'envelope_type' | 'availability'> => ({
  envelope_type: v.envelopeType || null,
  availability: v.envelopeType === 'loan' ? null : v.availability || null,
});

const LABEL = 'text-[11px] text-content-muted block mb-1';

export function AccountTypeFields({
  idPrefix,
  values,
  onChange,
  availabilityError,
}: Readonly<{
  idPrefix: string;
  values: AccountTypeFieldValues;
  onChange: (patch: Partial<AccountTypeFieldValues>) => void;
  availabilityError: boolean;
}>) {
  const { t } = useTranslation('settings');
  return (
    <div className="flex flex-col gap-3">
      <div className="max-w-56">
        <label htmlFor={`${idPrefix}-envelope`} className={LABEL}>
          {t('account_types.envelope_label')}
        </label>
        <Select
          id={`${idPrefix}-envelope`}
          value={values.envelopeType}
          onChange={(e) => onChange({ envelopeType: e.target.value })}
        >
          <option value="">{t('account_types.none_envelope')}</option>
          <option value="savings">{t('account_types.savings')}</option>
          <option value="investment">{t('account_types.investment')}</option>
          <option value="loan">{t('account_types.loan')}</option>
          <option value="life_insurance">{t('account_types.life_insurance')}</option>
          <option value="per">{t('account_types.per')}</option>
        </Select>
      </div>
      {values.envelopeType !== 'loan' && (
        <div>
          <label htmlFor={`${idPrefix}-availability`} className={LABEL}>
            {t('account_types.availability_label')}
          </label>
          <div className="max-w-56">
            <Select
              id={`${idPrefix}-availability`}
              value={values.availability}
              onChange={(e) => onChange({ availability: e.target.value as Availability })}
              error={availabilityError}
              aria-invalid={availabilityError}
              aria-describedby={`${idPrefix}-availability-hint`}
            >
              <option value="" disabled>
                {t('account_types.availability_choose')}
              </option>
              <option value="available">{t('account_types.availability_available')}</option>
              <option value="home_purchase">{t('account_types.availability_home_purchase')}</option>
              <option value="locked">{t('account_types.availability_locked')}</option>
            </Select>
          </div>
          <p
            id={`${idPrefix}-availability-hint`}
            className="text-[11px] text-content-muted mt-1 max-w-prose"
          >
            {t('account_types.availability_hint')}
          </p>
        </div>
      )}
    </div>
  );
}
