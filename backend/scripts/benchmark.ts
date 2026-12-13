import { readFile, writeFile } from "node:fs/promises";
import { parseConfig } from "../src/config.ts";
import { benchmark, closeTime, dates, solPrice, stockPrices } from "../src/report/benchmark.ts";
import { documentText } from "../src/tools/sec.ts";
import { fetchJson } from "../src/tools/live.ts";

const config = parseConfig(process.env);
if (!config.coinGeckoApiKey || config.coinGeckoApiTier !== "pro") throw Error("Historical hourly prices require CoinGecko Pro.");
const signal = AbortSignal.timeout(20_000);
const stockUrl = "https://query1.finance.yahoo.com/v8/finance/chart/DFDV?period1=" + Date.parse(dates[0]) / 1000 +
  "&period2=" + (Date.parse(dates[1]) / 1000 + 86400) + "&interval=1d&events=div%2Csplits";
const stocks = stockPrices(await fetchJson(fetch, stockUrl, { signal, headers: { "User-Agent": "Mozilla/5.0 Census Research" } }));
const prices = await Promise.all(dates.map(async (date, index) => {
  const time = closeTime(date) / 1000;
  const url = "https://pro-api.coingecko.com/api/v3/coins/solana/market_chart/range?vs_currency=usd&from=" +
    (time - 7200) + "&to=" + (time + 7200) + "&interval=hourly";
  const raw = await fetchJson(fetch, url, { signal, headers: { "x-cg-pro-api-key": config.coinGeckoApiKey! } });
  return { stock: stocks[index], sol: solPrice(raw, date) };
}));
const letter = documentText(await readFile(new URL("../fixtures/recorded/letter.html", import.meta.url), "utf8"));
const result = benchmark(letter, prices, new Date().toISOString());
await writeFile(new URL("../fixtures/dfdv-benchmark.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
