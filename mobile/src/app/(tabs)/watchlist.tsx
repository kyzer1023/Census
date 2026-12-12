import { useRouter } from 'expo-router';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { CompanyRow } from '../../components/rows';
import { Card, Disclosure, ScreenHeader, T, Touchable } from '../../components/ui';
import { useCompanies } from '../../data/api';
import type { CompanyListItem } from '../../data/types';
import { useWatchlist, type AlertKey } from '../../state/watchlist';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

const ALERTS: { key: AlertKey; title: string; detail: string }[] = [
  { key: 'watchedChange', title: 'A watched company reports a change', detail: 'Buys and sales, with the source' },
  { key: 'anySale', title: 'Any company sells SOL', detail: 'Across all SOL treasury companies' },
  { key: 'weeklySummary', title: 'Weekly summary', detail: 'Every Monday, plain English' },
];

export default function WatchlistScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { ids, alerts, setAlert } = useWatchlist();
  const load = useCompanies();
  const all = load.data?.companies ?? [];
  const companies = ids
    .map((id) => all.find((item) => item.company.id === id))
    .filter((item): item is CompanyListItem => Boolean(item));

  return (
    <ScrollView style={{ backgroundColor: colors.bg }}>
      <ScreenHeader
        title="Watchlist"
        right={
          <Touchable
            accessibilityRole="button"
            accessibilityLabel="Add a company"
            onPress={() => router.push('/companies')}
            style={[styles.add, { backgroundColor: colors.accent }]}
          >
            <T variant="label" weight="semibold" color={colors.onAccent}>Add</T>
          </Touchable>
        }
      />

      <View style={{ padding: space.lg, gap: space.lg }}>
        <View style={{ gap: space.sm }}>
          {load.state === 'loading' ? <ActivityIndicator color={colors.accent} /> : companies.length ? (
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              {companies.map((item, i) => (
                <CompanyRow key={item.company.id} item={item} last={i === companies.length - 1} />
              ))}
            </Card>
          ) : (
            <Card>
              <T muted>{ids.length ? 'Watched companies are currently unavailable.' : 'Tap the star on a company report to watch it here.'}</T>
            </Card>
          )}
        </View>

        <Disclosure title="Alert preferences" status={<T variant="caption" muted>Preview</T>}>
          <Card style={{ padding: 0, gap: 0 }}>
            {ALERTS.map((alert, i) => (
              <View
                key={alert.key}
                style={[styles.alert, i < ALERTS.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <T weight="medium">{alert.title}</T>
                  <T variant="caption" muted>{alert.detail}</T>
                </View>
                <Switch
                  accessibilityLabel={alert.title}
                  value={alerts[alert.key]}
                  onValueChange={(on) => setAlert(alert.key, on)}
                  trackColor={{ false: colors.neutral, true: colors.accent }}
                  thumbColor="#FFFFFF"
                  // react-native-web colours the "on" thumb separately
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : null)}
                />
              </View>
            ))}
          </Card>
          <T variant="caption" muted style={{ paddingHorizontal: space.xs }}>
            This preview stores preferences for the session. No notifications are sent.
          </T>
        </Disclosure>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  add: { height: 36, minHeight: 36, paddingHorizontal: 16, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
});
