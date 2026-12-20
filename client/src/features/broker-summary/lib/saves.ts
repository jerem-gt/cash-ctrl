import { isRealDate, today } from '@/lib/dateUtils';
import { safeStorage } from '@/lib/safeStorage';

import { type BrokerSettings, sanitizeSettings } from './settings';

/** Saisie enregistrée sous un nom, unique sans tenir compte de la casse. */
export interface BrokerSave {
  name: string;
  /** aaaa-mm-jj ; vide si illisible. */
  savedAt: string;
  settings: BrokerSettings;
}

export const savesKey = (userId: number) => `cashctrl.brokerSaves.${userId}`;
const lastSaveKey = (userId: number) => `cashctrl.brokerLastSave.${userId}`;

export const isSameName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function toSave(raw: unknown): BrokerSave | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, savedAt, settings } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim() === '') return null;
  return {
    name,
    savedAt: typeof savedAt === 'string' && isRealDate(savedAt) ? savedAt : '',
    settings: sanitizeSettings(settings),
  };
}

export function loadSaves(userId: number): BrokerSave[] {
  try {
    const raw: unknown = JSON.parse(safeStorage.getItem(savesKey(userId)) ?? '[]');
    return Array.isArray(raw) ? raw.map(toSave).filter((s) => s !== null) : [];
  } catch {
    return [];
  }
}

/** Faux si le navigateur a refusé l'écriture. */
const writeSaves = (userId: number, saves: BrokerSave[]): boolean =>
  safeStorage.setItem(savesKey(userId), JSON.stringify(saves));

/** Nom de la dernière sauvegarde enregistrée ou chargée ; vide si elle n'existe plus. */
export function lastSaveName(userId: number): string {
  const last = safeStorage.getItem(lastSaveKey(userId)) ?? '';
  return loadSaves(userId).find((s) => isSameName(s.name, last))?.name ?? '';
}

export function rememberLastSave(userId: number, name: string): void {
  safeStorage.setItem(lastSaveKey(userId), name);
}

export function forgetLastSave(userId: number): void {
  safeStorage.removeItem(lastSaveKey(userId));
}

/** Enregistre en tête de liste, à la place de la sauvegarde du même nom. */
export function storeSave(userId: number, name: string, settings: BrokerSettings): boolean {
  const others = loadSaves(userId).filter((s) => !isSameName(s.name, name));
  return writeSaves(userId, [{ name: name.trim(), savedAt: today(), settings }, ...others]);
}

export function deleteSave(userId: number, name: string): boolean {
  return writeSaves(
    userId,
    loadSaves(userId).filter((s) => !isSameName(s.name, name)),
  );
}
