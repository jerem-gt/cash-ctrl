import type { Account } from '@cashctrl/types';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';

import { useLogoMap } from '@/hooks/useLogoMap';
import { accountDisplayBalance, favoriteAccounts, isFavorite } from '@/lib/account';
import { fmt } from '@/lib/format';
import { prefetchAccountDetail } from '@/lib/prefetch';

function AccountLink({ acc }: Readonly<{ acc: Account }>) {
  const qc = useQueryClient();
  const logoMap = useLogoMap();
  const logo = acc.bank ? (logoMap[acc.bank] ?? null) : null;
  const favorite = isFavorite(acc);
  const balance = accountDisplayBalance(acc);
  const idleClass = favorite
    ? 'text-white/70 hover:text-white/90 hover:bg-white/4'
    : 'text-white/40 hover:text-white/70 hover:bg-white/4';
  return (
    <NavLink
      to={`/accounts/${acc.id}`}
      onMouseEnter={() => prefetchAccountDetail(qc, acc.id)}
      className={({ isActive }: { isActive: boolean }) =>
        `flex items-center justify-between pl-6 pr-3 py-1.5 gap-2 text-xs transition-all duration-100 ${
          isActive ? 'bg-white/8 text-white/90' : idleClass
        }`
      }
    >
      <span className="flex items-center gap-1.5 min-w-0">
        {logo ? (
          <img
            src={logo}
            alt=""
            className="w-4 h-4 object-contain rounded shrink-0 opacity-60"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        ) : (
          acc.bank && <span className="w-4 h-4 rounded bg-white/10 shrink-0 inline-block" />
        )}
        <span className="truncate">{acc.name}</span>
        {favorite && <Star className="h-3 w-3 shrink-0 fill-current opacity-60" />}
      </span>
      <span className={`tabular-nums shrink-0 ${balance < 0 ? 'text-red-400/70' : ''}`}>
        {fmt(balance)}
      </span>
    </NavLink>
  );
}

interface Props {
  label: string;
  accounts: Account[];
  balance: number;
  /** Au moins un compte favori dans la sidebar : seuls les non-favoris se replient. */
  favoritesFirst: boolean;
  open: boolean;
  onToggle: () => void;
  activeAccountId?: string;
}

export function SidebarAccountGroup({
  label,
  accounts,
  balance,
  favoritesFirst,
  open,
  onToggle,
  activeAccountId,
}: Readonly<Props>) {
  const { t } = useTranslation('sidebar');

  const others = accounts.filter((a) => !isFavorite(a));
  const active = others.filter((a) => String(a.id) === activeAccountId);
  const hiddenCount = others.length - active.length;
  // Replier un seul compte ne ferait gagner aucune ligne.
  const foldable = favoritesFirst && hiddenCount > 1;

  let visible: Account[];
  if (favoritesFirst) {
    visible = [...favoriteAccounts(accounts), ...(open || !foldable ? others : active)];
  } else {
    visible = open ? accounts : [];
  }

  const moreLabel =
    visible.length === 0
      ? t('more_accounts', { count: hiddenCount })
      : t('more_others', { count: hiddenCount });

  return (
    <div>
      <div className="flex items-center justify-between pl-6 pr-3 pt-2 pb-0.5 select-none">
        <span className="text-sm font-semibold text-white/50">{label}</span>
        <span className="flex items-center gap-1">
          <span
            className={`text-sm font-bold tabular-nums ${balance < 0 ? 'text-red-400/60' : 'text-white/45'}`}
          >
            {fmt(balance)}
          </span>
          {!favoritesFirst && (
            <button
              type="button"
              onClick={onToggle}
              aria-label={open ? t('collapse') : t('expand')}
              className="px-1.5 py-2.5 text-white/25 hover:text-white/60 transition-colors"
            >
              {open ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </span>
      </div>
      {visible.map((acc) => (
        <AccountLink key={acc.id} acc={acc} />
      ))}
      {foldable && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="w-full pl-6 pr-3 py-1.5 text-left text-xs text-white/40 hover:text-white/70 hover:bg-white/4 transition-colors"
        >
          {open ? t('collapse') : moreLabel} <span className="sr-only">({label})</span>
        </button>
      )}
    </div>
  );
}
