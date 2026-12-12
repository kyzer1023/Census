import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type AlertKey = 'watchedChange' | 'anySale' | 'weeklySummary';

type WatchlistValue = {
  ids: string[];
  isWatched: (id: string) => boolean;
  toggle: (id: string) => void;
  alerts: Record<AlertKey, boolean>;
  setAlert: (key: AlertKey, on: boolean) => void;
};

const WatchlistContext = createContext<WatchlistValue | null>(null);

// Kept in memory for the demo. Persist on device once alerts are wired to the backend.
export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(['dfdv', 'fwdi-us', 'upxi-us']);
  const [alerts, setAlerts] = useState<Record<AlertKey, boolean>>({
    watchedChange: true,
    anySale: true,
    weeklySummary: false,
  });

  const value = useMemo<WatchlistValue>(
    () => ({
      ids,
      isWatched: (id) => ids.includes(id),
      toggle: (id) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
      alerts,
      setAlert: (key, on) => setAlerts((prev) => ({ ...prev, [key]: on })),
    }),
    [ids, alerts],
  );

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

export function useWatchlist() {
  const value = useContext(WatchlistContext);
  if (!value) throw new Error('useWatchlist must be used inside WatchlistProvider');
  return value;
}
