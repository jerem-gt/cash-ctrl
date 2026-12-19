import { Minus, Plus } from 'lucide-react';
import type {
  ButtonHTMLAttributes,
  ChangeEvent,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
} from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { addDays } from '@/lib/dateUtils';
import { fmtWeekday } from '@/lib/format';

// ─── Badge ────────────────────────────────────────────────────────────────────
interface BadgeProps {
  variant: 'blue' | 'indigo' | 'green' | 'amber' | 'stone' | 'brand';
  children: ReactNode;
}
export function Badge({ variant, children }: Readonly<BadgeProps>) {
  const variants = {
    blue: 'bg-info-surface text-info border-info/30',
    indigo: 'bg-info-surface text-info border-info/30',
    green: 'bg-success-surface text-success border-success/30',
    amber: 'bg-warning-surface text-warning border-warning/30',
    stone: 'bg-surface-emphasis text-content-muted border-line',
    brand: 'bg-brand-50 text-brand-700 border-brand-200',
  };
  return (
    <span
      className={`text-[10px] border rounded px-1.5 py-0.5 font-medium shrink-0 ${variants[variant]}`}
    >
      {children}
    </span>
  );
}

// ─── Button ───────────────────────────────────────────────────────────────────
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger';
  size?: 'sm' | 'md';
  ref?: Ref<HTMLButtonElement>;
}
export function Button({
  variant = 'default',
  size = 'md',
  className = '',
  ...props
}: Readonly<ButtonProps>) {
  const base =
    'inline-flex items-center justify-center font-medium rounded-lg transition-all duration-100 disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm' };
  const variants = {
    default: 'bg-surface border border-line text-content hover:bg-surface-muted',
    primary: 'bg-brand-600 text-white border border-transparent hover:bg-brand-700',
    danger: 'bg-surface border border-danger/30 text-danger hover:bg-danger-surface',
  };
  return (
    <button
      type="button"
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

// ─── IconButton ───────────────────────────────────────────────────────────────
interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'default' | 'danger';
  ref?: Ref<HTMLButtonElement>;
}
export function IconButton({
  label,
  size = 'md',
  variant = 'ghost',
  className = '',
  ...props
}: Readonly<IconButtonProps>) {
  const sizes = { sm: 'h-7 w-7', md: 'h-8 w-8' };
  const variants = {
    ghost: 'text-content-subtle hover:text-content-secondary hover:bg-surface-emphasis',
    default: 'bg-surface border border-line text-content-secondary hover:bg-surface-muted',
    danger: 'text-danger hover:text-danger hover:bg-danger-surface',
  };
  return (
    <button
      aria-label={label}
      title={label}
      type="button"
      className={`inline-flex items-center justify-center rounded-lg transition-all duration-100 disabled:opacity-50 disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

// ─── Input ────────────────────────────────────────────────────────────────────
export function Input({
  className = '',
  error = false,
  ...props
}: Readonly<
  InputHTMLAttributes<HTMLInputElement> & { error?: boolean; ref?: Ref<HTMLInputElement> }
>) {
  const borderClass = error
    ? 'border-danger focus:border-danger focus:ring-danger/20'
    : 'border-line focus:border-brand-500 focus:ring-brand-500/20';
  return (
    <input
      className={`w-full px-3 py-2 text-sm bg-surface-muted border rounded-lg outline-none focus:ring-1 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${borderClass} ${className}`}
      {...props}
    />
  );
}

// ─── DecimalInput ─────────────────────────────────────────────────────────────
function isDecimalInProgress(value: string, allowNegative: boolean): boolean {
  if (value === '') return true;
  if (!allowNegative && value.includes('-')) return false;
  // États intermédiaires valides : ".", "-", "-."
  if (value === '.' || value === '-' || value === '-.') return true;
  const n = Number(value);
  return !Number.isNaN(n) && !value.includes(' ') && !value.toLowerCase().includes('e');
}

interface DecimalInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  allowNegative?: boolean;
  error?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function DecimalInput({
  allowNegative = false,
  onChange,
  ...props
}: Readonly<DecimalInputProps>) {
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    // Virgule décimale française : sans conversion elle serait avalée (3200,50 → 320050).
    if (e.target.value.includes(',')) e.target.value = e.target.value.replace(',', '.');
    if (isDecimalInProgress(e.target.value, allowNegative)) onChange?.(e);
  };
  return <Input type="text" inputMode="decimal" onChange={handleChange} {...props} />;
}

// ─── DateInput ────────────────────────────────────────────────────────────────
interface DateInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
}
export function DateInput({
  value,
  onChange,
  id,
  error = false,
  disabled,
  required,
}: Readonly<DateInputProps>) {
  const { t } = useTranslation('common');
  const weekdayId = useId();
  const weekday = fmtWeekday(value);
  const borderClass = error
    ? 'border-danger focus-within:border-danger focus-within:ring-danger/20'
    : 'border-line focus-within:border-brand-500 focus-within:ring-brand-500/20';
  const stepButtonClass =
    'flex w-8 sm:w-10 shrink-0 items-center justify-center border-line text-content-secondary transition-colors enabled:hover:bg-surface-emphasis focus-visible:outline-none focus-visible:bg-surface-emphasis disabled:cursor-not-allowed';
  return (
    <div
      className={`flex items-stretch overflow-hidden rounded-lg border bg-surface-muted transition-all focus-within:ring-1 has-disabled:opacity-60 ${borderClass}`}
    >
      <button
        type="button"
        aria-label={t('date_prev_day')}
        title={t('date_prev_day')}
        disabled={disabled}
        onClick={() => onChange(addDays(value, -1))}
        className={`${stepButtonClass} border-r`}
      >
        <Minus size={16} />
      </button>
      <input
        id={id}
        type="date"
        value={value}
        disabled={disabled}
        required={required}
        aria-describedby={weekday === null ? undefined : weekdayId}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 min-w-0 px-2 sm:px-3 py-2 text-sm bg-transparent outline-none disabled:cursor-not-allowed"
      />
      {weekday !== null && (
        <>
          <span
            aria-hidden="true"
            className="flex shrink-0 items-center pr-2 sm:pr-3 text-sm text-content-secondary"
          >
            {weekday.short}
          </span>
          <span id={weekdayId} className="sr-only">
            {weekday.long}
          </span>
        </>
      )}
      <button
        type="button"
        aria-label={t('date_next_day')}
        title={t('date_next_day')}
        disabled={disabled}
        onClick={() => onChange(addDays(value, 1))}
        className={`${stepButtonClass} border-l`}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

// ─── Select ───────────────────────────────────────────────────────────────────
export function Select({
  className = '',
  error = false,
  ...props
}: Readonly<SelectHTMLAttributes<HTMLSelectElement> & { error?: boolean }>) {
  const borderClass = error
    ? 'border-danger focus:border-danger focus:ring-danger/20'
    : 'border-line focus:border-brand-500 focus:ring-brand-500/20';
  return (
    <select
      className={`w-full h-9 px-3 py-2 text-sm text-content-secondary bg-surface border rounded-lg outline-none focus:ring-1 transition-all ${borderClass} ${className}`}
      {...props}
    />
  );
}
