import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { CompanyRow } from '../../components/CompanyRow';
import { Icon } from '../../components/Icon';
import { Notice } from '../../components/report';
import { Card, ScreenHeader, T } from '../../components/ui';
import { useCompanies } from '../../data/api';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts, radius, space } from '../../theme/tokens';

export default function CompaniesScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const load = useCompanies();
  const all = load.data?.companies ?? [];

  // Rendered in the order the API sends (DFDV first); search only narrows it.
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => c.company.name.toLowerCase().includes(q) || c.company.ticker.toLowerCase().includes(q));
  }, [all, query]);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} keyboardShouldPersistTaps="handled">
      <ScreenHeader eyebrow={all.length ? `${all.length} SOL TREASURY COMPANIES` : 'SOL TREASURY COMPANIES'} title="Companies" />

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
        {load.state === 'offline' ? (
          <Notice lines={["Can't reach the Census API, so only the bundled DFDV sample is listed."]} />
        ) : null}
      </View>

      <View style={{ padding: space.lg, paddingBottom: space.xxl, gap: space.sm }}>
        {load.state === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : rows.length ? (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {rows.map((item, i) => (
              <CompanyRow key={item.company.id} item={item} last={i === rows.length - 1} />
            ))}
          </Card>
        ) : (
          <Card>
            <T muted>{load.state === 'error' ? `Couldn't load companies: ${load.error}` : 'No companies match.'}</T>
          </Card>
        )}
        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Holdings are CoinGecko's reported SOL balances. Insights are checked against filings by the Census agent.
        </T>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 44, paddingHorizontal: space.md, borderRadius: radius.tile },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 16, height: 44 },
});
