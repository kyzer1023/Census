import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '../../components/Icon';
import { CompanyRow } from '../../components/rows';
import { Card, Chip, ScreenHeader, Segmented, T, Touchable } from '../../components/ui';
import { companiesBySize, isQuiet, summary, type Coin } from '../../data';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts, radius, space } from '../../theme/tokens';

type Direction = 'all' | 'bought' | 'sold' | 'quiet';
type Sort = 'largest' | 'recent';

export default function CompaniesScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [coin, setCoin] = useState<Coin>('SOL');
  const [direction, setDirection] = useState<Direction>('all');
  const [sort, setSort] = useState<Sort>('largest');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = companiesBySize().filter((c) => c.coin === coin);
    if (q) list = list.filter((c) => c.name.toLowerCase().includes(q) || c.ticker.toLowerCase().includes(q));
    if (direction === 'bought') list = list.filter((c) => c.lastChange.delta > 0);
    if (direction === 'sold') list = list.filter((c) => c.lastChange.delta < 0);
    if (direction === 'quiet') list = list.filter((c) => isQuiet(c));
    if (sort === 'recent') list = [...list].sort((a, b) => b.lastChange.date.localeCompare(a.lastChange.date));
    return list;
  }, [query, coin, direction, sort]);

  const total = coin === 'Other' ? 0 : summary.coinCounts[coin];

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} keyboardShouldPersistTaps="handled">
      <ScreenHeader
        eyebrow={`${total} COMPANIES HOLD ${coin === 'Other' ? 'OTHER COINS' : coin}`}
        title="Companies"
        right={
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={sort === 'largest' ? 'Sort: largest holdings. Tap for most recent' : 'Sort: most recent. Tap for largest'}
            onPress={() => setSort(sort === 'largest' ? 'recent' : 'largest')}
            style={[styles.sort, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Icon name="sort" size={16} color={colors.text} />
            <T variant="label">{sort === 'largest' ? 'Largest' : 'Recent'}</T>
          </Touchable>
        }
      />

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md }}>
        <View style={[styles.search, { backgroundColor: colors.surface2 }]}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search company or ticker"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Search companies"
            autoCorrect={false}
            autoCapitalize="none"
            style={[styles.input, { color: colors.text }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          <Chip label={`SOL · ${summary.coinCounts.SOL}`} selected={coin === 'SOL'} onPress={() => setCoin('SOL')} />
          <Chip label={`BTC · ${summary.coinCounts.BTC}`} selected={coin === 'BTC'} onPress={() => setCoin('BTC')} />
          <Chip label={`ETH · ${summary.coinCounts.ETH}`} selected={coin === 'ETH'} onPress={() => setCoin('ETH')} />
          <Chip label="Other" selected={coin === 'Other'} onPress={() => setCoin('Other')} />
        </ScrollView>

        <Segmented<Direction>
          label="Filter by latest change"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'all', label: 'All' },
            { value: 'bought', label: 'Bought' },
            { value: 'sold', label: 'Sold' },
            { value: 'quiet', label: 'Quiet' },
          ]}
        />
      </View>

      <View style={{ padding: space.lg, paddingBottom: space.xxl, gap: space.sm }}>
        <View style={styles.listHeader}>
          <T variant="label" muted>{sort === 'largest' ? `BY ${coin} HELD` : 'MOST RECENT'}</T>
          <T variant="label" muted>Latest reported change</T>
        </View>

        {rows.length ? (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {rows.map((company, i) => (
              <CompanyRow key={company.id} company={company} last={i === rows.length - 1} />
            ))}
          </Card>
        ) : (
          <Card>
            <T muted>
              {coin !== 'SOL'
                ? `${coin} treasuries are not in this build yet. The first release covers SOL.`
                : 'No companies match.'}
            </T>
          </Card>
        )}

        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Showing {rows.length} of {total}. ✓ = Verified against a filing. Quiet = no reported change in 90 days.
        </T>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sort: { height: 44, paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 44, paddingHorizontal: space.md, borderRadius: radius.tile },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 16, height: 44 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs },
});
