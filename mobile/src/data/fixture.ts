// Sample report data, transcribed from the UI handoff (CoinGecko public treasury
// snapshot, 5 Dec 2026). Replace with the report API once it is deployed.
//
// Still to check (see HANDOFF open items):
// - DFDV adjusted shares 32.8M → 40.3M come from the team plan; CoinGecko's
//   per-share figure implies ~32.6M shares.
// - The 12 Aug 2026 filing link is not confirmed yet.
// - History points before September 2026 were read off the design charts and
//   are approximate.

import type { Dataset } from './types';

const DFDV_NOV_2_PR =
  'https://www.globenewswire.com/news-release/2026/11/02/3393117/0/en/defi-development-corp-surpasses-2-6-million-sol-as-chad-s-14-annualized-dividend-rate-takes-effect.html';
const DFDV_Q3_RESULTS =
  'https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm';

export const fixture: Dataset = {
  activitySince: '2026-09-01',
  summary: {
    snapshotDate: '2026-12-05',
    coin: 'SOL',
    coinCounts: { SOL: 24, BTC: 191, ETH: 54 },
    treasuryCount: 24,
    datasetCompanyCount: 234,
    medianDaysSinceLastChange: 381,
    quiet: { quietCount: 21, activeCompanyIds: ['forward', 'dfdv', 'skyai'] },
    noCostBasisCount: 14,
    monthlyNet: {
      year: 2026,
      // Jan–Aug read off the design chart; Sep–Nov match the reported changes below.
      values: [34_000, -10_000, 220_000, 10_000, 80_000, 702_000, 0, 307_000, 547_636, -1_682_899, 231_732, 0],
      boughtTotal: 2_730_000,
      soldTotal: -2_290_000,
      troughNote: 'SkyAI exit',
    },
    concentration: {
      totalHeld: 18_800_000,
      shares: [
        { label: 'Forward', share: 0.46 },
        { label: 'DFDV', share: 0.14 },
        { label: 'Upexi', share: 0.12 },
        { label: '21 others', share: 0.28 },
      ],
    },
    mnav: [
      { companyId: 'forward', label: 'Forward Industries', value: 0.5 },
      { companyId: 'dfdv', label: 'DeFi Development', value: 0.9 },
      { companyId: 'defi-technologies', label: 'DeFi Technologies', value: 1.18 },
      { companyId: 'upexi', label: 'Upexi', value: 1.87 },
      { companyId: 'sol-strategies', label: 'SOL Strategies', value: 2.42 },
      { companyId: 'galaxy', label: 'Galaxy Digital', value: 6.04 },
    ],
    mnavCount: 10,
  },

  companies: [
    {
      id: 'forward',
      name: 'Forward Industries',
      shortName: 'Forward',
      ticker: 'FWDI',
      exchange: 'Nasdaq',
      badge: 'reported',
      coin: 'SOL',
      holdings: 8_727_694,
      holdingsDate: '2026-11-10',
      mnav: 0.5,
      lastChange: { date: '2026-11-10', delta: 226_396 },
      history: [
        { date: '2025-09-15', value: 6_820_000 },
        { date: '2025-10-17', value: 6_870_000 },
        { date: '2025-11-20', value: 6_910_000 },
        { date: '2026-01-06', value: 6_960_000 },
        { date: '2026-03-28', value: 7_010_000 },
        { date: '2026-07-17', value: 7_550_000 },
        { date: '2026-08-22', value: 7_807_022 },
        { date: '2026-09-21', value: 8_164_000 },
        { date: '2026-10-01', value: 8_501_298 },
        { date: '2026-11-10', value: 8_727_694 },
      ],
    },
    {
      id: 'dfdv',
      name: 'DeFi Development Corp.',
      shortName: 'DFDV',
      ticker: 'DFDV',
      exchange: 'Nasdaq',
      badge: 'verified',
      coin: 'SOL',
      holdings: 2_600_948,
      holdingsDate: '2026-11-02',
      usdValue: 150_200_000,
      mnav: 0.9,
      costBasisUsd: null,
      reportCount: 37,
      firstReportDate: '2025-04-01',
      lastChange: { date: '2026-11-02', delta: 5_336, sourceUrl: DFDV_NOV_2_PR },
      history: [
        { date: '2026-01-01', value: 2_200_000 },
        { date: '2026-02-02', value: 2_225_000 },
        { date: '2026-04-06', value: 2_227_000 },
        { date: '2026-05-22', value: 2_298_000 },
        { date: '2026-08-12', value: 2_311_523 },
        { date: '2026-09-07', value: 2_333_432 },
        { date: '2026-09-14', value: 2_388_923 },
        { date: '2026-09-21', value: 2_490_304 },
        { date: '2026-09-28', value: 2_538_010 },
        { date: '2026-10-05', value: 2_564_213 },
        { date: '2026-10-12', value: 2_586_283 },
        { date: '2026-10-19', value: 2_590_266 },
        { date: '2026-10-26', value: 2_595_612 },
        { date: '2026-11-02', value: 2_600_948 },
      ],
      finding: {
        from: { date: '2026-08-12', sol: 2_311_523, adjustedShares: 32_800_000 },
        to: { date: '2026-09-30', sol: 2_549_137, adjustedShares: 40_300_000 },
        sources: [
          { title: 'DFDV filing', detail: '12 Aug 2026 · SOL held and adjusted shares', url: null },
          { title: 'DFDV filing', detail: '30 Sep 2026 · SOL held and adjusted shares', url: DFDV_Q3_RESULTS },
          { title: 'CoinGecko treasury record', detail: 'Latest holdings, 2 Nov 2026 press release', url: DFDV_NOV_2_PR },
        ],
        caveat:
          "Shares are the company's adjusted share count. CoinGecko's own per-share figure implies about 32.6M shares, so this finding is being checked against the filings.",
      },
      plainEnglish:
        "DFDV keeps buying SOL almost every week, but it issued new shares faster, so each share is backed by about 10% less SOL than in August. The company's own figure, net of debt, rose 22.8% at a fixed SOL price, so check both before deciding.",
    },
    {
      id: 'upexi', name: 'Upexi', shortName: 'Upexi', ticker: 'UPXI', badge: 'reported', coin: 'SOL',
      holdings: 2_173_204, holdingsDate: '2025-12-31', mnav: 1.87,
      lastChange: { date: '2025-12-31', delta: 154_785 },
    },
    {
      id: 'solana-company', name: 'Solana Company', shortName: 'Solana Co.', ticker: 'HSDT', badge: 'reported', coin: 'SOL',
      holdings: 2_064_717, holdingsDate: '2025-12-31',
      lastChange: { date: '2025-12-31', delta: -235_283 },
    },
    {
      id: 'galaxy', name: 'Galaxy Digital', shortName: 'Galaxy', ticker: 'GLXY', badge: 'reported', coin: 'SOL',
      holdings: 760_835, holdingsDate: '2026-06-30', mnav: 6.04,
      lastChange: { date: '2026-06-30', delta: 174_642 },
    },
    {
      id: 'yueda', name: 'Yueda Digital Holding', shortName: 'Yueda', ticker: 'YDKG', badge: 'reported', coin: 'SOL',
      holdings: 749_965, holdingsDate: '2025-09-09',
      lastChange: { date: '2025-09-09', delta: 453_598 },
    },
    {
      id: 'sol-strategies', name: 'SOL Strategies', shortName: 'SOL Strategies', ticker: 'HODL', badge: 'reported', coin: 'SOL',
      holdings: 533_040, holdingsDate: '2026-03-31', mnav: 2.42,
      lastChange: { date: '2026-03-31', delta: 14_901 },
    },
    {
      id: 'phoenix', name: 'Phoenix Group', shortName: 'Phoenix', ticker: 'PHX', badge: 'reported', coin: 'SOL',
      holdings: 508_074, holdingsDate: '2025-12-31',
      lastChange: { date: '2025-12-31', delta: -133_926 },
    },
    {
      id: 'bitgo', name: 'BitGo Holdings', shortName: 'BitGo', ticker: 'BTGO', badge: 'reported', coin: 'SOL',
      holdings: 318_375, holdingsDate: '2026-03-31',
      lastChange: { date: '2026-03-31', delta: 318_375 },
    },
    {
      id: 'defi-technologies', name: 'DeFi Technologies', shortName: 'DeFi Tech', ticker: 'DEFI', badge: 'reported', coin: 'SOL',
      holdings: 61_000, holdingsDate: '2025-08-07', mnav: 1.18,
      lastChange: { date: '2025-08-07', delta: 46_625 },
    },
    {
      id: 'skyai', name: 'SkyAI', shortName: 'SkyAI', ticker: 'SKYAI', badge: 'verified', coin: 'SOL',
      holdings: 0, holdingsDate: '2026-10-19',
      lastChange: { date: '2026-10-19', delta: -2_077_799 },
    },
    {
      id: 'remixpoint', name: 'Remixpoint', shortName: 'Remixpoint', ticker: '3825', exchange: 'TSE', badge: 'reported', coin: 'SOL',
      holdings: 0, holdingsDate: '2026-09-02',
      lastChange: { date: '2026-09-02', delta: -13_920 },
    },
  ],

  changes: [
    { companyId: 'forward', date: '2026-11-10', delta: 226_396, balanceAfter: 8_727_694 },
    { companyId: 'dfdv', date: '2026-11-02', delta: 5_336, balanceAfter: 2_600_948, sourceUrl: DFDV_NOV_2_PR },
    { companyId: 'dfdv', date: '2026-10-26', delta: 5_346, balanceAfter: 2_595_612 },
    { companyId: 'skyai', date: '2026-10-19', delta: -2_077_799, balanceAfter: 0 },
    { companyId: 'dfdv', date: '2026-10-19', delta: 3_983, balanceAfter: 2_590_266 },
    { companyId: 'dfdv', date: '2026-10-12', delta: 22_070, balanceAfter: 2_586_283 },
    { companyId: 'dfdv', date: '2026-10-05', delta: 26_203, balanceAfter: 2_564_213 },
    { companyId: 'forward', date: '2026-10-01', delta: 337_298, balanceAfter: 8_501_298 },
    { companyId: 'dfdv', date: '2026-09-28', delta: 47_706, balanceAfter: 2_538_010 },
    { companyId: 'forward', date: '2026-09-21', delta: 356_978, balanceAfter: 8_164_000 },
    { companyId: 'dfdv', date: '2026-09-21', delta: 101_381, balanceAfter: 2_490_304 },
    { companyId: 'dfdv', date: '2026-09-14', delta: 55_491, balanceAfter: 2_388_923 },
    { companyId: 'remixpoint', date: '2026-09-02', delta: -13_920, balanceAfter: 0 },
  ],
};
