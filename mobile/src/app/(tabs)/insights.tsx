import { ActivityIndicator, ScrollView, View } from 'react-native';

import { InsightRow, Notice } from '../../components/report';
import { Card, ScreenHeader, T } from '../../components/ui';
import { useInsights } from '../../data/api';
import type { InsightFeedItem } from '../../data/types';
import { dateTime } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

// Every checked insight from GET /api/insights, grouped by company in the order received.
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
      <ScreenHeader eyebrow="CHECKED CLAIMS FROM EACH COMPANY REPORT" title="Insights" />
      <View style={{ padding: space.lg, gap: space.lg }}>
        {load.state === 'offline' ? (
          <Notice lines={["Can't reach the Census API, so these are the bundled DFDV sample insights."]} />
        ) : null}
        {load.state === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : groups.length ? (
          groups.map((group) => (
            <View key={group.key} style={{ gap: space.sm }}>
              <View>
                <T variant="heading" accessibilityRole="header">{group.name}</T>
                <T variant="caption" muted>
                  {group.items[0].usingFixture ? 'Sample report' : 'Report'} generated {dateTime(group.items[0].generatedAt)}
                </T>
              </View>
              <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
                {group.items.map((item, i) => (
                  <InsightRow key={item.insight.id} item={item} last={i === group.items.length - 1} />
                ))}
              </Card>
            </View>
          ))
        ) : (
          <Card>
            <T muted>{load.state === 'error' ? `Couldn't load insights: ${load.error}` : 'No insights yet.'}</T>
          </Card>
        )}
        <T variant="caption" muted style={{ textAlign: 'center', paddingBottom: space.lg }}>
          Every figure comes from a recorded tool result. Not financial advice.
        </T>
      </View>
    </ScrollView>
  );
}
