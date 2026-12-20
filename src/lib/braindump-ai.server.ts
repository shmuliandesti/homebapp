// Brain dump assistant: the spoken (or typed) message is understood by an AI model, which returns a
// friendly reply and a list of proposed actions. Nothing is saved here: the app shows the proposals
// and only adds them after the family confirms. Speech is turned into text internally; the text is
// never sent back to the screen.
import { streamResponse, transcribeAudio } from "@lovable.dev/ai-gateway";
import { z } from "zod";

const short = (max: number) => z.string().trim().max(max);
export const brainContextSchema = z.object({
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  now: z.string().regex(/^\d{2}:\d{2}$/),
  weekday: short(12),
  family: short(60).default(""),
  members: z
    .array(z.object({ id: short(60), name: short(40), role: short(12).default("") }))
    .max(20)
    .default([]),
  lists: z
    .array(z.object({ id: short(60), name: short(40), store: short(40).default("") }))
    .max(8)
    .default([]),
});
export type BrainContext = z.infer<typeof brainContextSchema>;

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "closing", "actions"],
  properties: {
    reply: { type: "string" },
    closing: { type: "string" },
    actions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "title", "items", "list_id", "date", "start", "end", "who"],
        properties: {
          kind: { type: "string", enum: ["shopping", "event", "todo"] },
          title: { type: "string" },
          items: { type: "array", items: { type: "string" } },
          list_id: { type: "string" },
          date: { type: "string" },
          start: { type: "string" },
          end: { type: "string" },
          who: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

function instructions(ctx: BrainContext): string {
  const members = ctx.members.length
    ? ctx.members.map((m) => `- ${m.name} (id ${m.id}${m.role ? `, ${m.role}` : ""})`).join("\n")
    : "- (none listed)";
  const lists = ctx.lists
    .map((l) => `- ${l.name} (id ${l.id}${l.store ? `, shops at ${l.store}` : ""})`)
    .join("\n");
  return `You are the assistant built into Home Base, a family organizer${ctx.family ? ` for the ${ctx.family} family` : ""}.
A family member just told you, out loud or in writing, everything on their mind. Understand the whole message, separate every thing they want done, and propose actions. You never save anything yourself: the app shows your proposals and the person confirms them.

Today is ${ctx.weekday}, ${ctx.today}. The local time is ${ctx.now}.

Family members:
${members}

Shopping lists:
${lists}

Kinds of action:
- "shopping": things to buy. Put each product in "items" (short, capitalized, with a quantity only if one was said). One action per list. Set "list_id" to the list whose name or store matches the store they named; otherwise "grocery". "title" is a short summary such as "Milk and eggs".
- "event": something that happens on a day: appointments, lessons, parties, trips. "title" is short and names the person when one was said, such as "Harrison's dentist appointment". "date" is YYYY-MM-DD, worked out from today ("in two days", "next Tuesday", "the 14th"); when no day was said, use today. "start" and "end" are 24-hour HH:MM; leave both "" for an all-day event, and leave "end" "" when no end was said. "who" holds the ids of the family members it is for; [] when it is for everyone or no one was named.
- "todo": a task to do, including cooking or making something. "title" is a short imperative such as "Make lasagna". "date" is the due date as YYYY-MM-DD, or "" when none was said. "who" holds at most one member id when the task is clearly one person's, else [].
Fill fields a kind does not use with "" or [].

Rules:
- Keep things separate: one action per appointment, per task and per shopping list. Do not invent anything that was not said.
- Use only the member ids and list ids given above.
- "reply" is one short, warm sentence in the person's language that says how many things you organized, such as "Got it! I've organized that into three things for you." Never repeat their words back.
- "closing" is one short question asking whether it looks right, such as "Does everything look right?"
- When nothing in the message can be acted on, or you could not make it out, return no actions, say so kindly in "reply" and ask them to try again in "closing".`;
}

export type BrainResult = { ok: true; plan: unknown } | { ok: false; error: "unclear" };

export async function understand(input: {
  audio?: Blob;
  text?: string;
  context: BrainContext;
}): Promise<BrainResult> {
  let said = (input.text ?? "").trim();
  if (input.audio) {
    const names = input.context.members.map((m) => m.name).filter(Boolean);
    const heard = await transcribeAudio({
      model: "openai/gpt-transcribe",
      file: input.audio,
      ...(names.length ? { prompt: `Family names: ${names.join(", ")}.` } : {}),
    });
    said = (typeof heard === "string" ? heard : heard.text).trim();
  }
  if (!said) return { ok: false, error: "unclear" };

  const stream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    instructions: instructions(input.context),
    input: [{ role: "user", content: said.slice(0, 4000) }],
    reasoning: { effort: "low" },
    text: { format: { type: "json_schema", name: "brain_dump_plan", schema: PLAN_SCHEMA, strict: true } },
  });
  let out = "";
  for await (const ev of stream) {
    if ("type" in ev && ev.type === "response.output_text.delta") out += ev.delta;
  }
  try {
    return { ok: true, plan: JSON.parse(out) };
  } catch {
    return { ok: false, error: "unclear" };
  }
}
