import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SplitBar } from '../components/charts';
import { Timeline } from '../components/rows';
import { BackButton, Card, deltaColor, Segmented, T } from '../components/ui';
import { flowTotals, useChanges } from '../data/market';
import { date, signed, signedCompact } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

type Filter = 'all' | 'bought' | 'sold';

export default function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');

  const market = useChanges();
  if (!market.data || !market.data.reportingCount) return (
    <View style={{ padding: space.xl, paddingTop: insets.top + space.lg, gap: space.lg }}>
      <BackButton label="Home" onPress={() => router.replace('/')} />
      <T>{market.state === 'loading' ? 'Loading CoinGecko records…' : 'Change history unavailable.'}</T>
    </View>
  );
  const { since, changes: all } = market.data;

  const flow = flowTotals(all);
  const changes = all.filter((c) =>
    filter === 'all' ? true : filter === 'bought' ? c.delta > 0 : c.delta < 0,
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm }}>
        <BackButton label="Overview" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
      <View style={{ paddingHorizontal: space.xl, gap: space.xs }}>
        <T variant="label" muted>SOL TREASURIES · SINCE {date(since).toUpperCase()}</T>
        <T variant="largeTitle" accessibilityRole="header">Activity</T>
      </View>

      <View style={{ padding: space.lg, gap: space.lg }}>
        <T variant="caption" muted>Data provided by CoinGecko · {market.data.reportingCount} of {market.data.treasuryCount} histories · record dates</T>
        <Segmented<Filter>
          label="Filter activity"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All · ${flow.count}` },
            { value: 'bought', label: `Added · ${flow.buyCount}` },
            { value: 'sold', label: `Reduced · ${flow.sellCount}` },
          ]}
        />

        <Card>
          <T variant="caption" muted>Net reported change</T>
          <T variant="heading" size={28} lineHeight={34} tabular color={deltaColor(colors, flow.net)}>
            {signed(flow.net)} SOL
          </T>
          <SplitBar
            label={`Added ${signedCompact(flow.added)} SOL in ${flow.buyCount} reports, reduced ${signedCompact(flow.reduced)} SOL in ${flow.sellCount} reports`}
            parts={[
              { value: flow.added, color: colors.upFill },
              { value: Math.abs(flow.reduced), color: colors.downFill },
            ]}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T variant="caption" color={colors.up} tabular>▲ {signedCompact(flow.added)} added · {flow.buyCount}</T>
            <T variant="caption" color={colors.down} tabular>▼ {signedCompact(flow.reduced)} reduced · {flow.sellCount}</T>
          </View>
        </Card>

        <Timeline changes={changes} />
      </View>
    </ScrollView>
  );
}
