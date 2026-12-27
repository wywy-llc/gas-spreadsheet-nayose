import { expect, test } from "bun:test";
import { fakeGas } from "./fake-sheets.js";
import { loadCode } from "./load.js";

const HEADER = ["取引先ID", "会社名", "住所", "電話番号", "メモ"];
const ROWS = [
  ["001", "株式会社トキノハ物産", "架空区見本町1-2-3", "03-0000-1101", ""],
  ["002", "株式会社ヨツバ見本会計", "架空区例示坂2-2-2", "03-0000-7702", "残る"],
  ["003", "(株)トキノハ物産", "架空区見本町1丁目2番3号", "+81 3-0000-1101", "毎月末に請求"],
  ["004", "トキノハ物産", "", "", ""],
];

const answer = (verdict) => (requests) =>
  requests.map(({ payload }) => {
    const keys = JSON.parse(payload).response_format.json_schema.schema.required;
    const content = JSON.stringify(Object.fromEntries(keys.map((key) => [key, { reason: "=理由", verdict }])));
    const body = JSON.stringify({ choices: [{ finish_reason: "stop", message: { content } }] });
    return { getResponseCode: () => 200, getContentText: () => body };
  });

function start(options) {
  const gas = fakeGas({ fetchAll: answer("同じ"), ...options });
  const code = loadCode(gas.globals);
  gas.ss.insertSheet("取引先").cells.push(HEADER, ...ROWS.map((row) => [...row]));
  const cells = (name) => gas.ss.getSheetByName(name).cells;
  return { ...gas, code, cells };
}

test("候補を探し、判定し、承認した組だけをまとめる", () => {
  const { code, cells, sheets } = start();
  code.findCandidates();
  code.judgeCandidates();
  const found = cells("名寄せ候補").slice(1);
  expect(found.map((row) => [row[10], row[11], row[1]])).toEqual([
    ["001", "003", "同じ"],
    ["001", "004", "判断できない"],
    ["003", "004", "判断できない"],
  ]);
  expect(found[0][2]).toBe("'=理由");

  found[0][0] = true;
  code.mergeApproved();
  expect(cells("取引先").map((row) => row[0])).toEqual(["取引先ID", "001", "002", "004"]);
  expect(cells("取引先")[1][4]).toBe("毎月末に請求");
  expect(sheets.find((sheet) => sheet.getName().startsWith("取引先_控え_")).cells).toEqual([HEADER, ...ROWS]);
  expect(cells("名寄せの記録")[1].slice(1, 5)).toEqual(["001", "003", "(株)トキノハ物産", "メモ"]);
  expect(cells("名寄せ候補")[1][12]).toBe("まとめた");
});

test("承認が無ければ、取引先シートを変えない", () => {
  const { code, cells, alerts } = start();
  code.findCandidates();
  code.mergeApproved();
  expect(cells("取引先")).toEqual([HEADER, ...ROWS]);
  expect(alerts.at(-1)).toContain("まとめる組がありません");
});

test("確認の画面を開いている間に行が増えたら、何も消さない", () => {
  const { code, cells, alerts } = start({ onConfirm: (ss) => ss.getSheetByName("取引先").cells.splice(1, 0, ["000", "割込み", "", "", ""]) });
  code.findCandidates();
  cells("名寄せ候補")[1][0] = true;
  code.mergeApproved();
  expect(cells("取引先")).toHaveLength(6);
  expect(alerts.at(-1)).toContain("止めました");
});

test("一部の要求が失敗しても、ほかの判定を書き、失敗した組は次に判定し直す", () => {
  let calls = 0;
  const fetchAll = (requests) =>
    answer("同じ")(requests).map((response) => (calls++ === 0 ? { getResponseCode: () => 500, getContentText: () => "busy" } : response));
  const { code, cells, alerts } = start({ fetchAll });
  code.CONFIG.pairsPerRequest = 1;
  cells("取引先").push(["005", "㈱トキノハ物産", "架空区見本町1-2-3", "03-0000-1101", ""]);
  code.findCandidates();
  code.judgeCandidates();
  const blank = () => cells("名寄せ候補").filter((row) => row[1] === "").length;
  expect(blank()).toBe(1);
  expect(alerts.at(-1)).toContain("500");
  code.judgeCandidates();
  expect(blank()).toBe(0);
});

test("飛ばした組は、取引先シートを元に戻せば、もう一度まとめられる", () => {
  const { code, cells } = start();
  code.findCandidates();
  cells("名寄せ候補")[1][0] = true;
  cells("取引先")[3][1] = "書き換えた社名";
  code.mergeApproved();
  expect(cells("名寄せ候補")[1][12]).toContain("飛ばした");
  expect(cells("取引先")).toHaveLength(5);
  cells("取引先")[3][1] = "(株)トキノハ物産";
  code.mergeApproved();
  expect(cells("名寄せ候補")[1][12]).toBe("まとめた");
  expect(cells("取引先")).toHaveLength(4);
});

test("人が承認すれば「別」の組もまとめ、その前に件数を知らせる", () => {
  const messages = [];
  const { code, cells } = start({ fetchAll: answer("別"), onConfirm: (_, message) => messages.push(message) });
  code.findCandidates();
  code.judgeCandidates();
  cells("名寄せ候補")[1][0] = true;
  code.mergeApproved();
  expect(messages.at(-1)).toContain("「別」とした組を 1 組含みます");
  expect(cells("取引先")).toHaveLength(4);
});
