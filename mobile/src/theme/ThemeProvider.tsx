import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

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
  // Expo exports light HTML. Match it during hydration, then apply the browser
  // preference so existing surfaces update along with newly loaded content.
  const [ready, setReady] = useState(Platform.OS !== 'web');
  useEffect(() => setReady(true), []);
  const scheme = appearance === 'system' ? (ready && system === 'dark' ? 'dark' : 'light') : appearance;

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
