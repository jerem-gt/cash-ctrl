// localStorage protégé : navigation privée, quota ou accès bloqué ne doivent jamais planter l'app.
export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  /** Faux si l'écriture a été refusée (stockage plein ou bloqué). */
  setItem(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignoré volontairement
    }
  },
};
