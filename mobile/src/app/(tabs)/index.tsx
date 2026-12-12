import { useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '../../components/Icon';
import { ReportNotice, Warning } from '../../components/report';
import { Card, T, Touchable } from '../../components/ui';
import { useCompanyReport } from '../../data/api';
import { findingTitle, perShareFinding, sign, signedDisplay } from '../../data/figures';
import { date } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { dark, radius, space } from '../../theme/tokens';

export default function HomeScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const load = useCompanyReport('dfdv');
  const report = load.data?.report;
  const finding = report && perShareFinding(report.insights, report.figures);
  const lead = finding?.insight ?? report?.insights[0];
  const direction = finding && sign(finding.change.value);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.xl, paddingTop: insets.top + space.lg, gap: space.xl }}>
      <View style={styles.row}>
        <Icon name="brand" size={34} color={colors.accent} strokeWidth={2.5} />
        <T variant="title" accessibilityRole="header" style={{ flex: 1 }}>Census</T>
        <Touchable accessibilityRole="button" accessibilityLabel="Settings and data sources"
          onPress={() => router.push('/settings')} style={styles.settings}>
          <Icon name="settings" color={colors.muted} />
        </Touchable>
      </View>

      {load.state === 'loading' ? <ActivityIndicator color={colors.accent} /> : lead && report ? (
        <>
          <View style={styles.feature}>
            <View pointerEvents="none" style={styles.art}>
              <Svg width={400} height={400}>
                {[68, 96, 128, 165, 199].map((r) =>
                  <Circle key={r} cx={200} cy={200} r={r} stroke="#528DD9" strokeOpacity={0.3} fill="none" />)}
              </Svg>
            </View>
            <T color={dark.accentText} weight="semibold">{report.company.ticker} · {report.company.name}</T>
            <T variant={finding ? 'largeTitle' : 'heading'} accessibilityRole="header" color={dark.text}
              style={{ maxWidth: 420 }}>{finding ? findingTitle(finding) : lead.claim}</T>
            {finding ? (
              <View style={{ gap: 4 }}>
                <T variant="figure" size={46} lineHeight={54} tabular
                  color={direction === -1 ? dark.down : direction === 1 ? dark.up : dark.text}>
                  {signedDisplay(finding.change)}
                </T>
                <T color={dark.text}>Gross SOL per {finding.shareBasis} share</T>
                {finding.sol.start.measuredAt && finding.sol.end.measuredAt ? (
                  <T variant="caption" color="#B6C9E5">
                    {date(finding.sol.start.measuredAt)} – {date(finding.sol.end.measuredAt)}
                  </T>
                ) : null}
              </View>
            ) : null}
            <Warning insight={lead} inverse />
            <Touchable accessibilityRole="link" onPress={() => router.push('/company/dfdv')}
              style={[styles.row, styles.action]}>
              <T color="#112440" weight="semibold">{finding ? 'See why' : 'Open report'}</T>
              <Icon name="forward" color="#112440" size={18} />
            </Touchable>
          </View>
          <ReportNotice load={load.state} response={{ ...load.data!, generatedAt: report.generatedAt }} />
        </>
      ) : (
        <Card>
          <T>The featured report is unavailable.</T>
          <Touchable accessibilityRole="button" onPress={load.reload}><T color={colors.link}>Try again</T></Touchable>
        </Card>
      )}

      <View>
        <T variant="heading" accessibilityRole="header" style={{ marginBottom: space.sm }}>Explore</T>
        {([
          ['market', 'Market overview', 'insights'],
          ['activity', 'Recent activity', 'activity'],
        ] as const).map(([path, title, icon]) => (
          <Touchable key={path} accessibilityRole="link" onPress={() => router.push('/' + path)}
            style={[styles.row, styles.explore, { borderBottomColor: colors.border }]}>
            <Icon name={icon} color={colors.accentText} size={22} />
            <T weight="medium" style={{ flex: 1 }}>{title}</T>
            <Icon name="forward" color={colors.muted} size={18} />
          </Touchable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  settings: { width: 44, alignItems: 'center', justifyContent: 'center' },
  feature: { backgroundColor: '#102445', padding: space.xl, paddingVertical: space.xxl,
    borderRadius: radius.hero, gap: space.xl, overflow: 'hidden' },
  art: { position: 'absolute', right: -232, bottom: -82 },
  action: { alignSelf: 'flex-start', paddingHorizontal: space.lg, backgroundColor: '#EEF5FF', borderRadius: radius.tile },
  explore: { gap: space.md, minHeight: 62, borderBottomWidth: StyleSheet.hairlineWidth },
});
