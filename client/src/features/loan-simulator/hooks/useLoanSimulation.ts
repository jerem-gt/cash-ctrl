import { useRef, useState } from 'react';

import {
  addOffer,
  defaultSimulation,
  loadSimulation,
  type OfferField,
  saveSimulation,
  type Simulation,
} from '../lib/simulation';

/** Simulation d'un utilisateur, conservée dans ce navigateur à chaque modification. */
export function useLoanSimulation(userId: number) {
  const [simulation, setSimulation] = useState<Simulation>(() => loadSimulation(userId));
  const latestRef = useRef(simulation);
  const [isPersisted, setIsPersisted] = useState(true);

  const update = (patch: Partial<Simulation>) => {
    const next = { ...latestRef.current, ...patch };
    latestRef.current = next;
    setSimulation(next);
    setIsPersisted(saveSimulation(userId, next));
  };

  return {
    simulation,
    isPersisted,
    setAmount: (amount: string) => update({ amount }),
    updateOffer: (id: number, field: OfferField, value: string) =>
      update({
        offers: latestRef.current.offers.map((o) => (o.id === id ? { ...o, [field]: value } : o)),
      }),
    duplicateLast: () => update({ offers: addOffer(latestRef.current.offers) }),
    removeOffer: (id: number) =>
      update({ offers: latestRef.current.offers.filter((o) => o.id !== id) }),
    reset: () => update(defaultSimulation()),
  };
}
