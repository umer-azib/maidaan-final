import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { createSecureContext } from 'node:tls';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/;
const DATABASE_NAME_PATTERN = /^[a-zA-Z0-9_$-]{1,63}$/;
// Supabase direct PostgreSQL connections are approved on port 5432 only.
const APPROVED_DATABASE_PORT = 5432;

interface InternalDatabaseConfig {
  connectionString: string;
  projectRef: string;
  hostname: string;
  port: typeof APPROVED_DATABASE_PORT;
  databaseName: string;
}

export interface DemoSeedDatabaseMetadata {
  projectRef: string;
  hostname: string;
  port: number;
  databaseName: string;
  tls: 'verified';
}

export interface DemoSeedQueryClient {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>>;
}

export interface DemoSeedTransactionOptions {
  /** Writes are committed only when this is explicitly true. */
  apply?: boolean;
}

/** Indicates rollback failure while keeping the original transaction error as `cause`. */
export class DemoSeedRollbackError extends Error {
  readonly rollbackFailed = true;
  readonly rollbackFailureCode?: string;

  constructor(originalError: unknown, rollbackError: unknown) {
    super('Demo seed transaction failed and rollback also failed.', { cause: originalError });
    this.name = 'DemoSeedRollbackError';
    const code = (rollbackError as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
      this.rollbackFailureCode = code;
    }
  }
}

let pool: Pool | undefined;

function readInternalConfig(env: NodeJS.ProcessEnv = process.env): InternalDatabaseConfig {
  const connectionString = env.DEMO_SEED_DATABASE_URL?.trim();
  const projectRef = env.DEMO_SEED_ALLOWED_PROJECT_REF?.trim();
  const allowedDatabaseHost = env.DEMO_SEED_ALLOWED_DATABASE_HOST?.trim().toLowerCase();

  if (!connectionString || !projectRef || !allowedDatabaseHost) {
    throw new Error('Demo seed database configuration is incomplete.');
  }
  if (!PROJECT_REF_PATTERN.test(projectRef)) {
    throw new Error('Demo seed project reference is invalid.');
  }

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('Demo seed database URL is invalid.');
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('Demo seed database URL must use PostgreSQL.');
  }
  if (!url.username || !url.password) {
    throw new Error('Demo seed database URL must include protected database credentials.');
  }
  if (url.hash || url.search) {
    throw new Error('Demo seed database URL parameters and fragments are not allowed.');
  }

  const expectedDirectHost = `db.${projectRef}.supabase.co`;
  if (
    url.hostname.toLowerCase() !== allowedDatabaseHost ||
    allowedDatabaseHost !== expectedDirectHost
  ) {
    throw new Error('Demo seed database host is not the allowlisted project database host.');
  }

  if (url.port !== String(APPROVED_DATABASE_PORT)) {
    throw new Error(`Demo seed database port must be ${APPROVED_DATABASE_PORT}.`);
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  } catch {
    throw new Error('Demo seed database name is invalid.');
  }
  if (!DATABASE_NAME_PATTERN.test(databaseName)) {
    throw new Error('Demo seed database name is invalid.');
  }

  return {
    connectionString,
    projectRef,
    hostname: expectedDirectHost,
    port: APPROVED_DATABASE_PORT,
    databaseName,
  };
}

function readOptionalCaCertificate(env: NodeJS.ProcessEnv): string | undefined {
  const configuredPath = env.DEMO_SEED_DATABASE_CA_CERT_PATH;
  if (configuredPath === undefined) return undefined;
  if (!configuredPath.trim()) {
    throw new Error('Demo seed database CA certificate path is invalid.');
  }

  let certificate: string;
  try {
    certificate = readFileSync(configuredPath, 'utf8');
  } catch {
    throw new Error('Demo seed database CA certificate file could not be read.');
  }

  const trimmedCertificate = certificate.trim();
  const blocks = trimmedCertificate.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
  if (!trimmedCertificate || !blocks || blocks.join('').replace(/\s/g, '') !== trimmedCertificate.replace(/\s/g, '')) {
    throw new Error('Demo seed database CA certificate file is invalid.');
  }

  try {
    if (blocks.some((block) => !new X509Certificate(block).ca)) {
      throw new Error('not a CA certificate');
    }
    createSecureContext({ ca: trimmedCertificate });
  } catch {
    throw new Error('Demo seed database CA certificate file is invalid.');
  }

  return trimmedCertificate;
}

export function getDemoSeedDatabaseMetadata(
  env: NodeJS.ProcessEnv = process.env,
): DemoSeedDatabaseMetadata {
  const config = readInternalConfig(env);
  return {
    projectRef: config.projectRef,
    hostname: config.hostname,
    port: config.port,
    databaseName: config.databaseName,
    tls: 'verified',
  };
}

/** Creates the private pool without returning its credential-bearing configuration. */
export function createDemoSeedPool(env: NodeJS.ProcessEnv = process.env): void {
  if (pool) return;
  const config = readInternalConfig(env);
  const caCertificate = readOptionalCaCertificate(env);

  pool = new Pool({
    connectionString: config.connectionString,
    ssl: {
      rejectUnauthorized: true,
      ...(caCertificate ? { ca: caCertificate } : {}),
    },
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    max: 2,
    application_name: 'maidaan-demo-seeder',
  });
}

function maskSqlNonCode(sql: string): string {
  const output = sql.split('');
  let i = 0;
  let blockDepth = 0;
  let quote: "'" | '"' | '`' | undefined;
  let dollarDelimiter: string | undefined;

  const blank = (index: number) => {
    if (output[index] !== '\n' && output[index] !== '\r') output[index] = ' ';
  };

  while (i < sql.length) {
    if (dollarDelimiter) {
      if (sql.startsWith(dollarDelimiter, i)) {
        for (let j = i; j < i + dollarDelimiter.length; j += 1) blank(j);
        i += dollarDelimiter.length;
        dollarDelimiter = undefined;
      } else {
        blank(i++);
      }
      continue;
    }

    if (blockDepth > 0) {
      if (sql.startsWith('/*', i)) {
        blank(i++);
        blank(i++);
        blockDepth += 1;
      } else if (sql.startsWith('*/', i)) {
        blank(i++);
        blank(i++);
        blockDepth -= 1;
      } else {
        blank(i++);
      }
      continue;
    }

    if (quote) {
      const current = sql[i];
      blank(i);
      if (current === quote) {
        if (sql[i + 1] === quote) {
          blank(i + 1);
          i += 2;
        } else {
          quote = undefined;
          i += 1;
        }
      } else {
        i += 1;
      }
      continue;
    }

    if (sql.startsWith('--', i)) {
      while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') blank(i++);
      continue;
    }
    if (sql.startsWith('/*', i)) {
      blank(i++);
      blank(i++);
      blockDepth = 1;
      continue;
    }
    if (sql[i] === "'" || sql[i] === '"' || sql[i] === '`') {
      quote = sql[i] as "'" | '"' | '`';
      blank(i++);
      continue;
    }
    if (sql[i] === '$') {
      const delimiter = sql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/)?.[0];
      if (delimiter) {
        dollarDelimiter = delimiter;
        for (let j = i; j < i + delimiter.length; j += 1) blank(j);
        i += delimiter.length;
        continue;
      }
    }
    i += 1;
  }

  return output.join('');
}

function assertTransactionControlIsManagedByHelper(sql: string): void {
  const statements = maskSqlNonCode(sql).split(';');
  for (const statement of statements) {
    const tokens = statement.trim().match(/^([a-z]+)(?:\s+([a-z]+))?/i);
    if (!tokens) continue;
    const command = tokens[1].toUpperCase();
    const second = tokens[2]?.toUpperCase();
    if (
      ['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE', 'CALL', 'DO'].includes(command) ||
      (command === 'PREPARE' && second === 'TRANSACTION') ||
      (command === 'SET' && second === 'TRANSACTION')
    ) {
      throw new Error('Transaction control is managed by the demo seed transaction helper.');
    }
  }
}

function assertReadOnlyStatementIsSafe(sql: string): void {
  assertTransactionControlIsManagedByHelper(sql);

  const maskedSql = maskSqlNonCode(sql);
  const statements = maskedSql.split(';').map((statement) => statement.trim()).filter(Boolean);
  if (statements.length !== 1) {
    throw new Error('Read-only transactions accept exactly one SQL statement.');
  }

  const statement = statements[0];
  if (/^SET\s+(?:(?:SESSION|LOCAL)\s+)?CHARACTERISTICS\s+AS\s+TRANSACTION\b/i.test(statement)) {
    throw new Error('Transaction control is managed by the demo seed transaction helper.');
  }
  const command = statement.match(/^([a-z]+)/i)?.[1]?.toUpperCase();
  if (command && ['SET', 'RESET', 'DISCARD', 'LISTEN', 'UNLISTEN', 'NOTIFY', 'PREPARE', 'DEALLOCATE', 'LOCK'].includes(command)) {
    throw new Error('Read-only helper does not allow session or transaction control statements.');
  }
  if (command && ['ALTER', 'DROP'].includes(command)) {
    throw new Error('DDL is not allowed through the read-only query interface.');
  }
  if (/^CREATE\s+(?:TEMP|TEMPORARY)\b/i.test(statement)) {
    throw new Error('Temporary DDL is not allowed through the read-only query interface.');
  }
  if (/\bSELECT\b[\s\S]*?\bINTO\b/i.test(statement)) {
    throw new Error('SELECT INTO is not allowed through the read-only query interface.');
  }
  if (/\b(?:nextval|setval|pg_advisory_lock|pg_try_advisory_lock|pg_advisory_unlock|pg_advisory_unlock_all)\s*\(/i.test(statement)) {
    throw new Error('State-changing PostgreSQL functions are not allowed through the read-only query interface.');
  }
}

export async function withDemoSeedTransaction<T>(
  callback: (client: DemoSeedQueryClient) => Promise<T>,
  options: DemoSeedTransactionOptions = {},
): Promise<T> {
  if (!pool) throw new Error('Demo seed database pool has not been created.');

  const client = await pool.connect();
  let transactionStarted = false;
  let released = false;
  try {
    transactionStarted = true;
    await client.query('BEGIN');

    const restrictedClient: DemoSeedQueryClient = {
      query: async <Row extends QueryResultRow = QueryResultRow>(
        text: string,
        values?: readonly unknown[],
      ): Promise<QueryResult<Row>> => {
        assertTransactionControlIsManagedByHelper(text);
        return client.query<Row>(text, values ? [...values] : undefined);
      },
    };

    const result = await callback(restrictedClient);
    if (options.apply === true) {
      await client.query('COMMIT');
      transactionStarted = false;
    } else {
      await client.query('ROLLBACK');
      transactionStarted = false;
    }
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        released = true;
        client.release(new Error('Demo seed rollback failed; discard this connection.'));
        throw new DemoSeedRollbackError(error, rollbackError);
      }
    }
    throw error;
  } finally {
    if (!released) client.release();
  }
}

/** Executes one read-only query in an enforced PostgreSQL read-only transaction. */
export async function withDemoSeedReadOnlyTransaction<T>(
  callback: (client: DemoSeedQueryClient) => Promise<T>,
): Promise<T> {
  if (!pool) throw new Error('Demo seed database pool has not been created.');

  const client = await pool.connect();
  let transactionStarted = false;
  let released = false;
  try {
    transactionStarted = true;
    await client.query('BEGIN READ ONLY');

    const restrictedClient: DemoSeedQueryClient = {
      query: async <Row extends QueryResultRow = QueryResultRow>(
        text: string,
        values?: readonly unknown[],
      ): Promise<QueryResult<Row>> => {
        assertReadOnlyStatementIsSafe(text);
        return client.query<Row>(text, values ? [...values] : undefined);
      },
    };

    const result = await callback(restrictedClient);
    await client.query('ROLLBACK');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        released = true;
        client.release(new Error('Demo seed read-only rollback failed; discard this connection.'));
        throw new DemoSeedRollbackError(error, rollbackError);
      }
    }
    throw error;
  } finally {
    if (!released) client.release();
  }
}

export async function closeDemoSeedPool(): Promise<void> {
  const activePool = pool;
  pool = undefined;
  if (activePool) await activePool.end();
}
