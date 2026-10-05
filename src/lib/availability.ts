import { dayDiff, daysAgoText, formatDay, manilaDate } from "@/lib/time";

/** Proposed product default (docs/prd.md): confirmations older than this need a new check. */
export const DEFAULT_FRESH_DAYS = 7;

export type AvailabilityTone = "active" | "pending" | "warning" | "neutral";

export interface AvailabilityView {
  label: string;
  tone: AvailabilityTone;
  /** Plain-language detail, e.g. "Confirmed yesterday". */
  detail: string;
  needsConfirmation: boolean;
}

interface Input {
  availability: "available" | "unavailable" | "inactive";
  availability_confirmed_at: string | null;
  available_from: string | null;
  archived_at: string | null;
}

/** Unknown or stale availability is never shown as Available. */
export function availabilityView(w: Input, freshDays = DEFAULT_FRESH_DAYS, now = new Date()): AvailabilityView {
  const confirmed = w.availability_confirmed_at;
  const confirmedText = confirmed ? `Confirmed ${daysAgoText(confirmed, now)}` : "Never confirmed";
  if (w.archived_at) return { label: "Archived", tone: "neutral", detail: "Archived record", needsConfirmation: false };
  if (w.availability === "inactive") return { label: "Inactive", tone: "neutral", detail: confirmedText, needsConfirmation: false };
  if (w.availability === "unavailable") return { label: "Unavailable", tone: "warning", detail: confirmedText, needsConfirmation: false };
  const age = confirmed ? dayDiff(manilaDate(new Date(confirmed)), manilaDate(now)) : Infinity;
  const fromText = w.available_from && w.available_from > manilaDate(now) ? ` · From ${formatDay(w.available_from)}` : "";
  if (age > freshDays) {
    return {
      label: "Needs confirmation", tone: "pending", needsConfirmation: true,
      detail: (confirmed ? `Last confirmed ${daysAgoText(confirmed, now)}` : "Never confirmed") + fromText,
    };
  }
  return { label: "Available", tone: "active", detail: confirmedText + fromText, needsConfirmation: false };
}
