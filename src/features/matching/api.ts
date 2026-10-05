import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";
import type { SkillRef } from "@/features/workers/api";

export interface MatchHit {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  province: string | null;
  city: string | null;
  willing_to_travel: boolean;
  experience_years: number | null;
  available_from: string | null;
  availability_confirmed_at: string | null;
  location_tier: number;
  location_reason: string;
  contact_ready: boolean;
  skills: SkillRef[];
}

export interface MatchResult {
  matches: MatchHit[];
  needs_confirmation: MatchHit[];
  totals: { matches: number; needs_confirmation: number; not_available: number; reserved: number; later_start: number };
  fresh_days: number;
}

export interface JobQuery {
  skills: string[];
  province: string;
  city: string;
  start: string;
  headcount: number;
}

export async function matchWorkers(q: JobQuery): Promise<MatchResult> {
  if (!supabase) throw new Error("Supabase is not configured");
  return must(await supabase.rpc("match_workers", {
    p_skill_ids: q.skills,
    p_start_date: q.start,
    p_province: q.province.trim() || null,
    p_city: q.city.trim() || null,
    p_limit: 50,
  })) as MatchResult;
}
