import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { Currency } from '@/lib/database.types';

/** Cómo se ven los totales: una línea por moneda, o todo convertido a una. */
export type MoneyView = 'separate' | Currency;

const KEY = 'wedora-money-view';
const VIEWS: MoneyView[] = ['separate', 'USD', 'UYU'];

let current: MoneyView = 'separate';
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Se lee lo guardado la primera vez que una pantalla lo necesita.
  loading ??= AsyncStorage.getItem(KEY)
    .then((saved) => {
      if (VIEWS.includes(saved as MoneyView) && saved !== current) {
        current = saved as MoneyView;
        notify();
      }
    })
    .catch(() => {});
  return () => {
    listeners.delete(listener);
  };
}

/** "Separado · En dólares · En pesos". Se guarda por dispositivo y lo comparten el Inicio y Presupuesto. */
export function useMoneyView(): [MoneyView, (v: MoneyView) => void] {
  const view = useSyncExternalStore(subscribe, () => current);
  const setView = (v: MoneyView) => {
    current = v;
    notify();
    AsyncStorage.setItem(KEY, v).catch(() => {});
  };
  return [view, setView];
}
