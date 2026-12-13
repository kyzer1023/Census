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
  const visible = (text) => page.getByText(text).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 8000 });
  const visit = async (path, text) => {
    await page.goto(origin + path);
    await visible(text);
  };

  const click = (role, name) => page.getByRole(role, { name, exact: true }).click({ timeout: 6000 });
  const hidden = async (text) => {
    if (await page.getByText(text).filter({ visible: true }).first().isVisible()) throw new Error(`Already visible: ${text}`);
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await visit('/', 'More SOL, but less per share.');
  await hidden('Stale data');
  await hidden('Net change in SOL');
  await click('link', 'See why');
  await visible('Shares grew faster than SOL holdings.');
  for (const figure of ['+10.28%', '+22.87%', '-10.24%']) await visible(figure);
  await hidden('Reported changes');
  await click('button', /Why did DFDV report a gain/);
  await visible('−4.07%');
  await click('button', 'Check the borrowing calculation');
  await visible('562,000');
  await click('button', 'DFDV stock vs holding SOL');
  await visible('+87.11%');
  await visible('+54.9%');
  await click('button', 'Prices and sources');
  await visible('20:00 UTC');
  await click('link', 'See evidence and math');
  await visible('Change per share');
  await page.reload();
  await visible('0.0633 SOL / share');
  await visible('-10.24%');
  await hidden('25 Sep 2026');
  await click('button', /CoinGecko comparison Partial match/);
  await visible('25 Sep 2026');
  await click('button', 'Comparison notes');
  await visible('5 days earlier');
  await click('button', /CoinGecko comparison Partial match/);
  await hidden('5 days earlier');
  const passage = 'The August 12 and September 30';
  await hidden(passage);
  await click('button', 'Filing excerpts');
  await visible(passage);
  if (await page.getByText(passage).count() !== 1) throw new Error('Repeated filing excerpt');
  await click('button', 'Formulas');
  await visible('= -10.24%');
  await click('button', 'Source links');
  await page.getByRole('link', { name: /^Open .* on / }).first().waitFor({ timeout: 5000 });

  await page.emulateMedia({ colorScheme: 'dark' });
  await visit('/companies', '24 companies');
  const row = page.getByRole('link', { name: /DeFi Development Corp.*DFDV/ });
  const lightOnDark = await row.getByText('DeFi Development Corp.').evaluate((name) => {
    function luminance(color) {
      const [r, g, b] = color.match(/\d+/g).slice(0, 3).map((v) => {
        const c = Number(v) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const ink = luminance(getComputedStyle(name).color);
    for (let node = name; node; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg === 'rgba(0, 0, 0, 0)') continue;
      return (ink + 0.05) / (luminance(bg) + 0.05);
    }
    return 0;
  });
  if (!(lightOnDark >= 4.5)) throw new Error('Expected readable light text on a dark company row after reload');
  await hidden('Sample data');
  await click('button', 'Filters');
  await visible('Quiet means');
  await click('button', 'Filters');
  await page.getByRole('textbox', { name: 'Search companies' }).fill('DFDV');
  await click('link', /DeFi Development Corp.*DFDV/);
  await click('radio', 'Holdings');
  await visible('At a glance');
  await hidden('Last change');
  await click('button', 'At a glance');
  await visible('Last change');
  await click('radio', 'Findings');
  await visible('Shares grew faster than SOL holdings.');
  await visit('/company/fwdi-us', 'No report yet.');

  await page.emulateMedia({ colorScheme: 'light' });
  await visit('/insights', 'Date unconfirmed');
  await hidden('Net change in SOL');
  await click('link', /Estimated gross treasury value in USD Stale data/);
  await visible('stale · measured');
  await visit('/evidence/dfdv?insight=insight-5', 'Source figures');
  await click('button', 'Source figures');
  await visible('Measurement date unconfirmed · fetched');
  await visit('/', 'Explore');
  await click('link', 'Market overview');
  await visible('histories available');
  await hidden('Net change in SOL');
  await click('radio', 'Charts');
  await visible('Net change in SOL');
  await click('radio', 'Highlights');
  await visible('Reported moves');
  await visit('/activity', 'Net reported change');
  await visit('/watchlist', 'Alert preferences');
  await hidden('No notifications are sent');
  await click('button', /Alert preferences/);
  await visible('No notifications are sent');
  await visit('/settings', 'This site');
  await page.setViewportSize({ width: 1366, height: 850 });
  await visit('/', 'See why');
  await click('link', 'See why');
  await visible('Stale data');

  for (const path of ['/api/companies', '/api/companies/dfdv/report', '/api/insights', '/api/summary', '/api/changes', '/api/companies/dfdv']) {
    if (!api.has(path)) failures.push(`Missing request for ${path}`);
  }
  if (failures.length) throw new Error(failures.join('\n'));
  return 'Combined demo passed';
}
