import { useRouter } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { DEMO, type Load } from '../data/api';
import { OUTCOME_LABEL, TOOL_LABEL, perShareFinding, signedDisplay, worstOutcome, type FigureMap } from '../data/figures';
import type { CheckOutcome, CompanyReportResponse, Insight, UnavailableTool } from '../data/types';
import { dateTime } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Icon } from './Icon';
import { T, Touchable } from './ui';

export function OutcomePill({ outcome, label }: { outcome: CheckOutcome; label?: string }) {
  const { colors } = useTheme();
  const style =
    outcome === 'fail'
      ? { backgroundColor: colors.downTint, borderColor: colors.downTint, color: colors.down }
      : outcome === 'flag'
        ? { backgroundColor: 'transparent', borderColor: colors.down, color: colors.down }
        : { backgroundColor: 'transparent', borderColor: colors.border, color: colors.muted };
  const mark = outcome === 'pass' ? '✓ ' : outcome === 'flag' ? '! ' : outcome === 'fail' ? '✕ ' : '– ';
  return (
    <View style={[styles.pill, { backgroundColor: style.backgroundColor, borderColor: style.borderColor }]}>
      <T variant="caption" color={style.color}>{mark}{label ?? OUTCOME_LABEL[outcome]}</T>
    </View>
  );
}

export function Attribution({ attribution }: { attribution: { text: string; url: string } }) {
  const { colors } = useTheme();
  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${attribution.text}, opens source`}
      onPress={() => Linking.openURL(attribution.url)}
      style={{ minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start' }}
    >
      <T variant="caption" color={colors.link}>{attribution.text}</T>
    </Touchable>
  );
}

function unavailableText(tools: UnavailableTool[]) {
  return tools.map((t) => `${TOOL_LABEL[t.tool]} (${t.error.code.replace('_', ' ')})`).join(', ');
}

/**
 * Explains where the report came from: the API, the bundled fixture, a failed run,
 * or tools that were unavailable. Renders nothing for a clean live report.
 */
export function ReportNotice({ load, response }: {
  load: Load<unknown>['state'];
  response: Pick<CompanyReportResponse, 'usingFixture' | 'lastRunStatus' | 'lastRunAt' | 'lastRunError' | 'unavailableTools'> & {
    generatedAt?: string | null;
  };
}) {
  const lines: string[] = [];
  if (load === 'offline') {
    lines.push("Can't reach the Census API, so this is the bundled sample report.");
  } else if (response.usingFixture && !DEMO) {
    lines.push('Sample report. The first live run has not completed yet.');
  }
  if (response.lastRunStatus === 'running') lines.push('A new run is in progress.');
  if (response.lastRunStatus === 'failed') {
    lines.push(
      `The latest run${response.lastRunAt ? ` (${dateTime(response.lastRunAt)})` : ''} failed` +
        `${response.lastRunError ? `: ${response.lastRunError.message}` : ''}. Showing the last completed report.`,
    );
  }
  if (response.unavailableTools.length) lines.push(`Unavailable on the last run: ${unavailableText(response.unavailableTools)}.`);
  if (response.generatedAt && lines.length) lines.push(`Report generated ${dateTime(response.generatedAt)}.`);
  if (!lines.length) return null;
  return <Notice lines={lines} />;
}

export function Notice({ lines }: { lines: string[] }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="summary" style={[styles.notice, { backgroundColor: colors.surface2 }]}>
      <View style={{ paddingTop: 2 }}>
        <Icon name="info" size={18} color={colors.accentText} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {lines.map((line) => (
          <T key={line} variant="caption">{line}</T>
        ))}
      </View>
    </View>
  );
}

export function Warning({ insight, inverse = false }: { insight: Insight; inverse?: boolean }) {
  const { colors } = useTheme();
  const outcome = worstOutcome(insight);
  if (outcome === 'pass') return null;
  const label = insight.freshness?.outcome === 'flag' ? 'Stale data'
    : insight.period.kind === 'current' && (!insight.freshness || insight.freshness.outcome === 'unavailable') ? 'Date unconfirmed'
    : outcome === 'unavailable' ? 'Check unavailable' : 'Check flagged';
  return <T variant="caption" weight="semibold" color={inverse ? '#FFCF84' : outcome === 'unavailable' ? colors.muted : colors.down}>{label}</T>;
}

export function InsightRow({ insight, companyId, figures, last }: {
  insight: Insight; companyId: string; figures: FigureMap; last: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const gross = perShareFinding([insight], figures);
  const net = insight.measure === 'net_sol_per_share_constant_price';
  const reported = net && insight.figureIds.length === 1 ? figures[insight.figureIds[0]] : undefined;
  const value = gross?.change ?? (reported?.unit === 'percent' ? reported : undefined);
  const ratio = insight.measure === 'filing_ratio' ? insight.figureIds.map(id => figures[id]).find(f => f?.measure === 'filing_ratio') : undefined;
  const title = ratio?.label ?? (gross ? `Gross SOL per ${gross.shareBasis} share` : net ? 'Net SOL per share' : insight.measureLabel);
  return (
    <Touchable accessibilityRole="link"
      onPress={() => router.push({ pathname: '/evidence/[id]', params: { id: companyId, insight: insight.id } })}
      style={[styles.insightRow, !last && { borderBottomColor: colors.border, borderBottomWidth: 1 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <T weight="medium">{title}</T>
        {ratio && insight.period.kind === 'historical' ? <T variant="caption" muted>SEC balance sheet · {insight.period.dates[0]}</T> : null}
        {net ? <T variant="caption" muted>Company-reported · constant SOL price</T> : null}
        <Warning insight={insight} />
      </View>
      {ratio ? <T variant="heading" size={18} tabular>{ratio.display}</T> : null}
      {value ? <T variant="heading" size={18} tabular>{signedDisplay(value)}</T> : null}
      <Icon name="forward" color={colors.muted} size={18} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.chip, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 1 },
  notice: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.tile },
  insightRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, minHeight: 66 },
});
