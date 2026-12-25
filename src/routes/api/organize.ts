import { createFileRoute } from "@tanstack/react-router";

// 🪄 Organize on a list. The app posts the ids and names of one list's open items and gets back
// categories for them. Nothing in the request is stored.
// Only a family whose Home Base is synced here may call it, as with Brain Dump.
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status: number) =>
  Response.json({ ok: false, error }, { status, headers: noStore });

export const Route = createFileRoute("/api/organize")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const vault = request.headers.get("x-homebase-vault") ?? "";
        if (!/^[a-f0-9]{64}$/.test(vault)) return fail("sync", 401);
        const [{ supabaseAdmin }, ai, gateway] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/organize-ai.server"),
          import("@lovable.dev/ai-gateway"),
        ]);
        const { data: row, error: dbError } = await supabaseAdmin
          .from("vaults")
          .select("id")
          .eq("id", `vault:${vault}`)
          .maybeSingle();
        if (dbError) return fail("server", 500);
        if (!row) return fail("sync", 401);

        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return fail("bad request", 400);
        }
        const input = ai.organizeSchema.safeParse(raw);
        if (!input.success) return fail("bad request", 400);

        try {
          const result = await ai.organize(input.data);
          if (!result) return fail("unclear", 422);
          return Response.json({ ok: true, groups: result.groups }, { headers: noStore });
        } catch (error) {
          if (error instanceof gateway.GatewayError) {
            console.error("Organize AI failed", error.code, error.httpStatus, error.ids);
            if (error instanceof gateway.PaymentRequiredError) return fail("credits", 402);
            if (error instanceof gateway.RateLimitError) return fail("busy", 429);
            return fail("ai", 502);
          }
          console.error("Organize failed", error);
          return fail("server", 500);
        }
      },
    },
  },
});
