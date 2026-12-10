// A tiny D1-compatible adapter over node:sqlite so lib/db.ts can be tested without workerd.
import { DatabaseSync } from "node:sqlite";

export function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const prepare = (sql) => {
    let params = [];
    const statement = {
      bind: (...values) => { params = values.map((value) => (value === undefined ? null : value)); return statement; },
      all: async () => ({ results: sqlite.prepare(sql).all(...params).map((row) => ({ ...row })) }),
      first: async () => { const row = sqlite.prepare(sql).get(...params); return row ? { ...row } : null; },
      run: async () => { sqlite.prepare(sql).run(...params); return { success: true }; },
      _exec: () => (/^\s*(select|with)/i.test(sql) ? sqlite.prepare(sql).all(...params) : sqlite.prepare(sql).run(...params)),
    };
    return statement;
  };
  const batch = async (statements) => {
    sqlite.exec("BEGIN");
    try { const results = statements.map((statement) => statement._exec()); sqlite.exec("COMMIT"); return results; }
    catch (error) { sqlite.exec("ROLLBACK"); throw error; }
  };
  return { prepare, batch, sqlite };
}
