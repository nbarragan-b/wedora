import { useWindowDimensions } from 'react-native';

import { useScheme } from '@/providers/ThemePreferenceProvider';

/** Paleta champagne: dorado suave de papelería de boda; rojo solo para lo urgente. */
export const palette = {
  light: {
    bg: '#FFFFFF',
    surface: '#F8F4EC',
    text: '#24211C',
    muted: '#6F675B',
    border: '#E9E1D2',
    primary: '#8A6A3B',
    onPrimary: '#FFFFFF',
    accent: '#B3261E',
    good: '#3F7A57',
    warn: '#A15C00',
  },
  dark: {
    bg: '#14120F',
    surface: '#1E1B16',
    text: '#F3EFE7',
    muted: '#B5AC9C',
    border: '#34302A',
    primary: '#E2C58F',
    onPrimary: '#241B0C',
    accent: '#FF8A80',
    good: '#8CCB9F',
    warn: '#F0B45C',
  },
} as const;

export type Colors = (typeof palette)['light'] | (typeof palette)['dark'];

/** Colores del esquema efectivo (Ajustes › Apariencia, o el del sistema). */
export function useColors(): Colors {
  return palette[useScheme()];
}

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MAX_WIDTH = 860;

/** Desde este ancho: barra lateral en vez de pestañas abajo, y encabezados alineados con el contenido. */
export const DESKTOP_WIDTH = 1024;
export const useIsDesktop = () => useWindowDimensions().width >= DESKTOP_WIDTH;
