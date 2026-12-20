import { Trash2 } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, DecimalInput, FormGroup, IconButton, Input } from '@/components/ui';
import { isCountInput } from '@/features/broker-summary/lib/settings';

import type { Offer, OfferField, OfferResult } from '../lib/simulation';
import { OfferResults } from './OfferResults';

interface Props {
  offer: Offer;
  /** Nom affiché à défaut de saisie. */
  fallbackName: string;
  defaultYears: number | null;
  result: OfferResult | null;
  borrowable: number | null;
  isLowestPayment: boolean;
  isLowestCost: boolean;
  onChange: (field: OfferField, value: string) => void;
  /** Absent pour la seule offre restante. */
  onRemove?: () => void;
}

const DECIMAL_FIELDS = [
  ['rate', 'rate'],
  ['insuranceRate', 'insurance_rate'],
  ['bankFees', 'bank_fees'],
  ['guaranteeFees', 'guarantee_fees'],
] as const satisfies readonly (readonly [OfferField, string])[];

export function OfferCard({
  offer,
  fallbackName,
  defaultYears,
  result,
  borrowable,
  isLowestPayment,
  isLowestCost,
  onChange,
  onRemove,
}: Readonly<Props>) {
  const { t } = useTranslation('loanSimulator');
  const id = useId();
  const name = offer.name.trim() === '' ? fallbackName : offer.name.trim();
  return (
    <section aria-label={name} className="min-w-0">
      <Card className="space-y-5">
        <div className="flex items-end gap-2">
          <FormGroup label={t('offer.name')} htmlFor={`${id}-name`}>
            <Input
              id={`${id}-name`}
              value={offer.name}
              placeholder={fallbackName}
              maxLength={40}
              onChange={(e) => onChange('name', e.target.value)}
            />
          </FormGroup>
          {onRemove && (
            <IconButton label={t('offer.remove', { name })} variant="danger" onClick={onRemove}>
              <Trash2 size={14} />
            </IconButton>
          )}
        </div>
        <div className="grid grid-cols-2 items-end gap-3">
          <FormGroup label={t('offer.years')} htmlFor={`${id}-years`} className="col-span-2">
            <Input
              id={`${id}-years`}
              inputMode="numeric"
              value={offer.years}
              placeholder={defaultYears === null ? undefined : String(defaultYears)}
              onChange={(e) => {
                if (isCountInput(e.target.value)) onChange('years', e.target.value);
              }}
            />
          </FormGroup>
          {DECIMAL_FIELDS.map(([field, key]) => (
            <FormGroup key={field} label={t(`offer.${key}`)} htmlFor={`${id}-${key}`}>
              <DecimalInput
                id={`${id}-${key}`}
                value={offer[field]}
                onChange={(e) => onChange(field, e.target.value)}
              />
            </FormGroup>
          ))}
        </div>
        <OfferResults
          result={result}
          borrowable={borrowable}
          isCompared={onRemove !== undefined}
          isLowestPayment={isLowestPayment}
          isLowestCost={isLowestCost}
        />
      </Card>
    </section>
  );
}
