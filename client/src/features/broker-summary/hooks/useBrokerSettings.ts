import { useCallback, useRef, useState } from 'react';

import {
  type BrokerSettings,
  clearSettings,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
} from '../lib/settings';

/** Réglages d'un utilisateur, persistés dans ce navigateur à chaque modification. */
export function useBrokerSettings(userId: number) {
  const [settings, setSettings] = useState<BrokerSettings>(() => loadSettings(userId));
  const latestRef = useRef(settings);

  const update = useCallback(
    (patch: Partial<BrokerSettings>) => {
      const next = { ...latestRef.current, ...patch };
      latestRef.current = next;
      setSettings(next);
      saveSettings(userId, next);
    },
    [userId],
  );

  const reset = useCallback(() => {
    const next = { ...DEFAULT_SETTINGS };
    latestRef.current = next;
    setSettings(next);
    clearSettings(userId);
  }, [userId]);

  return { settings, update, reset };
}
