import { afterEach, describe, expect, it, vi } from 'vitest';

import { today } from '@/lib/dateUtils';
import { safeStorage } from '@/lib/safeStorage';

import { deleteSave, loadSaves, savesKey, storeSave } from './saves';
import { DEFAULT_SETTINGS } from './settings';

const withPrice = (projectPrice: string) => ({ ...DEFAULT_SETTINGS, projectPrice });
const names = (userId: number) => loadSaves(userId).map((s) => s.name);

afterEach(() => vi.restoreAllMocks());

describe('saves', () => {
  it('enregistre la plus récente en premier, datée, séparément par utilisateur', () => {
    expect(storeSave(1, ' Maison ', withPrice('240000'))).toBe(true);
    storeSave(1, 'Appartement', withPrice('180000'));
    expect(names(1)).toEqual(['Appartement', 'Maison']);
    expect(loadSaves(1)[1]).toEqual({
      name: 'Maison',
      savedAt: today(),
      settings: withPrice('240000'),
    });
    expect(loadSaves(2)).toEqual([]);
  });

  it('remplace la sauvegarde du même nom, casse ignorée', () => {
    storeSave(1, 'Maison', withPrice('240000'));
    storeSave(1, 'maison', withPrice('280000'));
    expect(names(1)).toEqual(['maison']);
    expect(loadSaves(1)[0].settings.projectPrice).toBe('280000');
  });

  it('supprime la seule sauvegarde nommée', () => {
    storeSave(1, 'Maison', DEFAULT_SETTINGS);
    storeSave(1, 'Appartement', DEFAULT_SETTINGS);
    expect(deleteSave(1, 'Maison')).toBe(true);
    expect(names(1)).toEqual(['Appartement']);
  });

  it('ignore les entrées illisibles et assainit les réglages', () => {
    safeStorage.setItem(
      savesKey(1),
      JSON.stringify([
        null,
        { name: '  ' },
        { name: 'Maison', savedAt: '2026-02-30', settings: { projectPrice: 'abc', name: 'Alex' } },
      ]),
    );
    expect(loadSaves(1)).toEqual([
      { name: 'Maison', savedAt: '', settings: { ...DEFAULT_SETTINGS, name: 'Alex' } },
    ]);
    safeStorage.setItem(savesKey(1), '{cassé');
    expect(loadSaves(1)).toEqual([]);
    safeStorage.setItem(savesKey(1), '{}');
    expect(loadSaves(1)).toEqual([]);
  });

  it("signale une écriture refusée et garde l'existant", () => {
    storeSave(1, 'Maison', DEFAULT_SETTINGS);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    expect(storeSave(1, 'Appartement', DEFAULT_SETTINGS)).toBe(false);
    expect(names(1)).toEqual(['Maison']);
  });
});
