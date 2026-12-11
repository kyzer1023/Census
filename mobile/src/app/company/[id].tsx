import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StepChart } from '../../components/charts';
import { Icon } from '../../components/Icon';
import { Attribution, InsightCard, ReportNotice } from '../../components/report';
import { BackButton, BadgePill, Card, deltaColor, Eyebrow, SampleNote, SectionHeader, T, Tile, Touchable } from '../../components/ui';
import { useCompanies, useCompanyReport } from '../../data/api';
import { isVerified, perShareFinding, sign, type PerShareFinding } from '../../data/figures';
import { useChanges, useMarketCompany, useSummary, type Change, type MarketCompany, type Point } from '../../data/market';
import type { CompanyListItem, CompanyRef, Figure, InsightReport } from '../../data/types';
import { compact, date, dateTime, dayMonth, groupDigits, int, monthYear, signed } from '../../lib/format';
import { useWatchlist } from '../../state/watchlist';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

type Range = '3M' | '6M' | '1Y' | 'All';
const RANGE_DAYS: Record<Range, number | null> = { '3M': 91, '6M': 182, '1Y': 365, All: null };

// Original company report (hero, key finding, holdings chart, at a glance, plain English,
// reported changes) plus the agent's checked insights from GET /api/companies/{id}/report.
// The key finding renders served report figures; market sections are labelled sample
// data until GET /api/companies/{id} and /api/changes are served.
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
  const snapshot = useSummary().data.snapshotDate;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/companies'));
  const response = load.data;
  const report = response?.report ?? null;
  const company: CompanyRef | undefined = response?.company ?? listing?.company;
  const finding = report ? perShareFinding(report.insights, report.figures) : null;
  const lead = finding?.insight ?? report?.insights[0];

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
      <Hero company={company} listing={listing} market={market} report={report} />
      <View style={{ padding: space.lg, gap: space.md }}>
        {response ? <ReportNotice load={load.state} response={{ ...response, generatedAt: report?.generatedAt }} /> : null}
        {finding && report ? <KeyFinding finding={finding} companyId={company.id} /> : null}

        {market && marketLoad.sample ? <SampleNote endpoint={marketLoad.endpoint} snapshot={date(snapshot)} /> : null}
        {market?.history ? <Holdings history={market.history} name={company.name} asOf={snapshot} /> : null}
        {market ? <AtAGlance company={market} /> : null}

        {lead ? (
          <Tile style={{ padding: space.lg, gap: 6, borderRadius: 16 }}>
            <T variant="caption" muted>In plain English · the agent's claim, checked against its sources</T>
            <T>{lead.claim}</T>
          </Tile>
        ) : null}

        {market ? <ReportedChanges company={market} /> : null}

        <View style={{ gap: space.md, paddingTop: space.sm }}>
          <SectionHeader title="Checked insights" />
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
        </View>

        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          {report ? `Report generated ${dateTime(report.generatedAt)}. ` : ''}Data: CoinGecko public treasury API · company filings · Solana. Not financial advice.
        </T>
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
      <BackButton label="Companies" onPress={onBack} />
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

/** Served gross treasury value (holdings × CoinGecko quote) from the report, if any. */
function usdEstimate(report: InsightReport | null): Figure | undefined {
  return report ? Object.values(report.figures).find((f) => f.measure === 'gross_treasury_usd') : undefined;
}

function Hero({ company, listing, market, report }: {
  company: CompanyRef; listing?: CompanyListItem; market?: MarketCompany; report: InsightReport | null;
}) {
  const { colors } = useTheme();
  const usd = usdEstimate(report);
  const holdings = listing?.holdings;
  const delta = market?.lastChange.delta;
  const verified = report ? Object.values(report.figures).some(isVerified) : false;
  const meta = [
    usd ? `≈ ${usd.display}` : market?.usdValue ? `≈ $${compact(market.usdValue, 1)}` : null,
    holdings ? `CoinGecko holdings fetched ${dateTime(holdings.fetchedAt)}` : market ? `holdings as of ${date(market.holdingsDate)}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ paddingHorizontal: space.xl, paddingTop: space.xs, gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T variant="caption" muted>{company.ticker}{market?.exchange ? ` · ${market.exchange}` : ''}</T>
        <BadgePill badge={verified ? 'verified' : 'reported'} />
      </View>
      <T variant="title" accessibilityRole="header">{company.name}</T>
      {holdings || market ? (
        <T variant="largeTitle" tabular>{holdings ? groupDigits(holdings.value) : int(market!.holdings)} SOL</T>
      ) : null}
      {meta || delta !== undefined ? (
        <T variant="caption" muted>
          {meta}
          {delta !== undefined ? (
            <>
              {meta ? ' · ' : ''}
              <T variant="caption" color={deltaColor(colors, delta)} tabular>{signed(delta)} last change</T>
            </>
          ) : null}
        </T>
      ) : null}
      {holdings ? <Attribution attribution={holdings.attribution} /> : null}
    </View>
  );
}

/** Original key-finding card, filled from the report's served figures (figure.display). */
function KeyFinding({ finding, companyId }: { finding: PerShareFinding; companyId: string }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { sol, shares, perShare, change, solChange, sharesChange } = finding;
  const startDate = 'measuredAt' in sol.start ? sol.start.measuredAt : '';
  const endDate = 'measuredAt' in sol.end ? sol.end.measuredAt : '';
  const range = startDate && endDate ? `${dayMonth(startDate)} → ${date(endDate)}`.toUpperCase() : '';
  const solUp = solChange ? sign(solChange.value) > 0 : Number(sol.end.value) > Number(sol.start.value);
  const perShareSign = sign(change.value);
  const tone = (v: number) => (v > 0 ? colors.up : v < 0 ? colors.down : colors.text);
  const verified = [sol.start, sol.end, shares.start, shares.end].every(isVerified);

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
        <Eyebrow color={colors.accentText}>KEY FINDING{range ? ` · ${range}` : ''}</Eyebrow>
        {verified ? <BadgePill badge="verified" /> : null}
      </View>
      <T variant="title" size={26} lineHeight={30} accessibilityRole="header">
        {solUp ? 'More SOL, ' : 'Less SOL, '}
        <T variant="title" size={26} lineHeight={30} color={tone(perShareSign)}>
          {perShareSign < 0 ? (solUp ? 'but less per share.' : 'and less per share.') : 'and more per share.'}
        </T>
      </T>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Stat
          label="SOL held"
          value={solChange?.display}
          valueColor={solChange ? tone(sign(solChange.value)) : colors.text}
          detail={`${compact(Number(sol.start.value))} → ${compact(Number(sol.end.value))}`}
        />
        <Stat
          label="Shares"
          value={sharesChange?.display}
          valueColor={colors.text}
          detail={`${compact(Number(shares.start.value), 1)} → ${compact(Number(shares.end.value), 1)}`}
        />
        <Stat
          label="SOL / share"
          value={change.display}
          valueColor={tone(perShareSign)}
          detail={`${perShare.start.display.replace(/^0/, '')} → ${perShare.end.display.replace(/^0/, '')}`}
          tint={perShareSign < 0 ? colors.downTint : colors.upTint}
        />
      </View>
      <Touchable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/evidence/[id]', params: { id: companyId, insight: finding.insight.id } })}
        style={styles.evidenceLink}
      >
        <T weight="semibold" color={colors.link}>See evidence and math</T>
        <Icon name="forward" size={18} color={colors.link} strokeWidth={2.5} />
      </Touchable>
    </Card>
  );
}

/** A tile without a served % change shows the from → to values as its main line. */
function Stat({ label, value, valueColor, detail, tint }: {
  label: string; value?: string; valueColor: string; detail: string; tint?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: tint ?? colors.surface2 }]}>
      <T variant="caption" muted={!tint}>{label}</T>
      {value ? (
        <>
          <T variant="heading" size={value.length > 5 ? 18 : 22} lineHeight={28} tabular color={valueColor} numberOfLines={1}>{value}</T>
          <T variant="caption" muted={!tint} tabular>{detail}</T>
        </>
      ) : (
        <T variant="heading" size={16} lineHeight={22} tabular color={valueColor}>{detail}</T>
      )}
    </View>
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
  if (company.mnav !== undefined) {
    tiles.push({
      label: 'mNAV',
      value: company.mnav === null ? 'None' : `${company.mnav.toFixed(2)}×`,
      detail: company.mnav === null ? 'Not in CoinGecko data' : company.mnav < 1 ? 'Valued below its SOL' : 'Valued above its SOL',
    });
  }
  if (company.costBasisUsd !== undefined) {
    tiles.push({
      label: 'Cost basis',
      value: company.costBasisUsd === null ? 'Not disclosed' : `$${compact(company.costBasisUsd, 1)}`,
      detail: company.costBasisUsd === null ? 'What it paid is unknown' : 'Total paid',
    });
  }
  if (company.reportCount) {
    tiles.push({
      label: 'Reports',
      value: `${company.reportCount} changes`,
      detail: company.firstReportDate ? `Since ${monthYear(company.firstReportDate)}` : '',
    });
  }
  tiles.push({
    label: 'Last change',
    value: signed(company.lastChange.delta),
    detail: date(company.lastChange.date),
    color: deltaColor(colors, company.lastChange.delta),
  });

  return (
    <Card>
      <T variant="heading" accessibilityRole="header">At a glance</T>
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
  const changes: Change[] = useChanges().data.changes.filter((c) => c.companyId === company.id);
  const list = changes.length
    ? changes
    : [{ companyId: company.id, date: company.lastChange.date, delta: company.lastChange.delta, balanceAfter: company.holdings, sourceUrl: company.lastChange.sourceUrl }];
  const shown = expanded ? list : list.slice(0, 4);

  return (
    <Card style={{ gap: 0 }}>
      <SectionHeader
        title="Reported changes"
        action={list.length > 4 ? (expanded ? 'Show less' : `All ${list.length}`) : undefined}
        onAction={() => setExpanded(!expanded)}
      />
      {shown.map((change, i) => (
        <Touchable
          key={change.date + i}
          accessibilityRole={change.sourceUrl ? 'link' : undefined}
          accessibilityLabel={`${date(change.date)}, ${change.delta > 0 ? 'bought' : 'sold'} ${int(Math.abs(change.delta))} SOL, now ${int(change.balanceAfter)}${change.sourceUrl ? ', opens source' : ''}`}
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
  stat: { flex: 1, gap: 2, paddingVertical: space.md, paddingHorizontal: 10, borderRadius: 12 },
  evidenceLink: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rangeButton: { height: 32, minHeight: 32, minWidth: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  gridItem: { flexBasis: '47%', flexGrow: 1 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
});
