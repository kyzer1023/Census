import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCompanies } from '../data/api';
import { groupByMonth, marketListFields, type Change, type MarketListFields } from '../data/market';
import type { CompanyListItem } from '../data/types';
import { dayPadded, date as fmtDate, groupDigits, int, monthHeading, signed } from '../lib/format';
import { runStatusLabel } from './report';
import { useTheme } from '../theme/ThemeProvider';
import { fonts, space } from '../theme/tokens';
import { Icon } from './Icon';
import { deltaColor, T, Touchable } from './ui';

/** Company names from /api/companies, falling back to the sample's names. */
export function useCompanyName() {
  const list = useCompanies().data?.companies ?? [];
  return (id: string) =>
    list.find((item) => item.company.id === id)?.company.name ?? marketListFields(id)?.name ?? id;
}

/* ---------- Timeline (Home, Activity) ---------- */

export function Timeline({ changes }: { changes: Change[] }) {
  const groups = groupByMonth(changes);
  return (
    <View style={{ gap: space.md }}>
      {groups.map((group) => (
        <View key={group.month}>
          <T variant="label" weight="semibold" muted accessibilityRole="header" style={{ marginBottom: 2 }}>
            {monthHeading(`${group.month}-01`)}
          </T>
          {group.items.map((change, i) => (
            <TimelineRow key={`${change.companyId}-${change.date}`} change={change} last={i === group.items.length - 1} />
          ))}
        </View>
      ))}
    </View>
  );
}

function TimelineRow({ change, last }: { change: Change; last: boolean }) {
  const { colors } = useTheme();
  const router = useRouter();
  const name = useCompanyName()(change.companyId);
  const soldOut = change.balanceAfter === 0 && change.delta < 0;
  const dot = change.delta > 0 ? colors.upFill : colors.downFill;

  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${fmtDate(change.date)}, ${name}, ${signed(change.delta)} SOL, now ${int(change.balanceAfter)} SOL`}
      onPress={() => router.push(`/company/${change.companyId}`)}
      style={styles.timelineRow}
    >
      <T variant="caption" muted tabular style={{ width: 28, paddingTop: 9 }}>{dayPadded(change.date)}</T>
      <View style={styles.rail}>
        <View style={[styles.railLine, { height: 12, backgroundColor: colors.border }]} />
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <View style={[styles.railLine, { flex: 1, backgroundColor: last ? 'transparent' : colors.border }]} />
      </View>
      <View style={styles.timelineBody}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="medium" lineHeight={20} numberOfLines={1}>{name}</T>
          <T variant="caption" muted tabular>
            Now {int(change.balanceAfter)} SOL{soldOut ? ' · sold everything' : ''}
          </T>
        </View>
        <T weight="semibold" lineHeight={20} tabular color={deltaColor(colors, change.delta)}>{signed(change.delta)}</T>
      </View>
    </Touchable>
  );
}

/* ---------- Company list rows (Companies, Watchlist) ---------- */

export function Avatar({ ticker }: { ticker: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.avatar, { backgroundColor: colors.surface2 }]}>
      <T color={colors.accentText} style={{ fontFamily: fonts.display, fontSize: 13 }}>{ticker.slice(0, 2).toUpperCase()}</T>
    </View>
  );
}

/** Two-letter monogram: ticker letters, or the name when the ticker is numeric. */
export function monogram(ticker: string, name: string) {
  const letters = ticker.replace(/[^A-Za-z]/g, '');
  return (letters.length >= 2 ? letters : name.replace(/[^A-Za-z]/g, '')).slice(0, 2);
}

/**
 * Original row layout (name, ticker and holdings, last change on the right) plus the
 * agent report status from /api/companies. Holdings prefer the live CoinGecko figure
 * from /api/companies; the last change comes from `market` (sample until served).
 */
export function CompanyRow({ item, market, last }: { item: CompanyListItem; market?: MarketListFields; last?: boolean }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { company, insightCount, checkOutcomes } = item;
  const holdings = item.holdings ? groupDigits(item.holdings.value) : market ? int(market.holdings) : null;
  const status = runStatusLabel(item.lastRunStatus, item.usingFixture);
  const flags = checkOutcomes.flag + checkOutcomes.fail;
  const change = market?.lastChange;
  const report = [insightCount ? `${insightCount} insights` : null, status, flags ? `${flags} flagged` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${company.name}, ${holdings ? `${holdings} SOL` : 'holdings unavailable'}${change ? `, latest change ${signed(change.delta)} on ${fmtDate(change.date)}` : ''}, ${report}`}
      onPress={() => router.push(`/company/${company.id}`)}
      style={[styles.companyRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
    >
      <Avatar ticker={monogram(company.ticker, company.name)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="medium" size={16} lineHeight={22} numberOfLines={1}>{company.name}</T>
        <T variant="caption" muted tabular numberOfLines={1}>
          {company.ticker} · {holdings ? `${holdings} SOL` : 'Holdings unavailable'}
        </T>
        <T variant="caption" color={flags ? colors.down : colors.muted} numberOfLines={1}>{report}</T>
      </View>
      {change ? (
        <View style={{ alignItems: 'flex-end' }}>
          <T weight="semibold" tabular color={deltaColor(colors, change.delta)}>{signed(change.delta)}</T>
          <T variant="caption" muted>{fmtDate(change.date)}</T>
        </View>
      ) : null}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  timelineRow: { flexDirection: 'row', alignItems: 'stretch', gap: space.md, minHeight: 56 },
  rail: { width: 10, alignItems: 'center' },
  railLine: { width: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  timelineBody: { flex: 1, minWidth: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  avatar: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  companyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
});
