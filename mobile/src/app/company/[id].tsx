import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Attribution, InsightCard, ReportNotice } from '../../components/report';
import { BackButton, Card, T, Touchable } from '../../components/ui';
import { useCompanies, useCompanyReport } from '../../data/api';
import { dateTime, groupDigits } from '../../lib/format';
import { useWatchlist } from '../../state/watchlist';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

export default function CompanyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = String(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const load = useCompanyReport(companyId);
  const companies = useCompanies();
  const listing = companies.data?.companies.find((c) => c.company.id === companyId);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/companies'));
  const response = load.data;
  const report = response?.report ?? null;
  const company = response?.company ?? listing?.company;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackButton label="Companies" onPress={goBack} />
        {company ? <WatchStar id={company.id} name={company.ticker} /> : null}
      </View>

      {load.state === 'loading' ? (
        <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.accent} />
      ) : !response || !company ? (
        <View style={{ padding: space.xl, gap: space.sm }}>
          <T variant="heading">Company not found</T>
          <T muted>{load.error}</T>
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: space.xl, paddingTop: space.xs, gap: space.xs }}>
            <T variant="caption" muted>{company.ticker}</T>
            <T variant="title" accessibilityRole="header">{company.name}</T>
            {listing?.holdings ? (
              <>
                <T variant="largeTitle" tabular>{groupDigits(listing.holdings.value)} SOL</T>
                <T variant="caption" muted>Reported holdings · fetched {dateTime(listing.holdings.fetchedAt)}</T>
                <Attribution attribution={listing.holdings.attribution} />
              </>
            ) : null}
          </View>

          <View style={{ padding: space.lg, gap: space.md }}>
            <ReportNotice load={load.state} response={{ ...response, generatedAt: report?.generatedAt }} />

            {report?.insights.length ? (
              report.insights.map((insight) => (
                <InsightCard key={insight.id} insight={insight} figures={report.figures} companyId={company.id} />
              ))
            ) : (
              <Card>
                <T muted>
                  {report
                    ? 'The latest report has no insights that passed their checks.'
                    : 'No report yet. Census has not completed a run for this company.'}
                </T>
              </Card>
            )}

            {report?.droppedInsights.length ? (
              <T variant="caption" muted>
                {report.droppedInsights.length} claim{report.droppedInsights.length === 1 ? ' was' : 's were'} removed because a check failed or a figure had no source.
              </T>
            ) : null}

            {report ? (
              <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
                Report generated {dateTime(report.generatedAt)}. Sources: company filings, CoinGecko, Solana. Not financial advice.
              </T>
            ) : null}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function WatchStar({ id, name }: { id: string; name: string }) {
  const { colors } = useTheme();
  const { isWatched, toggle } = useWatchlist();
  const watched = isWatched(id);
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={watched ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      accessibilityState={{ selected: watched }}
      onPress={() => toggle(id)}
      style={[styles.star, { backgroundColor: watched ? colors.accentTint : colors.surface2 }]}
    >
      <Icon name="star" size={20} color={watched ? colors.accentText : colors.muted} filled={watched} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.sm },
  star: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
