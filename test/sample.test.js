import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fakeGas } from "./fake-sheets.js";
import { loadCode } from "./load.js";

const read = (name) => readFileSync(join(import.meta.dirname, "../sample", name), "utf8");
const readCsv = (name) =>
	read(name)
		.trimEnd()
		.split("\n")
		.map((line) => line.split(","));

/** Sample.gs を GAS の外で動かし、「取引先」シートに書かれた値を取り出す。 */
function sampleRows() {
	const { globals, ss } = fakeGas();
	new Function("SpreadsheetApp", `${read("Sample.gs")}\ncreateSampleSheet();`)(globals.SpreadsheetApp);
	return ss.getSheetByName("取引先").cells;
}

/** 候補の組と、一致した項目を取り出す。ID は書き方が変わるので、会社名で比べる。 */
function candidatesOf(rows) {
	const { globals, ss } = fakeGas();
	ss.insertSheet("取引先").cells.push(...rows);
	loadCode(globals).findCandidates();
	return ss
		.getSheetByName("名寄せ候補")
		.cells.slice(1)
		.map((row) => [row[3], row[4], row[5]]);
}

test("nayose-sample.csv は、Sample.gs の rows と全部のセルが一致する", () => {
	const rows = readCsv("nayose-sample.csv");
	expect(rows).toHaveLength(13);
	expect(rows).toEqual(sampleRows());
});

test("nayose-sample-video.csv は、列の名前のほかが Sample.gs の rows と一致する", () => {
	const [header, ...rows] = readCsv("nayose-sample-video.csv");
	expect(header).toEqual(["顧客コード", "顧客名", "所在地", "TEL", "担当者", "メモ"]);
	expect(rows).toEqual(sampleRows().slice(1));
});

test("取り込む時に先頭の 0 が消えても、見つかる候補は変わらない", () => {
	const rows = readCsv("nayose-sample.csv");
	const converted = rows.map((row) => row.map((value) => (/^\d+$/.test(value) ? String(Number(value)) : value)));
	expect(converted[1][0]).toBe("1");
	expect(converted[3][3]).toBe("300001101");
	expect(candidatesOf(rows)).toHaveLength(12);
	expect(candidatesOf(converted)).toEqual(candidatesOf(rows));
});
