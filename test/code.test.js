import { describe, expect, test } from "bun:test";
import { rows, truthOf, undecidable } from "../bench/data.js";
import { loadCode } from "./load.js";

const code = loadCode();
const records = rows.map((r, i) => ({ ...r, row: i + 2, values: [r.id, r.name, r.address, r.phone] }));
const rec = (id, row, name = id) => ({ id, row, name, address: "", phone: "", values: [id, name, "", ""] });
const cand = (row, a, b, over = {}) => ({ row, approved: true, verdict: "同じ", a, b, result: "", ...over });

describe("表記をそろえる", () => {
  test.each([
    ["株式会社トキノハ物産", "トキノハ物産"],
    ["トキノハ物産㈱", "トキノハ物産"],
    ["(有) ﾐｽﾞﾅﾗ工房", "ミズナラ工房"],
    ["髙濱見本製作所（株）", "高浜見本製作所"],
    ["Soramame Design", "SORAMAMEDESIGN"],
  ])("会社名 %s", (input, expected) => expect(code.normalizeName_(input)).toBe(expected));

  test.each([
    ["０３－００００－１１０１", "0300001101"],
    ["+81 54-000-9901", "0540009901"],
    ["+81 (0)54-000-9901", "0540009901"],
    ["300001101", "0300001101"],
    ["1101", ""],
    ["", ""],
  ])("電話番号 %s", (input, expected) => expect(code.normalizePhone_(input)).toBe(expected));

  test.each([
    ["東京都架空区見本町1丁目2番3号", "架空区見本町1-2-3"],
    ["架空区見本町一丁目2-3 見本ビル5F", "架空区見本町1-2-3"],
    ["架空区見本町１－２－３　５Ｆ", "架空区見本町1-2-3"],
    ["架空区見本町1-2-3-501", "架空区見本町1-2-3"],
    ["〒100-0000 東京都架空区見本町二十一丁目2番3号5階", "架空区見本町21-2-3"],
    ["架空市例示原12番地5", "架空市例示原12-5"],
    ["架空市北3条西4-1", "架空市北3条西4-1"],
    ["東京都架空区見本町", ""],
  ])("住所 %s", (input, expected) => expect(code.normalizeAddress_(input)).toBe(expected));
});

describe("候補を絞る", () => {
  test("計測の一覧で、正解が「同じ」と「判断できない」の組を 1 つも落とさない", () => {
    const { pairs } = code.buildPairs_(records, 10);
    const found = new Set(pairs.map(({ a, b }) => `${a.id}:${b.id}`));
    const missed = records.flatMap((a, i) =>
      records.slice(i + 1).filter((b) => truthOf(a, b) !== "別" && !found.has(`${a.id}:${b.id}`)).map((b) => `${a.id}:${b.id}`),
    );
    expect(missed).toEqual([]);
    expect([...undecidable.keys()].filter((key) => !found.has(key))).toEqual([]);
  });

  test("会社名しか無い行を含む組だけを、AI に送らずに「判断できない」とする", () => {
    const [full, nameOnly] = [records[0], rec("X", 9)];
    expect(code.presetVerdict_(full, nameOnly)[0]).toBe("判断できない");
    expect(code.presetVerdict_(full, records[1])[0]).toBe("");
    expect(code.presetVerdict_(full, { ...nameOnly, phone: "03-0000-0001" })[0]).toBe("");
  });

  test("上限より多い行で使われる値では組を作らず、その値を返す", () => {
    const many = [1, 2, 3].map((n) => ({ ...rec(`X${n}`, n, `会社${n}`), phone: "03-0000-0001" }));
    const { pairs, skipped } = code.buildPairs_(many, 2);
    expect(pairs).toEqual([]);
    expect(skipped).toEqual(["電話番号: 0300000001 (3 行)"]);
  });
});

describe("AI とのやり取り", () => {
  const ok = (results, finish = "stop") =>
    JSON.stringify({ choices: [{ finish_reason: finish, message: { content: JSON.stringify(results) } }] });

  test("ID とほかの列を送らない", () => {
    const secret = { ...records[0], id: "SECRET-ID", values: ["SECRET-MEMO"] };
    const { payload } = code.buildRequest_([{ a: secret, b: records[1] }], "k");
    expect(payload).not.toContain("SECRET");
  });

  test("組の順に並べて返し、schema は全部の組を必須にする", () => {
    const body = ok({ pair2: { reason: "y", verdict: "別" }, pair1: { reason: "x", verdict: "同じ" } });
    expect(code.parseResponse_(200, body, 2).map((r) => r.verdict)).toEqual(["同じ", "別"]);
    const { payload } = code.buildRequest_([{ a: records[0], b: records[1] }, { a: records[0], b: records[2] }], "k");
    expect(JSON.parse(payload).response_format.json_schema.schema.required).toEqual(["pair1", "pair2"]);
  });

  test.each([
    ["HTTP の error", 401, "bad key", 1],
    ["判定の無い組", 200, ok({ pair1: { reason: "", verdict: "同じ" } }), 2],
    ["知らない判定", 200, ok({ pair1: { reason: "", verdict: "たぶん同じ" } }), 1],
    ["途中で切れた応答", 200, ok({ pair1: { reason: "", verdict: "同じ" } }, "length"), 1],
  ])("%s は採らない", (_, status, body, count) => expect(() => code.parseResponse_(status, body, count)).toThrow());
});

describe("まとめる計画", () => {
  const [a, b, c] = [rec("A", 2), rec("B", 3), rec("C", 4)];

  test("つながる組を 1 つにし、上の行を残す", () => {
    const { groups } = code.planMerge_([a, b, c], [cand(2, b, c), cand(3, a, b)]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kept.id).toBe("A");
    expect(groups[0].removed.map((r) => r.id)).toEqual(["B", "C"]);
  });

  test("承認していない組はまとめない", () => {
    expect(code.planMerge_([a, b], [cand(2, a, b, { approved: false })]).groups).toEqual([]);
  });

  test("つながりの中に「別」の組があれば、全部を飛ばす", () => {
    const { groups, rejected } = code.planMerge_([a, b, c], [cand(2, a, b), cand(3, b, c), cand(4, a, c, { approved: false, verdict: "別" })]);
    expect(groups).toEqual([]);
    expect(rejected.map((r) => r.row)).toEqual([2, 3]);
  });

  test("確認した後に変わった行は飛ばす", () => {
    const { groups, rejected } = code.planMerge_([a, { ...b, name: "変えた" }], [cand(2, a, b)]);
    expect(groups).toEqual([]);
    expect(rejected).toHaveLength(1);
  });
});

test("= や + で始まる値を数式にしない", () => {
  expect(["=1+1", "+81 3", "見本", 1].map(code.asText_)).toEqual(["'=1+1", "'+81 3", "見本", 1]);
});
