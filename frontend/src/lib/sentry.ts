/**
 * Lightweight browser error reporter for Sentry when NEXT_PUBLIC_SENTRY_DSN is set.
 * Avoids bundling heavy SDKs when Sentry is not configured.
 */
export function reportClientError(
  error: Error & { digest?: string },
  context?: Record<string, unknown>
): void {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn || typeof window === "undefined") {
    return;
  }

  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\//, "");
    const publicKey = parsed.username;
    if (!projectId || !publicKey) return;

    const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/?sentry_key=${publicKey}&sentry_version=7`;
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() });
    const itemHeader = JSON.stringify({ type: "event" });
    const payload = JSON.stringify({
      event_id: eventId,
      level: "error",
      platform: "javascript",
      environment: process.env.NODE_ENV,
      message: error.message,
      tags: { digest: error.digest ?? "none" },
      extra: { stack: error.stack, ...context },
    });

    void fetch(envelopeUrl, {
      method: "POST",
      body: `${header}\n${itemHeader}\n${payload}`,
      keepalive: true,
    });
  } catch {
    // Ignore malformed DSN or network errors during error reporting
  }
}
