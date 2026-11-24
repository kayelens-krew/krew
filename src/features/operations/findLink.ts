import { manilaDate } from "@/lib/time";

interface Site { id: string; site_city: string | null; site_province: string | null; start_date: string | null }

/** Find workers, pre-filled for one of a project's staffing needs (skill, site, start date). */
export function findWorkersLink(p: Site, skillId: string) {
  const today = manilaDate();
  return `/workers/find?${new URLSearchParams({
    skills: skillId, ...(p.site_city && { city: p.site_city }), ...(p.site_province && { province: p.site_province }),
    start: p.start_date && p.start_date > today ? p.start_date : today, headcount: "1", project: p.id, step: "results",
  })}`;
}
