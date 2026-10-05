import { DEFAULT_FRESH_DAYS } from "@/lib/availability";

/** Availability freshness window in days. Day 2 makes this an Admin setting. */
export function useFreshDays() {
  return DEFAULT_FRESH_DAYS;
}
