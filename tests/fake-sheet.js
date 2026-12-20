// จำลอง Google Sheet เท่าที่ Code.gs ใช้ เพื่อทดสอบสคริปต์ในเครื่อง
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fakeSheet(pin) {
  const sheets = new Map();
  const make = () => {
    const cells = [];
    const sheet = {
      cells,
      getLastRow: () => cells.length,
      setFrozenRows() {},
      setFrozenColumns() {},
      clear: () => (cells.length = 0),
      getRange(row, col, rows, cols) {
        const range = {
          setNumberFormat: () => range,
          setFontWeight: () => range,
          getValues: () => Array.from({ length: rows }, (_, i) =>
            Array.from({ length: cols }, (_, j) => cells[row - 1 + i]?.[col - 1 + j] ?? '')),
          setValues(values) {
            values.forEach((r, i) => {
              cells[row - 1 + i] = cells[row - 1 + i] || [];
              r.forEach((v, j) => (cells[row - 1 + i][col - 1 + j] = v));
            });
            return range;
          },
        };
        return range;
      },
    };
    return sheet;
  };
  const book = {
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => (sheets.set(n, make()), sheets.get(n)),
  };
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => pin }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { sleep() {} },
    ContentService: { MimeType: {}, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), context);

  const post = (body) => context.doPost({ postData: { contents: body } }).text;
  return { sheets, context, post, fetch: async (url, opts) => ({ json: async () => JSON.parse(post(opts.body)) }) };
}

module.exports = fakeSheet;
