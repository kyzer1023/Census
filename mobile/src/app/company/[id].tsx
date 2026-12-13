import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Benchmark } from '../../components/Benchmark';
import { StepChart } from '../../components/charts';
import { Icon } from '../../components/Icon';
import { Attribution, InsightRow, ReportNotice, Warning } from '../../components/report';
import { BackButton, Card, deltaColor, Disclosure, Segmented, T, Tile, Touchable } from '../../components/ui';
import { useCompanies, useCompanyReport } from '../../data/api';
import { chartRatio, findingExplanation, perShareFinding, signedDisplay, type PerShareFinding } from '../../data/figures';
import { useMarketCompany, type MarketCompany, type Point } from '../../data/market';
import type { CompanyListItem, CompanyRef } from '../../data/types';
import { compact, date, dateTime, dayMonth, groupDigits, int, monthYear, signed } from '../../lib/format';
import { useWatchlist } from '../../state/watchlist';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

type Range = '3M' | '6M' | '1Y' | 'All';
const RANGE_DAYS: Record<Range, number | null> = { '3M': 91, '6M': 182, '1Y': 365, All: null };

export default function CompanyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = String(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const load = useCompanyReport(companyId);
  const listing = useCompanies().data?.companies.find((c) => c.company.id === companyId);
  const marketLoad = useMarketCompany(companyId);
  const market = marketLoad.data;


  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/companies'));
  const response = load.data;
  const report = response?.report ?? null;
  const company: CompanyRef | undefined = response?.company ?? listing?.company;
  const finding = report ? perShareFinding(report.insights, report.figures) : null;
  const [view, setView] = useState<'findings' | 'holdings'>('findings');
  const otherInsights = report?.insights.filter((i) => i.id !== finding?.insight.id) ?? [];

  if (load.state === 'loading') {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + space.md, padding: space.xl, backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!company) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + space.md, padding: space.xl, gap: space.md, backgroundColor: colors.bg }}>
        <BackButton label="Companies" onPress={goBack} />
        <T variant="heading">Company not found</T>
        {load.error ? <T muted>{load.error}</T> : null}
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <TopBar company={company} onBack={goBack} />
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.lg }}>
        <View style={{ gap: 4 }}>
          <T variant="caption" muted>{company.ticker}{company.listingMarket ? ` · ${company.listingMarket}` : ''}</T>
          <T variant="title" accessibilityRole="header">{company.name}</T>
        </View>
        <Segmented label="Company view" value={view} onChange={setView} options={[
          { value: 'findings', label: 'Findings' }, { value: 'holdings', label: 'Holdings' },
        ]} />
        {view === 'findings' ? (
          <>
            {response ? <ReportNotice load={load.state} response={{ ...response, generatedAt: report?.generatedAt }} /> : null}
            {finding ? <KeyFinding finding={finding} companyId={company.id} /> : null}
            {company.id === 'dfdv' ? <Benchmark /> : null}
            {report && otherInsights.length ? (
              <View style={{ gap: space.sm }}>
                <T variant="heading" accessibilityRole="header">{finding ? 'Other findings' : 'Findings'}</T>
                <Card style={{ padding: 0, gap: 0 }}>
                  {otherInsights.map((insight, i) => (
                    <InsightRow key={insight.id} insight={insight} figures={report.figures} companyId={company.id}
                      last={i === otherInsights.length - 1} />
                  ))}
                </Card>
              </View>
            ) : null}
            {!report?.insights.length ? (
              <Card>
                <T>{load.state === 'error' ? 'Couldn’t load this report.' : 'No report yet.'}</T>
                {load.state === 'error' ? (
                  <Touchable accessibilityRole="button" onPress={load.reload}><T color={colors.link}>Try again</T></Touchable>
                ) : <T muted>Open Holdings for the latest reported balance.</T>}
              </Card>
            ) : null}
            {report ? (
              <T variant="caption" muted>
                Report generated {dateTime(report.generatedAt)}
                {report.droppedInsights.length ? ` · ${report.droppedInsights.length} claims excluded` : ''}
              </T>
            ) : null}
          </>
        ) : (
          <>
            {marketLoad.state === 'error' ? <T muted>CoinGecko history unavailable.</T> : null}
            <Balance listing={listing} market={market} />
            {market?.history.length ? (
              <>
                <Holdings history={market.history} name={company.name} asOf={market.snapshotDate} />
                <T muted variant="caption">CoinGecko record dates. The chart carries the last reported balance forward between updates.</T>
              </>
            ) : market ? <T muted>Change history unavailable.</T> : null}
            {market ? (
              <View>
                <Disclosure title="At a glance"><AtAGlance company={market} /></Disclosure>
                <Disclosure title="Reported changes"><ReportedChanges company={market} /></Disclosure>
              </View>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function TopBar({ company, onBack }: { company: CompanyRef; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isWatched, toggle } = useWatchlist();
  const watched = isWatched(company.id);
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
      <BackButton label="Back" onPress={onBack} />
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={watched ? `Remove ${company.ticker} from watchlist` : `Add ${company.ticker} to watchlist`}
        accessibilityState={{ selected: watched }}
        onPress={() => toggle(company.id)}
        style={[styles.star, { backgroundColor: watched ? colors.accentTint : colors.surface2 }]}
      >
        <Icon name="star" size={20} color={watched ? colors.accentText : colors.muted} filled={watched} />
      </Touchable>
    </View>
  );
}

function Balance({ listing, market }: { listing?: CompanyListItem; market?: MarketCompany }) {
  const holdings = listing?.holdings;
  if (!holdings && !market) return <T muted>Holdings unavailable.</T>;
  return (
    <View style={{ gap: 4 }}>
      <T variant="largeTitle" tabular>{holdings ? groupDigits(holdings.value) : int(market!.holdings)} SOL</T>
      <T variant="caption" muted>
        {holdings ? `Fetched ${dateTime(holdings.fetchedAt)} · measurement date unconfirmed`
          : `Fetched ${dateTime(market!.fetchedAt)} · measurement date unconfirmed`}
      </T>
      <Attribution attribution={holdings?.attribution ?? market!.attribution} />
    </View>
  );
}

function KeyFinding({ finding, companyId }: { finding: PerShareFinding; companyId: string }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { sol, shares, solChange, sharesChange, change, insight } = finding;
  const metrics = [
    { label: 'SOL held', change: solChange, pair: sol },
    { label: `${finding.shareBasis[0].toUpperCase()}${finding.shareBasis.slice(1)} shares`, change: sharesChange, pair: shares },
    { label: 'Gross SOL per share', change, pair: finding.perShare },
  ];
  // Scale the comparison bars from the served changes, with a shared zero.
  const extent = Math.max(...metrics.map((m) => Math.abs(chartRatio(m.change))));
  return (
    <Card style={{ gap: space.lg, padding: space.xl }}>
      <View style={{ gap: space.sm }}>
        <T variant="caption" muted>
          {sol.start.measuredAt && sol.end.measuredAt ? `${date(sol.start.measuredAt)} – ${date(sol.end.measuredAt)}` : insight.measureLabel}
        </T>
        <T variant="title" accessibilityRole="header">{findingExplanation(finding)}</T>
        <Warning insight={insight} />
      </View>
      {metrics.map((m) => {
        const value = chartRatio(m.change);
        const width = extent ? Math.abs(value) / extent * 50 : 0;
        const color = value < 0 ? colors.down : colors.accent;
        return (
          <View key={m.label} style={{ gap: space.sm }}>
            <View style={styles.between}>
              <T style={{ flex: 1 }}>{m.label}</T>
              {m.change ? <T weight="semibold" tabular color={value < 0 ? colors.down : colors.text}>{signedDisplay(m.change)}</T> : null}
            </View>
            {m.change && Number.isFinite(width) ? (
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface2 }}>
                <View style={{ width: `${width}%`, left: `${value < 0 ? 50 - width : 50}%`, height: 8, borderRadius: 4, backgroundColor: color }} />
                <View style={{ position: 'absolute', width: 1, top: -3, bottom: -3, left: '50%', backgroundColor: colors.muted }} />
              </View>
            ) : <T variant="caption" muted>{m.pair.start.display} → {m.pair.end.display}</T>}
          </View>
        );
      })}
      <Touchable accessibilityRole="link" onPress={() => router.push({ pathname: '/evidence/[id]', params: { id: companyId, insight: insight.id } })}
        style={[styles.evidenceLink, { backgroundColor: colors.accent }]}>
        <T weight="semibold" color={colors.onAccent}>See evidence and math</T>
        <Icon name="forward" size={18} color={colors.onAccent} />
      </Touchable>
    </Card>
  );
}

function Holdings({ history, name, asOf }: { history: Point[]; name: string; asOf: string }) {
  const { colors } = useTheme();
  const [range, setRange] = useState<Range>('1Y');
  const points = useMemo(() => clip(history, RANGE_DAYS[range], asOf), [history, range, asOf]);
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <Card>
      <View style={styles.between}>
        <T variant="heading" accessibilityRole="header">Holdings</T>
        <View accessibilityRole="radiogroup" accessibilityLabel="Chart range" style={{ flexDirection: 'row', gap: 2 }}>
          {(Object.keys(RANGE_DAYS) as Range[]).map((r) => {
            const selected = r === range;
            return (
              <Touchable
                key={r}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setRange(r)}
                style={[styles.rangeButton, selected && { backgroundColor: colors.surface2 }]}
              >
                <T variant="label" weight="semibold" color={selected ? colors.text : colors.muted}>{r}</T>
              </Touchable>
            );
          })}
        </View>
      </View>
      {points.length >= 2 ? (
        <StepChart
          points={points}
          height={96}
          label={`${name} SOL holdings, ${monthYear(first.date)} ${compact(first.value)} to ${monthYear(last.date)} ${compact(last.value)}`}
        />
      ) : (
        <T muted>No reported changes in this range.</T>
      )}
    </Card>
  );
}

/** Keep points inside the window, carry the earlier balance to its start, and extend to the snapshot. */
function clip(history: Point[], days: number | null, asOf: string): Point[] {
  const end = history[history.length - 1];
  const extended = end.date < asOf ? [...history, { date: asOf, value: end.value }] : history;
  if (days === null) return extended;
  const cutoff = new Date(Date.parse(asOf) - days * 86_400_000).toISOString().slice(0, 10);
  const inside = extended.filter((p) => p.date >= cutoff);
  const before = [...extended].reverse().find((p) => p.date < cutoff);
  return before ? [{ date: cutoff, value: before.value }, ...inside] : inside;
}

function AtAGlance({ company }: { company: MarketCompany }) {
  const { colors } = useTheme();
  const tiles: { label: string; value: string; detail: string; color?: string }[] = [];
  if (company.estimate) {
    const { solUsd, usd, quotedAt } = company.estimate;
    const stale = Date.now() - Date.parse(quotedAt) > 3_600_000;
    tiles.push({
      label: 'Estimated gross value',
      value: '$' + compact(usd, 2),
      detail: (stale ? 'Old quote · ' : '') + '$' + solUsd + ' per SOL · ' + dateTime(quotedAt),
    });
  }
  if (company.mnav !== undefined) {
    tiles.push({
      label: 'mNAV',
      value: company.mnav === null ? 'None' : `${company.mnav.toFixed(2)}×`,
      detail: company.mnav === null ? 'Not in CoinGecko data' : 'CoinGecko treasury multiple',
    });
  }
  if (company.costBasisUsd !== undefined) {
    tiles.push({
      label: 'Cost basis',
      value: company.costBasisUsd === null ? 'Unavailable' : `$${compact(company.costBasisUsd, 1)}`,
      detail: company.costBasisUsd === null ? 'Missing in CoinGecko' : 'Total paid',
    });
  }
  if (company.reportCount) {
    tiles.push({
      label: 'Reports',
      value: `${company.reportCount} changes`,
      detail: company.firstReportDate ? `Since ${monthYear(company.firstReportDate)}` : '',
    });
  }
  if (company.lastChange) tiles.push({
    label: 'Last change',
    value: signed(company.lastChange.delta),
    detail: date(company.lastChange.date),
    color: deltaColor(colors, company.lastChange.delta),
  });

  return (
    <Card>
      <View style={styles.grid}>
        {tiles.map((tile) => (
          <Tile key={tile.label} style={styles.gridItem}>
            <T variant="caption" muted>{tile.label}</T>
            <T variant="heading" tabular color={tile.color}>{tile.value}</T>
            {tile.detail ? <T variant="caption" muted>{tile.detail}</T> : null}
          </Tile>
        ))}
      </View>
    </Card>
  );
}

function ReportedChanges({ company }: { company: MarketCompany }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const list = company.changes;
  if (!list.length) return <T muted>No change records available.</T>;
  const shown = expanded ? list : list.slice(0, 4);

  return (
    <Card style={{ gap: 0 }}>
      {list.length > 4 ? (
        <Touchable accessibilityRole="button" accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T color={colors.link} weight="medium">{expanded ? 'Show less' : `Show all ${list.length} changes`}</T>
        </Touchable>
      ) : null}
      {shown.map((change, i) => (
        <Touchable
          key={change.date + i}
          accessibilityRole={change.sourceUrl ? 'link' : undefined}
          accessibilityLabel={`${date(change.date)}, ${change.delta > 0 ? 'added' : 'reduced'} ${int(Math.abs(change.delta))} SOL, now ${int(change.balanceAfter)}${change.sourceUrl ? ', opens source' : ''}`}
          disabled={!change.sourceUrl}
          onPress={() => change.sourceUrl && Linking.openURL(change.sourceUrl)}
          style={[styles.changeRow, i < shown.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
        >
          <T variant="caption" muted style={{ width: 52 }}>{dayMonth(change.date)}</T>
          <View style={{ flex: 1 }}>
            <T weight="medium">
              {change.delta > 0 ? 'Bought SOL' : change.balanceAfter === 0 ? 'Sold all SOL' : 'Sold SOL'}
            </T>
            <T variant="caption" muted tabular>
              Now {int(change.balanceAfter)}{change.sourceUrl ? ' · Source' : ''}
            </T>
          </View>
          <T weight="semibold" tabular color={deltaColor(colors, change.delta)}>{signed(change.delta)}</T>
        </Touchable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.sm },
  star: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  evidenceLink: { borderRadius: 10, padding: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rangeButton: { height: 32, minHeight: 32, minWidth: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  gridItem: { flexBasis: '47%', flexGrow: 1 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
});
