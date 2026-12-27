/** シートの読み書きを memory の上で行う、SpreadsheetApp などの代わり。Code.gs が使う機能だけを持つ。 */
export function fakeGas({ onConfirm = () => {}, fetchAll } = {}) {
  const sheets = [];
  const alerts = [];
  const text = (value) => (value === true ? "TRUE" : value === false ? "FALSE" : String(value).replace(/^'/, ""));

  function makeSheet(name, cells = []) {
    const width = () => Math.max(1, ...cells.map((row) => row.length));
    const sheet = {
      cells,
      getName: () => name,
      setName: (next) => ((name = next), sheet),
      clear: () => (cells.length = 0),
      getLastRow: () => cells.length,
      setFrozenRows() {},
      setColumnWidth() {},
      deleteRow: (row) => cells.splice(row - 1, 1),
      copyTo: () => sheets[sheets.push(makeSheet(`${name} のコピー`, cells.map((row) => [...row]))) - 1],
      getDataRange: () => sheet.getRange(1, 1, Math.max(1, cells.length), width()),
      getRange(row, column, rows = 1, columns = 1) {
        const at = (i, j) => cells[row - 1 + i]?.[column - 1 + j] ?? "";
        const range = {
          clearDataValidations: () => range,
          setNumberFormat: () => range,
          insertCheckboxes: () => range.setValues(Array.from({ length: rows }, () => Array(columns).fill(false))),
          getDisplayValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => text(at(i, j)))),
          setValue: (value) => range.setValues([[value]]),
          setValues(values) {
            values.forEach((line, i) => {
              while (cells.length < row + i) cells.push([]);
              line.forEach((value, j) => (cells[row - 1 + i][column - 1 + j] = value));
            });
            return range;
          },
          copyTo: (target) => target.setValue(at(0, 0)),
        };
        return range;
      },
    };
    return sheet;
  }

  const ss = {
    getSheetByName: (name) => sheets.find((sheet) => sheet.getName() === name) ?? null,
    insertSheet: (name) => sheets[sheets.push(makeSheet(name)) - 1],
    setActiveSheet() {},
  };
  const ui = {
    ButtonSet: { OK_CANCEL: 1 },
    Button: { OK: "OK" },
    alert(message, buttons) {
      if (!buttons) return alerts.push(message);
      onConfirm(ss, message);
      return "OK";
    },
  };
  const globals = {
    SpreadsheetApp: { getActive: () => ss, getUi: () => ui, flush() {}, CopyPasteType: { PASTE_VALUES: "PASTE_VALUES" } },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "key" }) },
    Utilities: { formatDate: () => "20261227_120000" },
    UrlFetchApp: { fetchAll },
  };
  return { ss, sheets, alerts, globals };
}
