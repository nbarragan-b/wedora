import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Se guarda en el teléfono: el día de la boda, cronograma y mesas abren sin señal.
      gcTime: 1000 * 60 * 60 * 24 * 7,
      retry: 1,
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'online' },
  },
});

export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'wedora-query-cache',
});

/** Cambiar cuando cambie la forma de los datos guardados en caché. */
export const CACHE_BUSTER = 'v1';
