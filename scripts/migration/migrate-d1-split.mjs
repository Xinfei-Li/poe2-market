#!/usr/bin/env node
/**
 * Fail-closed D1 split migration engine for Scheme A.
 *
 * Cutover window protocol (zero-loss, fail-closed):
 * 1. Enter read-only / maintenance window on source writes (or ensure no admin edits occur).
 * 2. Read-only pre-snapshot of source D1 (per-table row count + canonical SHA-256).
 * 3. Read-only export of source D1 to local backup (never mutates/deletes source DB).
 * 4. Read-only post-snapshot of source D1; reject immediately if source mutated concurrently.
 * 5. Parse dump via node:sqlite; fail-closed if ANY required table is missing.
 * 6. For each target DB (`poe2-market-db`, `poe2-atlas-db`, or `--env preview` twins):
 *    - Ensure schema applied.
 *    - Inspect target table state before writing:
 *      * Empty -> strict INSERT (never blind INSERT OR REPLACE).
 *      * Exact canonical SHA-256 match -> idempotent no-op (already converged).
 *      * Any divergence (new target writes, modified rows, or deleted ghost rows) -> FAIL-CLOSED with diff IDs.
 * 7. Re-read every target table and verify (rowCount + canonical SHA-256) matches source 100%.
 * 8. ONLY after ALL target tables pass full content verification, back up and atomically update wrangler.json.
 * 9. Persist full recovery journal (`journal.json`) at every phase.
 *
 * Usage:
 *   node migrate-d1-split.mjs --dry-run-local
 *   node migrate-d1-split.mjs --execute [--env production|preview]
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const REQUIRED_TABLES = {
  archives: ['id', 'title', 'data', 'updated_at'],
  directory_config: ['id', 'data', 'revision'],
  atlas_archives: ['id', 'data', 'updated_at'],
  atlas_directory_config: ['id', 'data', 'revision'],
};

const ORCA_ROOT = 'C:/Users/mok3/orca';
const SOURCE_REPO = 'C:/Users/mok3/orca/workspaces/poe2-page/poe2-antigravity';
const MARKET_DIR = path.join(ORCA_ROOT, 'poe2-market');
const ATLAS_DIR = path.join(ORCA_ROOT, 'poe2-atlas');
const WRANGLER_JS = path.join(SOURCE_REPO, 'node_modules/wrangler/bin/wrangler.js');
const DEFAULT_BACKUP_DIR = path.join(ORCA_ROOT, '.d1-migration-backups');

export function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) throw new Error(`Non-finite numeric value: ${val}`);
    return String(val);
  }
  return "'" + String(val).replaceAll("'", "''") + "'";
}

/** Deterministic per-table fingerprint: rowCount + SHA-256 of PK-ordered canonical JSON rows. */
export function fingerprintRows(table, columns, rows) {
  const normalized = rows
    .map((row) => columns.map((c) => (row[c] === undefined ? null : row[c])))
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const hash = createHash('sha256');
  hash.update(`${table}\n${columns.join(',')}\n`);
  for (const tuple of normalized) {
    hash.update(JSON.stringify(tuple) + '\n');
  }
  return {
    table,
    rowCount: normalized.length,
    contentSha256: hash.digest('hex'),
    rowsById: new Map(normalized.map((tuple) => [String(tuple[0]), JSON.stringify(tuple)])),
  };
}

export function readTableFromSqlite(db, table, columns) {
  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
    .get(table);
  if (!exists) {
    throw new Error(`FAIL-CLOSED: required table "${table}" is missing`);
  }
  const rows = db.prepare(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY id ASC`).all();
  return { rows, fingerprint: fingerprintRows(table, columns, rows) };
}

export function parseSourceDump(dumpSql) {
  if (!dumpSql || !dumpSql.trim()) {
    throw new Error('FAIL-CLOSED: source SQL dump is empty');
  }
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(dumpSql);
    const tables = {};
    for (const [table, columns] of Object.entries(REQUIRED_TABLES)) {
      tables[table] = readTableFromSqlite(db, table, columns);
    }
    return tables;
  } finally {
    db.close();
  }
}

export function buildStrictInserts(table, columns, rows) {
  if (!rows.length) return '';
  return (
    rows
      .map(
        (row) =>
          `INSERT INTO ${table}(${columns.join(', ')}) VALUES(${columns.map((c) => sqlLiteral(row[c])).join(', ')});`,
      )
      .join('\n') + '\n'
  );
}

export function diffFingerprints(sourceFp, targetFp) {
  const missingInTarget = [];
  const extraInTarget = [];
  const modifiedIds = [];
  for (const [id, srcJson] of sourceFp.rowsById.entries()) {
    if (!targetFp.rowsById.has(id)) missingInTarget.push(id);
    else if (targetFp.rowsById.get(id) !== srcJson) modifiedIds.push(id);
  }
  for (const id of targetFp.rowsById.keys()) {
    if (!sourceFp.rowsById.has(id)) extraInTarget.push(id);
  }
  return { missingInTarget, extraInTarget, modifiedIds };
}

export function atomicPatchWranglerJson(wranglerPath, targetEnv, dbId, backupCopyPath) {
  const original = readFileSync(wranglerPath, 'utf8');
  writeFileSync(backupCopyPath, original, 'utf8');
  const cfg = JSON.parse(original);
  if (targetEnv === 'preview') {
    if (!cfg.env?.preview?.d1_databases?.[0]) {
      throw new Error(`FAIL-CLOSED: ${wranglerPath} missing env.preview.d1_databases[0]`);
    }
    cfg.env.preview.d1_databases[0].database_id = dbId;
  } else {
    if (!cfg.d1_databases?.[0]) {
      throw new Error(`FAIL-CLOSED: ${wranglerPath} missing d1_databases[0]`);
    }
    cfg.d1_databases[0].database_id = dbId;
  }
  const tmpPath = `${wranglerPath}.tmp-${process.pid}-${randomUUID()}`;
  writeFileSync(tmpPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, wranglerPath);
}

function summarizeSnapshots(map) {
  return Object.fromEntries(
    Object.entries(map).map(([table, fp]) => [
      table,
      { rowCount: fp.rowCount, contentSha256: fp.contentSha256 },
    ]),
  );
}

/**
 * Core fail-closed migration workflow.
 * Adapter contract:
 * - readSourceSnapshot(): { archives, atlas_archives, atlas_directory_config } -> fingerprints
 * - exportSourceDump(outPath): writes read-only SQL dump to outPath
 * - ensureTargetDb(dbName): returns database_id string
 * - applySchema(dbName, schemaPath, cwd): applies schema.sql to target
 * - readTargetTable(dbName, table, columns, cwd): returns fingerprintRows(...)
 * - executeTargetSql(dbName, sqlFilePath, sqlText, cwd): executes strict INSERTs on target
 */
export function runMigration(adapter, options) {
  const {
    targetEnv = 'production',
    backupBaseDir = DEFAULT_BACKUP_DIR,
    marketDir = MARKET_DIR,
    atlasDir = ATLAS_DIR,
  } = options;

  const isPreview = targetEnv === 'preview';
  const marketDbName = isPreview ? 'poe2-market-preview-db' : 'poe2-market-db';
  const atlasDbName = isPreview ? 'poe2-atlas-preview-db' : 'poe2-atlas-db';

  const runId = `run-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const runDir = path.join(backupBaseDir, runId);
  mkdirSync(runDir, { recursive: true });
  const journalPath = path.join(runDir, 'journal.json');

  const journal = {
    runId,
    targetEnv,
    startedAt: new Date().toISOString(),
    status: 'in_progress',
    phase: 'init',
    wranglerUpdated: false,
    files: { runDir, journalPath },
    snapshots: {},
    targets: {},
    error: null,
    rollbackNote:
      'Source DB is never modified. If aborted before phase "wrangler_updated", no wrangler.json was touched. Otherwise restore *.wrangler.json.bak from runDir.',
  };
  const saveJournal = () => writeFileSync(journalPath, JSON.stringify(journal, null, 2) + '\n', 'utf8');
  saveJournal();

  try {
    // Phase 0: Mandatory write-freeze gate (fail-closed unless source freeze confirmed)
    if (options.requireWriteFreeze !== false) {
      journal.phase = 'check_write_freeze';
      if (typeof adapter.checkWriteFreeze !== 'function') {
        throw new Error(
          'FAIL-CLOSED: write-freeze gate is required before migration (pass --require-freeze-url <url> or adapter.checkWriteFreeze).',
        );
      }
      const freeze = adapter.checkWriteFreeze();
      if (!freeze || freeze.frozen !== true) {
        throw new Error(
          `FAIL-CLOSED (source not write-frozen): refuse to migrate while source writes are open (${JSON.stringify(freeze)}). Set TOOLS_WRITE_FROZEN=1 on transitional host first.`,
        );
      }
      journal.writeFreezeGate = freeze;
      saveJournal();
    }

    // Phase 1: Pre-export source consistency snapshot (fail-closed on missing table)
    journal.phase = 'pre_snapshot';
    const preSnapshot = adapter.readSourceSnapshot();
    for (const table of Object.keys(REQUIRED_TABLES)) {
      if (!preSnapshot[table]) throw new Error(`FAIL-CLOSED: preSnapshot missing table "${table}"`);
    }
    journal.snapshots.pre = summarizeSnapshots(preSnapshot);
    saveJournal();

    // Phase 2: Read-only export of source D1
    journal.phase = 'export_source';
    const dumpPath = path.join(runDir, 'source-export.sql');
    adapter.exportSourceDump(dumpPath);
    const dumpTables = parseSourceDump(readFileSync(dumpPath, 'utf8'));
    journal.files.sourceDump = dumpPath;
    journal.snapshots.dump = summarizeSnapshots(
      Object.fromEntries(Object.entries(dumpTables).map(([k, v]) => [k, v.fingerprint])),
    );
    saveJournal();

    // Phase 3: Post-export source consistency check (reject concurrent mutations!)
    journal.phase = 'post_snapshot';
    const postSnapshot = adapter.readSourceSnapshot();
    journal.snapshots.post = summarizeSnapshots(postSnapshot);
    for (const table of Object.keys(REQUIRED_TABLES)) {
      const pre = preSnapshot[table];
      const dump = dumpTables[table].fingerprint;
      const post = postSnapshot[table];
      if (
        pre.rowCount !== post.rowCount ||
        pre.contentSha256 !== post.contentSha256 ||
        pre.rowCount !== dump.rowCount ||
        pre.contentSha256 !== dump.contentSha256
      ) {
        throw new Error(
          `FAIL-CLOSED (concurrent source mutation): table "${table}" changed during export window ` +
            `(pre=${pre.rowCount}:${pre.contentSha256.slice(0, 12)}, dump=${dump.rowCount}:${dump.contentSha256.slice(0, 12)}, post=${post.rowCount}:${post.contentSha256.slice(0, 12)}). ` +
            `Freeze writes / enter cutover window and retry.`,
        );
      }
    }
    saveJournal();

    // Phase 4: Prepare target databases (schemas only; do NOT patch wrangler.json yet!)
    journal.phase = 'prepare_targets';
    const marketId = adapter.ensureTargetDb(marketDbName);
    const atlasId = adapter.ensureTargetDb(atlasDbName);
    journal.targets = {
      market: { dbName: marketDbName, dbId: marketId, tables: {} },
      atlas: { dbName: atlasDbName, dbId: atlasId, tables: {} },
    };
    adapter.applySchema(marketDbName, path.join(marketDir, 'schema.sql'), marketDir);
    adapter.applySchema(atlasDbName, path.join(atlasDir, 'schema.sql'), atlasDir);
    saveJournal();

    // Phase 5: Idempotent, non-destructive import (NEVER overwrite diverged target rows!)
    journal.phase = 'import_targets';
    const plan = [
      { targetKey: 'market', dbName: marketDbName, cwd: marketDir, table: 'archives' },
      { targetKey: 'market', dbName: marketDbName, cwd: marketDir, table: 'directory_config' },
      { targetKey: 'atlas', dbName: atlasDbName, cwd: atlasDir, table: 'atlas_archives' },
      { targetKey: 'atlas', dbName: atlasDbName, cwd: atlasDir, table: 'atlas_directory_config' },
    ];

    for (const step of plan) {
      const columns = REQUIRED_TABLES[step.table];
      const src = dumpTables[step.table];
      const beforeFp = adapter.readTargetTable(step.dbName, step.table, columns, step.cwd);

      if (beforeFp.rowCount === 0) {
        const sqlText = buildStrictInserts(step.table, columns, src.rows);
        const sqlPath = path.join(runDir, `${step.targetKey}-${step.table}.sql`);
        writeFileSync(sqlPath, sqlText, 'utf8');
        if (src.rows.length > 0) {
          adapter.executeTargetSql(step.dbName, sqlPath, sqlText, step.cwd);
        }
        journal.targets[step.targetKey].tables[step.table] = {
          action: src.rows.length > 0 ? 'inserted' : 'empty_verified',
          insertedRows: src.rows.length,
        };
      } else if (
        beforeFp.rowCount === src.fingerprint.rowCount &&
        beforeFp.contentSha256 === src.fingerprint.contentSha256
      ) {
        journal.targets[step.targetKey].tables[step.table] = {
          action: 'already_converged',
          insertedRows: 0,
        };
      } else {
        const diff = diffFingerprints(src.fingerprint, beforeFp);
        throw new Error(
          `FAIL-CLOSED (target divergence): "${step.dbName}.${step.table}" is non-empty and differs from source ` +
            `(source=${src.fingerprint.rowCount}:${src.fingerprint.contentSha256.slice(0, 12)}, target=${beforeFp.rowCount}:${beforeFp.contentSha256.slice(0, 12)}, ` +
            `extraTargetIds=${JSON.stringify(diff.extraInTarget)}, missingTargetIds=${JSON.stringify(diff.missingInTarget)}, modifiedIds=${JSON.stringify(diff.modifiedIds)}). ` +
            `Refusing to overwrite target writes or retain deleted rows.`,
        );
      }
      saveJournal();
    }

    // Phase 6: Full post-import content verification (rowCount + canonical SHA-256 per table!)
    journal.phase = 'verify_targets';
    for (const step of plan) {
      const columns = REQUIRED_TABLES[step.table];
      const expected = dumpTables[step.table].fingerprint;
      const actual = adapter.readTargetTable(step.dbName, step.table, columns, step.cwd);
      if (
        actual.rowCount !== expected.rowCount ||
        actual.contentSha256 !== expected.contentSha256
      ) {
        const diff = diffFingerprints(expected, actual);
        throw new Error(
          `FAIL-CLOSED (content verification mismatch): "${step.dbName}.${step.table}" failed SHA-256 verification ` +
            `(expected=${expected.rowCount}:${expected.contentSha256.slice(0, 12)}, actual=${actual.rowCount}:${actual.contentSha256.slice(0, 12)}, ` +
            `extraTargetIds=${JSON.stringify(diff.extraInTarget)}, missingTargetIds=${JSON.stringify(diff.missingInTarget)}, modifiedIds=${JSON.stringify(diff.modifiedIds)}).`,
        );
      }
      journal.targets[step.targetKey].tables[step.table].verified = {
        rowCount: actual.rowCount,
        contentSha256: actual.contentSha256,
      };
    }
    saveJournal();

    // Phase 7: ONLY AFTER ALL VERIFICATIONS PASS -> backup, persist journal, then atomically patch with rollback on partial failure
    journal.phase = 'update_wrangler_config';
    const marketCfg = path.join(marketDir, 'wrangler.json');
    const atlasCfg = path.join(atlasDir, 'wrangler.json');
    const marketBak = path.join(runDir, 'poe2-market.wrangler.json.bak');
    const atlasBak = path.join(runDir, 'poe2-atlas.wrangler.json.bak');
    journal.files.wranglerBackups = [marketBak, atlasBak];
    journal.wranglerPatched = [];
    saveJournal();
    const patched = [];
    try {
      atomicPatchWranglerJson(marketCfg, targetEnv, marketId, marketBak);
      patched.push({ cfg: marketCfg, bak: marketBak });
      journal.wranglerPatched.push(marketCfg);
      saveJournal();
      atomicPatchWranglerJson(atlasCfg, targetEnv, atlasId, atlasBak);
      patched.push({ cfg: atlasCfg, bak: atlasBak });
      journal.wranglerPatched.push(atlasCfg);
      saveJournal();
    } catch (patchErr) {
      const rolledBack = [];
      for (const item of patched.reverse()) {
        if (existsSync(item.bak)) {
          copyFileSync(item.bak, item.cfg);
          rolledBack.push(item.cfg);
        }
      }
      journal.wranglerRollback = { attempted: true, restoredFiles: rolledBack };
      saveJournal();
      throw patchErr;
    }
    journal.wranglerUpdated = true;
    journal.phase = 'completed';
    journal.status = 'completed';
    journal.finishedAt = new Date().toISOString();
    saveJournal();

    return {
      status: 'completed',
      runId,
      journalPath,
      marketId,
      atlasId,
      snapshots: journal.snapshots.dump,
      targets: journal.targets,
    };
  } catch (err) {
    journal.status = 'failed';
    journal.error = err instanceof Error ? err.message : String(err);
    journal.failedAt = new Date().toISOString();
    saveJournal();
    throw err;
  }
}

/**
 * Post-route-cutover 3-way verification gate.
 * Run AFTER new workers (with MIGRATION_READ_ONLY=1) have taken over Cloudflare Routes,
 * BEFORE disabling MIGRATION_READ_ONLY or deploying stripped poe2-page.
 * Proves source_now === journal_snapshot === target_now (rowCount + canonical SHA-256),
 * catching any late write into old DB between postSnapshot and route takeover.
 */
export function verifyCutover(adapter, journalPath, options = {}) {
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  if (journal.status !== 'completed') {
    throw new Error(`FAIL-CLOSED: cannot verify cutover for non-completed journal (${journal.status})`);
  }
  const marketDir = options.marketDir ?? MARKET_DIR;
  const atlasDir = options.atlasDir ?? ATLAS_DIR;
  const marketDbName = journal.targets.market.dbName;
  const atlasDbName = journal.targets.atlas.dbName;

  const sourceNow = adapter.readSourceSnapshot();
  const plan = [
    { dbName: marketDbName, cwd: marketDir, table: 'archives' },
    { dbName: marketDbName, cwd: marketDir, table: 'directory_config' },
    { dbName: atlasDbName, cwd: atlasDir, table: 'atlas_archives' },
    { dbName: atlasDbName, cwd: atlasDir, table: 'atlas_directory_config' },
  ];

  const report = {};
  for (const step of plan) {
    const expected = journal.snapshots.dump[step.table];
    const src = sourceNow[step.table];
    if (!src) throw new Error(`FAIL-CLOSED: source missing table "${step.table}" during cutover verify`);
    if (src.rowCount !== expected.rowCount || src.contentSha256 !== expected.contentSha256) {
      throw new Error(
        `FAIL-CLOSED (late source write detected after export): "${step.table}" drifted before route takeover ` +
          `(migrated=${expected.rowCount}:${expected.contentSha256.slice(0, 12)}, sourceNow=${src.rowCount}:${src.contentSha256.slice(0, 12)}). ` +
          `Keep MIGRATION_READ_ONLY=1, do NOT unfreeze or strip main site; reconcile delta first.`,
      );
    }
    const targetNow = adapter.readTargetTable(
      step.dbName,
      step.table,
      REQUIRED_TABLES[step.table],
      step.cwd,
    );
    if (
      targetNow.rowCount !== expected.rowCount ||
      targetNow.contentSha256 !== expected.contentSha256
    ) {
      throw new Error(
        `FAIL-CLOSED (target drift before unfreeze): "${step.dbName}.${step.table}" drifted ` +
          `(migrated=${expected.rowCount}:${expected.contentSha256.slice(0, 12)}, targetNow=${targetNow.rowCount}:${targetNow.contentSha256.slice(0, 12)}).`,
      );
    }
    report[step.table] = {
      rowCount: targetNow.rowCount,
      contentSha256: targetNow.contentSha256,
      threeWayMatch: true,
    };
  }

  journal.cutoverVerifiedAt = new Date().toISOString();
  journal.cutoverVerification = report;
  writeFileSync(journalPath, JSON.stringify(journal, null, 2) + '\n', 'utf8');
  return { status: 'cutover_verified', runId: journal.runId, report };
}

/** Remote Cloudflare Wrangler adapter (used only when --execute or --verify-cutover is explicitly requested). */
function createWranglerAdapter(sourceDbName, freezeUrl = null) {
  function runWrangler(args, cwd = SOURCE_REPO) {
    return execFileSync(process.execPath, [WRANGLER_JS, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  function queryRemoteRows(dbName, table, columns, cwd) {
    const tableCheck = JSON.parse(
      runWrangler(
        [
          'd1',
          'execute',
          dbName,
          '--remote',
          '--command',
          `SELECT name FROM sqlite_master WHERE type='table' AND name=${sqlLiteral(table)};`,
          '--json',
        ],
        cwd,
      ),
    );
    if (!tableCheck?.[0]?.results?.length) {
      throw new Error(`FAIL-CLOSED: remote D1 "${dbName}" is missing table "${table}"`);
    }
    const res = JSON.parse(
      runWrangler(
        [
          'd1',
          'execute',
          dbName,
          '--remote',
          '--command',
          `SELECT ${columns.join(', ')} FROM ${table} ORDER BY id ASC;`,
          '--json',
        ],
        cwd,
      ),
    );
    return fingerprintRows(table, columns, res?.[0]?.results ?? []);
  }

  return {
    checkWriteFreeze() {
      if (!freezeUrl) {
        return { frozen: false, reason: 'missing --require-freeze-url' };
      }
      const raw = execFileSync(
        process.execPath,
        [
          '-e',
          `fetch(${JSON.stringify(freezeUrl)}, { cache: 'no-store' }).then(async (r) => { const hdr = r.headers.get('x-poe2-tools-write-frozen'); let body = {}; try { body = await r.json(); } catch {} console.log(JSON.stringify({ status: r.status, header: hdr, body })); })`,
        ],
        { encoding: 'utf8' },
      );
      const probe = JSON.parse(raw.trim());
      const frozen =
        probe.status === 200 &&
        probe.header === '1' &&
        probe.body?.toolsWriteFrozen === true;
      return { frozen, freezeUrl, probe };
    },
    readSourceSnapshot() {
      const snaps = {};
      for (const [table, columns] of Object.entries(REQUIRED_TABLES)) {
        snaps[table] = queryRemoteRows(sourceDbName, table, columns, SOURCE_REPO);
      }
      return snaps;
    },
    exportSourceDump(outPath) {
      runWrangler(['d1', 'export', sourceDbName, '--remote', '--output', outPath], SOURCE_REPO);
    },
    ensureTargetDb(dbName) {
      const list = JSON.parse(runWrangler(['d1', 'list', '--json'], SOURCE_REPO));
      const existing = list.find((item) => item.name === dbName);
      if (existing) return existing.uuid;
      const out = runWrangler(['d1', 'create', dbName], SOURCE_REPO);
      const m = out.match(/"database_id"\s*:\s*"([0-9a-f-]{36})"/i);
      if (!m) throw new Error(`Failed to parse database_id for ${dbName}:\n${out}`);
      return m[1];
    },
    applySchema(dbName, schemaPath) {
      // Run from SOURCE_REPO so wrangler resolves the real remote D1 UUID via API
      // instead of reading an unpatched placeholder database_id from target wrangler.json.
      runWrangler(['d1', 'execute', dbName, '--remote', '--file', schemaPath], SOURCE_REPO);
    },
    readTargetTable(dbName, table, columns) {
      return queryRemoteRows(dbName, table, columns, SOURCE_REPO);
    },
    executeTargetSql(dbName, sqlFilePath) {
      runWrangler(['d1', 'execute', dbName, '--remote', '--file', sqlFilePath], SOURCE_REPO);
    },
  };
}

// CLI entrypoint
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const argVal = (flag) => {
    const i = process.argv.indexOf(flag);
    return i !== -1 ? process.argv[i + 1] : null;
  };
  if (process.argv.includes('--execute')) {
    const targetEnv = argVal('--env') || 'production';
    if (!['production', 'preview'].includes(targetEnv)) {
      throw new Error(`Invalid --env value: ${targetEnv} (expected production or preview)`);
    }
    const freezeUrl = argVal('--require-freeze-url');
    const sourceDbName = targetEnv === 'preview' ? 'poe2-page-preview' : 'poe2-market';
    const result = runMigration(createWranglerAdapter(sourceDbName, freezeUrl), {
      targetEnv,
      requireWriteFreeze: true,
    });
    console.log(JSON.stringify(result, null, 2));
  } else if (process.argv.includes('--verify-cutover')) {
    const targetEnv = argVal('--env') || 'production';
    const journalPath = argVal('--journal');
    if (!journalPath) throw new Error('Missing --journal <path/to/journal.json>');
    const sourceDbName = targetEnv === 'preview' ? 'poe2-page-preview' : 'poe2-market';
    const result = verifyCutover(createWranglerAdapter(sourceDbName), journalPath);
    console.log(JSON.stringify(result, null, 2));
  } else if (process.argv.includes('--dry-run-local')) {
    console.log('Run full local migration test suite via: node --test C:/Users/mok3/orca/migrate-d1-split.test.mjs');
  } else {
    console.log(
      'Usage: node migrate-d1-split.mjs --execute --require-freeze-url <url> [--env production|preview] | --verify-cutover --journal <path> [--env production|preview]',
    );
  }
}
