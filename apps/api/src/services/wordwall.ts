const HOSTS = new Set(["wordwall.net", "www.wordwall.net"]);
const EMBED_PATH = /^\/embed\/[A-Za-z0-9]{16,64}\/?$/;

/**
 * Accepts a Wordwall embed URL, or the official iframe snippet (we keep only its src).
 * Returns the normalised URL, or null if it is not a safe Wordwall embed.
 * We never store or render teacher-supplied HTML.
 */
export function normalizeWordwallEmbed(input: string): string | null {
  let candidate = input.trim();
  if (candidate.startsWith("<")) {
    const m = /^<iframe\b[^>]*?\ssrc\s*=\s*(["'])(.*?)\1[^>]*>\s*(<\/iframe>)?$/is.exec(candidate);
    if (!m) return null;
    candidate = m[2].replace(/&amp;/g, "&");
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname) || url.port || url.username || url.password || url.hash) {
    return null;
  }
  if (!EMBED_PATH.test(url.pathname)) return null;
  return url.toString();
}
