/** Code.gs を GAS の外で読み込み、関数を取り出す。globals には SpreadsheetApp などの代わりを渡す。 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const NAMES = [
  "CONFIG", "SYSTEM_PROMPT", "findCandidates", "judgeCandidates", "mergeApproved", "normalizeName_", "normalizePhone_",
  "normalizeAddress_", "buildPairs_", "presetVerdict_", "buildRequest_", "parseResponse_", "planMerge_", "asText_",
];

export function loadCode(globals = {}) {
  const code = readFileSync(join(import.meta.dirname, "../Code.gs"), "utf8");
  return new Function(...Object.keys(globals), `${code}\nreturn { ${NAMES.join(", ")} };`)(...Object.values(globals));
}
