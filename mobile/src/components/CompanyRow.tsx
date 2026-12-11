import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { CompanyListItem } from '../data/types';
import { useTheme } from '../theme/ThemeProvider';
import { fonts, space } from '../theme/tokens';
import { holdingsLine, runStatusLabel } from './report';
import { T, Touchable } from './ui';

/** Two-letter monogram from the ticker letters. */
function monogram(ticker: string, name: string) {
  const letters = ticker.replace(/[^A-Za-z]/g, '');
  return (letters.length >= 2 ? letters : name.replace(/[^A-Za-z]/g, '')).slice(0, 2).toUpperCase();
}

export function CompanyRow({ item, last }: { item: CompanyListItem; last?: boolean }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { company, insightCount, checkOutcomes } = item;
  const holdings = holdingsLine(item);
  const status = runStatusLabel(item.lastRunStatus, item.usingFixture);
  const flags = checkOutcomes.flag + checkOutcomes.fail;

  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${company.name}, ${holdings ?? 'holdings unavailable'}, ${status}, ${insightCount} insights`}
      onPress={() => router.push(`/company/${company.id}`)}
      style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.surface2 }]}>
        <T color={colors.accentText} style={{ fontFamily: fonts.display, fontSize: 13 }}>
          {monogram(company.ticker, company.name)}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="medium" size={16} lineHeight={22} numberOfLines={1}>{company.name}</T>
        <T variant="caption" muted tabular numberOfLines={2}>
          {company.ticker}{holdings ? ` · ${holdings}` : ' · CoinGecko holdings unavailable'}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: 120 }}>
        <T variant="caption" weight="medium">{insightCount ? `${insightCount} insights` : status}</T>
        <T variant="caption" color={flags ? colors.down : colors.muted}>
          {flags ? `${flags} flagged` : insightCount ? status : ''}
        </T>
      </View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
  avatar: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
