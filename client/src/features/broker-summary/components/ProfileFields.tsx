import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { FormGroup, Input, Select } from '@/components/ui';
import { isCountInput } from '@/lib/amountInput';
import { today } from '@/lib/dateUtils';

import { type BrokerSettings, CONTRACTS, FAMILY_STATUSES, isYearInput } from '../lib/settings';

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  /** Banques des comptes de l'utilisateur. */
  banks: string[];
}

export function ProfileFields({ settings, update, banks }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const id = useId();
  // Une sauvegarde peut citer une banque dont les comptes ont été clôturés depuis.
  const bankOptions = [...new Set([...banks, settings.mainBank])].filter(Boolean);
  return (
    <div className="space-y-4">
      <FormGroup label={t('settings.name')} htmlFor={`${id}-name`}>
        <Input
          id={`${id}-name`}
          aria-describedby={`${id}-name-hint`}
          value={settings.name}
          onChange={(e) => update({ name: e.target.value })}
        />
        <p id={`${id}-name-hint`} className="text-xs text-content-muted">
          {t('settings.name_hint')}
        </p>
      </FormGroup>
      <div className="flex flex-wrap gap-3">
        <FormGroup label={t('profile.phone')} htmlFor={`${id}-phone`} minWidthClass="min-w-32">
          <Input
            id={`${id}-phone`}
            type="tel"
            value={settings.phone}
            onChange={(e) => update({ phone: e.target.value })}
          />
        </FormGroup>
        <FormGroup label={t('profile.email')} htmlFor={`${id}-email`} minWidthClass="min-w-32">
          <Input
            id={`${id}-email`}
            type="email"
            value={settings.email}
            onChange={(e) => update({ email: e.target.value })}
          />
        </FormGroup>
      </div>
      <div className="flex flex-wrap gap-3">
        <FormGroup label={t('profile.birth_date')} htmlFor={`${id}-birth`} minWidthClass="min-w-36">
          <Input
            id={`${id}-birth`}
            type="date"
            max={today()}
            aria-describedby={`${id}-birth-hint`}
            value={settings.birthDate}
            onChange={(e) => update({ birthDate: e.target.value })}
          />
          <p id={`${id}-birth-hint`} className="text-xs text-content-muted">
            {t('profile.birth_date_hint')}
          </p>
        </FormGroup>
        <FormGroup
          label={t('profile.children')}
          htmlFor={`${id}-children`}
          minWidthClass="min-w-28"
        >
          <Input
            id={`${id}-children`}
            inputMode="numeric"
            value={settings.children}
            onChange={(e) => {
              if (isCountInput(e.target.value)) update({ children: e.target.value });
            }}
          />
        </FormGroup>
      </div>
      <FormGroup label={t('profile.family')} htmlFor={`${id}-family`}>
        <Select
          id={`${id}-family`}
          value={settings.familyStatus}
          onChange={(e) =>
            update({ familyStatus: FAMILY_STATUSES.find((f) => f === e.target.value) ?? '' })
          }
        >
          <option value="">{t('profile.unset')}</option>
          {FAMILY_STATUSES.map((f) => (
            <option key={f} value={f}>
              {t(`profile.family_${f}`)}
            </option>
          ))}
        </Select>
      </FormGroup>
      <div className="flex flex-wrap gap-3">
        <FormGroup label={t('profile.job')} htmlFor={`${id}-job`} minWidthClass="min-w-32">
          <Input
            id={`${id}-job`}
            value={settings.job}
            onChange={(e) => update({ job: e.target.value })}
          />
        </FormGroup>
        <FormGroup
          label={t('profile.employer')}
          htmlFor={`${id}-employer`}
          minWidthClass="min-w-32"
        >
          <Input
            id={`${id}-employer`}
            value={settings.employer}
            onChange={(e) => update({ employer: e.target.value })}
          />
        </FormGroup>
      </div>
      <div className="flex flex-wrap gap-3">
        <FormGroup
          label={t('profile.contract')}
          htmlFor={`${id}-contract`}
          minWidthClass="min-w-32"
        >
          <Select
            id={`${id}-contract`}
            value={settings.contract}
            onChange={(e) =>
              update({ contract: CONTRACTS.find((c) => c === e.target.value) ?? '' })
            }
          >
            <option value="">{t('profile.unset')}</option>
            {CONTRACTS.map((c) => (
              <option key={c} value={c}>
                {t(`profile.contract_${c}`)}
              </option>
            ))}
          </Select>
        </FormGroup>
        <FormGroup label={t('profile.job_since')} htmlFor={`${id}-since`} minWidthClass="min-w-36">
          <Input
            id={`${id}-since`}
            type="date"
            max={today()}
            value={settings.jobSince}
            onChange={(e) => update({ jobSince: e.target.value })}
          />
        </FormGroup>
      </div>
      <div className="flex flex-wrap gap-3">
        <FormGroup
          label={t('profile.career_since')}
          htmlFor={`${id}-career`}
          minWidthClass="min-w-32"
        >
          <Input
            id={`${id}-career`}
            inputMode="numeric"
            maxLength={4}
            placeholder={t('profile.career_placeholder')}
            value={settings.careerSince}
            onChange={(e) => {
              if (isYearInput(e.target.value)) update({ careerSince: e.target.value });
            }}
          />
        </FormGroup>
        <FormGroup label={t('profile.main_bank')} htmlFor={`${id}-bank`} minWidthClass="min-w-32">
          <Select
            id={`${id}-bank`}
            aria-describedby={`${id}-bank-hint`}
            value={settings.mainBank}
            onChange={(e) => update({ mainBank: e.target.value })}
          >
            <option value="">{t('profile.unset')}</option>
            {bankOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <p id={`${id}-bank-hint`} className="text-xs text-content-muted">
            {t('profile.main_bank_hint')}
          </p>
        </FormGroup>
      </div>
      <div className="space-y-1">
        <label className="flex items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-brand-600"
            aria-describedby={`${id}-first-hint`}
            checked={settings.firstTimeBuyer}
            onChange={(e) => update({ firstTimeBuyer: e.target.checked })}
          />
          {t('profile.first_time_buyer')}
        </label>
        <p id={`${id}-first-hint`} className="text-xs text-content-muted">
          {t('profile.first_time_buyer_hint')}
        </p>
      </div>
    </div>
  );
}
