import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';

export type AppearancePreference = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

type ThemePreferenceState = {
  /** Lo que eligió la persona en Ajustes › Apariencia. */
  preference: AppearancePreference;
  /** El esquema que se usa de verdad: el elegido, o el del sistema. */
  scheme: Scheme;
  /** Ya se leyó la preferencia guardada (para no mostrar un instante el esquema equivocado). */
  loaded: boolean;
  setPreference: (p: AppearancePreference) => void;
};

const KEY = 'wedora-appearance';
const PREFERENCES: AppearancePreference[] = ['system', 'light', 'dark'];

const ThemePreferenceContext = createContext<ThemePreferenceState | null>(null);

const toScheme = (s: string | null | undefined): Scheme => (s === 'dark' ? 'dark' : 'light');

/**
 * Apariencia de la app en este dispositivo: como el sistema, clara u oscura.
 * Se guarda en AsyncStorage y no en la base: cada uno elige en su teléfono o compu.
 */
export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<AppearancePreference>('system');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => {
        if (PREFERENCES.includes(saved as AppearancePreference)) setPreferenceState(saved as AppearancePreference);
      })
      // Si no se puede leer, queda "Como el sistema".
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  // En iOS y Android, también los componentes nativos (el selector de fecha, las alertas). En web no.
  useEffect(() => {
    if (Platform.OS === 'web' || typeof Appearance.setColorScheme !== 'function') return;
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  }, [preference]);

  const setPreference = (p: AppearancePreference) => {
    setPreferenceState(p);
    AsyncStorage.setItem(KEY, p).catch(() => {});
  };

  const scheme = preference === 'system' ? toScheme(system) : preference;
  return (
    <ThemePreferenceContext.Provider value={{ preference, scheme, loaded, setPreference }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

/**
 * Para la página pública de confirmación: sigue el sistema del invitado,
 * aunque en este dispositivo alguien del equipo haya elegido otra apariencia.
 */
export function FollowSystemScheme({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const parent = useContext(ThemePreferenceContext);
  return (
    <ThemePreferenceContext.Provider
      value={{ preference: 'system', scheme: toScheme(system), loaded: true, setPreference: parent?.setPreference ?? (() => {}) }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useThemePreference(): ThemePreferenceState {
  const ctx = useContext(ThemePreferenceContext);
  const system = useColorScheme();
  // Fuera del provider (por ejemplo, la pantalla de "falta configurar Supabase"), sigue el sistema.
  return ctx ?? { preference: 'system', scheme: toScheme(system), loaded: true, setPreference: () => {} };
}

/** El esquema efectivo. Usar esto y no useColorScheme() directo. */
export const useScheme = (): Scheme => useThemePreference().scheme;
