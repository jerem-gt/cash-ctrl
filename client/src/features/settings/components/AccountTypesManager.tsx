import { AccountType } from '@cashctrl/types';
import { type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Input, showToast } from '@/components/ui';
import {
  AccountTypeFields,
  type AccountTypeFieldValues,
  isAvailabilityMissing,
  toPayload,
} from '@/features/settings/components/AccountTypeFields.tsx';
import { AddCard } from '@/features/settings/components/AddCard.tsx';
import { SettingsCard } from '@/features/settings/components/SettingsCard.tsx';
import { SettingsManagerSkeleton } from '@/features/settings/components/SettingsManager.tsx';
import { useDeleteConfirmation } from '@/features/settings/hooks/useDeleteConfirmation';
import {
  useAccountTypes,
  useCreateAccountType,
  useDeleteAccountType,
  useUpdateAccountType,
} from '@/hooks/useAccountTypes.ts';

const ENVELOPE_BADGE_CLASSES: Record<string, string> = {
  investment: 'bg-info-surface text-info border border-info/30',
  loan: 'bg-warning-surface text-warning border border-warning/30',
  life_insurance: 'bg-success-surface text-success border border-success/30',
  per: 'bg-info-surface text-info border border-info/30',
};

const EMPTY_VALUES: AccountTypeFieldValues = { envelopeType: '', availability: '' };

function AccountTypeEditForm({ at, onClose }: Readonly<{ at: AccountType; onClose: () => void }>) {
  const { t } = useTranslation('settings');
  const { t: tc } = useTranslation('common');
  const updateAt = useUpdateAccountType();
  const [name, setName] = useState(at.name);
  const [values, setValues] = useState<AccountTypeFieldValues>({
    envelopeType: at.envelope_type ?? '',
    availability: at.availability ?? '',
  });
  const [availabilityError, setAvailabilityError] = useState(false);
  const [nameError, setNameError] = useState(false);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setNameError(true);
          return;
        }
        setNameError(false);
        if (isAvailabilityMissing(values)) {
          setAvailabilityError(true);
          showToast(t('account_types.err_no_availability'));
          return;
        }
        updateAt.mutate(
          { id: at.id, name: name.trim(), ...toPayload(values) },
          {
            onSuccess: () => {
              onClose();
              showToast(t('account_types.success_edit'));
            },
          },
        );
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-[10px] font-bold text-content-subtle uppercase tracking-widest">
        {t('account_types.edit_title')}
      </p>
      <Input
        type="text"
        value={name}
        onChange={(e) => {
          setNameError(false);
          setName(e.target.value);
        }}
        placeholder={t('account_types.name_placeholder')}
        autoFocus
        error={nameError}
      />
      <AccountTypeFields
        idPrefix={`edit-at-${at.id}`}
        values={values}
        onChange={(patch) => {
          setAvailabilityError(false);
          setValues((v) => ({ ...v, ...patch }));
        }}
        availabilityError={availabilityError}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={updateAt.isPending}>
          {updateAt.isPending ? tc('loading') : tc('save')}
        </Button>
        <Button type="button" variant="default" size="sm" onClick={onClose}>
          {tc('cancel')}
        </Button>
      </div>
    </form>
  );
}

function AvailabilityBadge({ at }: Readonly<{ at: AccountType }>) {
  const { t } = useTranslation('settings');
  if (at.envelope_type === 'loan') return null;
  if (at.availability === null) {
    return (
      <span className="text-[10px] rounded px-1.5 py-0.5 font-medium bg-warning-surface text-warning border border-warning/30">
        {t('account_types.availability_missing')}
      </span>
    );
  }
  return (
    <span className="text-[10px] rounded px-1.5 py-0.5 font-medium bg-surface-muted text-content-muted border border-line">
      {t(`account_types.availability_${at.availability}`)}
    </span>
  );
}

function AccountTypeCard({ at }: Readonly<{ at: AccountType }>) {
  const { t } = useTranslation('settings');
  const [editing, setEditing] = useState(false);
  const deleteAt = useDeleteAccountType();
  const { requestDelete, deleteConfirmModal } = useDeleteConfirmation(showToast);
  const accCount = at.acc_count ?? 0;

  const envelopeLabels: Record<string, string> = {
    savings: t('account_types.savings'),
    investment: t('account_types.investment'),
    loan: t('account_types.loan'),
    life_insurance: t('account_types.life_insurance'),
    per: t('account_types.per'),
  };

  const envelopeBadge = at.envelope_type ? (
    <span
      className={`text-[10px] rounded px-1.5 py-0.5 font-medium ${ENVELOPE_BADGE_CLASSES[at.envelope_type] ?? 'bg-surface-muted text-content-muted border border-line'}`}
    >
      {envelopeLabels[at.envelope_type] ?? at.envelope_type}
    </span>
  ) : (
    <span className="text-[10px] text-content-faint">—</span>
  );

  return (
    <>
      <SettingsCard
        title={at.name}
        icon="🗂️"
        subtitle={
          <span className="flex flex-wrap items-center gap-1">
            {envelopeBadge}
            <AvailabilityBadge at={at} />
          </span>
        }
        badge={
          accCount > 0 ? (
            <span className="text-[10px] font-bold text-content-faint tabular-nums shrink-0">
              {accCount}
            </span>
          ) : undefined
        }
        canDelete={accCount === 0}
        onDelete={() =>
          requestDelete(
            t('account_types.delete_title'),
            t('account_types.delete_body'),
            at.id,
            deleteAt.mutate,
            t('account_types.deleted'),
          )
        }
        isEditing={editing}
        onEditStart={() => setEditing(true)}
        editContent={<AccountTypeEditForm at={at} onClose={() => setEditing(false)} />}
      />
      {deleteConfirmModal}
    </>
  );
}

export function AccountTypesManager() {
  const { t } = useTranslation('settings');
  const { t: tc } = useTranslation('common');
  const { data: accountTypes = [], isLoading: atsLoading } = useAccountTypes();
  const createAccountType = useCreateAccountType();
  const [newAtName, setNewAtName] = useState('');
  const [newValues, setNewValues] = useState(EMPTY_VALUES);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [nameError, setNameError] = useState(false);

  if (atsLoading) return <SettingsManagerSkeleton />;

  const handleAddAccountType = (e: SubmitEvent) => {
    e.preventDefault();
    if (!newAtName.trim()) {
      setNameError(true);
      showToast(t('account_types.err_no_name'));
      return;
    }
    setNameError(false);
    if (isAvailabilityMissing(newValues)) {
      setAvailabilityError(true);
      showToast(t('account_types.err_no_availability'));
      return;
    }
    createAccountType.mutate(
      { name: newAtName.trim(), ...toPayload(newValues) },
      {
        onSuccess: () => {
          setNewAtName('');
          setNewValues(EMPTY_VALUES);
          showToast(t('account_types.success_add'));
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[10px] font-bold text-content-subtle uppercase tracking-widest">
        {t('account_types.title')}
      </p>
      <AddCard title={t('account_types.new_title')}>
        <form onSubmit={handleAddAccountType} className="flex items-center gap-2">
          <Input
            type="text"
            value={newAtName}
            onChange={(e) => {
              setNameError(false);
              setNewAtName(e.target.value);
            }}
            className="flex-1 min-w-0"
            placeholder={t('account_types.name_placeholder')}
            error={nameError}
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={createAccountType.isPending}
            className="shrink-0"
          >
            {createAccountType.isPending ? tc('loading') : tc('add')}
          </Button>
        </form>
        <div className="mt-2">
          <AccountTypeFields
            idPrefix="new-at"
            values={newValues}
            onChange={(patch) => {
              setAvailabilityError(false);
              setNewValues((v) => ({ ...v, ...patch }));
            }}
            availabilityError={availabilityError}
          />
        </div>
      </AddCard>
      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3 items-start">
        {accountTypes.map((at) => (
          <AccountTypeCard key={at.id} at={at} />
        ))}
      </div>
    </div>
  );
}
