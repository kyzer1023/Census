import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StepChart } from '../../components/charts';
import { Icon } from '../../components/Icon';
import { BackButton, BadgePill, Card, deltaColor, Eyebrow, SectionHeader, T, Tile, Touchable } from '../../components/ui';
import { changesFor, getCompany, perShare, summary, type Company, type Point } from '../../data';
import { compact, date, dayMonth, int, monthYear, percent, signed } from '../../lib/format';
import { useWatchlist } from '../../state/watchlist';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

type Range = '3M' | '6M' | '1Y' | 'All';
const RANGE_DAYS: Record<Range, number | null> = { '3M': 91, '6M': 182, '1Y': 365, All: null };

export default function CompanyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const company = getCompany(String(id));

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/companies'));

  if (!company) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + space.md, padding: space.xl, gap: space.md, backgroundColor: colors.bg }}>
        <BackButton label="Companies" onPress={goBack} />
        <T variant="heading">Company not found</T>
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <TopBar company={company} onBack={goBack} />
      <Hero company={company} />
      <View style={{ padding: space.lg, gap: space.md }}>
        {company.finding ? <KeyFinding company={company} /> : null}
        {company.history ? <Holdings history={company.history} name={company.name} /> : null}
        <AtAGlance company={company} />
        {company.plainEnglish ? (
          <Tile style={{ padding: space.lg, gap: 6, borderRadius: 16 }}>
            <T variant="caption" muted>In plain English · written from the figures above</T>
            <T>{company.plainEnglish}</T>
          </Tile>
        ) : null}
        <ReportedChanges company={company} />
        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Data: CoinGecko public treasury API · company filings. Not financial advice.
        </T>
      </View>
    </ScrollView>
  );
}

function TopBar({ company, onBack }: { company: Company; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isWatched, toggle } = useWatchlist();
  const watched = isWatched(company.id);
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
      <BackButton label="Companies" onPress={onBack} />
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={watched ? `Remove ${company.shortName} from watchlist` : `Add ${company.shortName} to watchlist`}
        accessibilityState={{ selected: watched }}
        onPress={() => toggle(company.id)}
        style={[styles.star, { backgroundColor: watched ? colors.accentTint : colors.surface2 }]}
      >
        <Icon name="star" size={20} color={watched ? colors.accentText : colors.muted} filled={watched} />
      </Touchable>
    </View>
  );
}

function Hero({ company }: { company: Company }) {
  const { colors } = useTheme();
  const { delta } = company.lastChange;
  const meta = [
    company.usdValue ? `≈ $${compact(company.usdValue, 1)}` : null,
    `holdings as of ${date(company.holdingsDate)}`,
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ paddingHorizontal: space.xl, paddingTop: space.xs, gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T variant="caption" muted>{company.ticker}{company.exchange ? ` · ${company.exchange}` : ''}</T>
        <BadgePill badge={company.badge} />
      </View>
      <T variant="title" accessibilityRole="header">{company.name}</T>
      <T variant="largeTitle" tabular>{int(company.holdings)} SOL</T>
      <T variant="caption" muted>
        {meta} · <T variant="caption" color={deltaColor(colors, delta)} tabular>{signed(delta)} last change</T>
      </T>
    </View>
  );
}

function KeyFinding({ company }: { company: Company }) {
  const { colors } = useTheme();
  const router = useRouter();
  const finding = company.finding!;
  const m = perShare(finding);
  const range = `${dayMonth(finding.from.date)} → ${date(finding.to.date)}`.toUpperCase();
  const solUp = m.solChange > 0;
  const perShareDown = m.perShareChange < 0;

  return (
    <Card>
      <Eyebrow color={colors.accentText}>KEY FINDING · {range}</Eyebrow>
      <T variant="title" size={26} lineHeight={30} accessibilityRole="header">
        {solUp ? 'More SOL, ' : 'Less SOL, '}
        <T variant="title" size={26} lineHeight={30} color={deltaColor(colors, m.perShareChange)}>
          {perShareDown ? (solUp ? 'but less per share.' : 'and less per share.') : 'and more per share.'}
        </T>
      </T>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Stat
          label="SOL held"
          value={percent(m.solChange)}
          valueColor={deltaColor(colors, m.solChange)}
          detail={`${compact(finding.from.sol)} → ${compact(finding.to.sol)}`}
        />
        <Stat
          label="Shares"
          value={percent(m.sharesChange)}
          valueColor={colors.text}
          detail={`${compact(finding.from.adjustedShares, 1)} → ${compact(finding.to.adjustedShares, 1)}`}
        />
        <Stat
          label="SOL / share"
          value={percent(m.perShareChange)}
          valueColor={deltaColor(colors, m.perShareChange)}
          detail={`${m.before.toFixed(4).replace(/^0/, '')} → ${m.after.toFixed(4).replace(/^0/, '')}`}
          tint={perShareDown ? colors.downTint : colors.upTint}
        />
      </View>
      <Touchable
        accessibilityRole="link"
        onPress={() => router.push(`/evidence/${company.id}`)}
        style={styles.evidenceLink}
      >
        <T weight="semibold" color={colors.link}>See evidence and math</T>
        <Icon name="forward" size={18} color={colors.link} strokeWidth={2.5} />
      </Touchable>
    </Card>
  );
}

function Stat({ label, value, valueColor, detail, tint }: {
  label: string; value: string; valueColor: string; detail: string; tint?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: tint ?? colors.surface2 }]}>
      <T variant="caption" muted={!tint}>{label}</T>
      <T variant="heading" size={22} lineHeight={28} tabular color={valueColor}>{value}</T>
      <T variant="caption" muted={!tint} tabular>{detail}</T>
    </View>
  );
}

function Holdings({ history, name }: { history: Point[]; name: string }) {
  const { colors } = useTheme();
  const [range, setRange] = useState<Range>('1Y');
  const points = useMemo(() => clip(history, RANGE_DAYS[range], summary.snapshotDate), [history, range]);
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

function AtAGlance({ company }: { company: Company }) {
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

function ReportedChanges({ company }: { company: Company }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const changes = changesFor(company.id);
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
