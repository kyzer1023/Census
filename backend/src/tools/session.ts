import { decimal, display, serialize } from "../calc/rational.ts";
import type { Rational } from "../calc/rational.ts";
import { evaluate } from "../calc/expression.ts";
import type { CompanyProfile } from "../companies/profiles.ts";
import { measureUnits, topFiveValidatorShare } from "../report/figures.ts";
import { filingRatio } from "../report/comparison.ts";
import type {
  Figure, DerivedFigure, InputFigure, MeasureId, PoolIdentity, Unit, ToolCallRecord, UnavailableTool,
} from "../report/types.ts";
import { units } from "../report/types.ts";
import type { LiveSource } from "./live.ts";
import type { SourceLink } from "../report/types.ts";
import { isRecord } from "../tools/live.ts";
import { isPublicKey } from "../tools/solana-addresses.ts";
import { balanceOnOrBefore, coinGeckoAttribution, entityIdPattern, solPriceUrl, treasuryUrl } from "./coingecko.ts";
import type { HistoryRow } from "./coingecko.ts";
import { filingMatch } from "./evidence.ts";
import { balanceSheet } from "./balance-sheet.ts";
import type { FilingMatch } from "./evidence.ts";
import { acceptsShape, functions, toolMeasures } from "./schema.ts";
import type { ReadFunction } from "./schema.ts";
import { accessionPattern, cikPattern, findPassages, findRegistrant, isDate, secDocumentUrl, tickerPattern } from "./sec.ts";
import type { SecDocument } from "./sec.ts";
import type { Services } from "./services.ts";

type ToolResult =
  | { status: "ok"; figures: Figure[]; data: unknown }
  | { status: "unavailable"; error: UnavailableTool["error"]; tool: UnavailableTool["tool"] }
  | { status: "unsupported"; message: string }
  | { status: "invalid"; message: string };

type Proof =
  | { kind: "filing"; match: FilingMatch }
  | { kind: "record"; value: string }
  | { kind: "balance_sheet"; document: SecDocument; period: string }
  | { kind: "pool"; value: string; account: Omit<PoolIdentity, "expectedMint"> };

type Input = Omit<InputFigure, "id" | "tool" | "callId" | "exact" | "display" | "verification">;
type Metadata = { label: string; measure: MeasureId; unit: Unit };
type EvidenceSource = Omit<InputFigure["source"], "sourceId" | "url">;
type ReadContext = { trace: ToolCallRecord; figures: Figure[] };
type ReadFailure = Extract<ToolResult, { status: "invalid" | "unavailable" }>;

const invalid = { status: "invalid", message: "Invalid arguments or missing input figures." } as const;
const unsupported = { status: "unsupported", message: "No SEC registrant for this company." } as const;
const validText = (v: unknown, max = 180): v is string =>
  typeof v === "string" && Boolean(v.trim()) && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const isMeasure = (v: unknown, allowed: readonly MeasureId[]): v is MeasureId => allowed.some(measure => measure === v);
const isUnit = (v: unknown): v is Unit => units.some((unit) => unit === v);
const entry = (label: string, measure: MeasureId, unit: Unit): Metadata => ({ label, measure, unit });

export function createToolSession(profile: CompanyProfile, services: Services, containsSecret: (value: unknown) => boolean) {
  const documents = new Map<string, SecDocument & { retrievedAt: string }>();
  const extractions = new Map<string, { figure: InputFigure; match: FilingMatch }>();
  const figures = new Map<string, Figure>();
  const values = new Map<string, Rational>();
  const proofs = new Map<string, Proof>();
  const sources = new Map<string, SourceLink>();
  const toolCalls: ToolCallRecord[] = [];
  const unavailable = new Map<string, UnavailableTool>();
  let registrant = profile.company.secCik ? { cik: profile.company.secCik, ticker: profile.company.ticker } : undefined;
  const companyEntity = profile.company.coingeckoEntityId;
  const now = () => new Date(services.now()).toISOString();

  // An SEC link can supply the effective date when this run already proved
  // the exact balance in that document. Matching a value alone is ambiguous.
  function datedHistory(rows: HistoryRow[], entityId: string) {
    const filed = [...figures.values()].filter((item): item is InputFigure => {
      const proof = proofs.get(item.id);
      return item.kind === "input" && item.measure === "sol_holdings" && proof?.kind === "filing" && proof.match.dateBound;
    });
    return rows.map(row => {
      if (row.disclosure || !row.sourceUrl) return row;
      const matches = filed.filter(item => item.source.url === row.sourceUrl && item.value === String(row.holdings));
      const first = matches[0];
      if (!first?.measuredAt || !first.publishedAt || matches.some(item => item.measuredAt !== first.measuredAt)) return row;
      return { ...row, disclosure: {
        entityId, holdings: row.holdings, recordDate: row.date, disclosureUrl: row.sourceUrl,
        measuredAt: first.measuredAt, publishedAt: first.publishedAt, evidenceUrl: first.source.url,
      } };
    });
  }

  function base(context: ReadContext, data: Metadata, value: Rational) {
    const { trace } = context;
    const id = "f" + (figures.size + 1);
    values.set(id, value);
    return {
      ...data, ...serialize(value), id, tool: trace.tool, callId: trace.id, display: display(value, data.unit),
      verification: { status: "unverified" } as const,
    };
  }

  function addInput(context: ReadContext, input: Input, source: SourceLink, proof: Proof) {
    const { label, measure, unit } = input;
    const figure: InputFigure = {
      ...input, ...base(context, { label, measure, unit }, decimal(input.value)),
    };
    sources.set(source.id, source);
    figures.set(figure.id, figure);
    proofs.set(figure.id, proof);
    context.figures.push(figure);
    return figure;
  }

  function read<T>(context: ReadContext, result: LiveSource<T>): T | ReadFailure {
    if (result.status === "ok") return result.data;
    const { tool } = context.trace;
    unavailable.set(tool, { tool, error: result.error, at: result.checkedAt });
    return { status: "unavailable", tool, error: result.error };
  }

  async function resolveRegistrant(context: ReadContext) {
    if (registrant) return registrant;
    const list = read(context, await services.sec.tickers());
    if (!Array.isArray(list)) return list;
    registrant = findRegistrant(list, profile.company);
    return registrant ?? unsupported;
  }

  function apiInput(
    context: ReadContext, fields: Metadata, value: number,
    timing: Pick<InputFigure, "measuredAt" | "publishedAt" | "retrievedAt" | "sourceKind">,
    link: SourceLink, record: EvidenceSource = {},
    pool?: Extract<Proof, { kind: "pool" }>["account"],
  ) {
    const raw = String(value);
    return addInput(context, {
      kind: "input", ...fields, ...timing, value: raw,
      source: { ...record, sourceId: link.id, url: link.url },
      ...(pool ? { scope: "pool_wide" } : { attribution: coinGeckoAttribution }),
    }, link, pool ? { kind: "pool", value: raw, account: pool } : { kind: "record", value: raw });
  }

  async function execute(name: ReadFunction, a: Record<string, unknown>, context: ReadContext): Promise<unknown> {
    switch (name) {
      case "sec_balance_sheet": {
        const issuer = await resolveRegistrant(context);
        if ("status" in issuer) return issuer;
        const filings = read(context, await services.sec.filings(issuer.cik));
        if (!Array.isArray(filings)) return filings;
        const filing = filings.find(row => row.form === "10-Q" || row.form === "10-K");
        if (!filing?.reportDate) return unsupported;
        const response = await services.sec.document(filing.url);
        if (response.status !== "ok") return read(context, response);
        const document = response.data;
        const rows = balanceSheet(document, filing.reportDate);
        if (!rows.length) return invalid;
        const source = { id: document.documentId, url: document.url, title: document.title, publisher: "SEC EDGAR" };
        documents.set(document.documentId, { ...document, retrievedAt: response.fetchedAt });
        for (const row of rows) {
          addInput(context, {
            kind: "input", label: row.label, measure: "other", unit: "USD", value: row.value, measuredAt: row.measuredAt,
            publishedAt: filing.filingDate, retrievedAt: response.fetchedAt, sourceKind: "filing",
            source: { sourceId: source.id, url: source.url, passage: row.passage, datePassage: row.datePassage },
          }, source, { kind: "balance_sheet", document, period: filing.reportDate });
        }
        return { documentId: document.documentId, period: filing.reportDate, currency: "USD" };
      }
      case "sec_list_filings": {
        const { ticker, cik, forms, limit = 12 } = a;
        if (ticker !== undefined && (typeof ticker !== "string" || !tickerPattern.test(ticker))) return invalid;
        if (cik !== undefined && (typeof cik !== "string" || !cikPattern.test(cik) || Number(cik) === 0)) return invalid;
        if (forms !== undefined && (!Array.isArray(forms) || forms.length > 12 || !forms.every(v => validText(v, 20)))) return invalid;
        if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 40) return invalid;
        const issuer = await resolveRegistrant(context);
        if ("status" in issuer) return issuer;
        if (ticker && ![issuer.ticker, profile.company.ticker.toUpperCase()].includes(ticker.toUpperCase())) return invalid;
        if (cik !== undefined && String(Number(cik)) !== issuer.cik) return invalid;
        const filings = read(context, await services.sec.filings(issuer.cik));
        if (!Array.isArray(filings)) return filings;
        return { cik: issuer.cik, ticker: issuer.ticker, filings: filings.filter(row => !forms || forms.includes(row.form)).slice(0, limit) };
      }
      case "sec_filing_documents": {
        const { cik, accession } = a;
        if (typeof cik !== "string" || !cikPattern.test(cik) ||
          typeof accession !== "string" || !accessionPattern.test(accession)) return invalid;
        const issuer = await resolveRegistrant(context);
        if ("status" in issuer) return issuer;
        if (String(Number(cik)) !== issuer.cik) return invalid;
        return read(context, await services.sec.documents(issuer.cik + "/" + accession.replaceAll("-", "")));
      }
      case "sec_fetch_document": {
        const parsed = typeof a.url === "string" && secDocumentUrl(a.url);
        if (!parsed) return invalid;
        const issuer = await resolveRegistrant(context);
        if ("status" in issuer) return issuer;
        if (parsed.cik !== issuer.cik) return invalid;
        const response = await services.sec.document(parsed.url);
        if (response.status !== "ok") return read(context, response);
        const result = response.data;
        documents.set(result.documentId, { ...result, retrievedAt: response.fetchedAt });
        const { text, tables: _tables, ...document } = result;
        return { ...document, textLength: text.length, preview: text.slice(0, 500) };
      }
      case "sec_find_passages": {
        const { documentId, query, maxResults = 4 } = a;
        if (typeof documentId !== "string" || !validText(query, 160) || typeof maxResults !== "number" ||
          !Number.isInteger(maxResults) || maxResults < 1 || maxResults > 10) return invalid;
        const document = documents.get(documentId);
        if (document) return findPassages(document.text, query, maxResults);
        const issuer = await resolveRegistrant(context);
        return "status" in issuer ? issuer : invalid;
      }
      case "sec_extract_figure": {
        const { documentId, label, measure, unit, value, asOf, passage, datePassage, reportedBy } = a;
        if (typeof documentId !== "string" || !validText(label) || !isMeasure(measure, toolMeasures.sec_filing) || !isUnit(unit) ||
          !measureUnits[measure].includes(unit) || !validText(value, 100) || !isDate(asOf) || !validText(passage, 1200) ||
          (datePassage !== undefined && !validText(datePassage, 800)) ||
          (reportedBy !== undefined && reportedBy !== profile.company.ticker)) return invalid;
        const document = documents.get(documentId);
        if (!document) {
          const issuer = await resolveRegistrant(context);
          return "status" in issuer ? issuer : invalid;
        }
        const citation = JSON.stringify([documentId, label, measure, unit, value, asOf, passage, datePassage, reportedBy]);
        const existing = extractions.get(citation);
        if (existing) {
          context.figures.push(existing.figure);
          return existing.match;
        }
        try { decimal(value); } catch { return invalid; }
        const match = filingMatch(document.text, { value, asOf, passage, datePassage, measure, unit }, document.tables);
        const source = { id: documentId, url: document.url, title: document.title, publisher: "SEC EDGAR" };
        const reporter = measure === "net_sol_per_share_constant_price" ? profile.company.ticker : reportedBy;
        const figure = addInput(context, {
          kind: "input", label, measure, unit, value, measuredAt: asOf, publishedAt: document.filingDate,
          retrievedAt: document.retrievedAt,
          sourceKind: "filing", source: { sourceId: documentId, url: document.url, passage, datePassage },
          reportedBy: typeof reporter === "string" ? reporter : undefined,
        }, source, { kind: "filing", match });
        extractions.set(citation, { figure, match });
        return match;
      }
      case "coingecko_sol_price": {
        const result = await services.gecko.price();
        if (result.status !== "ok") return read(context, result);
        apiInput(context, entry("CoinGecko SOL/USD quote", "sol_usd_price", "USD_per_SOL"), result.data.usd, {
          measuredAt: result.data.quotedAt, publishedAt: null, retrievedAt: result.fetchedAt, sourceKind: "coingecko_price",
        }, { id: "cg-sol-quote", url: solPriceUrl, title: "CoinGecko SOL price", publisher: "CoinGecko" });
        return result.data;
      }
      case "coingecko_treasury":
      case "coingecko_holdings_history": {
        const { entityId, asOf } = a;
        if (typeof entityId !== "string" || !entityIdPattern.test(entityId) || entityId !== companyEntity ||
          (asOf !== undefined && !isDate(asOf))) return invalid;
        const link = { id: "cg-treasury-" + entityId, url: treasuryUrl, title: "CoinGecko SOL treasury", publisher: "CoinGecko" };
        if (name === "coingecko_treasury") {
          const result = await services.gecko.treasury(entityId);
          if (result.status !== "ok") return read(context, result);
          const history = await services.gecko.history(entityId);
          if (history.status !== "ok") return read(context, history);
          const latest = balanceOnOrBefore(datedHistory(history.data, entityId));
          if ("reason" in latest) return latest;
          if (latest.holdings !== result.data.holdings) return { recordDate: null, reason: "no_record" };
          const { recordDate, disclosureUrl, evidenceUrl, measuredAt, publishedAt } = latest;
          const timing = { measuredAt, publishedAt, retrievedAt: result.fetchedAt, sourceKind: "coingecko_treasury" } as const;
          const record = { recordDate, disclosureUrl, evidenceUrl };
          apiInput(context, entry("CoinGecko reported SOL", "sol_holdings", "SOL"), result.data.holdings, timing, link, record);
          if (result.data.solPerShare !== null) {
            apiInput(context, entry("CoinGecko reported SOL per share (effective date and share basis unconfirmed)",
              "coingecko_sol_per_share", "SOL_per_share"), result.data.solPerShare,
            { ...timing, measuredAt: null, publishedAt: null }, link);
          }
          return record;
        }

        const result = await services.gecko.history(entityId);
        if (result.status !== "ok") return read(context, result);
        const selected = balanceOnOrBefore(datedHistory(result.data, entityId), asOf);
        if ("reason" in selected) return selected;
        const { recordDate, disclosureUrl, holdings, measuredAt, publishedAt, evidenceUrl } = selected;
        apiInput(context, entry("CoinGecko reported SOL balance", "sol_holdings", "SOL"), holdings, {
          measuredAt, publishedAt, retrievedAt: result.fetchedAt, sourceKind: "coingecko_treasury",
        }, link, { recordDate, disclosureUrl, evidenceUrl });
        return { recordDate, disclosureUrl, measuredAt, publishedAt, evidenceUrl };
      }
      case "solana_stake_pool": {
        const { poolAddress } = a;
        const configured = profile.stakePool;
        if (typeof poolAddress !== "string" || poolAddress !== configured?.address || !isPublicKey(poolAddress)) return invalid;
        const result = await services.pool(poolAddress);
        if (result.status !== "ok") return read(context, result);
        const pool = result.data;
        const account = {
          poolAddress: pool.poolAddress, mint: pool.poolMint, epoch: pool.lastUpdateEpoch,
          lastUpdateEpoch: pool.lastUpdateEpoch, currentEpoch: pool.currentEpoch, epochStatus: pool.epochStatus,
          epochInfoSlot: pool.epochInfoSlot,
          slot: pool.slot, programId: pool.programId, validatorList: pool.validatorListAddress,
          reserveStake: pool.reserveStakeAddress, validatorStakeLamports: pool.validatorStakeLamports,
          reserveLamports: pool.reserveLamports, readAt: result.fetchedAt,
        };
        const link = { id: "pool-" + poolAddress, title: (configured.name ?? "Solana") + " stake pool account",
          publisher: "Solana", url: pool.links.pool };
        const timing = { measuredAt: result.fetchedAt, publishedAt: null, retrievedAt: result.fetchedAt, sourceKind: "onchain" } as const;
        const readings = [
          [entry("Pool total SOL", "pool_total_sol", "SOL"), pool.totalPoolSol],
          [entry("Pool validator count", "pool_validator_count", "count"), pool.validatorCount],
          [entry("Top validator share", "pool_validator_concentration", "fraction"), pool.concentration.topValidatorShare],
          [entry(topFiveValidatorShare.label, "pool_validator_concentration", "fraction"), pool.concentration.top5Share],
          [entry("Validator concentration (HHI, 0 to 1 index, 1.00 means maximum concentration)",
            "pool_validator_concentration", "index"), pool.concentration.hhi],
        ] as const;
        const evidence = { ...account, validatorStakes: pool.validatorStakes };
        for (const [fields, value] of readings) apiInput(context, fields, value, timing, link, {}, evidence);
        return account;
      }
      case "calculate": {
        const { label, measure, unit, expression, inputs } = a;
        if (!validText(label) || !isMeasure(measure, toolMeasures.calculation) ||
          !isUnit(unit) || !measureUnits[measure].includes(unit) || !validText(expression, 300) || !isRecord(inputs)) return invalid;
        const bindings = Object.entries(inputs);
        if (!bindings.length || bindings.length > 24) return invalid;
        const operands = new Map<string, { value: Rational; unit: Unit }>();
        const references = [];
        for (const [name, id] of bindings) {
          if (typeof id !== "string" || !/^[a-z_][a-z0-9_]*$/i.test(name)) return invalid;
          const figure = figures.get(id);
          const value = values.get(id);
          if (!figure || !value) return invalid;
          operands.set(name, { value, unit: figure.unit });
          references.push({ name, figureId: id });
        }
        let value: Rational;
        try { value = evaluate(expression, operands, unit); } catch { return invalid; }
        let retrievedAt: string | undefined;
        let figureLabel = label;
        if (measure === "implied_share_count") {
          const sourceFigures = references.map(({ figureId }) => figures.get(figureId));
          const perShare = sourceFigures.find((figure): figure is InputFigure =>
            figure?.kind === "input" && figure.measure === "coingecko_sol_per_share");
          const holdings = sourceFigures.find(figure => figure?.kind === "input" && figure.measure === "sol_holdings");
          if (references.length !== 2 || !perShare || holdings?.callId !== perShare.callId || decimal(perShare.value).numerator <= 0n) return invalid;
          retrievedAt = perShare.retrievedAt;
          figureLabel = "CoinGecko-implied shares (effective date and share basis unconfirmed)";
        }
        const result: DerivedFigure = {
          ...base(context, { label: figureLabel, measure, unit }, value), kind: "derived", formula: expression, inputs: references,
          ...(retrievedAt && { retrievedAt }),
        };
        if (measure === "filing_ratio") {
          const pair = filingRatio(result, figures);
          if (!pair) return invalid;
          result.label = pair.left.heading + " / " + pair.right.heading;
        }
        figures.set(result.id, result);
        context.figures.push(result);
        return null;
      }
    }
  }

  async function call(name: ReadFunction, args: unknown, initiator: ToolCallRecord["initiator"]): Promise<ToolResult> {
    const tool = functions[name].toolId;
    if (!tool) return invalid;
    const safe = acceptsShape(name, args) && !containsSecret(args);
    const trace: ToolCallRecord = {
      id: "call-" + (toolCalls.length + 1), function: name, tool, initiator,
      arguments: safe ? args : {}, status: "invalid", startedAt: now(), finishedAt: "", figureIds: [],
    };
    toolCalls.push(trace);
    const context: ReadContext = { trace, figures: [] };
    try {
      const data = safe ? await execute(name, args, context) : invalid;
      if (isRecord(data) && data.status === "invalid") return invalid;
      if (isRecord(data) && data.status === "unsupported") {
        trace.status = "unsupported";
        return unsupported;
      }
      if (isRecord(data) && data.status === "unavailable") {
        const outage = unavailable.get(trace.tool);
        if (outage) {
          trace.status = "unavailable";
          trace.error = outage.error;
          return { status: "unavailable", ...outage };
        }
      }
      trace.status = "ok";
      trace.figureIds = context.figures.map(figure => figure.id);
      return { status: "ok", figures: context.figures, data };
    } finally {
      if (trace.status === "invalid") trace.arguments = {};
      trace.finishedAt = now();
    }
  }

  return { call, figures, values, proofs, sources, toolCalls, unavailable };
}

export type ToolSession = ReturnType<typeof createToolSession>;
