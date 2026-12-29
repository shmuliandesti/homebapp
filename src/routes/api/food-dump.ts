import { createFileRoute } from "@tanstack/react-router";

// Food Dump is called only by the Meals and Brain Dump interfaces. AI results are proposals;
// the browser reviews them and performs the encrypted family save. No media is stored here.
const MAX_AUDIO = 8 * 1024 * 1024;
const MAX_IMAGE = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: noStore });
const validImage = (image: Blob) => IMAGE_TYPES.includes(image.type) && image.size >= 512 && image.size <= MAX_IMAGE;

export const Route = createFileRoute("/api/food-dump")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const vault = request.headers.get("x-homebase-vault") ?? "";
        if (!/^[a-f0-9]{64}$/.test(vault)) return fail("sync", 401);
        const [{ supabaseAdmin }, ai, gateway] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/food-dump-ai.server"),
          import("@lovable.dev/ai-gateway"),
        ]);
        const { data: row, error: dbError } = await supabaseAdmin.from("vaults").select("id").eq("id", `vault:${vault}`).maybeSingle();
        if (dbError) return fail("server", 500);
        if (!row) return fail("sync", 401);

        let form: FormData;
        try { form = await request.formData(); } catch { return fail("bad request", 400); }
        const mode = ai.foodModeSchema.safeParse(String(form.get("mode") ?? ""));
        if (!mode.success) return fail("bad request", 400);
        let rawContext: unknown;
        try { rawContext = JSON.parse(String(form.get("context") ?? "")); } catch { return fail("bad request", 400); }
        const context = ai.foodContextSchema.safeParse(rawContext);
        if (!context.success) return fail("bad request", 400);
        if (context.data.viewer.role === "child") return fail("bad request", 400);

        try {
          if (mode.data === "inventory") {
            const images = form.getAll("images").filter((x): x is File => x instanceof File);
            if (!images.length || images.length > 4 || images.some((x) => !validImage(x))) return fail("bad request", 400);
            const result = await ai.inventoryFromImages(images, context.data);
            return Response.json({ ok: true, mode: mode.data, result }, { headers: noStore });
          }
          if (mode.data === "photo") {
            const image = form.get("image");
            if (!(image instanceof File) || !validImage(image)) return fail("bad request", 400);
            const result = await ai.recipeFromPhoto([image], context.data);
            return Response.json({ ok: true, mode: mode.data, result }, { headers: noStore });
          }
          if (mode.data === "voice") {
            const audio = form.get("audio");
            if (!(audio instanceof File) || audio.size < 1024) return fail("unclear", 422);
            if (audio.size > MAX_AUDIO) return fail("too long", 413);
            const result = await ai.recipeFromVoice(audio, context.data);
            return Response.json({ ok: true, mode: mode.data, result }, { headers: noStore });
          }
          if (mode.data === "url") {
            const url = String(form.get("url") ?? "").trim();
            if (!url || url.length > 2048) return fail("bad request", 400);
            const result = await ai.recipeFromUrl(url, context.data);
            return Response.json({ ok: true, mode: mode.data, result }, { headers: noStore });
          }
          if (!context.data.inventory.length) return fail("unclear", 422);
          const result = await ai.onlineSuggestions(context.data);
          return Response.json({ ok: true, mode: mode.data, result }, { headers: noStore });
        } catch (error) {
          if (error instanceof ai.FoodInputError) return fail(error.message, 422);
          if (error instanceof gateway.GatewayError) {
            console.error("Food Dump AI failed", error.code, error.httpStatus, error.ids);
            if (error instanceof gateway.PaymentRequiredError) return fail("credits", 402);
            if (error instanceof gateway.RateLimitError) return fail("busy", 429);
            return fail("ai", 502);
          }
          console.error("Food Dump failed", error);
          return fail("server", 500);
        }
      },
    },
  },
});
