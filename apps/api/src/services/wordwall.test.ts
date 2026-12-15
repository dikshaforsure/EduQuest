import { describe, expect, it } from "vitest";
import { normalizeWordwallEmbed } from "./wordwall.js";

const ok = "https://wordwall.net/embed/902e5393e8284753a76091adfb504b97?themeId=65";

describe("normalizeWordwallEmbed", () => {
  it("accepts an embed URL", () => expect(normalizeWordwallEmbed(ok)).toBe(ok));
  it("extracts src from the official iframe snippet", () =>
    expect(normalizeWordwallEmbed(`<iframe style="max-width:100%" src="${ok}&amp;x=1" width="500"></iframe>`)).toBe(
      ok + "&x=1",
    ));
  it.each([
    "http://wordwall.net/embed/902e5393e8284753a76091adfb504b97",
    "https://evil.com/embed/902e5393e8284753a76091adfb504b97",
    "https://wordwall.net.evil.com/embed/902e5393e8284753a76091adfb504b97",
    "https://wordwall.net/play/114428/879/247",
    "https://user:pw@wordwall.net/embed/902e5393e8284753a76091adfb504b97",
    "javascript:alert(1)",
    "<iframe src=\"" + ok + "\"></iframe><script>alert(1)</script>",
    "<iframe data-src=\"" + ok + "\"></iframe>",
  ])("rejects %s", (bad) => expect(normalizeWordwallEmbed(bad)).toBeNull());
});
