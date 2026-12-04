import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { COMMUNE_CODE, Hamlet } from '../types';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

export function useHamlets(enabled: boolean) {
  const [hamlets, setHamlets] = useState<Hamlet[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setHamlets([]);
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'hamlets'),
      where('communeCode', '==', COMMUNE_CODE)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Hamlet, 'id'>),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
        setHamlets(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'hamlets');
      }
    );

    return () => unsubscribe();
  }, [enabled]);

  const hamletNames = useMemo(() => hamlets.map((h) => h.name), [hamlets]);

  return { hamlets, hamletNames, loading };
}
