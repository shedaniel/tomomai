export function resolveBaseUrl(): string {
  const normalize = (url: string) => url.replace(/\/+$/, "");
  const withProtocol = (url: string) => (url.startsWith("http") ? url : `https://${url}`);

  if (typeof window !== "undefined") {
    return normalize(window.location.origin);
  }

  // Explicit override — set this for environments that live behind a custom
  // domain alias Vercel doesn't expose via env (e.g. preview.tomomai.lol on
  // the `preview` branch). Use NEXT_PUBLIC_ so it's also available client-side
  // during SSR if ever needed.
  const override = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL;
  if (override) {
    return normalize(withProtocol(override));
  }

  // On production deployments, prefer the stable production domain over the
  // per-deployment VERCEL_URL.
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return normalize(withProtocol(process.env.VERCEL_PROJECT_PRODUCTION_URL));
  }

  // Branch alias (e.g. project-git-branch-team.vercel.app) — stable per branch
  // and a better default than the per-deployment URL when no custom override
  // is configured.
  if (process.env.VERCEL_BRANCH_URL) {
    return normalize(withProtocol(process.env.VERCEL_BRANCH_URL));
  }

  if (process.env.VERCEL_URL) {
    return normalize(withProtocol(process.env.VERCEL_URL));
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return normalize(withProtocol(process.env.VERCEL_PROJECT_PRODUCTION_URL));
  }

  // Next listens on PORT, or 3000 without it, in development and under `next start` alike.
  return normalize(`http://localhost:${process.env.PORT || "3000"}`);
}

/** The host this site is reached on, such as tomomai.lol, as printed on share images. */
export function siteHost(): string {
  return new URL(resolveBaseUrl()).host;
}

/**
 * Like resolveBaseUrl(), but prefers the request's actual host (via
 * `x-forwarded-host` / `host` headers) when available.
 *
 * Use this in server components / route handlers where we have the request
 * headers — it makes canonical URLs and OAuth redirect URIs follow the
 * hostname the user came in on. Required for the cn.tomomai.lol HK proxy
 * (see cn/README.md): users hitting cn.tomomai.lol shouldn't get redirected
 * to tomomai.lol mid-flow, otherwise they'd briefly leave the CN-fast path
 * and hit Cloudflare.
 *
 * Falls back to resolveBaseUrl() (env-based) when no headers are passed
 * or when the headers don't carry a usable host (e.g. background jobs,
 * sitemap generation outside a request context).
 */
// Returns the last two labels of the URL's hostname (e.g. tomomai.lol from
// dev.tomomai.lol). Passes localhost / IPs through unchanged. Heuristic —
// breaks on multi-part eTLDs like .co.uk; swap in `psl` if that ever matters.
export function stripSubdomains(baseUrl: string = resolveBaseUrl()): string {
  let hostname: string;
  try {
    hostname = new URL(baseUrl).hostname;
  } catch {
    return "localhost";
  }
  if (hostname.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return hostname;
  const labels = hostname.split(".");
  return labels.length < 2 ? hostname : labels.slice(-2).join(".");
}

function parseHostCandidate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).host.toLowerCase();
  } catch {
    return null;
  }
}

function isTrustedRequestHost(hostWithPort: string): boolean {
  const normalized = hostWithPort.toLowerCase();
  const hostname = normalized.replace(/:\d+$/, "");

  const base = resolveBaseUrl();
  const baseHost = parseHostCandidate(base);
  if (baseHost && normalized === baseHost) return true;

  const apex = stripSubdomains(base).toLowerCase();
  if (apex !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$/.test(apex) && !apex.startsWith("[")) {
    if (hostname === apex || hostname.endsWith(`.${apex}`)) return true;
  }

  const envOrigins = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ...(process.env.TRUSTED_ORIGINS ?? "").split(","),
    ...(process.env.PEER_ORIGINS ?? "").split(",").map((entry) => entry.replace(/^[^=]+=/, "")),
  ];
  for (const candidate of envOrigins) {
    if (!candidate) continue;
    const parsed = parseHostCandidate(candidate);
    if (parsed && normalized === parsed) return true;
  }

  if (process.env.NODE_ENV !== "production" && (hostname === "localhost" || hostname === "127.0.0.1")) {
    return true;
  }

  return false;
}

export function resolveBaseUrlFromHeaders(h: Headers | undefined | null): string {
  if (typeof window !== "undefined") {
    return window.location.origin.replace(/\/+$/, "");
  }
  if (!h) return resolveBaseUrl();

  // x-forwarded-host wins when set by a trusted proxy (Caddy in cn/, or
  // Vercel's edge for production traffic). Fall back to host for local dev.
  const xfHost = h.get("x-forwarded-host");
  const host = h.get("host");
  const chosen = (xfHost ?? host ?? "").split(",")[0].trim();

  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(chosen) || !isTrustedRequestHost(chosen)) {
    return resolveBaseUrl();
  }

  const rawProto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const proto =
    rawProto === "http" || rawProto === "https"
      ? rawProto
      : chosen.startsWith("localhost") || chosen.startsWith("127.")
        ? "http"
        : "https";

  return `${proto}://${chosen}`.replace(/\/+$/, "");
}
