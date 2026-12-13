// Run with playwright-cli against a local site with the five saved research reports.
async (page) => {
  const origin = new URL(page.url()).origin;
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failures.push(new URL(r.url()).pathname + ' ' + r.status()); });
  const visible = text => page.getByText(text).filter({ visible: true }).first().waitFor({ timeout: 12000 });
  const visit = async (path, text) => {
    await page.goto(origin + path);
    await visible(text);
    if (await page.getByText('Sample data').count()) throw Error('Unexpected sample in ' + path);
  };
  const click = (role, name) => page.getByRole(role, { name, exact: true }).first().click({ timeout: 6000 });
  const ids = ['dfdv', 'fwdi-us', 'upxi-us', 'hsdt-us', 'btgo-us'];
  await page.setViewportSize({ width: 390, height: 844 });
  await visit('/', 'More SOL, but less per share.');
  await click('link', 'See why');
  await click('button', /Why did DFDV report a gain/);
  await visible('−4.07%');
  await click('button', 'Check the borrowing calculation');
  await visible('562,000');
  await click('button', 'DFDV stock vs holding SOL');
  await click('button', 'Prices and sources');
  await visible('20:00 UTC');
  for (const id of ids) {
    const response = await page.request.get(origin + '/api/companies/' + id + '/report');
    const { report, usingFixture } = await response.json();
    if (usingFixture || report?.run.model.model !== 'gpt-6-luna') throw Error('Expected saved Luna research for ' + id);
    const ratio = report.insights.find(i => i.measure === 'filing_ratio');
    const figure = ratio.figureIds.map(key => report.figures[key]).find(f => f.measure === 'filing_ratio');
    await visit('/company/' + id, figure.label);
    await page.getByRole('link').filter({ hasText: figure.label }).first().click();
    await visible(ratio.claim);
    await click('button', 'Filing excerpts');
    await visible(report.figures[figure.inputs[0].figureId].source.passage);
    await click('button', 'Source links');
    await page.getByRole('link', { name: /Open .* on / }).first().waitFor({ timeout: 5000 });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw Error('Horizontal overflow on ' + id);
  }
  await visit('/market', 'histories available');
  await click('radio', 'Charts');
  await visible('Net change in SOL');
  await visit('/activity', 'Net reported change');
  await visit('/company/dfdv', 'Other findings');
  await click('radio', 'Holdings');
  await click('button', 'Reported changes');
  await visible('Show all');
  await page.setViewportSize({ width: 1366, height: 850 });
  await visit('/insights', 'BitGo Holdings');
  if (failures.length) throw Error(failures.join('\n'));
  return 'Five company reports, calculations, sources, holdings, market charts, activity and insights passed.';
}
