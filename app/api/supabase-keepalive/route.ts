export const maxDuration = 30;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  // Count UTC days continuously across months and leap years.
  const day = Math.floor((Date.now() - Date.UTC(2026, 11, 15)) / 86400000);
  if (day % 5 !== 0) return new Response(null, { status: 204 });
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return new Response(null, { status: 500 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(new URL("/rest/v1/rpc/keep_alive", url), {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      });
      if (response.ok && (await response.json()).status === "ok")
        return Response.json({ ok: true });
      if (response.status < 500 && response.status !== 429) break;
    } catch {}
    if (attempt < 2)
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  return Response.json({ ok: false }, { status: 502 });
}
