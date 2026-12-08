import { useColorScheme } from 'react-native';

/** Paleta: verde oliva de papelería de boda, rosa peonía para lo urgente. */
export const palette = {
  light: {
    bg: '#FFFFFF',
    surface: '#F2F5EC',
    text: '#1E2318',
    muted: '#5D6553',
    border: '#DDE3D2',
    primary: '#3B4A2B',
    onPrimary: '#FFFFFF',
    accent: '#C23F62',
    good: '#4F6A35',
    warn: '#9A6A12',
  },
  dark: {
    bg: '#121510',
    surface: '#1A1F15',
    text: '#EDF0E6',
    muted: '#A3AC96',
    border: '#2C3424',
    primary: '#B5CC95',
    onPrimary: '#141A0E',
    accent: '#F2809C',
    good: '#A9C58A',
    warn: '#E8B85C',
  },
} as const;

export type Colors = (typeof palette)['light'] | (typeof palette)['dark'];

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MAX_WIDTH = 860;
