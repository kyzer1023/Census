import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { MonthlyBars } from '../../components/charts';
import { Card, Chip, ScreenHeader, T, Touchable } from '../../components/ui';
import { companyName, summary, type Coin } from '../../data';
import { compact, date, signedCompact } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

export default function InsightsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [coin, setCoin] = useState<Coin>('SOL');
  const { monthlyNet, concentration, mnav } = summary;

  const peak = monthlyNet.values.indexOf(Math.max(...monthlyNet.values));
  const trough = monthlyNet.values.indexOf(Math.min(...monthlyNet.values));
  const top3 = concentration.shares.slice(0, 3).reduce((s, x) => s + x.share, 0);
  const maxMnav = Math.max(...mnav.map((m) => m.value));

  return (
    <ScrollView style={{ backgroundColor: colors.bg }}>
      <ScreenHeader eyebrow={`SOL TREASURIES · ${date(summary.snapshotDate).toUpperCase()}`} title="Insights" />

      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {(['SOL', 'BTC', 'ETH'] as const).map((c) => (
            <Chip key={c} label={c} selected={coin === c} onPress={() => setCoin(c)} />
          ))}
        </View>

        {coin !== 'SOL' ? (
          <Card>
            <T muted>{coin} insights are not in this build yet. The first release covers SOL.</T>
          </Card>
        ) : (
          <>
            <Card>
              <T variant="heading" accessibilityRole="header">Net SOL bought or sold</T>
              <T variant="caption" muted>Reported changes, by month, {monthlyNet.year}</T>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <T variant="caption" color={colors.up} tabular>▲ {signedCompact(monthlyNet.boughtTotal)} bought</T>
                <T variant="caption" color={colors.down} tabular>▼ {signedCompact(monthlyNet.soldTotal)} sold</T>
              </View>
              <MonthlyBars
                values={monthlyNet.values}
                label={`Monthly net SOL change in ${monthlyNet.year}: biggest add ${signedCompact(monthlyNet.values[peak])}, biggest drop ${signedCompact(monthlyNet.values[trough])}`}
                notes={{
                  [peak]: signedCompact(monthlyNet.values[peak]),
                  [trough]: [signedCompact(monthlyNet.values[trough]), monthlyNet.troughNote].filter(Boolean).join(' · '),
                }}
              />
            </Card>

            <Card>
              <T variant="heading" accessibilityRole="header">Who holds it</T>
              <T variant="caption" muted tabular>
                {compact(concentration.totalHeld, 1)} SOL across {summary.treasuryCount} companies
              </T>
              <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={concentration.shares.map((s) => `${s.label} ${Math.round(s.share * 100)}%`).join(', ')}
                style={{ flexDirection: 'row', height: 14, gap: 2 }}
              >
                {concentration.shares.map((s, i) => (
                  <View
                    key={s.label}
                    style={{
                      flex: s.share,
                      backgroundColor: colors.series[i] ?? colors.neutral,
                      borderTopLeftRadius: i === 0 ? 4 : 0,
                      borderBottomLeftRadius: i === 0 ? 4 : 0,
                      borderTopRightRadius: i === concentration.shares.length - 1 ? 4 : 0,
                      borderBottomRightRadius: i === concentration.shares.length - 1 ? 4 : 0,
                    }}
                  />
                ))}
              </View>
              <View style={styles.legend}>
                {concentration.shares.map((s, i) => (
                  <View key={s.label} style={styles.legendItem}>
                    <View style={[styles.swatch, { backgroundColor: colors.series[i] ?? colors.neutral }]} />
                    <T variant="caption" tabular>{s.label} · {Math.round(s.share * 100)}%</T>
                  </View>
                ))}
              </View>
              <T>The top 3 hold {Math.round(top3 * 100)}%, so one company's move shifts the total.</T>
            </Card>

            <Card>
              <T variant="heading" accessibilityRole="header">Stock price vs crypto held</T>
              <T variant="caption" muted>mNAV = company value ÷ crypto value · line at 1×</T>
              <View style={{ gap: space.sm }}>
                {mnav.map((m) => (
                  <Touchable
                    key={m.companyId}
                    accessibilityRole="link"
                    accessibilityLabel={`${companyName(m.companyId)}, mNAV ${m.value.toFixed(2)}`}
                    onPress={() => router.push(`/company/${m.companyId}`)}
                    style={{ justifyContent: 'center', gap: 4 }}
                  >
                    <View style={styles.between}>
                      <T variant="caption">{m.label}</T>
                      <T variant="caption" weight="semibold" tabular>{m.value.toFixed(2)}×</T>
                    </View>
                    <View style={[styles.track, { backgroundColor: colors.surface2 }]}>
                      <View
                        style={{
                          width: `${(m.value / maxMnav) * 100}%`,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: m.value < 1 ? colors.series[1] : colors.series[0],
                        }}
                      />
                      <View style={[styles.oneX, { left: `${(1 / maxMnav) * 100}%`, backgroundColor: colors.text }]} />
                    </View>
                  </Touchable>
                ))}
              </View>
              <T>
                Below 1× means the market values the company at less than the crypto it reports. {summary.mnavCount} of{' '}
                {summary.treasuryCount} have an mNAV in CoinGecko's data.
              </T>
            </Card>

            <Card>
              <T variant="heading" accessibilityRole="header">How fresh is the data?</T>
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <Fact value={`${summary.quiet.quietCount} / ${summary.treasuryCount}`} label="no reported change in 90 days" />
                <Fact value={`${summary.noCostBasisCount} / ${summary.treasuryCount}`} label="never disclosed what they paid" />
              </View>
            </Card>

            <T variant="caption" muted style={{ textAlign: 'center', paddingBottom: space.lg }}>
              Data: CoinGecko public treasury API. Not financial advice.
            </T>
          </>
        )}
      </View>
    </ScrollView>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 2, padding: space.md, borderRadius: 12, backgroundColor: colors.surface2 }}>
      <T variant="heading" size={24} lineHeight={28} tabular>{value}</T>
      <T variant="caption" muted>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  track: { height: 8, borderRadius: 4, position: 'relative' },
  oneX: { position: 'absolute', top: -3, width: 2, height: 14 },
});
