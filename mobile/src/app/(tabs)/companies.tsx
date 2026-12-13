import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '../../components/Icon';
import { CompanyRow } from '../../components/rows';
import { Notice } from '../../components/report';
import { Card, ScreenHeader, Segmented, T, Touchable } from '../../components/ui';
import { useCompanies } from '../../data/api';
import { isQuiet, useSummary } from '../../data/market';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts, radius, space } from '../../theme/tokens';

type Direction = 'all' | 'bought' | 'sold' | 'quiet';
type Sort = 'largest' | 'recent';

export default function CompaniesScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<Direction>('all');
  const [filters, setFilters] = useState(false);
  const [sort, setSort] = useState<Sort>('largest');

  const load = useCompanies();
  const summaryLoad = useSummary();
  const summary = summaryLoad.data;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = (load.data?.companies ?? []).map((item) => ({ item, market: summary?.listing[item.company.id] }));
    if (q) list = list.filter(({ item: { company: c } }) => c.name.toLowerCase().includes(q) || c.ticker.toLowerCase().includes(q));
    if (direction === 'bought') list = list.filter(({ market }) => market?.lastChange && market.lastChange.delta > 0);
    if (direction === 'sold') list = list.filter(({ market }) => market?.lastChange && market.lastChange.delta < 0);
    if (direction === 'quiet') list = list.filter(({ market }) => summary && market?.lastChange && isQuiet(market.lastChange.date, summary.snapshotDate));
    if (sort === 'recent') {
      list = [...list].sort((a, b) => (b.market?.lastChange?.date ?? '').localeCompare(a.market?.lastChange?.date ?? ''));
    }
    return list;
  }, [load.data, query, direction, sort, summary]);

  const showChanges = sort === 'recent' || direction !== 'all';
  const active = showChanges;
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} keyboardShouldPersistTaps="handled">
      <ScreenHeader
        title="Companies"
        right={
          <Touchable
            accessibilityRole="button"
            accessibilityState={{ expanded: filters }}
            onPress={() => setFilters(!filters)}
            style={[styles.sort, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Icon name="sort" size={16} color={colors.text} />
            <T variant="label" color={active ? colors.link : colors.text}>{active ? 'Filters on' : 'Filters'}</T>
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

        {filters ? (
          <View style={{ gap: space.md }}>

            <Segmented<Direction>
              label="Filter by latest change"
              value={direction}
              onChange={setDirection}
              options={[
                { value: 'all', label: 'All' },
                { value: 'bought', label: 'Added' },
                { value: 'sold', label: 'Reduced' },
                { value: 'quiet', label: 'Quiet' },
              ]}
            />
            <Segmented<Sort> label="Sort companies" value={sort} onChange={setSort} options={[
              { value: 'largest', label: 'Holdings' }, { value: 'recent', label: 'Most recent' },
            ]} />
            <T variant="caption" muted>Quiet means no reported change in 90 days.</T>
          </View>
        ) : null}
      </View>

      <View style={{ padding: space.lg, paddingBottom: space.xxl, gap: space.sm }}>
        {load.state === 'offline' ? (
          <Notice lines={["Can't reach the Census API, so only the sample company is listed."]} />
        ) : null}
        {showChanges && !summary ? <T muted>{summaryLoad.state === 'loading' ? 'Loading reported changes…' : 'Reported changes unavailable.'}</T> : null}
        <View style={styles.listHeader}>
          <T variant="caption" muted>{rows.length} {rows.length === 1 ? 'company' : 'companies'}</T>
          <T variant="caption" muted>{showChanges ? 'Last change' : 'Holdings'}</T>
        </View>

        {rows.length ? (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {rows.map(({ item, market }, i) => (
              <CompanyRow changes={showChanges} key={item.company.id} item={item} market={market} last={i === rows.length - 1} />
            ))}
          </Card>
        ) : (
          <Card>
            <T muted>
              {load.state === 'loading' ? 'Loading companies…' : 'No companies match.'}
            </T>
          </Card>
        )}

        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          {showChanges ? 'Changes recorded by CoinGecko' : 'Holdings reported by CoinGecko'}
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
