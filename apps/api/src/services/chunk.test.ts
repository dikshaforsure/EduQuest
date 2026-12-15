import { describe, expect, it } from "vitest";
import { chunkPages } from "./chunk.js";

describe("chunkPages", () => {
  it("splits long pages with overlap and keeps page numbers", () => {
    const text = Array.from({ length: 700 }, (_, i) => `w${i}`).join(" ");
    const chunks = chunkPages([{ page: 3, text }], 300, 40);
    expect(chunks.map((c) => c.page)).toEqual([3, 3, 3]);
    expect(chunks[1].text.startsWith("w260 ")).toBe(true);
    expect(chunks.at(-1)!.text.endsWith("w699")).toBe(true);
  });

  it("skips near-empty pages", () => {
    expect(chunkPages([{ page: 1, text: "Cover page" }])).toEqual([]);
  });
});
