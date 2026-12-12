// Run with playwright-cli against the local demo. See the root README.
async (page) => {
  const origin = new URL(page.url()).origin;
  const failures = [];
  const api = new Set();
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 400) failures.push(`${path} HTTP ${response.status()}`);
    if (path.startsWith('/api/')) api.add(path);
  });
  const visible = (text) => page.getByText(text).first().waitFor({ state: 'visible', timeout: 8000 });
  const visit = async (path, text) => {
    await page.goto(origin + path);
    await visible(text);
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await visit('/companies', '24 COMPANIES HOLD SOL');
  await page.getByRole('textbox', { name: 'Search companies' }).fill('DFDV');
  await page.getByRole('link', { name: /DeFi Development Corp.*5 insights/ }).click();
  await visible('More SOL, but less per share.');
  await page.getByRole('link', { name: 'See evidence and math' }).click();
  await visible('Change per share');
  await page.reload();
  await visible('0.0633 SOL / share');
  await visible('-10.24%');
  await visit('/evidence/dfdv?insight=insight-3', 'stale · measured');
  await visit('/evidence/dfdv?insight=insight-5', 'Measurement date unconfirmed · fetched');
  await visit('/company/fwdi-us', 'No report yet.');
  await visit('/activity', 'Sample data');
  await visit('/watchlist', 'Watchlist');
  await visit('/insights', 'Sample data');
  await visit('/settings', 'This site');
  await page.setViewportSize({ width: 1366, height: 850 });
  await visit('/', 'Checked finding');
  await visible('Stale data');

  for (const path of ['/api/companies', '/api/companies/dfdv/report', '/api/insights']) {
    if (!api.has(path)) failures.push(`Missing request for ${path}`);
  }
  if (failures.length) throw new Error(failures.join('\n'));
  return 'Combined demo passed';
}
