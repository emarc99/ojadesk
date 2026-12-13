/** Production browser calls must carry an Origin we trust. */

function allowedOrigins(): Set<string> {
  const fromEnv = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([
    "https://burnthechat.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    ...fromEnv,
  ]);
}

/** Returns an error Response when the request should be rejected. */
export function rejectUntrustedOrigin(req: Request): Response | null {
  if (process.env.NODE_ENV !== "production") return null;
  const origin = req.headers.get("origin");
  // Same-origin navigations / curl without Origin: allow only when explicitly opted in.
  if (!origin) {
    if (process.env.ALLOW_NO_ORIGIN === "1") return null;
    return new Response("Forbidden", { status: 403 });
  }
  if (!allowedOrigins().has(origin)) {
    return new Response("Forbidden", { status: 403 });
  }
  return null;
}
