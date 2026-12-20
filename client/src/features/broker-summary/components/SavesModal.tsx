import { Info, Trash2 } from 'lucide-react';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Button,
  ConfirmModal,
  FormGroup,
  IconButton,
  Input,
  ModalFrame,
  showToast,
} from '@/components/ui';
import { fmtDate } from '@/lib/format';

import {
  type BrokerSave,
  deleteSave,
  isSameName,
  lastSaveName,
  loadSaves,
  rememberLastSave,
  storeSave,
} from '../lib/saves';
import { type BrokerSettings, DEFAULT_SETTINGS, isSameSettings } from '../lib/settings';

interface Props {
  userId: number;
  settings: BrokerSettings;
  /** Nom proposé tant qu'aucune sauvegarde n'a servi. */
  projectName: string;
  onLoad: (settings: BrokerSettings) => void;
  onClose: () => void;
}

/** Sauvegardes nommées de la saisie, dans ce navigateur : enregistrer, charger, supprimer. */
export function SavesModal({ userId, settings, projectName, onLoad, onClose }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const { t: tc } = useTranslation('common');
  const nameId = useId();
  const [saves, setSaves] = useState(() => loadSaves(userId));
  const [name, setName] = useState(() => lastSaveName(userId) || projectName);
  const [confirm, setConfirm] = useState<{
    action: 'replace' | 'load' | 'delete';
    save: BrokerSave;
  } | null>(null);
  const trimmed = name.trim();
  const isUnsaved =
    !isSameSettings(settings, DEFAULT_SETTINGS) &&
    !saves.some((s) => isSameSettings(settings, s.settings));

  const store = () => {
    if (storeSave(userId, trimmed, settings)) {
      rememberLastSave(userId, trimmed);
      showToast(t('saves.stored', { name: trimmed }));
    } else {
      showToast(t('saves.write_error'));
    }
    setSaves(loadSaves(userId));
  };

  const remove = (save: BrokerSave) => {
    if (!deleteSave(userId, save.name)) showToast(t('saves.write_error'));
    setSaves(loadSaves(userId));
  };

  const load = (save: BrokerSave) => {
    onLoad(save.settings);
    rememberLastSave(userId, save.name);
    showToast(t('saves.loaded', { name: save.name }));
    onClose();
  };

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    // Relu ici : un autre onglet a pu enregistrer entre-temps.
    const current = loadSaves(userId);
    setSaves(current);
    const existing = current.find((s) => isSameName(s.name, trimmed));
    if (existing) setConfirm({ action: 'replace', save: existing });
    else store();
  };

  const handleConfirm = () => {
    if (confirm === null) return;
    setConfirm(null);
    if (confirm.action === 'replace') store();
    else if (confirm.action === 'load') load(confirm.save);
    else remove(confirm.save);
  };

  return (
    <ModalFrame
      title={t('saves.title')}
      onClose={onClose}
      footer={<Button onClick={onClose}>{tc('close')}</Button>}
    >
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
        <FormGroup label={t('saves.name')} htmlFor={nameId} className="flex-1 basis-48">
          <Input
            id={nameId}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
        </FormGroup>
        <Button type="submit" variant="primary" disabled={trimmed === ''}>
          {tc('save')}
        </Button>
      </form>

      <div className="mt-4 flex gap-2 rounded-lg bg-surface-muted px-3 py-2.5 text-xs text-content-muted">
        <Info size={14} aria-hidden className="mt-px shrink-0" />
        <ul className="space-y-1">
          <li>{t('saves.limit_browser')}</li>
          <li>{t('saves.limit_balances')}</li>
        </ul>
      </div>

      {saves.length === 0 ? (
        <p className="py-6 text-center text-sm text-content-muted">{t('saves.none')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line-subtle">
          {saves.map((save) => (
            <li key={save.name} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm wrap-anywhere">{save.name}</p>
                {save.savedAt !== '' && (
                  <p className="text-xs text-content-muted">{fmtDate(save.savedAt)}</p>
                )}
              </div>
              <Button
                size="sm"
                aria-label={t('saves.load_named', { name: save.name })}
                onClick={() => (isUnsaved ? setConfirm({ action: 'load', save }) : load(save))}
              >
                {t('saves.load')}
              </Button>
              <IconButton
                variant="danger"
                label={t('saves.delete_named', { name: save.name })}
                onClick={() => setConfirm({ action: 'delete', save })}
              >
                <Trash2 size={14} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {confirm !== null && (
        <ConfirmModal
          title={t(`saves.confirm_${confirm.action}_title`)}
          body={t(`saves.confirm_${confirm.action}_body`, { name: confirm.save.name })}
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </ModalFrame>
  );
}
