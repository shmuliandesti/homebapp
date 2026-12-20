import { createFileRoute } from "@tanstack/react-router";

// Every /api/* call goes to the original Home Base server code (src/lib/homebase-worker.server.js),
// unchanged: /api/vault (encrypted family data), /api/fun, /api/walmart and /api/health.
// It only ever stores ciphertext: the family passcode never leaves the browser, and the vault id
// in the URL is derived from it, so knowing the id is what lets a device read or write its vault.
async function handle(request: Request): Promise<Response> {
  try {
    const [{ default: worker }, { supabaseAdmin }] = await Promise.all([
      import("@/lib/homebase-worker.server.js"),
      import("@/integrations/supabase/client.server"),
    ]);
    const DATA = {
      async get(key: string) {
        const { data, error } = await supabaseAdmin
          .from("vaults")
          .select("body")
          .eq("id", key)
          .maybeSingle();
        if (error) throw new Error(error.message);
        return data ? data.body : null;
      },
      async put(key: string, value: string) {
        const { error } = await supabaseAdmin
          .from("vaults")
          .upsert({ id: key, body: value, updated_at: new Date().toISOString() });
        if (error) throw new Error(error.message);
      },
      async delete(key: string) {
        const { error } = await supabaseAdmin.from("vaults").delete().eq("id", key);
        if (error) throw new Error(error.message);
      },
    };
    const ASSETS = {
      fetch: async () => Response.json({ ok: false, error: "not found" }, { status: 404 }),
    };
    return await worker.fetch(request, { DATA, ASSETS });
  } catch (error) {
    console.error("Home Base API failed", error);
    return Response.json(
      { ok: false, error: "server error" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      PUT: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
      DELETE: ({ request }) => handle(request),
    },
  },
});
