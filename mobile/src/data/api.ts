// Client for the Census report API (backend/README.md). The app renders what the
// backend sends and never recalculates figures.
//
//   GET /api/companies                → CompaniesResponse
//   GET /api/companies/{id}/report    → CompanyReportResponse (GET /api/reports/dfdv is the same for DFDV)
//   GET /api/insights                 → InsightsResponse
//
// Base URL: EXPO_PUBLIC_API_URL (for example http://192.168.1.5:8787 when testing on a phone).
// The production web build is served by the backend itself, so it uses the same origin.
// When the API can't be reached, the app falls back to the backend's DFDV fixture
// (backend/fixtures/dfdv-report.json) and says so on screen.

import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import fixtureReport from '../../../backend/fixtures/dfdv-report.json';
import { displayChecks } from './figures';
import type {
  CheckOutcome,
  CompaniesResponse,
  CompanyListItem,
  CompanyReportResponse,
  InsightReport,
  InsightsResponse,
} from './types';

const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
export const API_BASE: string | null =
  configured ?? (Platform.OS === 'web' && !__DEV__ ? '' : null);
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

const fixture = fixtureReport as unknown as InsightReport;

/* ---------- Offline fallbacks built from the fixture (no figures are computed) ---------- */

function countOutcomes(report: InsightReport | null): Record<CheckOutcome, number> {
  const counts = { pass: 0, flag: 0, fail: 0, unavailable: 0 };
  for (const insight of report?.insights ?? []) for (const check of displayChecks(insight)) counts[check.outcome]++;
  return counts;
}

const offlineReport: CompanyReportResponse = {
  company: fixture.company,
  usingFixture: true,
  lastRunAt: null,
  lastRunFinishedAt: null,
  lastRunStatus: 'never_run',
  lastRunError: null,
  unavailableTools: [],
  report: fixture,
};

const offlineCompanies: CompaniesResponse = {
  agentConfigured: false,
  companies: [
    {
      company: fixture.company,
      holdings: null,
      lastRunAt: null,
      lastRunStatus: 'never_run',
      usingFixture: true,
      generatedAt: fixture.generatedAt,
      insightCount: fixture.insights.length,
      checkOutcomes: countOutcomes(fixture),
    } satisfies CompanyListItem,
  ],
};

const offlineInsights: InsightsResponse = {
  items: fixture.insights.map((insight) => ({
    company: fixture.company,
    reportId: fixture.reportId,
    generatedAt: fixture.generatedAt,
    usingFixture: true,
    lastRunStatus: offlineReport.lastRunStatus,
    lastRunError: null,
    unavailableTools: fixture.unavailableTools,
    sources: fixture.sources.filter((source) => insight.sourceIds.includes(source.id)),
    insight,
    figures: fixture.figures,
  })),
};

function offlineFor(path: string): unknown | undefined {
  if (path === '/api/companies') return offlineCompanies;
  if (path === '/api/insights') return offlineInsights;
  if (path === `/api/companies/${fixture.company.id}/report`) return offlineReport;
  return undefined;
}

/* ---------- Fetching ---------- */

export type Load<T> =
  | { state: 'loading'; data?: undefined; error?: undefined }
  | { state: 'live'; data: T; error?: undefined }
  /** API unreachable: showing the bundled fixture. */
  | { state: 'offline'; data: T; error: string }
  | { state: 'error'; data?: undefined; error: string };

const cache = new Map<string, Load<unknown>>();
const pending = new Map<string, Promise<Load<unknown>>>();

async function fetchJson<T>(path: string, sample?: T): Promise<Load<T>> {
  const fallback = (offlineFor(path) as T | undefined) ?? sample;
  if (API_BASE === null) {
    const error = 'No API configured (EXPO_PUBLIC_API_URL)';
    return fallback ? { state: 'offline', data: fallback, error } : { state: 'error', error };
  }
  try {
    const res = await fetch(`${API_BASE}${path}`, { headers: { Accept: 'application/json' } });
    if (res.status === 404) {
      return fallback ? { state: 'offline', data: fallback, error: 'Not served yet' } : { state: 'error', error: 'Not found' };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { state: 'live', data: (await res.json()) as T };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Network error';
    return fallback ? { state: 'offline', data: fallback, error } : { state: 'error', error };
  }
}

/** `sample` is shown, labelled, when the endpoint is unreachable or not served yet. */
export function useApi<T>(path: string, sample?: T, sampleOnly = false): Load<T> & { reload: () => void } {
  const [load, setLoad] = useState<Load<T>>(() => (cache.get(path) as Load<T>) ?? { state: 'loading' });

  const run = useCallback(() => {
    if (sampleOnly) {
      const error = 'Sample market data';
      setLoad(sample ? { state: 'offline', data: sample, error } : { state: 'error', error });
      return;
    }
    let active = true;
    // Timeline rows mount together and all need the same directory response.
    let request = pending.get(path) as Promise<Load<T>> | undefined;
    if (!request) {
      request = fetchJson<T>(path, sample).finally(() => pending.delete(path));
      pending.set(path, request);
    }
    request.then((result) => {
      cache.set(path, result);
      if (active) setLoad(result);
    });
    return () => {
      active = false;
    };
    // `sample` is a module constant, so it never changes between renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, sampleOnly]);

  useEffect(() => run(), [run]);

  return { ...load, reload: run } as Load<T> & { reload: () => void };
}

export const useCompanies = () => useApi<CompaniesResponse>('/api/companies');
export const useInsights = () => useApi<InsightsResponse>('/api/insights');
export const useCompanyReport = (id: string) =>
  useApi<CompanyReportResponse>(`/api/companies/${encodeURIComponent(id)}/report`);
