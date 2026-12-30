import assert from "node:assert/strict";
import fs from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const directory = resolve(__dirname, "../../supabase/migrations");

test("migrations give only the backend role table access on a new Supabase project", async () => {
  // No default table grants here, matching how new Supabase projects behave.
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const file of fs.readdirSync(directory).filter((name) => name.endsWith(".sql")).sort())
      await db.exec(fs.readFileSync(resolve(directory, file), "utf8"));

    const { rows } = await db.query<{ name: string; role: string; privilege: string; allowed: boolean }>(`
      select c.relname name, r.role, p.privilege, has_table_privilege(r.role, c.oid, p.privilege) allowed
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'),('authenticated'),('service_role')) r(role)
      cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) p(privilege)
      where n.nspname = 'public' and c.relkind = 'r'`);
    assert.equal(new Set(rows.map((row) => row.name)).size, 29);
    assert.deepEqual(rows.filter((row) => row.allowed !== (row.role === "service_role")), []);
  } finally {
    await db.close();
  }
});
