import assert from 'node:assert/strict';
import test from 'node:test';
import { generateFixture } from '../../backend/scripts/fixture.ts';
import { withFreshness } from '../../backend/src/report/freshness.ts';
import {
  chartRatio, displayChecks, evidenceFigures, findingExplanation, findingTitle, groupInputs,
  partialComparison, perShareFinding, signedDisplay, worstOutcome,
} from '../src/data/figures.ts';
import { figureDates } from '../src/lib/format.ts';

const demo = await generateFixture(undefined, { includeProviderObservation: true });

test('the key finding follows dated operands even when growth is cited last and variable names change', () => {
  const { insights, figures } = structuredClone(demo);
  const gross = insights.find((i) => i.measure === 'gross_sol_per_adjusted_share');
  const names = { start: 'a', end: 'b', sol: 'h', shares: 's' };
  for (const f of Object.values(figures)) {
    if (f.kind !== 'derived') continue;
    f.formula = f.formula.replace(/\b(start|end|sol|shares)\b/g, (name) => names[name]);
    for (const input of f.inputs.reverse()) input.name = names[input.name] ?? input.name;
  }
  gross.figureIds.reverse();
  const finding = perShareFinding([{ ...gross, figureIds: [] }, gross], figures);
  assert.equal(finding.insight, gross);
  assert.equal(finding.perShare.start.display, '0.0705');
  assert.equal(finding.perShare.end.display, '0.0633');
  assert.equal(finding.change.display, '-10.24%');
  assert.equal(finding.solChange.display, '10.28%');
  assert.equal(finding.sharesChange.display, '22.87%');
  delete figures[finding.shares.start.id];
  assert.equal(perShareFinding(insights, figures), null);
});

test('an undated CoinGecko observation shows only its fetch time and unavailable freshness', () => {
  const served = withFreshness(demo, Date.parse(demo.generatedAt));
  const insight = served.insights.find((i) => i.measure === 'coingecko_sol_per_share');
  const figure = served.figures[insight.figureIds[0]];
  assert.equal(figure.measuredAt, null);
  assert.match(figureDates(figure), /^Measurement date unconfirmed · fetched .* UTC$/);
  assert.equal(worstOutcome(insight), 'unavailable');
});

test('a current insight goes stale while its original checks and historical findings stay intact', () => {
  const at = Date.parse(demo.generatedAt) + 61 * 60_000;
  const { insights } = withFreshness(demo, at);
  const pool = insights.find((i) => i.measure === 'pool_validator_concentration');
  assert.equal(worstOutcome(pool), 'flag');
  assert.equal(displayChecks(pool).find((c) => c.check === 'staleness').outcome, 'flag');
  assert.equal(pool.checks.find((c) => c.check === 'staleness').outcome, 'pass');
  assert.equal(worstOutcome({ ...pool, freshness: undefined }), 'unavailable');
  const historical = insights.find((i) => i.period.kind === 'historical');
  assert.deepEqual(displayChecks(historical), historical.checks);
});


test('one headline leads to an explanation supported by the two growth figures', () => {
  const finding = perShareFinding(demo.insights, demo.figures);
  assert.equal(finding.shareBasis, 'adjusted');
  assert.equal(findingTitle(finding), 'More SOL, but less per share.');
  assert.equal(findingExplanation(finding), 'Shares grew faster than SOL holdings.');
  assert.equal(findingExplanation({ ...finding, solChange: undefined }), 'SOL per share fell.');
  assert.equal(signedDisplay(finding.solChange), '+10.28%');
  assert.equal(signedDisplay(finding.change), '-10.24%');
  assert.equal(chartRatio({ unit: 'fraction', value: '0.25' }), chartRatio({ unit: 'percent', value: '25' }));
});

test('the evidence trail keeps each operand once and groups share counts under the same excerpt', () => {
  const finding = perShareFinding(demo.insights, demo.figures);
  const ids = finding.insight.figureIds;
  const trail = evidenceFigures([...ids, ...ids, 'missing'], demo.figures);
  assert.equal(trail.length, new Set(trail.map((f) => f.id)).size);
  const inputs = trail.filter((f) => f.kind === 'input');
  assert.equal(inputs.length, 4);
  const groups = groupInputs(inputs);
  assert.equal(groups.length, 3);
  const { start, end } = finding.shares;
  assert.deepEqual(new Set(groups.find((g) => g.length === 2)), new Set([start, end]));
  const different = { ...end, source: { ...end.source, url: 'https://example.com/other' } };
  assert.equal(groupInputs([start, different]).length, 2);
});

test('one matching date does not imply full corroboration', () => {
  const { insight } = perShareFinding(demo.insights, demo.figures);
  const check = insight.checks.find((c) => c.check === 'cross_source');
  assert.equal(partialComparison(check), true);
  assert.equal(partialComparison({ ...check, outcome: 'flag' }), false);
  const passes = check.evidence.comparisons.filter((row) => row.outcome === 'pass');
  assert.ok(passes.length > 0);
  assert.equal(partialComparison({ ...check, evidence: { ...check.evidence, comparisons: passes } }), false);
});
