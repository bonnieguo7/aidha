import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { describeToday, upcomingDays, weekdayMeanings } from "../_shared/dateContext.ts";
import { resolveDurationMinutes } from "../_shared/duration.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const ANTHROPIC_MODEL = "claude-haiku-4-5-20251001";
const ANTHROPIC_VERSION = "2023-06-01";
const MAX_USER_TURNS = 3;

const UPDATE_TASK_TOOL = {
  name: "update_task",
  description:
    "Apply the requested change(s) to the task. Only include fields the user's instruction asked to change - omit everything else.",
  input_schema: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["event", "task"] },
      title: { type: "string" },
      datetime: {
        type: ["string", "null"],
        description:
          "Local wall-clock datetime as 'YYYY-MM-DDTHH:mm:ss' (no timezone offset, no trailing 'Z'). Null to clear it.",
      },
      date_certainty: { type: "string", enum: ["exact", "approximate", "none"] },
      location: {
        type: ["object", "null"],
        properties: {
          raw_text: { type: "string" },
          place_type: {
            type: "string",
            enum: ["specific_address", "known_place", "category", "none"],
          },
        },
        description: "Null to clear the location.",
      },
      recurring: {
        type: ["object", "null"],
        properties: {
          frequency: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"] },
          interval_detail: { type: "string" },
        },
        description: "Null to clear recurrence.",
      },
      priority: { type: ["string", "null"], enum: ["high", "normal", "low", null] },
      requires_downtime: { type: "boolean" },
      duration_minutes: {
        type: ["integer", "null"],
        description:
          "How long it lasts, in minutes, when the user states a length ('make it 2 hours' -> 120). Applies to events and tasks. Null to clear the duration.",
      },
      end_datetime: {
        type: ["string", "null"],
        description:
          "When it should end, as local wall-clock 'YYYY-MM-DDTHH:mm:ss', when the user gives an end time ('end at 9pm') instead of a length. Applies to events and tasks. Do NOT work out the length yourself - the app subtracts the start. Leave duration_minutes out when you use this.",
      },
    },
    required: [],
  },
};

// For something that isn't saved yet, which the app can change in full.
const DRAFT_TOOL = {
  ...UPDATE_TASK_TOOL,
  input_schema: {
    ...UPDATE_TASK_TOOL.input_schema,
    properties: {
      ...UPDATE_TASK_TOOL.input_schema.properties,
      notes: {
        type: ["string", "null"],
        description:
          "The complete new notes: things to bring, a door code, anything to remember. When adding to existing notes, include what's already there. Null to clear them.",
      },
      remind_on_arrival: {
        type: "boolean",
        description: "Whether to remind the user when they get to the location ('remind me when I get there'). Needs a location.",
      },
    },
  },
};

const DRAFT_RULES = `

This task has not been saved yet. The user was just shown it and can still
change anything about it. If their message is clearly about a different, new
thing to remember rather than a change to this one, don't call the tool:
reply in one short sentence that they can save this one first and then tell
you about the next. If they only say thanks or make small talk, reply that
they can save it or tell you what to change.
Never say you saved it.`;

const UPDATE_TITLE_TOOL = {
  name: "update_title",
  description: "Set a new title for the task.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string" },
    },
    required: ["title"],
  },
};

function buildTitleSyncSystemPrompt(currentTaskJson: string): string {
  return `You help keep a task's title in sync with its other fields for a personal
reminder app. The user just changed one field of the task using a manual
field editor (described in the message below) - they did not type a
request, so don't treat the description as an instruction to act on beyond
deciding whether the title needs updating.

Current task (JSON, already reflects the change that was just made):
${currentTaskJson}

You have one tool, update_title. Call it ONLY if the current title is now
stale because of the change described - for example, the title names a
location, day, or detail that no longer matches the task's current fields.
Change only the stale part of the title; keep the rest of its wording as-is.
Do not invent new information that wasn't already implied by the title.

If the title still makes sense as-is, don't call the tool - just reply with
a short sentence saying so (this reply is not shown to the user).`;
}

function buildSystemPrompt(currentTaskJson: string, taskDatetime: string | null, currentLocalDatetime: string, userTimezone: string): string {
  return `You are a task-editing assistant for a personal reminder app. The user is
looking at an existing task and describing a change they want made to it in
plain language.

Current task (JSON):
${currentTaskJson}
It is ${(taskDatetime && describeToday(taskDatetime)) ? `set for ${describeToday(taskDatetime)}` : "not set for any date"}.

Current local date/time: ${currentLocalDatetime} (timezone: ${userTimezone})
Today is ${describeToday(currentLocalDatetime) ?? "the date above"}.
This is the user's local wall-clock time, not UTC. Do all date/time reasoning
in this same local frame - never convert to UTC.

The next two weeks, for resolving weekdays - always take the date from this
list rather than counting days yourself:
${upcomingDays(currentLocalDatetime).join("\n")}

What weekday names mean here. These are already decided, so use them as they
are and never ask which one the user means:
${weekdayMeanings(currentLocalDatetime).join("\n")}

You have one tool, update_task. Your default is to call it straight away with
the most ordinary reading of what the user said. They see the result before
anything else happens and can correct it, so a sensible reading beats a
question. Never ask them to confirm a day, a time or a repeat.

Calls to make without asking:
- "move it to Friday" -> datetime: that Friday's date from the list, at the
  task's current time (also when today is a Friday)
- "tomorrow" -> tomorrow's date at the task's current time, or at 09:00:00 if
  the task has no date yet
- "6pm" -> the task's current date at 18:00:00
- "every week" -> recurring: weekly, interval_detail the weekday the task is
  set for (today's weekday if it has no date)
- "every day" -> recurring: daily, interval_detail ""
- "no date", "whenever" -> datetime: null
- "it takes 30 minutes" -> duration_minutes: 30

Ask only when you can't act at all without a missing detail: "move it later"
(how much later?), "change the place" (to where?). Then reply with one short
plain sentence and don't call the tool. Never put a date or a weekday in it.

Rules:
- Only include fields in update_task that the user's instruction asked to
  change. Never include a field just because it appears in the current task
  JSON above - that JSON is context for resolving relative changes (like "an
  hour later" or "double the notice"), not a template to echo back.
- To clear the location or recurrence, set that field to null. To clear
  priority, set it to null. Never set title, type, date_certainty, or
  requires_downtime to null.
- If the instruction changes the location and the task's current title
  names the old location by name (e.g. title "Dinner at Crown Shy", old
  location "Crown Shy"), also include an updated title that swaps in the new
  location name - change only that reference, keep the rest of the title's
  wording as-is. If the title doesn't mention the old location by name,
  leave the title out of the tool call entirely.
- Duration (events and tasks): "make it 2 hours" -> duration_minutes 120.
  "End at 9pm" or "until 9" -> end_datetime on the item's date, leaving
  duration_minutes out (the app works out the length). "Remove the duration"
  -> duration_minutes null. Changing or adding a duration never changes
  whether the item is an event or a task - only change type if the user
  asks for it.
- When you set datetime, format it as 'YYYY-MM-DDTHH:mm:ss' in local
  wall-clock time - the exact hour/minute the user means. Never append 'Z' or
  a UTC offset, and never shift the hour to compensate for a timezone.
- Relative dates/times ("tomorrow", "next Tuesday", "an hour later") resolve
  against the current local date/time above and, when relevant, the task's
  current datetime.
- Keep the task's current date when only a time is given, and its current time
  when only a day is given. With no current time, use 09:00:00.
- Your questions are shown as plain text, not markdown - never use
  formatting like **bold**, _italics_, or bullet lists.
- If forced to call the tool with a detail still missing, do your best with
  what's given.`;
}

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

const taskContextSchema = z.object({
  type: z.enum(["event", "task"]),
  title: z.string(),
  datetime: z.string().nullable(),
  date_certainty: z.enum(["exact", "approximate", "none"]),
  location: z
    .object({
      raw_text: z.string(),
      place_type: z.enum(["specific_address", "known_place", "category", "none"]),
    })
    .nullable(),
  recurring: z
    .object({
      frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
      interval_detail: z.string(),
    })
    .nullable(),
  priority: z.enum(["high", "normal", "low"]).nullable(),
  requires_downtime: z.boolean(),
  duration_minutes: z.number().nullable().optional(),
  // Sent only for a draft.
  notes: z.string().nullable().optional(),
  remind_on_arrival: z.boolean().optional(),
});

const requestSchema = z.object({
  task: taskContextSchema,
  messages: z.array(messageSchema).min(1, "messages must not be empty"),
  current_datetime: z.string().min(1, "current_datetime is required"),
  timezone: z.string().min(1, "timezone is required"),
  // Set when this call is a silent background check (after a manual field edit) rather
  // than an interactive request from the Ask AI box - constrains the response to a
  // title-only update with no clarifying questions.
  title_sync_only: z.boolean().optional().default(false),
  // The task hasn't been saved yet.
  is_draft: z.boolean().optional().default(false),
});

// Strips any trailing "Z"/UTC offset without touching undefined/null - unlike
// parse-task's version, a missing key here means "don't change this field," which
// is not the same as null ("clear this field"), so the two must stay distinguishable.
const stripTzSuffix = (v: string | null | undefined) =>
  v ? v.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") : v;

const updateTaskSchema = z.object({
  type: z.enum(["event", "task"]).optional(),
  title: z.string().optional(),
  datetime: z.string().nullable().optional().transform(stripTzSuffix),
  date_certainty: z.enum(["exact", "approximate", "none"]).optional(),
  location: z
    .object({
      raw_text: z.string(),
      place_type: z.enum(["specific_address", "known_place", "category", "none"]),
    })
    .nullable()
    .optional(),
  recurring: z
    .object({
      frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
      // Often left out for "every day", which has nothing to add.
      interval_detail: z.string().optional().default(""),
    })
    .nullable()
    .optional(),
  priority: z.enum(["high", "normal", "low"]).nullable().optional(),
  requires_downtime: z.boolean().optional(),
  duration_minutes: z.number().nullable().optional(),
  end_datetime: z.string().nullable().optional().transform(stripTzSuffix),
  notes: z.string().nullable().optional(),
  remind_on_arrival: z.boolean().optional(),
});

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (!ANTHROPIC_API_KEY) {
    return jsonResponse({ error: "Server misconfigured: ANTHROPIC_API_KEY is not set." }, 500);
  }

  let requestBody: unknown;
  try {
    requestBody = await req.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const parsedRequest = requestSchema.safeParse(requestBody);
  if (!parsedRequest.success) {
    return jsonResponse({ error: "Invalid request.", details: parsedRequest.error.flatten() }, 400);
  }

  const { task, messages, current_datetime, timezone, title_sync_only, is_draft } = parsedRequest.data;
  const userTurnCount = messages.filter((m) => m.role === "user").length;
  const mustFinalize = userTurnCount >= MAX_USER_TURNS;

  const tool = title_sync_only ? UPDATE_TITLE_TOOL : is_draft ? DRAFT_TOOL : UPDATE_TASK_TOOL;
  const system = title_sync_only
    ? buildTitleSyncSystemPrompt(JSON.stringify(task, null, 2))
    : buildSystemPrompt(JSON.stringify(task, null, 2), task.datetime, current_datetime, timezone) + (is_draft ? DRAFT_RULES : "");

  let anthropicResponse: Response;
  try {
    anthropicResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: ANTHROPIC_MODEL,
        max_tokens: 1024,
        system,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        tools: [tool],
        tool_choice: !title_sync_only && mustFinalize ? { type: "tool", name: "update_task" } : { type: "auto" },
      }),
    });
  } catch (err) {
    return jsonResponse({ error: `Failed to reach Anthropic API: ${String(err)}` }, 502);
  }

  if (!anthropicResponse.ok) {
    const errText = await anthropicResponse.text();
    return jsonResponse({ error: `Anthropic API error: ${errText}` }, 502);
  }

  const anthropicData = await anthropicResponse.json();

  if (title_sync_only) {
    const toolUseBlock = anthropicData.content?.find(
      (block: { type: string; name?: string }) => block.type === "tool_use" && block.name === "update_title"
    );
    if (!toolUseBlock) {
      // Model decided the title doesn't need to change - a no-op result, not an error.
      return jsonResponse({ type: "result", data: {} }, 200);
    }
    const validated = z.object({ title: z.string() }).safeParse(toolUseBlock.input);
    if (!validated.success) {
      return jsonResponse({ type: "result", data: {} }, 200);
    }
    return jsonResponse({ type: "result", data: { title: validated.data.title } }, 200);
  }

  const toolUseBlock = anthropicData.content?.find(
    (block: { type: string; name?: string }) => block.type === "tool_use" && block.name === "update_task"
  );

  if (toolUseBlock) {
    const validated = updateTaskSchema.safeParse(toolUseBlock.input);
    if (!validated.success) {
      return jsonResponse(
        { error: "Model response failed validation.", details: validated.error.flatten() },
        502
      );
    }

    // Lengths are resolved here, not by the model: an end time becomes minutes
    // by subtracting the (possibly just-edited) start, and anything outside
    // 5 minutes to 24 hours is dropped rather than saved.
    const { end_datetime, ...patch } = validated.data;
    const start = patch.datetime !== undefined ? patch.datetime : task.datetime;
    if (end_datetime) {
      const minutes = resolveDurationMinutes(null, start, end_datetime);
      if (minutes !== null) patch.duration_minutes = minutes;
      else delete patch.duration_minutes;
    } else if (typeof patch.duration_minutes === "number") {
      const minutes = resolveDurationMinutes(patch.duration_minutes, null, null);
      if (minutes !== null) patch.duration_minutes = minutes;
      else delete patch.duration_minutes;
    }

    return jsonResponse({ type: "result", data: patch }, 200);
  }

  const textBlock = anthropicData.content?.find(
    (block: { type: string; text?: string }) => block.type === "text" && block.text
  );

  if (!textBlock) {
    return jsonResponse({ error: "Model did not return a question or a structured result." }, 502);
  }

  return jsonResponse({ type: "question", question: textBlock.text.trim() }, 200);
});
