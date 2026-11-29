import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  REQUIRED_TABLES,
  buildStrictInserts,
  readTableFromSqlite,
  runMigration,
  verifyCutover,
} from './migrate-d1-split.mjs';

const MARKET_SCHEMA = readFileSync('C:/Users/mok3/orca/poe2-market/schema.sql', 'utf8');
const ATLAS_SCHEMA = readFileSync('C:/Users/mok3/orca/poe2-atlas/schema.sql', 'utf8');

function createHarness(t, opts = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'poe2-d1-mig-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const marketDir = path.join(dir, 'poe2-market');
  const atlasDir = path.join(dir, 'poe2-atlas');
  const backupDir = path.join(dir, 'backups');
  for (const d of [marketDir, atlasDir]) {
    mkdirSync(d, { recursive: true });
  }
  const writeCfg = (dirPath, dbName, previewDbName) => {
    const cfg = {
      name: path.basename(dirPath),
      d1_databases: [{ binding: 'DB', database_name: dbName, database_id: 'REPLACE_WITH_D1_ID' }],
      env: {
        preview: {
          name: `${path.basename(dirPath)}-preview`,
          d1_databases: [
            { binding: 'DB', database_name: previewDbName, database_id: 'REPLACE_WITH_PREVIEW_D1_ID' },
          ],
        },
      },
    };
    writeFileSync(path.join(dirPath, 'wrangler.json'), JSON.stringify(cfg, null, 2) + '\n');
  };
  writeCfg(marketDir, 'poe2-market-db', 'poe2-market-preview-db');
  writeCfg(atlasDir, 'poe2-atlas-db', 'poe2-atlas-preview-db');
  writeFileSync(path.join(marketDir, 'schema.sql'), MARKET_SCHEMA);
  writeFileSync(path.join(atlasDir, 'schema.sql'), ATLAS_SCHEMA);

  // Source in-memory SQLite DB
  const sourceDb = new DatabaseSync(':memory:');
  t.after(() => sourceDb.close());
  if (!opts.skipMarketSchema) sourceDb.exec(MARKET_SCHEMA);
  if (!opts.skipAtlasSchema) sourceDb.exec(ATLAS_SCHEMA);
  if (opts.seedSource) opts.seedSource(sourceDb);

  const targets = {
    'poe2-market-db': new DatabaseSync(':memory:'),
    'poe2-atlas-db': new DatabaseSync(':memory:'),
    'poe2-market-preview-db': new DatabaseSync(':memory:'),
    'poe2-atlas-preview-db': new DatabaseSync(':memory:'),
  };
  t.after(() => Object.values(targets).forEach((db) => db.close()));

  const dbIds = {
    'poe2-market-db': '11111111-1111-4111-8111-111111111111',
    'poe2-atlas-db': '22222222-2222-4222-8222-222222222222',
    'poe2-market-preview-db': '33333333-3333-4333-8333-333333333333',
    'poe2-atlas-preview-db': '44444444-4444-4444-8444-444444444444',
  };

  let readSnapCalls = 0;
  let executeCalls = 0;

  function dumpSqliteToSql(db) {
    const parts = [];
    const tables = db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all();
    for (const { name, sql } of tables) {
      parts.push(sql + ';');
      const cols = db
        .prepare(`PRAGMA table_info(${name})`)
        .all()
        .map((c) => c.name);
      const rows = db.prepare(`SELECT ${cols.join(', ')} FROM ${name}`).all();
      parts.push(buildStrictInserts(name, cols, rows));
    }
    return parts.join('\n');
  }

  const adapter = {
    checkWriteFreeze() {
      return { frozen: opts.writeFrozen !== false, source: 'test-gate' };
    },
    readSourceSnapshot() {
      readSnapCalls++;
      if (opts.mutateOnPostSnapshot && readSnapCalls === 2) {
        opts.mutateOnPostSnapshot(sourceDb);
      }
      const snaps = {};
      for (const [table, cols] of Object.entries(REQUIRED_TABLES)) {
        snaps[table] = readTableFromSqlite(sourceDb, table, cols).fingerprint;
      }
      return snaps;
    },
    exportSourceDump(outPath) {
      writeFileSync(outPath, dumpSqliteToSql(sourceDb), 'utf8');
    },
    ensureTargetDb(dbName) {
      return dbIds[dbName];
    },
    applySchema(dbName, schemaPath) {
      targets[dbName].exec(readFileSync(schemaPath, 'utf8'));
    },
    readTargetTable(dbName, table, cols) {
      return readTableFromSqlite(targets[dbName], table, cols).fingerprint;
    },
    executeTargetSql(dbName, _sqlPath, sqlText) {
      executeCalls++;
      if (opts.failOnExecute && opts.failOnExecute(dbName, executeCalls)) {
        throw new Error(`Simulated partial failure executing SQL on ${dbName}`);
      }
      targets[dbName].exec(sqlText);
      if (opts.corruptAfterExecute) {
        opts.corruptAfterExecute(dbName, targets[dbName]);
      }
    },
  };

  return {
    dir,
    marketDir,
    atlasDir,
    backupDir,
    sourceDb,
    targets,
    dbIds,
    adapter,
    getExecuteCalls: () => executeCalls,
  };
}

test('1. happy path migrates rows, verifies SHA-256 content hashes, writes journal, then atomically updates wrangler.json', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{\"items\":[\"O''Brien\"]}',100)").run();
      db.prepare("INSERT INTO directory_config VALUES(1,'[{\"id\":\"其他\",\"name\":\"其他\"}]',2)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{\"title\":\"刷图\"}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[{\"id\":\"其他\",\"name\":\"其他\"}]',3)").run();
    },
  });

  const res = runMigration(h.adapter, {
    targetEnv: 'production',
    backupBaseDir: h.backupDir,
    marketDir: h.marketDir,
    atlasDir: h.atlasDir,
  });

  assert.equal(res.status, 'completed');
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  const aCfg = JSON.parse(readFileSync(path.join(h.atlasDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, h.dbIds['poe2-market-db']);
  assert.equal(aCfg.d1_databases[0].database_id, h.dbIds['poe2-atlas-db']);
  // Preview bindings remained isolated and untouched!
  assert.equal(mCfg.env.preview.d1_databases[0].database_id, 'REPLACE_WITH_PREVIEW_D1_ID');
  assert.equal(aCfg.env.preview.d1_databases[0].database_id, 'REPLACE_WITH_PREVIEW_D1_ID');

  const journal = JSON.parse(readFileSync(res.journalPath, 'utf8'));
  assert.equal(journal.status, 'completed');
  assert.equal(journal.wranglerUpdated, true);
  assert.equal(journal.files.wranglerBackups.length, 2);
});

test('2. missing required source table fails closed and never modifies wrangler.json', (t) => {
  const h = createHarness(t, { skipAtlasSchema: true });
  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /missing/,
  );
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});

test('3. same row count with different content (同数异内容) fails SHA-256 verification before updating wrangler.json', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','原名','{\"v\":1}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{\"v\":1}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
    corruptAfterExecute(dbName, targetDb) {
      if (dbName === 'poe2-market-db') {
        targetDb.prepare("UPDATE archives SET data='{\"v\":999}' WHERE id='m1'").run();
      }
    },
  });

  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /content verification mismatch/,
  );
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  const aCfg = JSON.parse(readFileSync(path.join(h.atlasDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
  assert.equal(aCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});

test('4. partial failure mid-migration leaves wrangler.json untouched and records recovery journal', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
    failOnExecute(dbName) {
      return dbName === 'poe2-atlas-db';
    },
  });

  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /Simulated partial failure/,
  );
  // Neither wrangler.json was modified!
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  const aCfg = JSON.parse(readFileSync(path.join(h.atlasDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
  assert.equal(aCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});

test('5. idempotent rerun succeeds without re-writing; diverged target (new writes or ghost deleted rows) is rejected', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
  });

  const first = runMigration(h.adapter, {
    backupBaseDir: h.backupDir,
    marketDir: h.marketDir,
    atlasDir: h.atlasDir,
  });
  assert.equal(first.status, 'completed');
  const callsAfterFirst = h.getExecuteCalls();

  // Exact repeat run: idempotent, zero writes!
  const second = runMigration(h.adapter, {
    backupBaseDir: h.backupDir,
    marketDir: h.marketDir,
    atlasDir: h.atlasDir,
  });
  assert.equal(second.status, 'completed');
  assert.equal(h.getExecuteCalls(), callsAfterFirst);
  assert.equal(second.targets.market.tables.archives.action, 'already_converged');

  // Target receives a new write after cutover -> rerun must FAIL-CLOSED and never overwrite!
  h.targets['poe2-market-db']
    .prepare("INSERT INTO archives VALUES('m-new','目标新写入','{}',999)")
    .run();
  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /target divergence.*m-new/,
  );
  // Confirm target's new row is intact!
  assert.equal(
    h.targets['poe2-market-db'].prepare("SELECT title FROM archives WHERE id='m-new'").get().title,
    '目标新写入',
  );
});

test('6. concurrent source mutation during export window fails closed', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
    mutateOnPostSnapshot(db) {
      db.prepare("INSERT INTO archives VALUES('m-concurrent','并发新写入','{}',500)").run();
    },
  });

  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /concurrent source mutation/,
  );
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});

test('7. un-frozen source is rejected by pre-migration write-freeze gate before touching DB or wrangler.json', (t) => {
  const h = createHarness(t, {
    writeFrozen: false,
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
  });
  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /source not write-frozen/,
  );
  assert.equal(h.getExecuteCalls(), 0);
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});

test('8. verifyCutover proves 3-way SHA-256 match and catches late writes into source after postSnapshot', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
  });
  const res = runMigration(h.adapter, {
    backupBaseDir: h.backupDir,
    marketDir: h.marketDir,
    atlasDir: h.atlasDir,
  });

  // Clean 3-way check before unfreezing new workers -> PASS
  const verified = verifyCutover(h.adapter, res.journalPath, {
    marketDir: h.marketDir,
    atlasDir: h.atlasDir,
  });
  assert.equal(verified.status, 'cutover_verified');
  assert.equal(verified.report.archives.threeWayMatch, true);
  assert.equal(verified.report.directory_config.threeWayMatch, true);

  // Late write slips into old source DB before route takeover completes -> FAIL-CLOSED!
  h.sourceDb.prepare("INSERT INTO archives VALUES('m-late','晚到写入','{}',999)").run();
  assert.throws(
    () =>
      verifyCutover(h.adapter, res.journalPath, {
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /late source write detected/,
  );
});

test('9. partial wrangler.json update failure automatically rolls back first patched file and records recovery journal', (t) => {
  const h = createHarness(t, {
    seedSource(db) {
      db.prepare("INSERT INTO archives VALUES('m1','戒指','{}',100)").run();
      db.prepare("INSERT INTO atlas_archives VALUES('a1','{}',200)").run();
      db.prepare("INSERT INTO atlas_directory_config VALUES(1,'[]',1)").run();
    },
  });
  // Break atlas wrangler.json so market patches first and atlas fails second
  writeFileSync(path.join(h.atlasDir, 'wrangler.json'), '{"name":"poe2-atlas"}');
  assert.throws(
    () =>
      runMigration(h.adapter, {
        backupBaseDir: h.backupDir,
        marketDir: h.marketDir,
        atlasDir: h.atlasDir,
      }),
    /missing d1_databases/,
  );
  // Market wrangler.json MUST be rolled back to its original placeholder!
  const mCfg = JSON.parse(readFileSync(path.join(h.marketDir, 'wrangler.json'), 'utf8'));
  assert.equal(mCfg.d1_databases[0].database_id, 'REPLACE_WITH_D1_ID');
});
