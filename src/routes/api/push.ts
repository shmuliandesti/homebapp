import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Closed-app reminders for a synced family. Every call names the family's vault id (the same secret
// id that guards its saved data). The server never sees a reminder's wording: only when it is due.
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: noStore });

const body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("subscribe"), endpoint: z.string().max(1000) }),
  z.object({ op: z.literal("unsubscribe"), endpoint: z.string().max(1000) }),
  z.object({
    op: z.literal("sync"),
    device: z.string().regex(/^[a-f0-9-]{36}$/).optional(),
    endpoint: z.string().max(1000).default(""),
    reminders: z
      .array(
        z.object({
          key: z.string().min(1).max(200),
          at: z.number().int().positive(),
          payload: z.string().max(4000),
          h: z.string().max(80),
          recipient: z.string().max(1000).nullable().optional(),
        }),
      )
      .max(2000),
  }),
  z.object({ op: z.literal("due"), endpoint: z.string().max(1000).default("") }),
]);

export const Route = createFileRoute("/api/push")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const push = await import("@/lib/push.server");
          return Response.json({ ok: true, key: (await push.signingKeys()).publicKey }, { headers: noStore });
        } catch (error) {
          console.error("Push key failed", error);
          return fail("server", 500);
        }
      },
      POST: async ({ request }) => {
        const vault = request.headers.get("x-homebase-vault") ?? "";
        if (!/^[a-f0-9]{64}$/.test(vault)) return fail("sync", 401);
        let parsed;
        try {
          parsed = body.safeParse(await request.json());
        } catch {
          return fail("bad request", 400);
        }
        if (!parsed.success) return fail("bad request", 400);
        try {
          const [push, { supabaseAdmin }] = await Promise.all([
            import("@/lib/push.server"),
            import("@/integrations/supabase/client.server"),
          ]);
          if (!(await push.vaultExists(vault))) return fail("sync", 401);
          const input = parsed.data;
          if (input.op === "subscribe") {
            if (!push.validEndpoint(input.endpoint)) return fail("bad request", 400);
            const { error } = await supabaseAdmin.from("push_subscriptions").upsert({ endpoint: input.endpoint, vault });
            if (error) throw new Error(error.message);
            return Response.json({ ok: true }, { headers: noStore });
          }
          if (input.op === "unsubscribe") {
            await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", input.endpoint).eq("vault", vault);
            return Response.json({ ok: true }, { headers: noStore });
          }
          if (input.op === "sync") {
            if (input.reminders.some(r => !r.key.startsWith('device:') && r.recipient)) return fail('bad request',400);
            if (input.device) {
              if (input.endpoint && !push.validEndpoint(input.endpoint)) return fail("bad request", 400);
              const { data: sub } = await supabaseAdmin.from("push_subscriptions").select("endpoint").eq("vault",vault).eq("endpoint",input.endpoint).maybeSingle();
              if (input.reminders.some(r => r.key.startsWith("device:") && (!r.key.startsWith(`device:${input.device}:`) || !sub || r.recipient !== input.endpoint))) return fail("bad request",400);
            } else if(input.reminders.some(r=>r.key.startsWith("device:") || r.recipient)) return fail("bad request",400);
            await push.syncReminders(vault, input.reminders, input.device);
            return Response.json({ ok: true }, { headers: noStore });
          }
          // "due": what a just-woken device should show (sent within the last 15 minutes), still encrypted.
          const { data, error } = await supabaseAdmin
            .from("push_reminders")
            .select("key, payload, recipient")
            .eq("vault", vault)
            .or(`recipient.is.null,recipient.eq.${JSON.stringify(input.endpoint)}`)
            .gte("sent_at", new Date(Date.now() - 15 * 60e3).toISOString())
            .limit(20);
          if (error) throw new Error(error.message);
          return Response.json({ ok: true, reminders: (data ?? []).filter(r=> !r.recipient || r.recipient === input.endpoint) }, { headers: noStore });
        } catch (error) {
          console.error("Push API failed", error);
          return fail("server", 500);
        }
      },
    },
  },
});
