import http from 'node:http';
import type { PGlite } from '@electric-sql/pglite';
import app from '../../src/app.js';
import { setRpcRunnerForTests } from '../../src/models/matchLifecycleRepo.js';
import { SupabaseRepo, type Role } from '../../src/models/supabaseRepo.js';
import { addUser } from './migratedDb.js';

/** The real API on the real SQL rules, both inside this process. */
export async function startSqlApp(db: PGlite) {
  setRpcRunnerForTests((name, args) => {
    const keys = Object.keys(args);
    return db.transaction(async (tx) => {
      await tx.exec('set local role service_role');
      return (await tx.query<any>(`select ${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(',')}) r`, Object.values(args))).rows[0].r;
    });
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  return {
    call: async (user: string | null, method: string, path: string, body?: unknown) => {
      const res = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer test_token:${user}:t%40example.com` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: (await res.json()) as any };
    },
    stop: async () => {
      setRpcRunnerForTests(null);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}

/** The same account in the test database and in the in-memory login store. */
export async function addAccount(db: PGlite, id: string, name: string, roles: Role[]): Promise<void> {
  await addUser(db, id, name, roles);
  await SupabaseRepo.createProfile({ id, name, email: `${id}@example.com`, role: roles[0] });
  for (const role of roles) await SupabaseRepo.addRole(id, role);
}
