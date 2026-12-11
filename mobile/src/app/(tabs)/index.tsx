import { useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '../../components/Icon';
import { InsightCard, InsightRow, ReportNotice } from '../../components/report';
import { Card, ScreenHeader, SectionHeader, T, Touchable } from '../../components/ui';
import { useCompanyReport, useInsights } from '../../data/api';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

// Home features DFDV's report, then the latest checked insights across companies.
// The design's summary cards (biggest sale, net change, gone quiet) are hidden
// until the backend serves a source for them.
const FEATURED = 'dfdv';

export default function HomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const featured = useCompanyReport(FEATURED);
  const insights = useInsights();
  const report = featured.data?.report ?? null;
  const lead = report?.insights[0];
  const others = (insights.data?.items ?? []).filter(
    (item) => !(item.company.id === FEATURED && item.insight.id === lead?.id),
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: space.xxl }}>
      <ScreenHeader
        eyebrow="SOL TREASURIES · CHECKED AGAINST FILINGS"
        title="Treasury Overview"
        right={
          <Touchable
            accessibilityRole="button"
            accessibilityLabel="Settings and data sources"
            onPress={() => router.push('/settings')}
            style={[styles.roundButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Icon name="settings" size={20} color={colors.text} />
          </Touchable>
        }
      />

      <View style={{ padding: space.lg, gap: space.lg }}>
        {featured.state === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : featured.data && report && lead ? (
          <View style={{ gap: space.md }}>
            <ReportNotice load={featured.state} response={{ ...featured.data, generatedAt: report.generatedAt }} />
            <SectionHeader
              title={report.company.name}
              action="Full report"
              onAction={() => router.push(`/company/${report.company.id}`)}
            />
            <InsightCard insight={lead} figures={report.figures} companyId={report.company.id} />
          </View>
        ) : (
          <Card>
            <T muted>The DFDV report isn't available yet. {featured.error ?? ''}</T>
          </Card>
        )}

        {others.length ? (
          <View style={{ gap: space.sm }}>
            <SectionHeader title="Latest insights" action="All insights" onAction={() => router.push('/insights')} />
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              {others.slice(0, 5).map((item, i, list) => (
                <InsightRow key={`${item.company.id}-${item.insight.id}`} item={item} last={i === list.length - 1} />
              ))}
            </Card>
          </View>
        ) : null}

        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Figures come from company filings, CoinGecko and Solana, each with its date and source. Not financial advice.
        </T>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  roundButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
