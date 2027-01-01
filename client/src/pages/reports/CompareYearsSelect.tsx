import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Popover } from '@/components/ui';

const MAX_COMPARE_YEARS = 4;

interface CompareYearsSelectProps {
  options: number[];
  value: number[];
  onChange: (years: number[]) => void;
}

export function CompareYearsSelect({
  options,
  value,
  onChange,
}: Readonly<CompareYearsSelectProps>) {
  const { t } = useTranslation('reports');
  const [open, setOpen] = useState(false);
  const label = value.length === 0 ? t('compare_none') : value.join(', ');
  const isFull = value.length >= MAX_COMPARE_YEARS;

  const toggle = (year: number) => {
    onChange(value.includes(year) ? value.filter((y) => y !== year) : [...value, year]);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${t('compare_with')} : ${label}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="h-8 px-2 inline-flex items-center gap-1.5 text-sm text-content-secondary bg-surface border border-line rounded-lg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 transition-all"
      >
        {label}
        <ChevronDown size={14} className="text-content-muted" />
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        className="absolute left-0 top-full mt-1 w-44 max-h-64 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg"
      >
        <fieldset>
          <legend className="sr-only">{t('compare_with')}</legend>
          <p className="px-2 py-1 text-[10px] text-content-muted">
            {t('compare_max', { max: MAX_COMPARE_YEARS })}
          </p>
          {options.map((year) => {
            const checked = value.includes(year);
            return (
              <label
                key={year}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-content-secondary hover:bg-surface-muted"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={isFull && !checked}
                  onChange={() => toggle(year)}
                  className="accent-brand-600"
                />
                {year}
              </label>
            );
          })}
        </fieldset>
      </Popover>
    </div>
  );
}
