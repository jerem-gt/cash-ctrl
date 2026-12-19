import type { Availability } from '@cashctrl/types';

// Le Record oblige à compléter cette liste quand le type commun gagne une valeur.
const ORDER: Record<Availability, true> = { available: true, home_purchase: true, locked: true };

export const AVAILABILITIES = Object.keys(ORDER) as Availability[];

export const isAvailability = (v: unknown): v is Availability =>
  typeof v === 'string' && Object.hasOwn(ORDER, v);
