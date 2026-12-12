import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCompanies } from '../data/api';
import { groupByMonth, marketListFields, type Change, type MarketListFields } from '../data/market';
import type { CompanyListItem } from '../data/types';
import { dayPadded, date as fmtDate, groupDigits, int, monthHeading, signed } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon } from './Icon';
import { deltaColor, T, Touchable } from './ui';

/** Company names from /api/companies, falling back to the sample's names. */
export function useCompanyName() {
  const list = useCompanies().data?.companies ?? [];
  return (id: string) =>
    list.find((item) => item.company.id === id)?.company.name ?? marketListFields(id)?.name ?? id;
}

/* ---------- Timeline (Market, Activity) ---------- */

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

/** Prioritize the balance. Show changes only when the user requests them. */
export function CompanyRow({ item, market, last, changes = false }: {
  item: CompanyListItem; market?: MarketListFields; last?: boolean; changes?: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const { company, holdings } = item;
  const amount = holdings ? groupDigits(holdings.value) : null;
  const change = changes && market?.lastChange;
  return (
    <Touchable accessibilityRole="link" onPress={() => router.push(`/company/${company.id}`)}
      style={[styles.companyRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T weight="medium" numberOfLines={2}>{company.name}</T>
        <T variant="caption" muted>{company.ticker}{item.insightCount > 0 ? ' · Report' : ''}</T>
      </View>
      {change ? (
        <View style={{ alignItems: 'flex-end' }}>
          <T weight="semibold" tabular color={deltaColor(colors, change.delta)}>{signed(change.delta)} SOL</T>
          <T variant="caption" muted>{fmtDate(change.date)}</T>
        </View>
      ) : <T weight="semibold" tabular>{!changes && amount ? `${amount} SOL` : '—'}</T>}
      <Icon name="forward" size={16} color={colors.muted} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  timelineRow: { flexDirection: 'row', alignItems: 'stretch', gap: space.md, minHeight: 56 },
  rail: { width: 10, alignItems: 'center' },
  railLine: { width: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  timelineBody: { flex: 1, minWidth: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  companyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
});
