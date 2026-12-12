import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { dark, light, type Colors } from './tokens';

export type Appearance = 'system' | 'dark' | 'light';

type ThemeValue = {
  colors: Colors;
  scheme: 'dark' | 'light';
  appearance: Appearance;
  setAppearance: (value: Appearance) => void;
};

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setAppearance] = useState<Appearance>('system');
  const scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;

  const value = useMemo<ThemeValue>(
    () => ({ colors: scheme === 'dark' ? dark : light, scheme, appearance, setAppearance }),
    [scheme, appearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
