import { ActivityIndicator, ScrollView, View } from 'react-native';

import { InsightRow, Notice } from '../../components/report';
import { Card, ScreenHeader, T } from '../../components/ui';
import { useInsights } from '../../data/api';
import type { InsightFeedItem } from '../../data/types';
import { date } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

export default function InsightsScreen() {
  const { colors } = useTheme();
  const load = useInsights();
  const groups: { key: string; name: string; items: InsightFeedItem[] }[] = [];
  for (const item of load.data?.items ?? []) {
    const last = groups[groups.length - 1];
    if (last?.key === item.company.id) last.items.push(item);
    else groups.push({ key: item.company.id, name: item.company.name, items: [item] });
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }}>
      <ScreenHeader title="Insights" />
      <View style={{ padding: space.lg, gap: space.xl }}>
        {load.state === 'offline' ? <Notice lines={['Census is offline. Showing the bundled DFDV report.']} /> : null}
        {load.state === 'loading' ? <ActivityIndicator color={colors.accent} /> : groups.length ? groups.map((group) => (
          <View key={group.key} style={{ gap: space.md }}>
            <View>
              <T variant="heading" accessibilityRole="header">{group.name}</T>
              <T variant="caption" muted>
                {group.items[0].usingFixture ? 'Sample report' : 'Report'} · {date(group.items[0].generatedAt)}
              </T>
            </View>
            <Card style={{ padding: 0, gap: 0 }}>
              {group.items.map((item, i) => (
                <InsightRow key={item.insight.id} companyId={item.company.id} insight={item.insight}
                  figures={item.figures} last={i === group.items.length - 1} />
              ))}
            </Card>
          </View>
        )) : (
          <T muted>{load.state === 'error' ? 'Couldn’t load insights.' : 'No published insights yet.'}</T>
        )}
      </View>
    </ScrollView>
  );
}
