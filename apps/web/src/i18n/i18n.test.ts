import { describe, expect, it } from "vitest";
import { en } from "./en";
import { ta } from "./ta";

/** Every key path in a nested translation object, e.g. "auth.signIn". */
function keys(o: object, prefix = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
const get = (o: object, path: string) => path.split(".").reduce<unknown>((x, k) => (x as Record<string, unknown>)?.[k], o) as string;

describe("translations", () => {
  const enKeys = keys(en);
  const taKeys = keys(ta);

  it("Tamil has every English string and nothing extra", () => {
    expect(taKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
    expect(enKeys.filter((k) => !taKeys.includes(k))).toEqual([]);
  });

  it("no string is empty", () => {
    for (const k of enKeys) expect(get(en, k), k).not.toBe("");
    for (const k of taKeys) expect(get(ta, k), k).not.toBe("");
  });

  it("each Tamil string uses the same {{placeholders}} as the English one", () => {
    const wrong = enKeys.filter((k) => JSON.stringify(placeholders(get(en, k))) !== JSON.stringify(placeholders(get(ta, k))));
    expect(wrong).toEqual([]);
  });
});
