import { useRouter } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import type { Load } from '../data/api';
import {
  attributionFor,
  CHECK_LABEL,
  checksFor,
  citedFigures,
  inputsOf,
  isVerified,
  worstOutcome,
  OUTCOME_LABEL,
  TOOL_LABEL,
  type FigureMap,
} from '../data/figures';
import type {
  CheckOutcome,
  CompanyListItem,
  CompanyReportResponse,
  Figure,
  InputFigure,
  Insight,
  InsightFeedItem,
  RunStatus,
  UnavailableTool,
} from '../data/types';
import { date, dateTime, groupDigits } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Icon } from './Icon';
import { Card, Eyebrow, T, Tag, Touchable, VerifiedBadge } from './ui';

/* ---------- Check outcomes ---------- */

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

/** One pill per check, e.g. "✓ Matches CoinGecko". */
export function CheckPills({ insight }: { insight: Insight }) {
  return (
    <View style={styles.wrap}>
      {insight.checks.map((c) => (
        <OutcomePill key={c.check} outcome={c.outcome} label={CHECK_LABEL[c.check] ?? c.check} />
      ))}
    </View>
  );
}

/* ---------- Figures ---------- */

/** The dates that apply to an input, kept separate: disclosure vs quote vs on-chain read. */
export function figureDates(figure: InputFigure): string {
  switch (figure.sourceKind) {
    case 'filing':
      return [`As of ${date(figure.measuredAt)}`, figure.publishedAt ? `filed ${date(figure.publishedAt)}` : null]
        .filter(Boolean)
        .join(' · ');
    case 'coingecko_price':
      return `SOL quote at ${dateTime(figure.measuredAt)}`;
    case 'coingecko_treasury':
      return [`As of ${date(figure.measuredAt)}`, figure.publishedAt ? `fetched ${dateTime(figure.publishedAt)}` : null]
        .filter(Boolean)
        .join(' · ');
    case 'onchain':
      return `Read on-chain ${dateTime(figure.measuredAt)}`;
  }
}

/** A figure as the backend sent it: label, display text, dates, badges and attribution. */
export function FigureRow({ figure, figures, insight, last }: {
  figure: Figure;
  figures: FigureMap;
  insight?: Insight;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const attribution = attributionFor(figure, figures);
  const flagged = insight ? checksFor(insight, figure.id).filter((c) => c.outcome === 'flag' || c.outcome === 'fail') : [];

  return (
    <View style={[styles.figureRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
      <View style={styles.between}>
        <T variant="caption" muted style={{ flex: 1 }}>{figure.label}</T>
        {isVerified(figure) ? <VerifiedBadge /> : null}
      </View>
      <T variant="heading" tabular>{figure.display}</T>
      {figure.kind === 'input' ? (
        <T variant="caption" muted>{figureDates(figure)}</T>
      ) : (
        <>
          <T variant="caption" muted>Calculated: {figure.formula}</T>
          {inputsOf(figure, figures).map((input) => (
            <T key={input.id} variant="caption" muted>{input.label}: {figureDates(input)}</T>
          ))}
        </>
      )}
      <View style={styles.wrap}>
        {figure.kind === 'input' && figure.reportedBy ? <Tag label={`Reported by ${figure.reportedBy}`} /> : null}
        {figure.kind === 'input' && figure.scope === 'pool_wide' ? <Tag label="Pool-wide" /> : null}
      </View>
      {attribution ? <Attribution attribution={attribution} /> : null}
      {flagged.map((c) => (
        <View key={c.check} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <OutcomePill outcome={c.outcome} />
          <T variant="caption" style={{ flex: 1 }}>{c.summary}</T>
        </View>
      ))}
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

/* ---------- Insight card ---------- */

export function InsightCard({ insight, figures, companyId, companyName }: {
  insight: Insight;
  figures: FigureMap;
  companyId: string;
  companyName?: string;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const cited = citedFigures(insight, figures);
  const period =
    insight.period.kind === 'historical'
      ? insight.period.dates.map(date).join(' → ')
      : 'Current';

  return (
    <Card>
      <View style={styles.between}>
        <Eyebrow color={colors.accentText}>{insight.measureLabel.toUpperCase()}</Eyebrow>
      </View>
      <T variant="caption" muted>
        {companyName ? `${companyName} · ` : ''}{period}
      </T>
      <T variant="heading" accessibilityRole="header">{insight.claim}</T>
      {insight.reportedBy ? (
        <View style={styles.wrap}>
          <Tag label={`Company-reported: ${insight.reportedBy}`} />
        </View>
      ) : null}
      <View>
        {cited.map((figure, i) => (
          <FigureRow key={figure.id} figure={figure} figures={figures} insight={insight} last={i === cited.length - 1} />
        ))}
      </View>
      <CheckPills insight={insight} />
      <Touchable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/evidence/[id]', params: { id: companyId, insight: insight.id } })}
        style={styles.evidenceLink}
      >
        <T weight="semibold" color={colors.link}>See evidence</T>
        <Icon name="forward" size={18} color={colors.link} strokeWidth={2.5} />
      </Touchable>
    </Card>
  );
}

/* ---------- Run status ---------- */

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
  } else if (response.usingFixture) {
    lines.push('Showing the sample report. The first live run has not completed yet.');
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

export function runStatusLabel(status: RunStatus, usingFixture: boolean): string {
  if (usingFixture) return 'Sample report';
  switch (status) {
    case 'completed': return 'Report ready';
    case 'running': return 'Updating';
    case 'failed': return 'Last run failed';
    case 'never_run': return 'No report yet';
  }
}

/** One line for list rows: CoinGecko holdings with its fetch time. */
export function holdingsLine(item: CompanyListItem): string | null {
  if (!item.holdings) return null;
  return `${groupDigits(item.holdings.value)} SOL · fetched ${dateTime(item.holdings.fetchedAt)}`;
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.chip, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  figureRow: { gap: 2, paddingVertical: space.md },
  evidenceLink: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  notice: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.tile },
  insightRow: { gap: 4, paddingVertical: space.md, paddingHorizontal: 14 },
});

/* ---------- Compact insight row (Home, Insights) ---------- */

export function InsightRow({ item, last }: { item: InsightFeedItem; last?: boolean }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { insight, company } = item;
  const outcome = worstOutcome(insight);
  return (
    <Touchable
      accessibilityRole="link"
      accessibilityLabel={`${company.name}. ${insight.measureLabel}. ${insight.claim}`}
      onPress={() => router.push({ pathname: '/evidence/[id]', params: { id: company.id, insight: insight.id } })}
      style={[styles.insightRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
    >
      <View style={styles.between}>
        <T variant="caption" muted style={{ flex: 1 }} numberOfLines={1}>
          {company.ticker} · {insight.measureLabel}
        </T>
        <OutcomePill outcome={outcome} label={outcome === 'pass' ? `${insight.checks.length} checks passed` : undefined} />
      </View>
      <T>{insight.claim}</T>
      {insight.reportedBy ? <T variant="caption" muted>Company-reported: {insight.reportedBy}</T> : null}
    </Touchable>
  );
}
