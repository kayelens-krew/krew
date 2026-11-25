/**
 * Philippine provinces and their cities / municipalities, from KLICO's PSGC list
 * (places-data.ts). Used for input suggestions, the message parser and imports.
 * Reference data only — matching never computes distances from it.
 */
import { PH_PLACES } from "./places-data";

export const PROVINCES = PH_PLACES.map((p) => p[0]).sort((a, b) => a.localeCompare(b));

/** A place name reduced for matching: lowercase, no accents, no "City of" / "city", letters and digits only. */
export function placeKey(s: string | null | undefined): string {
  return String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^(city of|municipality of)\s+/, "")
    .replace(/\s+city$/, "")
    .replace(/[^a-z0-9]/g, "");
}

/** "Manila (Tondo I/II)" → "Manila": the name people use for a district of a city. */
const baseName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");

export interface CityMatch { city: string; province: string }

/** Every way a city can be written (its name, without "City", without the district) → where it is. */
const INDEX = new Map<string, CityMatch[]>();
const CITIES_BY_PROVINCE = new Map<string, string[]>();
for (const [province, cities] of PH_PLACES) {
  CITIES_BY_PROVINCE.set(province, cities.map((c) => c[0]).sort((a, b) => a.localeCompare(b)));
  for (const [name] of cities) {
    for (const key of new Set([placeKey(name), placeKey(baseName(name))])) {
      const list = INDEX.get(key) ?? [];
      list.push({ city: name, province });
      INDEX.set(key, list);
    }
  }
}

/** One answer for a list of hits, or null when they're in different provinces. */
function settle(hits: CityMatch[], typed: string): CityMatch | null {
  if (hits.length === 0) return null;
  if (hits.length === 1) return hits[0];
  if (hits.every((h) => h.province === hits[0].province)) {
    // Several districts of one city ("Manila"): keep the city's own name.
    const exact = hits.find((h) => placeKey(h.city) === placeKey(typed));
    return exact ?? { city: baseName(hits[0].city), province: hits[0].province };
  }
  return null;
}

/**
 * The city or town with that name, written the official way, and its province.
 * With a province, only that province is searched. Without one, a name found in
 * several provinces (e.g. San Jose) gives null: a person has to choose.
 */
export function findCity(name: string | null | undefined, province?: string | null): CityMatch | null {
  const hits = INDEX.get(placeKey(name)) ?? [];
  const pk = placeKey(province);
  return settle(pk ? hits.filter((h) => placeKey(h.province) === pk) : hits, String(name ?? ""));
}

/** True when the name is a known city or town in more than one province. */
export function isAmbiguousCity(name: string | null | undefined): boolean {
  const hits = INDEX.get(placeKey(name)) ?? [];
  return new Set(hits.map((h) => h.province)).size > 1;
}

/** The province's cities and towns, A–Z. */
export function citiesForProvince(province: string): string[] {
  const p = PH_PLACES.find((x) => placeKey(x[0]) === placeKey(province));
  return p ? CITIES_BY_PROVINCE.get(p[0])! : [];
}

/** Every written form the parser looks for in a message, longest first. */
export const CITY_SPELLINGS: { text: string; key: string }[] = [...INDEX.keys()]
  .flatMap((key) => {
    const forms = new Set<string>();
    for (const h of INDEX.get(key)!) {
      forms.add(h.city);
      forms.add(h.city.replace(/\s+City$/, ""));
      forms.add(baseName(h.city));
    }
    return [...forms].filter((t) => placeKey(t) === key && !t.includes("(")).map((text) => ({ text, key }));
  })
  .sort((a, b) => b.text.length - a.text.length);
