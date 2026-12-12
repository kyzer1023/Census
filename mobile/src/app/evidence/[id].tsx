import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Linking, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Attribution, OutcomePill, ReportNotice } from '../../components/report';
import { deltaColor, Disclosure, T, Tag, Touchable, VerifiedBadge } from '../../components/ui';
import { useCompanyReport } from '../../data/api';
import { CHECK_LABEL, OUTCOME_LABEL, displayChecks, evidenceFigures, groupInputs, isVerified, partialComparison, perShareFinding, sign, type FigureMap, type PerShareFinding } from '../../data/figures';
import type { CheckResult, Freshness, InputFigure, InsightReport } from '../../data/types';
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

  const finding = perShareFinding([insight], report.figures);
  const figures = evidenceFigures(insight.figureIds, report.figures);
  const inputs = figures.filter((f) => f.kind === 'input');
  const formulas = figures.filter((f) => f.kind === 'derived');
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
        <T variant="caption" muted style={{ flex: 1 }}>{report.company.ticker} · {report.company.name}</T>
        <Touchable accessibilityRole="button" onPress={close} style={{ justifyContent: 'center' }}>
          <T weight="semibold" size={16} color={colors.link}>Done</T>
        </Touchable>
      </View>
      <T variant="title" accessibilityRole="header">{finding ? 'Evidence and math' : insight.measureLabel}</T>
      {finding ? <PerShareMath finding={finding} /> : <T>{insight.claim}</T>}
      {insight.reportedBy ? <View style={{ flexDirection: 'row' }}><Tag label={`Company-reported: ${insight.reportedBy}`} /></View> : null}

      <ReportNotice load={load.state} response={{ ...load.data!, generatedAt: report.generatedAt }} />

      <View key={insight.id}>
        <T variant="heading" accessibilityRole="header">Checks</T>
        {displayChecks(insight).map((check) => (
          <CheckBlock key={check.check} check={check} figures={report.figures} freshness={insight.freshness} />
        ))}
        <T variant="heading" accessibilityRole="header" style={{ marginTop: space.xl }}>Sources and formulas</T>
        {inputs.length ? (
          <Disclosure title={inputs.every((input) => input.sourceKind === 'filing') ? 'Filing excerpts' : 'Source figures'}>
            {groupInputs(inputs).map((group) => (
              <View key={group[0].id} style={[styles.block, { borderColor: colors.border }]}>
                {group.map((input) => (
                  <View key={input.id} style={{ gap: 4 }}>
                    <View style={styles.between}>
                      <T weight="medium" style={{ flex: 1 }}>{input.label}</T>
                      {isVerified(input) ? <VerifiedBadge /> : null}
                    </View>
                    <T variant="heading" tabular>{input.display}</T>
                    <T variant="caption" muted>{figureDates(input)}</T>
                    {input.reportedBy ? <Tag label={`Reported by ${input.reportedBy}`} /> : null}
                    {input.scope === 'pool_wide' ? <Tag label="Pool-wide metric" /> : null}
                  </View>
                ))}
                <InputSource figure={group[0]} />
              </View>
            ))}
          </Disclosure>
        ) : null}
        {formulas.length ? (
          <Disclosure title="Formulas">
            {formulas.map((formula) => (
              <View key={formula.id} style={[styles.block, { borderColor: colors.border }]}>
                <T weight="medium">{formula.label}</T>
                <T tabular>{formula.formula} = {formula.display}</T>
                {formula.inputs.map(({ name, figureId }) => (
                  <T key={name} variant="caption" muted>{name} · {report.figures[figureId]?.label} · {report.figures[figureId]?.display}</T>
                ))}
              </View>
            ))}
          </Disclosure>
        ) : null}
        {sources.length ? (
          <Disclosure title="Source links">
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
          </Disclosure>
        ) : null}
      </View>

      <T variant="caption" muted>
        Report generated {dateTime(report.generatedAt)} by {report.run.trigger === 'fixture' ? 'the sample fixture' : `run ${report.run.id}`}.
      </T>

      <Touchable accessibilityRole="button" onPress={share} style={[styles.shareButton, { backgroundColor: colors.accent }]}>
        <T weight="semibold" size={16} color={colors.onAccent}>Share this finding</T>
      </Touchable>
    </ScrollView>
  );
}

function CheckBlock({ check, figures, freshness }: { check: CheckResult; figures: FigureMap; freshness?: Freshness }) {
  const { colors } = useTheme();
  const show = (id?: string) => (id && figures[id] ? figures[id].display : '—');
  return (
    <Disclosure title={CHECK_LABEL[check.check] ?? check.check}
      status={partialComparison(check) ? <T variant="caption" muted>Partial match</T> : <OutcomePill outcome={check.outcome} />}
      expanded={check.outcome === 'flag' || check.outcome === 'fail'}>
      {check.check === 'cross_source' && check.evidence.comparisons.length ? (
        <>
          {check.evidence.comparisons.map((c, i) => (
            <View key={i} style={{ gap: 2, paddingVertical: 4 }}>
              <View style={styles.between}>
                <T weight="medium" style={{ flex: 1 }}>{figures[c.filingFigureId]?.label ?? date(c.filingDate)}</T>
                <T variant="caption" muted>{OUTCOME_LABEL[c.outcome]}</T>
              </View>
              <T variant="caption" tabular>Filing · {date(c.filingDate)} · {show(c.filingFigureId)}</T>
              <T variant="caption" muted tabular>
                CoinGecko · {c.otherDate ? date(c.otherDate) : 'Date unconfirmed'} · {show(c.otherFigureId)}
                {c.differenceFigureId ? ` · difference ${show(c.differenceFigureId)}` : ''}
              </T>
              {c.reason === 'unknown_denominator' ? <T variant="caption" muted>Share basis unconfirmed.</T> : null}
            </View>
          ))}
          {check.evidence.comparisons.some((row) => row.disclosureUrl) ? (
            <T variant="caption" muted>CoinGecko cites a disclosure, so a match may come from the same source.</T>
          ) : null}
          <Disclosure title="Comparison notes"><T variant="caption">{check.summary}</T></Disclosure>
        </>
      ) : <T variant="caption">{check.summary}</T>}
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
              {' · limit '}{input.limitMinutes % 1440 === 0 ? `${input.limitMinutes / 1440} days` : `${input.limitMinutes} min`}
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
    </Disclosure>
  );
}

function InputSource({ figure }: { figure: InputFigure }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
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
    <View style={{ gap: 4 }}>
      <T muted>SOL held ÷ {finding.shareBasis} shares</T>
      {rows.map(({ sol, shares, result }) => (
        <View key={result.id} style={[styles.mathRow, { borderBottomColor: colors.border }]}>
          <T variant="caption" muted>{sol.measuredAt ? date(sol.measuredAt) : 'Unknown'}</T>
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
  mathRow: { gap: 4, paddingVertical: space.md, borderBottomWidth: 1 },
  sheet: { flexGrow: 1, paddingHorizontal: space.xl, gap: 14 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  block: { gap: 4, padding: space.md, borderWidth: 1, borderRadius: radius.tile },
  quote: { borderLeftWidth: 3, paddingLeft: space.sm },
  source: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 56, borderBottomWidth: 1 },
  shareButton: { height: 50, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
