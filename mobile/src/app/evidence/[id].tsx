import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Linking, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Attribution, OutcomePill, ReportNotice } from '../../components/report';
import { deltaColor, T, Tag, Touchable, VerifiedBadge } from '../../components/ui';
import { useCompanyReport } from '../../data/api';
import { CHECK_LABEL, OUTCOME_LABEL, citedFigures, displayChecks, isVerified, perShareFinding, sign, type FigureMap, type PerShareFinding } from '../../data/figures';
import type { CheckResult, Figure, Freshness, InputFigure, InsightReport } from '../../data/types';
import { date, dateTime, figureDates } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

export default function EvidenceSheet() {
  const { id, insight: insightId } = useLocalSearchParams<{ id: string; insight?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const load = useCompanyReport(String(id));
  const report = load.data?.report ?? null;
  const insight = insightId ? report?.insights.find((i) => i.id === insightId) : report?.insights[0];
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/company/${id}`));

  if (load.state === 'loading') {
    return <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.accent} />;
  }
  if (!report || !insight) {
    return (
      <View style={{ flex: 1, padding: space.xl, gap: space.md, backgroundColor: colors.surface }}>
        <Touchable accessibilityRole="button" onPress={close} style={{ alignSelf: 'flex-end', justifyContent: 'center' }}>
          <T weight="semibold" color={colors.link}>Done</T>
        </Touchable>
        <T>No evidence for this insight.</T>
      </View>
    );
  }

  const found = perShareFinding([insight], report.figures);
  const finding = found?.insight.id === insight.id ? found : null;
  const cited = citedFigures(insight, report.figures);
  // Inputs of a cited derived figure are shown nested under it, so list only the top level here.
  const nested = new Set(cited.flatMap((f) => (f.kind === 'derived' ? f.inputs.map((i) => i.figureId) : [])));
  const topLevel = cited.filter((f) => !nested.has(f.id));
  const sources = insight.sourceIds
    .map((sid) => report.sources.find((s) => s.id === sid))
    .filter((s): s is InsightReport['sources'][number] => Boolean(s));

  const share = async () => {
    const lines = [
      `${report.company.name}: ${insight.claim}`,
      ...sources.map((s) => `${s.publisher}: ${s.url}`),
      'Source: Census',
    ];
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // Sharing is unavailable on some web browsers.
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={[
        styles.sheet,
        { paddingTop: Platform.OS === 'ios' ? space.sm : insets.top + space.sm, paddingBottom: insets.bottom + 34 },
      ]}
    >
      {Platform.OS === 'ios' ? <View style={[styles.grabber, { backgroundColor: colors.border }]} /> : null}
      <View style={styles.between}>
        <T variant="caption" muted style={{ flex: 1 }}>{report.company.ticker} · {insight.measureLabel}</T>
        <Touchable accessibilityRole="button" onPress={close} style={{ justifyContent: 'center' }}>
          <T weight="semibold" size={16} color={colors.link}>Done</T>
        </Touchable>
      </View>
      <T variant="title" accessibilityRole="header">{finding ? 'Evidence and math' : 'Evidence'}</T>
      <T>{insight.claim}</T>
      {finding ? <PerShareMath finding={finding} /> : null}
      {insight.reportedBy ? <View style={{ flexDirection: 'row' }}><Tag label={`Company-reported: ${insight.reportedBy}`} /></View> : null}

      <ReportNotice load={load.state} response={{ ...load.data!, generatedAt: report.generatedAt }} />

      <Section title="CHECKS">
        {displayChecks(insight).map((check) => (
          <CheckBlock key={check.check} check={check} figures={report.figures} freshness={insight.freshness} />
        ))}
      </Section>

      <Section title="HOW EACH FIGURE WAS MADE">
        {topLevel.map((figure) => (
          <Trace key={figure.id} figure={figure} figures={report.figures} />
        ))}
      </Section>

      {sources.length ? (
        <Section title="SOURCES">
          {sources.map((source) => (
            <View key={source.id} style={[styles.source, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="medium" lineHeight={20} numberOfLines={2}>{source.title}</T>
                <T variant="caption" muted>{source.publisher}</T>
              </View>
              <Touchable
                accessibilityRole="link"
                accessibilityLabel={`Open ${source.title} on ${source.publisher}`}
                onPress={() => Linking.openURL(source.url)}
                style={{ justifyContent: 'center' }}
              >
                <T weight="semibold" color={colors.link}>Open</T>
              </Touchable>
            </View>
          ))}
        </Section>
      ) : null}

      <T variant="caption" muted>
        Report generated {dateTime(report.generatedAt)} by {report.run.trigger === 'fixture' ? 'the sample fixture' : `run ${report.run.id}`}.
      </T>

      <Touchable accessibilityRole="button" onPress={share} style={[styles.shareButton, { backgroundColor: colors.accent }]}>
        <T weight="semibold" size={16} color={colors.onAccent}>Share this finding</T>
      </Touchable>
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

function CheckBlock({ check, figures, freshness }: { check: CheckResult; figures: FigureMap; freshness?: Freshness }) {
  const { colors } = useTheme();
  const show = (id?: string) => (id && figures[id] ? figures[id].display : '—');
  return (
    <View style={[styles.block, { borderColor: colors.border }]}>
      <View style={styles.between}>
        <T weight="medium" style={{ flex: 1 }}>{CHECK_LABEL[check.check] ?? check.check}</T>
        <OutcomePill outcome={check.outcome} />
      </View>
      <T variant="caption">{check.summary}</T>

      {check.check === 'cross_source'
        ? check.evidence.comparisons.map((c, i) => (
            <T key={i} variant="caption" muted tabular>
              Filing {show(c.filingFigureId)} ({date(c.filingDate)}) vs CoinGecko {show(c.otherFigureId)}
              {c.otherDate ? ` (${date(c.otherDate)})` : c.recordDate ? ` (recorded ${date(c.recordDate)})` : ''}
              {c.differenceFigureId ? ` · difference ${show(c.differenceFigureId)}` : ''}
              {' · '}{OUTCOME_LABEL[c.outcome]}
            </T>
          ))
        : null}
      {check.check === 'cross_source' && check.evidence.unavailableTools.length ? (
        <T variant="caption" muted>Not compared: {check.evidence.unavailableTools.join(', ')} unavailable.</T>
      ) : null}

      {check.check === 'staleness' && freshness ? (
        <>
          <T variant="caption" muted>Checked {dateTime(freshness.evaluatedAt)}</T>
          {freshness.inputs.map((input) => (
            <T key={input.figureId} variant="caption" muted>
              {figures[input.figureId]?.label ?? input.figureId} · {input.status}
              {input.observedAt ? ` · measured ${dateTime(input.observedAt)}` : ' · measurement date unconfirmed'}
              {` · limit ${input.limitMinutes} min`}
            </T>
          ))}
        </>
      ) : check.check === 'staleness'
        ? check.evidence.inputs.map((input) => (
            <T key={input.figureId} variant="caption" muted>
              {figures[input.figureId]?.label ?? input.figureId}
              {input.measuredAt ? ` · measured ${dateTime(input.measuredAt)}` : ' · measurement date unconfirmed'}
              {input.supersededBy ? ' (superseded)' : input.matches || !input.measuredAt ? '' : ' (outside the limit)'}
            </T>
          ))
        : null}

      {check.check === 'pool_identity'
        ? check.evidence.accounts.map((a) => (
            <T key={a.poolAddress} variant="caption" muted>
              Pool {a.poolAddress.slice(0, 6)}…{a.poolAddress.slice(-4)} · epoch {a.epoch} · read {dateTime(a.readAt)}
            </T>
          ))
        : null}

      {check.check === 'source_recomputation'
        ? check.evidence.mismatches.map((m) => (
            <T key={m.figureId} variant="caption" color={colors.down}>
              {figures[m.figureId]?.label ?? m.figureId}: {m.reason}
            </T>
          ))
        : null}
    </View>
  );
}

/** A figure, its formula and inputs, down to each input's date, passage and source link. */
function Trace({ figure, figures, depth = 0 }: { figure: Figure; figures: FigureMap; depth?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.block, { borderColor: colors.border, marginLeft: depth * space.md }]}>
      <View style={styles.between}>
        <T variant="caption" muted style={{ flex: 1 }}>{figure.label}</T>
        {isVerified(figure) ? <VerifiedBadge /> : null}
      </View>
      <T variant="heading" tabular>{figure.display}</T>
      {figure.kind === 'derived' ? (
        <>
          <T variant="caption" tabular>
            {figure.formula}, where{' '}
            {figure.inputs.map((input) => `${input.name} = ${figures[input.figureId]?.display ?? '?'}`).join(', ')}
          </T>
          {figure.inputs.map((input) =>
            figures[input.figureId] ? (
              <Trace key={input.figureId} figure={figures[input.figureId]} figures={figures} depth={1} />
            ) : null,
          )}
        </>
      ) : (
        <InputSource figure={figure} />
      )}
    </View>
  );
}

function InputSource({ figure }: { figure: InputFigure }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <T variant="caption" muted>{figureDates(figure)}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {figure.reportedBy ? <Tag label={`Reported by ${figure.reportedBy}`} /> : null}
        {figure.scope === 'pool_wide' ? <Tag label="Pool-wide metric" /> : null}
      </View>
      {figure.source.passage ? (
        <View style={[styles.quote, { borderLeftColor: colors.border }]}>
          <T variant="caption" style={{ fontStyle: 'italic' }}>“{figure.source.passage}”</T>
        </View>
      ) : null}
      {figure.attribution ? (
        <Attribution attribution={figure.attribution} />
      ) : (
        <Touchable
          accessibilityRole="link"
          accessibilityLabel={`Open source for ${figure.label}`}
          onPress={() => Linking.openURL(figure.source.url)}
          style={{ minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start' }}
        >
          <T variant="caption" color={colors.link}>
            {figure.sourceKind === 'onchain' ? 'View pool account' : 'Open source'}
          </T>
        </Touchable>
      )}
    </View>
  );
}

/** Original design's math table, from the served figures: sol ÷ shares = per share, then the change. */
function PerShareMath({ finding }: { finding: PerShareFinding }) {
  const { colors } = useTheme();
  const rows = [
    { sol: finding.sol.start, shares: finding.shares.start, result: finding.perShare.start },
    { sol: finding.sol.end, shares: finding.shares.end, result: finding.perShare.end },
  ];
  return (
    <View>
      {rows.map(({ sol, shares, result }) => (
        <View key={result.id} style={[styles.mathRow, { borderBottomColor: colors.border }]}>
          <T variant="caption" muted style={{ width: 84 }}>{sol.measuredAt ? date(sol.measuredAt) : 'Unknown'}</T>
          <View style={{ flex: 1, gap: 2 }}>
            <T tabular>{sol.display} ÷ {shares.display} shares</T>
            <T variant="heading" tabular>= {result.display} SOL / share</T>
          </View>
        </View>
      ))}
      <View style={[styles.between, { paddingVertical: space.md, alignItems: 'baseline' }]}>
        <T>Change per share</T>
        <T variant="heading" size={24} lineHeight={28} tabular color={deltaColor(colors, sign(finding.change.value))}>
          {finding.change.display}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mathRow: { flexDirection: 'row', gap: 10, paddingVertical: space.md, borderBottomWidth: 1 },
  sheet: { flexGrow: 1, paddingHorizontal: space.xl, gap: 14 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  block: { gap: 4, padding: space.md, borderWidth: 1, borderRadius: radius.tile },
  quote: { borderLeftWidth: 3, paddingLeft: space.sm },
  source: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 56, borderBottomWidth: 1 },
  shareButton: { height: 50, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
