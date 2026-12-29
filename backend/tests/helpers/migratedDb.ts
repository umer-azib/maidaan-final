import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const dir = new URL("../../../supabase/migrations/", import.meta.url);
export const migrationFiles = () =>
  fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();

export async function applyMigrations(db: PGlite, files: string[]): Promise<void> {
  for (const file of files) {
    try {
      await db.exec(fs.readFileSync(new URL(file, dir), "utf8"));
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`);
    }
  }
}

/** An isolated in-process PostgreSQL with the Supabase roles and our real migrations. */
export async function migratedDb(files = migrationFiles()): Promise<PGlite> {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await applyMigrations(db, files);
  return db;
}

export async function addUser(db: PGlite, id: string, name: string, roles: string[]): Promise<void> {
  await db.query(`insert into auth.users values($1)`, [id]);
  await db.query(`insert into profiles(id,name,email,role) values($1,$2,$3,$4)`, [id, name, `${id}@example.com`, roles[0]]);
  for (const role of roles)
    await db.query(`insert into user_roles(user_id,role,status) values($1,$2,'ACTIVE') on conflict do nothing`, [id, role]);
}
