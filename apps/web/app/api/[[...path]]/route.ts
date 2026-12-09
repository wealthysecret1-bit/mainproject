// Runs the Fastify API in-process, so web and API deploy as one Vercel project.
// All logic stays in apps/api; this file only translates Request <-> Fastify inject.
import { createServer } from "@ws/api/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One API instance per function instance (Fluid compute reuses it across requests).
let server: ReturnType<typeof createServer> | undefined;

async function handle(req: Request): Promise<Response> {
  server ??= createServer().catch((err) => {
    server = undefined; // retry on the next request instead of caching the failure
    throw err;
  });
  const { app } = await server;

  const url = new URL(req.url);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const res = await app.inject({
    method: req.method as "GET",
    url: (url.pathname.replace(/^\/api/, "") || "/") + url.search,
    headers: Object.fromEntries(req.headers),
    // Vercel's edge sets x-forwarded-for (clients cannot spoof it there); the API rate-limits on this.
    remoteAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    // Raw bytes, untouched: webhook signatures are computed over the exact body.
    ...(hasBody ? { payload: Buffer.from(await req.arrayBuffer()) } : {}),
  });

  const headers = new Headers();
  for (const [k, v] of Object.entries(res.headers)) {
    if (v === undefined || k === "transfer-encoding" || k === "connection") continue;
    for (const one of Array.isArray(v) ? v : [v]) headers.append(k, String(one));
  }
  return new Response(req.method === "HEAD" ? null : new Uint8Array(res.rawPayload), { status: res.statusCode, headers });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as HEAD };
