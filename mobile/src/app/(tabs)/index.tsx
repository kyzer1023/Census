import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { SplitBar, StepChart } from '../../components/charts';
import { Icon } from '../../components/Icon';
import { InsightCard, InsightRow, ReportNotice } from '../../components/report';
import { Timeline, useCompanyName } from '../../components/rows';
import {
  BadgePill,
  Card,
  deltaColor,
  Eyebrow,
  SampleNote,
  ScreenHeader,
  SectionHeader,
  T,
  Touchable,
} from '../../components/ui';
import { useCompanyReport, useInsights } from '../../data/api';
import { buyStreak, highlights, marketListFields, useChanges, useSummary, type Change } from '../../data/market';
import { date, dayMonth, int, signed, signedCompact } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

const GAP = 10;

// Original Home (highlights, Also moved, recent activity) from CoinGecko market data,
// then the agent's checked DFDV finding and latest insights from the report API.
// Market sections show a sample label until /api/summary and /api/changes are served.
const FEATURED = 'dfdv';

export default function HomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(340, width - 50);
  const [page, setPage] = useState(0);

  const nameOf = useCompanyName();
  const summaryLoad = useSummary();
  const changesLoad = useChanges();
  const summary = summaryLoad.data;
  const { changes, since: sinceIso } = changesLoad.data;
  const h = highlights(changes);
  const { flow } = h;
  const add = h.latestBigAdd;
  const sale = h.biggestSale;
  const addHistory = add ? marketListFields(add.companyId)?.history : undefined;
  const activeNames = summary.quiet.activeCompanyIds.map((id) => marketListFields(id)?.shortName ?? nameOf(id));
  const snapshot = date(summary.snapshotDate);
  const since = dayMonth(sinceIso);
  const marketSample = summaryLoad.sample || changesLoad.sample;

  const featured = useCompanyReport(FEATURED);
  const insights = useInsights();
  const report = featured.data?.report ?? null;
  const lead = report?.insights.find((i) => i.measure === 'gross_sol_per_adjusted_share') ?? report?.insights[0];
  const others = (insights.data?.items ?? []).filter(
    (item) => !(item.company.id === FEATURED && item.insight.id === lead?.id),
  );

  const cards: ReactNode[] = [];
  if (add) {
    cards.push(
      <Highlight
        key="add"
        width={cardWidth}
        eyebrow="LATEST BIG ADD"
        eyebrowColor={colors.up}
        badge="reported"
        title={nameOf(add.companyId)}
        figure={`${signed(add.delta)} SOL`}
        figureColor={colors.up}
        meta={`Reported ${date(add.date)} · now holds ${int(add.balanceAfter)} SOL`}
        onPress={() => router.push(`/company/${add.companyId}`)}
      >
        {addHistory ? (
          <StepChart points={addHistory} height={110} label={`${nameOf(add.companyId)} SOL holdings over time`} />
        ) : null}
      </Highlight>,
    );
  }
  if (sale) {
    const before = sale.balanceAfter - sale.delta;
    cards.push(
      <Highlight
        key="sale"
        width={cardWidth}
        eyebrow="BIGGEST SALE"
        eyebrowColor={colors.down}
        badge="reported"
        title={nameOf(sale.companyId)}
        figure={`${signed(sale.delta)} SOL`}
        figureColor={colors.down}
        meta={`Reported ${date(sale.date)}`}
        note={
          sale.balanceAfter === 0
            ? 'Sold its entire SOL treasury in one reported move, the largest exit in this dataset.'
            : 'The largest reported sale in this dataset.'
        }
        onPress={() => router.push(`/company/${sale.companyId}`)}
      >
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Holdings went from ${int(before)} SOL to ${int(sale.balanceAfter)} SOL`}
          style={{ gap: space.sm, marginTop: 6 }}
        >
          <BeforeAfter label="Before" value={before} max={before} color={colors.downFill} />
          <BeforeAfter label="After" value={sale.balanceAfter} max={before} color={colors.downFill} />
        </View>
      </Highlight>,
    );
  }
  cards.push(
    <Highlight
      key="net"
      width={cardWidth}
      eyebrow={`NET REPORTED CHANGE · SINCE ${since.toUpperCase()}`}
      badge="reported"
      title={`All ${summary.treasuryCount} SOL treasuries`}
      figure={`${signed(flow.net)} SOL`}
      figureColor={deltaColor(colors, flow.net)}
      meta={`${since} – ${snapshot} · ${flow.count} reports`}
      note={
        flow.net < 0 && flow.buyCount > flow.sellCount
          ? `More SOL left than came in, though ${flow.buyCount} of ${flow.count} reports were buys.` +
            (sale && Math.abs(sale.delta) > flow.added ? ' One sale outweighed them all.' : '')
          : `${flow.buyCount} of ${flow.count} reports were buys.`
      }
      onPress={() => router.push('/activity')}
    >
      <View style={{ gap: 6, marginTop: 8 }}>
        <SplitBar
          label={`Added ${signedCompact(flow.added)} SOL in ${flow.buyCount} reports, reduced ${signedCompact(flow.reduced)} SOL in ${flow.sellCount} reports`}
          parts={[
            { value: flow.added, color: colors.upFill },
            { value: Math.abs(flow.reduced), color: colors.downFill },
          ]}
        />
        <View style={styles.between}>
          <T variant="caption" color={colors.up} tabular>▲ {signedCompact(flow.added)} added · {flow.buyCount}</T>
          <T variant="caption" color={colors.down} tabular>▼ {signedCompact(flow.reduced)} reduced · {flow.sellCount}</T>
        </View>
      </View>
    </Highlight>,
  );
  cards.push(
    <Highlight
      key="quiet"
      width={cardWidth}
      eyebrow="GONE QUIET"
      badge="reported"
      title="Who still reports?"
      figure={`${summary.quiet.quietCount} of ${summary.treasuryCount}`}
      figureColor={colors.text}
      meta="SOL treasuries with no reported change in 90 days"
      note={`Across all ${summary.datasetCompanyCount} companies in CoinGecko's treasury data, the median last change was ${summary.medianDaysSinceLastChange} days ago.`}
      onPress={() => router.push('/companies')}
    >
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${summary.quiet.quietCount} quiet, ${summary.treasuryCount - summary.quiet.quietCount} active`}
        style={styles.squares}
      >
        {Array.from({ length: summary.treasuryCount }, (_, i) => (
          <View
            key={i}
            style={[
              styles.square,
              { backgroundColor: i < summary.quiet.quietCount ? colors.series[3] : colors.accent },
            ]}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 }}>
        <T variant="caption" muted>■ {summary.quiet.quietCount} quiet</T>
        <T variant="caption" color={colors.accentText}>■ {activeNames.length} active: {activeNames.join(', ')}</T>
      </View>
    </Highlight>,
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: space.xxl }}>
      <ScreenHeader
        eyebrow={`SOL TREASURIES · ${summary.treasuryCount} COMPANIES · ${snapshot.toUpperCase()}`}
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

      <View style={{ paddingTop: space.lg, gap: GAP }}>
        {marketSample ? (
          <View style={{ paddingHorizontal: space.lg }}>
            <SampleNote endpoint={summaryLoad.sample ? summaryLoad.endpoint : changesLoad.endpoint} snapshot={snapshot} />
          </View>
        ) : null}
        <ScrollView
          horizontal
          accessibilityLabel="Highlights, swipe for more"
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + GAP}
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: GAP }}
          scrollEventThrottle={16}
          onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / (cardWidth + GAP)))}
        >
          {cards}
        </ScrollView>
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {cards.map((_, i) => (
            <View
              key={i}
              style={[styles.dot, { width: i === page ? 18 : 6, backgroundColor: i === page ? colors.accent : colors.neutral }]}
            />
          ))}
        </View>
      </View>

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, gap: 22 }}>
        <View style={{ gap: GAP }}>
          <SectionHeader title="Also moved" action="All companies" onAction={() => router.push('/companies')} />
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {h.alsoMoved.map((change) => (
              <MovedTile key={change.companyId} change={change} changes={changes} />
            ))}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <SectionHeader title="Recent activity" action="See all" onAction={() => router.push('/activity')} />
          <Timeline changes={changes.slice(0, 6)} />
        </View>

        {/* Agent report sections (Kyzer's API) */}
        {featured.state === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : featured.data && report && lead ? (
          <View style={{ gap: GAP }}>
            <SectionHeader
              title="Checked finding"
              action="Full report"
              onAction={() => router.push(`/company/${report.company.id}`)}
            />
            <ReportNotice load={featured.state} response={{ ...featured.data, generatedAt: report.generatedAt }} />
            <InsightCard insight={lead} figures={report.figures} companyId={report.company.id} companyName={report.company.name} />
          </View>
        ) : (
          <Card>
            <T muted>The DFDV report isn't available yet. {featured.error ?? ''}</T>
          </Card>
        )}

        {others.length ? (
          <View style={{ gap: GAP }}>
            <SectionHeader title="Latest insights" action="All insights" onAction={() => router.push('/insights')} />
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              {others.slice(0, 5).map((item, i, list) => (
                <InsightRow key={`${item.company.id}-${item.insight.id}`} item={item} last={i === list.length - 1} />
              ))}
            </Card>
          </View>
        ) : null}

        <T variant="caption" muted style={{ textAlign: 'center' }}>
          Data by CoinGecko API · {snapshot}. Checked findings come from company filings, CoinGecko and Solana. Not financial advice.
        </T>
      </View>
    </ScrollView>
  );
}

function Highlight(props: {
  width: number;
  eyebrow: string;
  eyebrowColor?: string;
  badge: 'verified' | 'reported';
  title: string;
  figure: string;
  figureColor: string;
  meta: string;
  note?: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${props.eyebrow.toLowerCase()}. ${props.title}, ${props.figure}. ${props.meta}`}
      onPress={props.onPress}
      style={[styles.highlight, { width: props.width, backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.between}>
        <Eyebrow color={props.eyebrowColor}>{props.eyebrow}</Eyebrow>
        <BadgePill badge={props.badge} />
      </View>
      <View>
        <T variant="heading">{props.title}</T>
        <T variant="figure" tabular color={props.figureColor} adjustsFontSizeToFit numberOfLines={1}>
          {props.figure}
        </T>
        <T variant="caption" muted>{props.meta}</T>
      </View>
      {props.children}
      {props.note ? <T style={{ marginTop: 'auto' }}>{props.note}</T> : null}
    </Touchable>
  );
}

function BeforeAfter({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.between}>
        <T variant="caption" muted>{label}</T>
        <T variant="caption" tabular>{int(value)} SOL</T>
      </View>
      <View style={{ height: 12, borderRadius: 999, backgroundColor: colors.surface2, overflow: 'hidden' }}>
        <View style={{ height: 12, width: `${max ? (value / max) * 100 : 0}%`, backgroundColor: color }} />
      </View>
    </View>
  );
}

function MovedTile({ change, changes }: { change: Change; changes: Change[] }) {
  const { colors } = useTheme();
  const router = useRouter();
  const name = useCompanyName()(change.companyId);
  const shortName = marketListFields(change.companyId)?.shortName ?? name;
  const streak = buyStreak(changes, change.companyId);
  const story =
    change.delta < 0 && change.balanceAfter === 0
      ? 'Sold all of its SOL'
      : change.delta > 0 && streak > 1
        ? `${ordinal(streak)} weekly add in a row`
        : change.delta > 0
          ? 'Added SOL'
          : 'Reduced SOL';
  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${name}, ${signed(change.delta)} SOL, ${story}, ${date(change.date)}`}
      onPress={() => router.push(`/company/${change.companyId}`)}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <T variant="caption" muted numberOfLines={1}>
        {shortName} · Reported
      </T>
      <T variant="heading" size={24} lineHeight={28} tabular color={deltaColor(colors, change.delta)}>
        {signed(change.delta)}
      </T>
      <T variant="caption">{story}</T>
      <T variant="caption" muted>{date(change.date)}</T>
    </Touchable>
  );
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  roundButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  highlight: { minHeight: 336, gap: 10, padding: 18, borderWidth: 1, borderRadius: radius.hero },
  squares: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  square: { width: 20, height: 20, borderRadius: 4 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  tile: { flex: 1, gap: 4, padding: 14, borderWidth: 1, borderRadius: radius.card },
});
