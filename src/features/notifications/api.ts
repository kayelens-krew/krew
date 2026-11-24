import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

export interface NotificationItem {
  id: number;
  read_at: string | null;
  created_at: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  actor_name: string | null;
  details: Record<string, unknown>;
}

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

export async function loadNotifications() {
  const [list, unread] = await Promise.all([
    db().from("my_notifications").select("*").order("created_at", { ascending: false }).limit(20),
    db().from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return { items: must(list) as NotificationItem[], unread: (unread.error ? 0 : unread.count) ?? 0 };
}

export async function markRead(ids: number[] | null) {
  must(await db().rpc("mark_notifications_read", { p_ids: ids }));
}

/** Where a notification opens. Deep links use ?open=<id>, so only visible records load. */
export function notificationHref(n: NotificationItem): string {
  const d = n.details ?? {};
  const id = n.entity_id ?? "";
  switch (n.entity_type) {
    case "worker": return id ? `/workers?open=${id}` : "/workers";
    case "application": return `/applications?open=${id}`;
    case "project": return `/projects?open=${id}`;
    case "assignment": return typeof d.project_id === "string" ? `/projects?open=${d.project_id}` : "/assignments";
    case "contact": return typeof d.worker_id === "string" ? `/workers?open=${d.worker_id}` : "/workers";
    case "shortlist": return `/shortlists/${id}`;
    case "user": return n.action === "user.access_requested" || n.action === "user.joined" ? `/settings/access?open=${id}` : "/profile";
    case "setting": return "/workers/availability";
    case "skill": return "/settings/skills";
    default: return "/";
  }
}
