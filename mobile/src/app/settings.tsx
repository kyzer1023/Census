import { useRouter } from 'expo-router';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OutcomePill } from '../components/report';
import { BackButton, BadgePill, Card, Segmented, T, Touchable } from '../components/ui';
import { API_BASE } from '../data/api';
import { useSummary } from '../data/market';
import { date } from '../lib/format';
import { useTheme, type Appearance } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, appearance, setAppearance } = useTheme();
  const { data: summary, sample: summarySample } = useSummary();

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm }}>
        <BackButton label="Overview" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
      <View style={{ paddingHorizontal: space.xl }}>
        <T variant="largeTitle" accessibilityRole="header">Settings</T>
      </View>

      <View style={{ padding: space.lg, gap: space.lg }}>
        <Section title="APPEARANCE">
          <Segmented<Appearance>
            label="Appearance"
            value={appearance}
            onChange={setAppearance}
            options={[
              { value: 'system', label: 'System' },
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
          />
        </Section>

        <Section title="DATA">
          <Card style={{ paddingVertical: space.xs, gap: 0 }}>
            <Row label="Holdings and changes" value="CoinGecko API" />
            <Row label="Snapshot" value={`${date(summary.snapshotDate)}${summarySample ? ' (sample)' : ''}`} />
            <Row label="Coverage" value={`${summary.datasetCompanyCount} companies`} />
            <Row label="Census API" value={API_BASE === null ? 'Not configured (sample data)' : API_BASE || 'This site'} />
            <Row label="Filings" value="SEC EDGAR" />
            <Row label="Holdings and SOL price" value="CoinGecko API" />
            <Row label="Stake pool" value="Solana mainnet" />
            <View style={[styles.row, { minHeight: 44 }]}>
              <T>Data provided by</T>
              <Touchable
                accessibilityRole="link"
                accessibilityLabel="Data provided by CoinGecko, opens coingecko.com"
                onPress={() => Linking.openURL('https://www.coingecko.com')}
                style={{ justifyContent: 'center' }}
              >
                <T color={colors.link}>CoinGecko</T>
              </Touchable>
            </View>
          </Card>
        </Section>

        <Section title="WHAT THE LABELS MEAN">
          <Card>
            <View style={styles.badgeRow}>
              <BadgePill badge="verified" />
              <T style={{ flex: 1 }}>A team member checked this figure against the company's own filing. Figures without it are unchecked by a person.</T>
            </View>
            <View style={styles.badgeRow}>
              <BadgePill badge="reported" />
              <T style={{ flex: 1 }}>As recorded by CoinGecko, with its source link. Not yet checked by us.</T>
            </View>
            <View style={styles.badgeRow}>
              <OutcomePill outcome="pass" />
              <T style={{ flex: 1 }}>An automatic check confirmed the claim against its sources.</T>
            </View>
            <View style={styles.badgeRow}>
              <OutcomePill outcome="flag" />
              <T style={{ flex: 1 }}>The claim stays, but a check found something to look at. The evidence shows what.</T>
            </View>
            <View style={styles.badgeRow}>
              <OutcomePill outcome="unavailable" />
              <T style={{ flex: 1 }}>A source could not be reached, so that check did not run.</T>
            </View>
          </Card>
        </Section>

        <T variant="caption" muted style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Census shows what companies have reported. It is not financial advice. Reported dates can lag the actual trade.
        </T>
      </View>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <T variant="label" weight="semibold" muted accessibilityRole="header">{title}</T>
      {children}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
      <T>{label}</T>
      <T muted style={{ textAlign: 'right', flexShrink: 1 }}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 48 },
  badgeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
});
