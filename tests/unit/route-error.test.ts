import { describe, expect, it } from "vitest";
import { isStaleChunkError } from "@/app/RouteError";

describe("isStaleChunkError", () => {
  it("recognises each browser's message for a missing screen file", () => {
    expect(isStaleChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/WorkersPage-abc.js"))).toBe(true); // Chrome
    expect(isStaleChunkError(new TypeError("error loading dynamically imported module"))).toBe(true); // Firefox
    expect(isStaleChunkError(new TypeError("Importing a module script failed."))).toBe(true); // Safari
  });

  it("leaves other errors alone", () => {
    expect(isStaleChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
  });
});
