import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rootCertificates } from 'node:tls';
import { afterEach, describe, it, type TestContext } from 'node:test';
import { Pool, type PoolClient } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import {
  closeDemoSeedPool,
  createDemoSeedPool,
  DemoSeedRollbackError,
  getDemoSeedDatabaseMetadata,
  withDemoSeedReadOnlyTransaction,
  withDemoSeedTransaction,
} from '../src/demo/postgres.js';

const projectRef = 'abcdefghijklmnopqrst';
const databaseHost = `db.${projectRef}.supabase.co`;
const password = 'fake-test-password';
const validEnv = (): NodeJS.ProcessEnv => ({
  DEMO_SEED_DATABASE_URL: `postgresql://demo_user:${password}@${databaseHost}:5432/postgres`,
  DEMO_SEED_ALLOWED_PROJECT_REF: projectRef,
  DEMO_SEED_ALLOWED_DATABASE_HOST: databaseHost,
});

afterEach(async () => {
  await closeDemoSeedPool();
});

describe('demo PostgreSQL configuration', () => {
  it('rejects missing configuration', () => {
    assert.throws(() => getDemoSeedDatabaseMetadata({}), /configuration is incomplete/);
  });

  it('rejects invalid project references', () => {
    const env = validEnv();
    env.DEMO_SEED_ALLOWED_PROJECT_REF = 'short';
    assert.throws(() => getDemoSeedDatabaseMetadata(env), /project reference is invalid/);
  });

  it('rejects hostnames outside the exact project allowlist', () => {
    const env = validEnv();
    env.DEMO_SEED_DATABASE_URL = 'postgresql://demo_user:fake-test-password@attacker.example:5432/postgres';
    assert.throws(() => getDemoSeedDatabaseMetadata(env), /host is not the allowlisted/);
  });

  it('accepts only the explicitly approved port', () => {
    const metadata = getDemoSeedDatabaseMetadata(validEnv());
    assert.equal(metadata.port, 5432);

    const unexpectedPort = validEnv();
    unexpectedPort.DEMO_SEED_DATABASE_URL = `postgresql://demo_user:${password}@${databaseHost}:6543/postgres`;
    assert.throws(() => getDemoSeedDatabaseMetadata(unexpectedPort), /port must be 5432/);

    const missingPort = validEnv();
    missingPort.DEMO_SEED_DATABASE_URL = `postgresql://demo_user:${password}@${databaseHost}/postgres`;
    assert.throws(() => getDemoSeedDatabaseMetadata(missingPort), /port must be 5432/);
  });

  it('rejects malformed URLs, TLS disabling, and unverified-certificate parameters', () => {
    const malformed = validEnv();
    malformed.DEMO_SEED_DATABASE_URL = 'postgresql://not a url';
    assert.throws(() => getDemoSeedDatabaseMetadata(malformed), /database URL is invalid/);

    for (const tlsParameter of ['sslmode=disable', 'sslmode=no-verify']) {
      const env = validEnv();
      env.DEMO_SEED_DATABASE_URL += `?${tlsParameter}`;
      assert.throws(() => getDemoSeedDatabaseMetadata(env), /parameters and fragments are not allowed/);
    }
  });

  it('returns sanitized metadata and no credentials through public APIs', () => {
    const metadata = getDemoSeedDatabaseMetadata(validEnv());
    assert.deepEqual(metadata, {
      projectRef,
      hostname: databaseHost,
      port: 5432,
      databaseName: 'postgres',
      tls: 'verified',
    });
    assert.equal(JSON.stringify(metadata).includes(password), false);
    assert.equal(JSON.stringify(metadata).includes('postgresql://'), false);
    assert.equal(createDemoSeedPool(validEnv()), undefined);
  });

  it('passes a configured CA only to the dedicated pool and keeps TLS verification enabled', async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'maidaan-demo-ca-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const caCertificate = rootCertificates.find((certificate) => new X509Certificate(certificate).ca);
    assert.ok(caCertificate, 'the Node test runtime must include a CA certificate');
    const caPath = join(directory, 'database-ca.pem');
    writeFileSync(caPath, caCertificate, 'utf8');

    const env = validEnv();
    env.DEMO_SEED_DATABASE_CA_CERT_PATH = caPath;
    const before = {
      roots: [...rootCertificates],
      nodeOptions: process.env.NODE_OPTIONS,
      extraCa: process.env.NODE_EXTRA_CA_CERTS,
      rejectUnauthorized: process.env.NODE_TLS_REJECT_UNAUTHORIZED,
    };

    const client = {
      query: async () => ({ rows: [] }),
      release: () => undefined,
    } as unknown as PoolClient;
    let poolSsl: { rejectUnauthorized?: boolean; ca?: string } | undefined;
    t.mock.method(Pool.prototype, 'connect', async function () {
      poolSsl = (this as unknown as { options: { ssl: typeof poolSsl } }).options.ssl;
      return client;
    });

    createDemoSeedPool(env);
    await withDemoSeedReadOnlyTransaction(async (connection) => connection.query('SELECT 1'));

    assert.equal(poolSsl?.rejectUnauthorized, true);
    assert.equal(poolSsl?.ca, caCertificate);
    assert.deepEqual({
      roots: [...rootCertificates],
      nodeOptions: process.env.NODE_OPTIONS,
      extraCa: process.env.NODE_EXTRA_CA_CERTS,
      rejectUnauthorized: process.env.NODE_TLS_REJECT_UNAUTHORIZED,
    }, before);
  });

  it('rejects configured missing, unreadable-content, empty, and malformed CA files safely', (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'maidaan-demo-invalid-ca-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const missingPath = join(directory, 'missing.pem');
    const emptyPath = join(directory, 'empty.pem');
    const malformedPath = join(directory, 'malformed.pem');
    const secretMarker = 'private-certificate-path-marker';
    writeFileSync(emptyPath, '  \n');
    writeFileSync(malformedPath, `not a certificate ${secretMarker}`);

    for (const [path, message] of [
      [missingPath, /certificate file could not be read/],
      [emptyPath, /certificate file is invalid/],
      [malformedPath, /certificate file is invalid/],
    ] as const) {
      const env = validEnv();
      env.DEMO_SEED_DATABASE_CA_CERT_PATH = path;
      assert.throws(() => createDemoSeedPool(env), (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, message);
        assert.equal(error.message.includes(path), false);
        assert.equal(error.message.includes(secretMarker), false);
        return true;
      });
    }

    const blankPath = validEnv();
    blankPath.DEMO_SEED_DATABASE_CA_CERT_PATH = '  ';
    assert.throws(() => createDemoSeedPool(blankPath), /certificate path is invalid/);
  });
});

interface MockClientBehavior {
  beginError?: Error;
  rollbackError?: Error;
}

function mockClient(t: TestContext, behavior: MockClientBehavior = {}) {
  const queries: string[] = [];
  const releases: (Error | boolean | undefined)[] = [];
  const client = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql === 'BEGIN' && behavior.beginError) throw behavior.beginError;
      if (sql === 'ROLLBACK' && behavior.rollbackError) throw behavior.rollbackError;
      return { rows: [] };
    },
    release: (error?: Error | boolean) => { releases.push(error); },
  } as unknown as PoolClient;

  createDemoSeedPool(validEnv());
  t.mock.method(Pool.prototype, 'connect', async () => client);
  return { queries, releases };
}

function mockReadOnlyPGliteClient(t: TestContext) {
  const db = new PGlite();
  const queries: string[] = [];
  const releases: (Error | boolean | undefined)[] = [];
  const client = {
    query: async (sql: string, values?: readonly unknown[]) => {
      queries.push(sql);
      return db.query(sql, values ? [...values] : undefined);
    },
    release: (error?: Error | boolean) => { releases.push(error); },
  } as unknown as PoolClient;

  t.after(async () => { await db.close(); });
  createDemoSeedPool(validEnv());
  t.mock.method(Pool.prototype, 'connect', async () => client);
  return { db, queries, releases };
}

describe('demo PostgreSQL transactions', () => {
  it('rolls back by default and releases the client exactly once', async (t) => {
    const client = mockClient(t);
    const result = await withDemoSeedTransaction(async (connection) => {
      await connection.query('SELECT public.demo_rpc($1::text)', ['parameter']);
      return 'done';
    });
    assert.equal(result, 'done');
    assert.deepEqual(client.queries, ['BEGIN', 'SELECT public.demo_rpc($1::text)', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
    assert.equal(client.releases[0], undefined);
  });

  it('commits only when apply mode is explicitly selected', async (t) => {
    const client = mockClient(t);
    await withDemoSeedTransaction(async () => 'done', { apply: true });
    assert.deepEqual(client.queries, ['BEGIN', 'COMMIT']);
    assert.equal(client.releases.length, 1);
  });

  it('rejects callback COMMIT and performs the helper rollback', async (t) => {
    const client = mockClient(t);
    await assert.rejects(
      withDemoSeedTransaction(async (connection) => { await connection.query('COMMIT'); }, { apply: true }),
      /Transaction control is managed/,
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
  });

  it('rejects callback ROLLBACK and performs the helper rollback', async (t) => {
    const client = mockClient(t);
    await assert.rejects(
      withDemoSeedTransaction(async (connection) => { await connection.query('ROLLBACK'); }),
      /Transaction control is managed/,
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
  });

  it('rejects transaction control after comments or another statement', async (t) => {
    const client = mockClient(t);
    await assert.rejects(
      withDemoSeedTransaction(async (connection) => {
        await connection.query('SELECT 1; /* comment */ COMMIT');
      }),
      /Transaction control is managed/,
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
  });

  it('does not let a quoted backslash hide a following transaction command', async (t) => {
    const client = mockClient(t);
    await assert.rejects(
      withDemoSeedTransaction(async (connection) => {
        await connection.query("SELECT 'backslash\\'; COMMIT");
      }),
      /Transaction control is managed/,
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
  });

  it('rolls back after callback failure and preserves the original error', async (t) => {
    const client = mockClient(t);
    const callbackError = new Error('callback failed');
    await assert.rejects(
      withDemoSeedTransaction(async () => { throw callbackError; }),
      (error) => error === callbackError,
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
    assert.equal(client.releases[0], undefined);
  });

  it('destroys the client after rollback failure and keeps the callback error identifiable', async (t) => {
    const rollbackError = new Error('rollback transport failure');
    Object.assign(rollbackError, { code: '08006' });
    const client = mockClient(t, { rollbackError });
    const callbackError = new Error('callback failed');
    await assert.rejects(
      withDemoSeedTransaction(async () => { throw callbackError; }),
      (error) => {
        assert.ok(error instanceof DemoSeedRollbackError);
        assert.equal(error.cause, callbackError);
        assert.equal(error.rollbackFailed, true);
        assert.equal(error.rollbackFailureCode, '08006');
        return true;
      },
    );
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
    assert.ok(client.releases[0] instanceof Error);
  });

  it('attempts rollback after BEGIN failure and releases once', async (t) => {
    const client = mockClient(t, { beginError: new Error('begin failed') });
    await assert.rejects(withDemoSeedTransaction(async () => undefined), /begin failed/);
    assert.deepEqual(client.queries, ['BEGIN', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
  });

  it('shuts the pool down safely and repeatably', async (t) => {
    createDemoSeedPool(validEnv());
    let endCalls = 0;
    t.mock.method(Pool.prototype, 'end', async () => { endCalls += 1; });
    await closeDemoSeedPool();
    await closeDemoSeedPool();
    assert.equal(endCalls, 1);
    await assert.rejects(withDemoSeedTransaction(async () => undefined), /pool has not been created/);
  });
});

describe('demo PostgreSQL read-only transactions', () => {
  it('starts a PostgreSQL READ ONLY transaction and automatically rolls it back', async (t) => {
    const client = mockReadOnlyPGliteClient(t);
    const result = await withDemoSeedReadOnlyTransaction(async (connection) => {
      const state = await connection.query<{ transaction_read_only: string }>(
        'SELECT current_setting($1) AS transaction_read_only',
        ['transaction_read_only'],
      );
      return state.rows[0]?.transaction_read_only;
    });

    assert.equal(result, 'on');
    assert.deepEqual(client.queries, [
      'BEGIN READ ONLY',
      'SELECT current_setting($1) AS transaction_read_only',
      'ROLLBACK',
    ]);
    assert.equal(client.releases.length, 1);
    assert.equal(client.releases[0], undefined);
  });

  it('rejects transaction control and multiple callback statements', async (t) => {
    const client = mockReadOnlyPGliteClient(t);
    for (const sql of [
      'COMMIT',
      'SET TRANSACTION READ WRITE',
      'SET SESSION CHARACTERISTICS AS TRANSACTION READ WRITE',
      'SET ROLE service_role',
      'LISTEN maidaan_demo',
      'SELECT 1; SELECT 2',
      'SELECT 1; /* hidden statement boundary */ SELECT 2',
    ]) {
      await assert.rejects(
        withDemoSeedReadOnlyTransaction(async (connection) => connection.query(sql)),
        /Transaction control is managed|session or transaction control|exactly one SQL statement/i,
      );
    }
    assert.deepEqual(client.queries, [
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
      'BEGIN READ ONLY', 'ROLLBACK',
    ]);
    assert.equal(client.releases.length, 7);
  });

  it('lets PostgreSQL reject writes inside the helper and proves database state is unchanged', async (t) => {
    const client = mockReadOnlyPGliteClient(t);
    await client.db.exec('CREATE TABLE read_only_probe(id integer PRIMARY KEY, value text); INSERT INTO read_only_probe VALUES (1, \'kept\');');
    const writes = [
      "INSERT INTO read_only_probe VALUES (2, 'inserted')",
      "UPDATE read_only_probe SET value = 'changed' WHERE id = 1",
      'DELETE FROM read_only_probe WHERE id = 1',
      'TRUNCATE TABLE read_only_probe',
      'WITH changed AS (DELETE FROM read_only_probe RETURNING *) SELECT count(*) FROM changed',
    ];

    for (const sql of writes) {
      await assert.rejects(
        withDemoSeedReadOnlyTransaction(async (connection) => connection.query(sql)),
        /read-only transaction/i,
      );
    }

    const rows = await client.db.query<{ id: number; value: string }>(
      'SELECT id, value FROM read_only_probe ORDER BY id',
    );
    assert.deepEqual(rows.rows, [{ id: 1, value: 'kept' }]);
  });

  it('lets PostgreSQL reject DDL and blocks temporary or state-changing operations', async (t) => {
    const client = mockReadOnlyPGliteClient(t);
    await assert.rejects(
      withDemoSeedReadOnlyTransaction(async (connection) =>
        connection.query('CREATE TABLE read_only_forbidden(id integer)'),
      ),
      /read-only transaction/i,
    );

    const ddl = [
      'CREATE TEMP TABLE read_only_forbidden(id integer)',
      'ALTER TABLE pg_class ADD COLUMN read_only_forbidden integer',
      'DROP TABLE pg_class',
      'SELECT 1 INTO TEMP read_only_forbidden',
      "SELECT nextval('read_only_probe_seq')",
      "SELECT setval('read_only_probe_seq', 1)",
    ];

    for (const sql of ddl) {
      await assert.rejects(
        withDemoSeedReadOnlyTransaction(async (connection) => connection.query(sql)),
        /DDL is not allowed|Temporary DDL is not allowed|SELECT INTO is not allowed|State-changing PostgreSQL functions/i,
      );
    }
    assert.deepEqual(client.queries, [
      'BEGIN READ ONLY', 'CREATE TABLE read_only_forbidden(id integer)', 'ROLLBACK',
      ...ddl.map(() => ['BEGIN READ ONLY', 'ROLLBACK']).flat(),
    ]);
  });

  it('rolls back and releases after callback failure', async (t) => {
    const client = mockReadOnlyPGliteClient(t);
    const callbackError = new Error('read-only callback failed');

    await assert.rejects(
      withDemoSeedReadOnlyTransaction(async () => { throw callbackError; }),
      (error) => error === callbackError,
    );
    assert.deepEqual(client.queries, ['BEGIN READ ONLY', 'ROLLBACK']);
    assert.equal(client.releases.length, 1);
    assert.equal(client.releases[0], undefined);
  });

  it('destroys the client if the read-only rollback fails', async (t) => {
    const rollbackError = new Error('read-only rollback transport failure');
    Object.assign(rollbackError, { code: '08006' });
    const queries: string[] = [];
    const releases: (Error | boolean | undefined)[] = [];
    const client = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql === 'ROLLBACK') throw rollbackError;
        return { rows: [] };
      },
      release: (error?: Error | boolean) => { releases.push(error); },
    } as unknown as PoolClient;

    createDemoSeedPool(validEnv());
    t.mock.method(Pool.prototype, 'connect', async () => client);
    await assert.rejects(
      withDemoSeedReadOnlyTransaction(async (connection) => connection.query('SELECT 1')),
      (error) => {
        assert.ok(error instanceof DemoSeedRollbackError);
        assert.equal(error.rollbackFailed, true);
        assert.equal(error.rollbackFailureCode, '08006');
        return true;
      },
    );
    assert.deepEqual(queries, ['BEGIN READ ONLY', 'SELECT 1', 'ROLLBACK', 'ROLLBACK']);
    assert.equal(releases.length, 1);
    assert.ok(releases[0] instanceof Error);
  });
});
