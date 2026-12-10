import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { companyName, groupByMonth, type Change, type Company } from '../data';
import { dayPadded, date as fmtDate, int, monthHeading, signed } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { fonts, space } from '../theme/tokens';
import { Icon } from './Icon';
import { deltaColor, T, Touchable } from './ui';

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
  const name = companyName(change.companyId);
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
export function monogram(company: Company) {
  const letters = company.ticker.replace(/[^A-Za-z]/g, '');
  return (letters.length >= 2 ? letters : company.name.replace(/[^A-Za-z]/g, '')).slice(0, 2);
}

export function CompanyRow({ company, last }: { company: Company; last?: boolean }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { delta, date } = company.lastChange;
  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${company.name}, ${int(company.holdings)} SOL, latest change ${signed(delta)} on ${fmtDate(date)}`}
      onPress={() => router.push(`/company/${company.id}`)}
      style={[styles.companyRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
    >
      <Avatar ticker={monogram(company)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T weight="medium" size={16} lineHeight={22} numberOfLines={1} style={{ flexShrink: 1 }}>{company.name}</T>
          {company.badge === 'verified' ? (
            <View accessibilityLabel="Verified" accessible>
              <Icon name="check" size={14} color={colors.accentText} strokeWidth={3} />
            </View>
          ) : null}
        </View>
        <T variant="caption" muted tabular numberOfLines={1}>{company.ticker} · {int(company.holdings)} SOL</T>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <T weight="semibold" tabular color={deltaColor(colors, delta)}>{signed(delta)}</T>
        <T variant="caption" muted>{fmtDate(date)}</T>
      </View>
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
