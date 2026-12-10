/**
 * A newer release on GitHub. The app is not code-signed, so it cannot update itself; it offers the
 * release page instead.
 */

export const RELEASES_API = "https://api.github.com/repos/kris-g/early-edition-kids/releases/latest";

/** "v1.2.3" or "1.2.3" as [1, 2, 3]; null for anything else, such as a pre-release tag. */
export function parseVersion(tag: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function isNewer(tag: string, current: string): boolean {
  const a = parseVersion(tag);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export interface Release {
  version: string;
  url: string;
}

/** The latest release when it is newer than this app, else null. Never throws: no network is normal. */
export async function newerRelease(current: string, fetchFn: typeof fetch = fetch): Promise<Release | null> {
  try {
    const r = await fetchFn(RELEASES_API, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const body = (await r.json()) as { tag_name?: unknown; html_url?: unknown };
    if (typeof body.tag_name !== "string" || typeof body.html_url !== "string") return null;
    if (!isNewer(body.tag_name, current)) return null;
    return { version: body.tag_name.replace(/^v/, ""), url: body.html_url };
  } catch {
    return null;
  }
}
