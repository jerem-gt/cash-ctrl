export interface ButtonStyle {
  variant?: 'default' | 'primary' | 'danger';
  size?: 'sm' | 'md';
}

const BASE =
  'inline-flex items-center justify-center font-medium rounded-lg transition-all duration-100 disabled:opacity-50 disabled:cursor-not-allowed';
const SIZES = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm' };
const VARIANTS = {
  default: 'bg-surface border border-line text-content hover:bg-surface-muted',
  primary: 'bg-brand-600 text-white border border-transparent hover:bg-brand-700',
  danger: 'bg-surface border border-danger/30 text-danger hover:bg-danger-surface',
};

/** Apparence d'un bouton, aussi pour un lien qui en a l'allure. */
export const buttonClass = ({ variant = 'default', size = 'md' }: ButtonStyle = {}): string =>
  `${BASE} ${SIZES[size]} ${VARIANTS[variant]}`;
