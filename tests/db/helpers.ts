/**
 * Database test helpers. These run against the LOCAL Supabase stack only
 * (`supabase start`). Users are created with throwaway random passwords and every
 * permission check uses that user's real signed-in session through the public API —
 * the service-role client is used only for setup, never to prove RLS.
 */
import { execSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Role = "admin" | "contributor" | "viewer" | "owner" | "deployer";

function localEnv() {
  const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.API_URL ?? "")) {
    throw new Error("DB tests only run against a local Supabase stack. Run `supabase start`.");
  }
  return env;
}

const env = localEnv();
export const API_URL = env.API_URL;
const PUBLISHABLE = env.PUBLISHABLE_KEY || env.ANON_KEY;
const SERVICE = env.SERVICE_ROLE_KEY || env.SECRET_KEY;

const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };

/** Privileged setup client. Never used to assert permissions. */
export const service = createClient(API_URL, SERVICE, noPersist);

export function anonClient() {
  return createClient(API_URL, PUBLISHABLE, noPersist);
}

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

const runId = randomUUID().slice(0, 8);

export async function createUser(role: Role, opts: { active?: boolean; name?: string } = {}): Promise<TestUser> {
  const email = `${role}-${runId}-${randomUUID().slice(0, 6)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await service.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { display_name: opts.name ?? `Test ${role}` },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const { error: pErr } = await service.from("profiles")
    .update({ role, active: opts.active ?? true }).eq("id", data.user.id);
  if (pErr) throw pErr;
  const client = anonClient();
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { id: data.user.id, email, client };
}

export async function setActive(userId: string, active: boolean) {
  const { error } = await service.from("profiles").update({ active }).eq("id", userId);
  if (error) throw error;
}

export async function skillId(label: string): Promise<string> {
  const { data, error } = await service.from("skills").select("id").eq("label", label).single();
  if (error) throw error;
  return data.id;
}

export const uniq = (s: string) => `${s} ${randomUUID().slice(0, 6)}`;

/** Asserts a PostgREST/RPC call was refused, returning the error. */
export function expectDenied(res: { error: unknown; data?: unknown }) {
  if (!res.error) throw new Error(`Expected the call to be denied, got data: ${JSON.stringify(res.data)}`);
  return res.error as { code?: string; message: string };
}

export async function saveWorker(client: SupabaseClient, worker: Record<string, unknown>, skills: string[], opts: {
  id?: string; primary?: string; areas?: { province: string; city?: string }[]; expected?: string;
} = {}) {
  return client.rpc("save_worker", {
    p_worker: worker,
    p_skill_ids: skills,
    p_primary_skill_id: opts.primary ?? skills[0] ?? null,
    p_work_areas: opts.areas ?? [],
    p_worker_id: opts.id ?? null,
    p_expected_updated_at: opts.expected ?? null,
  });
}

/**
 * Direct SQL on the LOCAL database for fixture setup that the API deliberately forbids
 * (e.g. backdating a confirmation). Never used to assert permissions.
 */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: env.DB_URL });
  await client.connect();
  try {
    return (await client.query(text, params)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Sets a worker's confirmation time, bypassing the server-time stamping trigger (fixtures only). */
export async function backdateConfirmation(workerId: string, iso: string | null) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: env.DB_URL });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    await client.query("update public.workers set availability_confirmed_at = $2 where id = $1", [workerId, iso]);
    await client.query("commit");
  } finally {
    await client.end();
  }
}
