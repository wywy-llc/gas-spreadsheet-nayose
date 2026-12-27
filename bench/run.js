/**
 * Code.gs の要求と読取りをそのまま使い、モデルごとの誤り・費用・時間を測る。
 *
 *   FIXSTARS_API_KEY=... bun bench/run.js --model GLM-5.3-Flash-NVFP4 --runs 5
 *
 * モデルごとに別の process で起動すれば、同時に流して待ち時間を縮められる。
 * --pairs は先頭から使う組の数で、省くと全部を使う。--budget (円、税別) を越えそうなら次を送らない。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadCode } from "../test/load.js";
import { rows, truthOf } from "./data.js";

/** 100 万 token あたりの円 (税別)。https://www.fixstars.com/ja/products-services/inference-cloud の 2026-12-27 の表示。 */
const PRICES = {
  "deepseek-ai/DeepSeek-V4.1-Flash-1017": { input: 48, output: 192, cached: 0.96 },
  "GLM-5.3-Flash-NVFP4": { input: 11.25, output: 37.5, cached: 2.25 },
};

const { values: opt } = parseArgs({
  options: {
    model: { type: "string" },
    runs: { type: "string", default: "1" },
    pairs: { type: "string" },
    budget: { type: "string", default: "100" },
    out: { type: "string", default: "bench/results" },
  },
});
const apiKey = process.env.FIXSTARS_API_KEY;
if (!apiKey) throw new Error("FIXSTARS_API_KEY がありません。");

if (!(opt.model in PRICES)) throw new Error(`--model には ${Object.keys(PRICES).join(" か ")} を渡してください。`);

const code = loadCode();
const found = code.buildPairs_(rows, code.CONFIG.maxGroupSize).pairs;
/** GAS が AI に送らずに決める組を除き、AI が判定する組だけを測る。 */
const all = found.filter(({ a, b }) => !code.presetVerdict_(a, b)[0]);
const pairs = all.slice(0, opt.pairs ? Number(opt.pairs) : all.length);
const chunk = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

function yenOf(usage) {
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const price = PRICES[opt.model];
  return ((usage.prompt_tokens - cached) * price.input + cached * price.cached + usage.completion_tokens * price.output) / 1e6;
}

let spent = 0;

const { model } = opt;
code.CONFIG.model = model;

async function judge(batch) {
  const request = code.buildRequest_(batch, apiKey);
  const started = performance.now();
  const response = await fetch(request.url, {
    method: "POST",
    headers: { ...request.headers, "Content-Type": request.contentType },
    body: request.payload,
    signal: AbortSignal.timeout(request.timeoutSeconds * 1000),
  });
  const body = await response.text();
  const seconds = (performance.now() - started) / 1000;
  const usage = response.ok ? JSON.parse(body).usage : null;
  const yen = usage ? yenOf(usage) : 0;
  spent += yen;
  try {
    return { seconds, usage, yen, judged: code.parseResponse_(response.status, body, batch.length) };
  } catch (error) {
    return { seconds, usage, yen, error: error.message };
  }
}

const results = [];
for (let run = 1; run <= Number(opt.runs); run++) {
  const requests = [];
  const started = performance.now();
  // GAS の fetchAll と同じく、parallelRequests 件を送り、全部が返ってから次を送る
  for (const wave of chunk(chunk(pairs, code.CONFIG.pairsPerRequest), code.CONFIG.parallelRequests)) {
    if (spent > Number(opt.budget)) throw new Error(`費用が ${opt.budget} 円を越えたので止めました。`);
    requests.push(...(await Promise.all(wave.map((batch) => judge(batch)))));
  }
  const seconds = (performance.now() - started) / 1000;
  const verdicts = requests.flatMap((r, i) => {
    const batch = chunk(pairs, code.CONFIG.pairsPerRequest)[i];
    return batch.map(({ a, b }, j) => ({
      pair: `${a.id}:${b.id}`,
      truth: truthOf(a, b),
      verdict: r.judged?.[j].verdict ?? "失敗",
      reason: r.judged?.[j].reason ?? r.error,
    }));
  });
  const count = (test) => verdicts.filter(test).length;
  results.push({
    model,
    run,
    pairs: verdicts.length,
    correct: count((v) => v.verdict === v.truth),
    falseMerge: count((v) => v.verdict === "同じ" && v.truth !== "同じ"),
    missed: count((v) => v.verdict === "別" && v.truth === "同じ"),
    unsureOnSame: count((v) => v.verdict === "判断できない" && v.truth === "同じ"),
    unsureOnOther: count((v) => v.verdict === "判断できない" && v.truth === "別"),
    otherOnUnsure: count((v) => v.verdict === "別" && v.truth === "判断できない"),
    failed: count((v) => v.verdict === "失敗"),
    yen: requests.reduce((sum, r) => sum + r.yen, 0),
    seconds,
    slowestRequestSeconds: Math.max(...requests.map((r) => r.seconds)),
    inputTokens: requests.reduce((sum, r) => sum + (r.usage?.prompt_tokens ?? 0), 0),
    outputTokens: requests.reduce((sum, r) => sum + (r.usage?.completion_tokens ?? 0), 0),
    verdicts,
  });
  const { verdicts: _, ...summary } = results.at(-1);
  console.log(JSON.stringify(summary));
}

const measuredAt = new Date().toISOString();
const truth = Object.fromEntries(["同じ", "別", "判断できない"].map((t) => [t, pairs.filter(({ a, b }) => truthOf(a, b) === t).length]));
mkdirSync(opt.out, { recursive: true });
const file = join(opt.out, `${measuredAt.slice(0, 10)}-${model.split("/").at(-1)}.json`);
writeFileSync(file, `${JSON.stringify({ measuredAt, rows: rows.length, candidates: found.length, sentToAi: pairs.length, truth, pairsPerRequest: code.CONFIG.pairsPerRequest, parallelRequests: code.CONFIG.parallelRequests, price: PRICES[model], results }, null, 2)}\n`);
console.log(`${file}  合計 ${spent.toFixed(2)} 円`);
