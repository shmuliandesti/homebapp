import { createFileRoute } from "@tanstack/react-router";

// Brain Dump assistant. The app posts a voice recording (or typed text) with the family information
// needed to answer; this returns a reply and proposed changes for the family to review and save.
// Nothing in the request is stored.
// Only a family whose Home Base is synced here may call it: the request names its vault,
// the same secret id that guards the family's saved data.
const MAX_AUDIO = 8 * 1024 * 1024;
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status: number) =>
  Response.json({ ok: false, error }, { status, headers: noStore });

export const Route = createFileRoute("/api/brain")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const vault = request.headers.get("x-homebase-vault") ?? "";
        if (!/^[a-f0-9]{64}$/.test(vault)) return fail("sync", 401);
        const [{ supabaseAdmin }, ai, gateway] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/braindump-ai.server"),
          import("@lovable.dev/ai-gateway"),
        ]);
        const { data: row, error: dbError } = await supabaseAdmin
          .from("vaults")
          .select("id")
          .eq("id", `vault:${vault}`)
          .maybeSingle();
        if (dbError) return fail("server", 500);
        if (!row) return fail("sync", 401);

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return fail("bad request", 400);
        }
        let rawContext: unknown;
        try {
          rawContext = JSON.parse(String(form.get("context") ?? ""));
        } catch {
          return fail("bad request", 400);
        }
        const context = ai.brainContextSchema.safeParse(rawContext);
        if (!context.success) return fail("bad request", 400);

        const audio = form.get("audio");
        const text = String(form.get("text") ?? "").trim();
        if (audio instanceof Blob) {
          if (audio.size < 1024) return fail("unclear", 422);
          if (audio.size > MAX_AUDIO) return fail("too long", 413);
        } else if (!text || text.length > 8000) {
          return fail(text ? "too long" : "unclear", text ? 413 : 422);
        }

        try {
          const result = await ai.understand({
            ...(audio instanceof Blob ? { audio } : { text }),
            context: context.data,
          });
          if (!result.ok) return fail(result.error, 422);
          return Response.json(
            { ok: true, plan: result.plan, heard: result.heard },
            { headers: noStore },
          );
        } catch (error) {
          if (error instanceof gateway.GatewayError) {
            console.error("Brain dump AI failed", error.code, error.httpStatus, error.ids);
            if (error instanceof gateway.PaymentRequiredError) return fail("credits", 402);
            if (error instanceof gateway.RateLimitError) return fail("busy", 429);
            return fail("ai", 502);
          }
          console.error("Brain dump failed", error);
          return fail("server", 500);
        }
      },
    },
  },
});
