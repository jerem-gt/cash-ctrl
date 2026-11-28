import { Bank } from '@cashctrl/types';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, ExternalLink, GripVertical, RefreshCw } from 'lucide-react';
import { type ChangeEvent, type ReactNode, type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Input, showToast } from '@/components/ui';
import { AddCard } from '@/features/settings/components/AddCard.tsx';
import { SettingsCard } from '@/features/settings/components/SettingsCard.tsx';
import { SettingsManagerSkeleton } from '@/features/settings/components/SettingsManager.tsx';
import { useDeleteConfirmation } from '@/features/settings/hooks/useDeleteConfirmation';
import {
  useApplyRemoteBankLogo,
  useBanks,
  useCreateBank,
  useDeleteBank,
  useRemoteBankLogo,
  useReorderBanks,
  useUpdateBank,
  useUploadBankLogo,
} from '@/hooks/useBanks.ts';
import { fireAndForget } from '@/lib/async';

function BankEditForm({ bank, onClose }: Readonly<{ bank: Bank; onClose: () => void }>) {
  const { t } = useTranslation('settings');
  const { t: tc } = useTranslation('common');
  const updateBank = useUpdateBank();
  const uploadLogo = useUploadBankLogo();
  const fetchRemote = useRemoteBankLogo();
  const applyRemote = useApplyRemoteBankLogo();
  const [remoteLogo, setRemoteLogo] = useState<string | null>(null);
  const [name, setName] = useState(bank.name);
  const [loginUrl, setLoginUrl] = useState(bank.login_url ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return f ? URL.createObjectURL(f) : null;
    });
    setFile(f);
  };

  const logoSrc = preview ?? bank.logo ?? null;
  const urlChanged = loginUrl.trim() !== (bank.login_url ?? '');

  const handleFetchRemote = () =>
    fetchRemote.mutate(bank.id, {
      onSuccess: ({ logo, same }) => {
        if (same) {
          showToast(t('banks.logo_up_to_date'));
        } else {
          setRemoteLogo(logo);
        }
      },
      onError: (err) => showToast(err.message),
    });

  const handleApplyRemote = () =>
    applyRemote.mutate(bank.id, {
      onSuccess: () => {
        setRemoteLogo(null);
        showToast(t('banks.logo_replaced'));
      },
      onError: (err) => showToast(err.message),
    });

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError(true);
      return;
    }
    setNameError(false);
    try {
      if (file) await uploadLogo.mutateAsync({ id: bank.id, file });
      await updateBank.mutateAsync({
        id: bank.id,
        name: name.trim(),
        login_url: loginUrl.trim() || null,
      });
      onClose();
      setFile(null);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      showToast(t('banks.success_edit'));
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
      <p className="text-[10px] font-bold text-content-subtle uppercase tracking-widest">
        {t('banks.edit_title')}
      </p>
      <Input
        type="text"
        value={name}
        onChange={(e) => {
          setNameError(false);
          setName(e.target.value);
        }}
        placeholder={t('banks.name_placeholder')}
        autoFocus
        error={nameError}
      />
      <Input
        type="url"
        value={loginUrl}
        onChange={(e) => setLoginUrl(e.target.value)}
        placeholder={t('banks.login_url_placeholder')}
      />
      <div className="flex flex-wrap items-center gap-2">
        {logoSrc && (
          <img
            src={logoSrc}
            alt=""
            className="w-6 h-6 object-contain rounded shrink-0"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        )}
        <label className="cursor-pointer">
          <span className="text-xs text-content-subtle">
            {file ? file.name : t('banks.logo_choose')}
          </span>
          <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
        </label>
        {bank.login_url && (
          <button
            type="button"
            onClick={handleFetchRemote}
            disabled={fetchRemote.isPending || urlChanged}
            title={urlChanged ? t('banks.logo_fetch_save_first') : undefined}
            className="flex items-center gap-1 text-xs text-brand-500 hover:underline disabled:opacity-50"
          >
            <RefreshCw size={12} />
            {t('banks.logo_fetch')}
          </button>
        )}
      </div>
      {remoteLogo && (
        <div className="flex flex-wrap items-center gap-2">
          {bank.logo ? (
            <img
              src={bank.logo}
              alt={t('banks.logo_current')}
              className="w-6 h-6 object-contain rounded shrink-0"
            />
          ) : (
            <span aria-label={t('banks.logo_current')}>🏦</span>
          )}
          <ArrowRight size={14} className="text-content-subtle shrink-0" />
          <img
            src={remoteLogo}
            alt={t('banks.logo_new')}
            className="w-6 h-6 object-contain rounded shrink-0"
          />
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleApplyRemote}
            disabled={applyRemote.isPending}
          >
            {t('banks.logo_replace')}
          </Button>
          <Button type="button" variant="default" size="sm" onClick={() => setRemoteLogo(null)}>
            {t('banks.logo_keep')}
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={updateBank.isPending || uploadLogo.isPending}
        >
          {updateBank.isPending || uploadLogo.isPending ? tc('loading') : tc('save')}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={() => {
            setFile(null);
            setPreview((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return null;
            });
            onClose();
          }}
        >
          {tc('cancel')}
        </Button>
      </div>
    </form>
  );
}

function getBankHostname(loginUrl: string): string | null {
  try {
    return new URL(loginUrl).hostname;
  } catch {
    return null;
  }
}

function BankCard({ bank, index }: Readonly<{ bank: Bank; index: number }>) {
  const { t } = useTranslation('settings');
  const [editing, setEditing] = useState(false);
  const deleteBank = useDeleteBank();
  const { requestDelete, deleteConfirmModal } = useDeleteConfirmation(showToast);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: bank.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const accCount = bank.acc_count ?? 0;

  let loginSubtitle: ReactNode;
  if (bank.login_url) {
    const hostname = getBankHostname(bank.login_url);
    if (hostname === null) {
      loginSubtitle = (
        <p className="flex items-center gap-1 text-[10px] text-red-500">
          <AlertTriangle size={10} />
          {t('banks.invalid_url')}
        </p>
      );
    } else {
      loginSubtitle = (
        <a
          href={bank.login_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-[10px] text-brand-500 hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink size={10} />
          {hostname}
        </a>
      );
    }
  } else {
    loginSubtitle = <p className="text-[10px] text-content-subtle">{t('banks.no_login_url')}</p>;
  }

  return (
    <>
      <SettingsCard
        title={bank.name}
        dragRef={setNodeRef}
        dragStyle={style}
        leading={
          <div className="flex flex-col items-center gap-0.5 shrink-0">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="p-1 text-content-faint hover:text-content-muted cursor-grab active:cursor-grabbing touch-none"
              tabIndex={-1}
            >
              <GripVertical size={14} />
            </button>
            <span className="text-[9px] font-bold text-content-faint tabular-nums leading-none">
              {index + 1}
            </span>
          </div>
        }
        icon={
          bank.logo ? (
            <img
              src={bank.logo}
              alt=""
              className="w-7 h-7 object-contain"
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
          ) : (
            '🏦'
          )
        }
        subtitle={loginSubtitle}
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
            t('banks.delete_title'),
            t('banks.delete_body'),
            bank.id,
            deleteBank.mutate,
            t('banks.deleted'),
          )
        }
        isEditing={editing}
        onEditStart={() => setEditing(true)}
        editContent={<BankEditForm bank={bank} onClose={() => setEditing(false)} />}
      />
      {deleteConfirmModal}
    </>
  );
}

export function BanksManager() {
  const { t } = useTranslation('settings');
  const { t: tc } = useTranslation('common');
  const { data: banks = [], isLoading: banksLoading } = useBanks();
  const createBank = useCreateBank();
  const reorderBanks = useReorderBanks();
  const qc = useQueryClient();
  const [newBank, setNewBank] = useState({ name: '', login_url: '' });
  const [nameError, setNameError] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (banksLoading) return <SettingsManagerSkeleton />;

  const handleAddBank = (e: SubmitEvent) => {
    e.preventDefault();
    if (!newBank.name.trim()) {
      setNameError(true);
      showToast(t('banks.err_no_name'));
      return;
    }
    setNameError(false);
    createBank.mutate(
      { name: newBank.name.trim(), login_url: newBank.login_url.trim() || null },
      {
        onSuccess: () => {
          setNewBank({ name: '', login_url: '' });
          showToast(t('banks.success_add'));
        },
      },
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = banks.findIndex((b) => b.id === active.id);
    const newIndex = banks.findIndex((b) => b.id === over.id);
    const reordered = arrayMove(banks, oldIndex, newIndex);
    qc.setQueryData(['banks'], reordered);

    reorderBanks.mutate(
      reordered.map((b, i) => ({ id: b.id, sort_order: i })),
      { onError: () => fireAndForget(qc.invalidateQueries({ queryKey: ['banks'] })) },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[10px] font-bold text-content-subtle uppercase tracking-widest">
        {t('banks.title')}
      </p>
      <AddCard title={t('banks.new_title')}>
        <form onSubmit={handleAddBank} className="flex flex-col gap-2">
          <Input
            type="text"
            value={newBank.name}
            onChange={(e) => {
              setNameError(false);
              setNewBank((f) => ({ ...f, name: e.target.value }));
            }}
            placeholder={t('banks.name_placeholder')}
            error={nameError}
          />
          <Input
            type="url"
            value={newBank.login_url}
            onChange={(e) => setNewBank((f) => ({ ...f, login_url: e.target.value }))}
            placeholder={t('banks.login_url_placeholder')}
          />
          <div className="flex justify-end mt-1">
            <Button type="submit" variant="primary" size="sm" disabled={createBank.isPending}>
              {createBank.isPending ? tc('loading') : tc('add')}
            </Button>
          </div>
        </form>
      </AddCard>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={banks.map((b) => b.id)} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {banks.map((bank, i) => (
              <BankCard key={bank.id} bank={bank} index={i} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
