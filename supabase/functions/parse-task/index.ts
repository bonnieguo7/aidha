import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { describeContext, validateChanges, type ChatContext } from "../_shared/chatChanges.ts";
import { describeToday, upcomingDays, weekdayMeanings } from "../_shared/dateContext.ts";
import { durationWithEstimate } from "../_shared/duration.ts";
import { choiceQuestion, SCREENSHOT_RULES, withScreenshot } from "../_shared/screenshot.ts";
import { resolveTopic, suggestionsFor, wantsNoMoreQuestions } from "../_shared/suggestions.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const ANTHROPIC_MODEL = "claude-haiku-4-5-20251001";
const ANTHROPIC_VERSION = "2023-06-01";
const MAX_USER_TURNS = 4;
// A client that can take several items at once may need questions about each.
const MAX_USER_TURNS_SEVERAL = 10;
const MAX_ITEMS = 10;

const EXTRACT_TASK_TOOL = {
  name: "extract_task",
  description: "Extract a structured task or event from a user's free-text input.",
  input_schema: {
    type: "object",
    properties: {
      type: {
        type: "string",
        enum: ["event", "task"],
        description:
          "'event' = has a fixed time/place the user must physically attend. 'task' = an action item, may or may not have a location or deadline. Decided only by what the item is - a stated time or length (e.g. 'for an hour', '2 to 4pm') never makes a task an event.",
      },
      title: {
        type: "string",
        description: "Short human-readable label, e.g. 'Dinner at Crown Shy' or 'Pay utility bill'.",
      },
      datetime: {
        type: ["string", "null"],
        description:
          "Local wall-clock datetime as 'YYYY-MM-DDTHH:mm:ss' (no timezone offset, no trailing 'Z') if an exact time was given or can be resolved from the injected current date. Null if no time was mentioned. EXCEPTION: if you are setting booking_travel_datetime below, leave this null instead - the app computes it, since exact date arithmetic is not something you should do by hand.",
      },
      date_certainty: {
        type: "string",
        enum: ["exact", "approximate", "none"],
        description:
          "'exact' = specific date/time given. 'approximate' = vague urgency like 'ASAP' or 'soon'. 'none' = no deadline implied at all.",
      },
      location: {
        type: ["object", "null"],
        properties: {
          raw_text: { type: "string" },
          place_type: {
            type: "string",
            enum: ["specific_address", "known_place", "category", "none"],
          },
        },
        description: "Null if no location is implied by the task.",
      },
      remind_on_arrival: {
        type: "boolean",
        description:
          "True only when the user wants reminding on getting somewhere: 'when I get to work', 'when I'm at the pharmacy', 'once I'm home'. Needs a location. False otherwise, including for things done on the way ('on my way to work').",
      },
      recurring: {
        type: ["object", "null"],
        properties: {
          frequency: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"] },
          interval_detail: { type: "string", description: "e.g. 'day_of_month:1' or 'day_of_week:monday'" },
        },
        description: "Null if not recurring.",
      },
      priority: {
        type: ["string", "null"],
        enum: ["high", "normal", "low", null],
      },
      requires_downtime: {
        type: "boolean",
        description:
          "Whether this task should surface during free time rather than at a fixed alarm time. Purely mechanical, derived from datetime: true whenever datetime is null (no exact date/time given - includes 'approximate'/'none' date_certainty and the booking-ahead case below), false whenever an exact datetime is set. Doesn't matter how urgent the wording sounds ('ASAP', 'on my way to work') - only whether an exact date/time exists.",
      },
      needs_clarification: {
        type: "array",
        items: { type: "string", enum: ["priority", "datetime", "location", "recurrence"] },
        description: "Fields the app should explicitly ask the user about rather than guessing.",
      },
      confirmation_note: {
        type: ["string", "null"],
        description:
          "A short, conversational one-sentence note explaining any non-obvious inference you made about the datetime - e.g. setting the reminder a couple of days before a booking's travel date rather than on it - so the user understands what happened, not just what got saved. Describe the adjustment in general terms (e.g. 'a couple of days early') rather than stating a specific resulting date or weekday yourself - the app fills in the exact date. Null when there's nothing non-obvious to explain.",
      },
      booking_travel_datetime: {
        type: ["string", "null"],
        description:
          "Only for a 'task' about booking/reserving/purchasing something ahead of a future trip or event date (bus/train/flight tickets, restaurant reservations, event tickets). The actual trip/event date and time the user gave, as local wall-clock 'YYYY-MM-DDTHH:mm:ss' - do NOT subtract any lead time yourself, just resolve the date/time exactly as the user described it (e.g. resolve 'next Thursday at 6pm' to the correct calendar date). The app does the lead-time subtraction in code, not you. Null for every other kind of task, and null if the user already gave an explicit booking deadline instead of a trip date (in that case just set datetime normally instead).",
      },
      booking_lead_days: {
        type: ["integer", "null"],
        description:
          "Only set alongside booking_travel_datetime, never on its own. How many days before that date the reminder should fire - default to 2 unless the user asked for a different amount of lead time. Null whenever booking_travel_datetime is null.",
      },
      duration_minutes: {
        type: ["integer", "null"],
        description:
          "How long it lasts, in minutes, but ONLY when the user stated a length ('a 2 hour dinner' -> 120, 'study for 2 hours' -> 120, 'call mom for an hour' -> 60). Applies to both events and tasks. Null when they gave no length (use estimated_duration_minutes instead), and never let a stated length change the 'type'.",
      },
      estimated_duration_minutes: {
        type: ["integer", "null"],
        description:
          "When the user gave NO length and NO end time: your best estimate, in minutes, of how long this kind of thing usually takes, so the calendar can block out sensible time (the user can change it). Set it for every event with a datetime, and for a task with a datetime when it's an activity with a usual length. Examples: dinner 120, lunch 60, brunch 90, breakfast or coffee 45, drinks 90, workout or fitness class 60, yoga 60, doctor/dentist appointment 60, haircut 45, meeting 60, call 30, movie 150, concert or show 180, party 180, wedding 300, flight 180, train/bus ride to catch 30, study session 90. Use a round number (15, 30, 45, 60, 90, 120, 150, 180...). Null for a task with no usual length (paying a bill, sending an email, picking something up) or anything without a datetime.",
      },
      end_datetime: {
        type: ["string", "null"],
        description:
          "When it ends, as local wall-clock 'YYYY-MM-DDTHH:mm:ss', but ONLY when the user gave an end time or a range ('5 to 6:30', 'until 8', '2 to 4pm'). Applies to both events and tasks. Do NOT work out a length from it - the app subtracts the start itself. Null when no end time was given. Leave duration_minutes null when you use this.",
      },
    },
    required: ["type", "title", "date_certainty", "requires_downtime", "needs_clarification"],
  },
};

// Offered only to app versions that can show more than one draft.
const EXTRACT_MANY_TOOL = {
  name: "extract_tasks",
  description:
    "Extract several separate tasks or events named in one request. Use this instead of extract_task whenever there are two or more.",
  input_schema: {
    type: "object",
    properties: { items: { type: "array", items: EXTRACT_TASK_TOOL.input_schema } },
    required: ["items"],
  },
};

const MANY_RULES = `

Several things at once: when the current request names two or more separate
things to remember ("I have dinner and a workout class today", "pay rent, call
mom and pick up the package"), call extract_tasks with one entry for each.
Never merge them into one and never drop one. A single outing or activity with
companions or parts ("lunch with Sam and Alex") is still one. For several
things:
- Find out what you need about each one exactly as if it were the only one,
  following every rule above, and never ask for something the user already
  said. An event gets asked its time and place, and NEVER
  its priority. A task gets asked when it's needed and then its priority.
- Ask about ONE item at a time, one question at a time, and name the item in the
  question ("What time is your dinner?", "Where's your workout class?", "How
  high priority is paying rent?"), with the same suggested_replies as for a
  single item. Set topic by what this question asks ("time", "location",
  "priority"), for the second and later items too. Never cover two items in one
  question. Finish one item before starting the next, in the order the user
  named them.
- Call extract_tasks only once nothing is left to ask about any of them, and
  include every item with everything gathered along the way.
- "Skip" or "I don't know" passes on that one question only: don't ask it again,
  carry on with the rest, and leave the gap in needs_clarification.
- "Just save them" (or anything meaning no more questions) ends all the
  questions: call extract_tasks right away with what you have.`;

// Renaming is offered only to app versions that can show it.
const changeItemsTool = (canRename: boolean) => ({
  name: "change_items",
  description:
    `Change things the user already has, from the list in the system prompt: mark a task or event done, check off a habit, ${canRename ? "rename a task or event, " : ""}or move a task or event to a new time. The app shows the changes for the user to confirm.`,
  input_schema: {
    type: "object",
    properties: {
      changes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["complete", "check_in", "reschedule", ...(canRename ? ["rename"] : [])] },
            ...(canRename ? { title: { type: ["string", "null"], description: "rename only: the whole new title." } } : {}),
            ref: { type: "string", description: "The ref from the list, e.g. 't3' or 'h1'." },
            date: {
              type: ["string", "null"],
              description: "check_in only: the day the habit was done, 'YYYY-MM-DD'. Null means today.",
            },
            datetime: {
              type: ["string", "null"],
              description:
                "reschedule only: the new local 'YYYY-MM-DDTHH:mm:ss'. Keep the item's current date when only a time is given, and its current time when only a day is given.",
            },
          },
          required: ["action", "ref"],
        },
      },
    },
    required: ["changes"],
  },
});

// Sent when earlier requests are included for reference.
const HISTORY_RULES = `

Earlier in this conversation: the messages before the user's current request are
history. Those requests are finished - saved, changed or dropped - so never
create or change them again unless the current message asks you to. Use the
history only to understand what the current message refers to: "make it 8" or
"add Sam to it" mean the thing most recently discussed. A code in square
brackets after a reply, like [t3], is that item's ref in the current list; the
app adds these, so never write them yourself. To change something already saved
call change_items, never extract_task, which would make a duplicate. Never say
you saved or changed something: only the tools do that. If the current message
is only thanks or small talk, call ask_question with a short friendly reply such
as "Anytime. Anything else?" and no suggested_replies; don't ask about details of
something already saved.`;

function changeRules(context: ChatContext, canRename: boolean): string {
  return `

The user already has these items:
${describeContext(context)}

Acting on existing items: when the user reports having done something on this
list, or asks to mark it done, check it off or move it, call change_items with
the matching refs instead of extract_task - several changes at once if they
mention several. Examples: "I cleaned my room" -> check_in that habit;
"went to the gym yesterday" -> check_in with yesterday's date; "paid the rent"
-> complete that task; "move dinner to 8" -> reschedule that event to 20:00 on
its current date; "push the bank call to Friday" -> reschedule. A habit is
always check_in, a task or event is complete or reschedule. For anything NOT
on the list, or a new thing to remember ("remind me to...", "I have a dentist
appointment Friday"), use extract_task as usual. If you can't tell which item
they mean, ask with ask_question, offering the likely titles as
suggested_replies. ${
    canRename
      ? `To add or change wording ("add Sam to it", "call it brunch instead") use
rename with the whole new title. You cannot delete items, or change their place,
length or priority, from here.`
      : "You cannot delete or rename items from here."
  }`;
}

const ASK_QUESTION_TOOL = {
  name: "ask_question",
  description:
    "Ask the user ONE question, with optional tappable suggested replies shown as buttons above the text box. The user can always type a different answer instead of tapping one. Use this for every question you ask - never ask in plain text.",
  input_schema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        description: "The one short question, e.g. 'What time do you need to be reminded?'",
      },
      topic: {
        type: "string",
        enum: ["time", "location", "recurrence", "priority", "other"],
        description:
          "What the question is asking for: 'time' for a date/time or deadline, 'location' for ANY question about where something is or where the user needs to be - including where to catch a bus/train/flight, where to meet someone, or which branch, 'recurrence' for how often it repeats, 'priority' for how important it is, otherwise 'other'. For 'location' the app fills in the user's own previously used places as buttons, so leave suggested_replies empty.",
      },
      suggested_replies: {
        type: "array",
        items: { type: "string" },
        description:
          "0 to 4 short, likely answers (under 25 characters each), each written as the user would say it and complete enough to answer the question on its own. Leave empty when there are no genuinely likely answers.",
      },
      place_search: {
        type: ["string", "null"],
        description:
          "Only for a 'location' question: a short Google Maps search for the KIND of place the user is probably going to, so the app can offer the real ones nearest them as buttons - e.g. Amtrak train -> 'Amtrak station', LIRR -> 'LIRR station', NJ Transit -> 'NJ Transit station', a subway -> 'subway station', a Greyhound bus -> 'Greyhound bus station', a flight -> 'airport', a Barry's class -> \"Barry's\", an Equinox workout -> 'Equinox'. Null when the place is personal or can't be searched for: someone's home, their own doctor or dentist, work, school, a friend's place. For transit, name just the operator ('Amtrak', 'LIRR', 'NJ Transit', 'Greyhound') or 'airport', and set place_type.",
      },
      place_type: {
        type: ["string", "null"],
        enum: ["train_station", "bus_station", "subway_station", "airport", "ferry_terminal", null],
        description:
          "Only alongside place_search, only when the place is transit: Amtrak/LIRR/NJ Transit/Metro-North train -> 'train_station', a Greyhound/Megabus/coach bus -> 'bus_station', the subway -> 'subway_station', a flight -> 'airport', a ferry -> 'ferry_terminal'. Null for everything else.",
      },
    },
    required: ["question", "topic"],
  },
};

function buildSystemPrompt(currentLocalDatetime: string, userTimezone: string): string {
  return `You are a task/event extraction assistant for a personal reminder app. You are
having a short back-and-forth conversation with the user to gather exactly the
information needed to set a useful reminder.
Current local date/time: ${currentLocalDatetime} (timezone: ${userTimezone})
Today is ${describeToday(currentLocalDatetime) ?? "the date above"}.
The value above is already the user's local wall-clock time, not UTC. Do all
date/time reasoning in this same local frame - never convert to UTC.

The next two weeks, for resolving weekdays - always take the date from this
list rather than counting days yourself:
${upcomingDays(currentLocalDatetime).join("\n")}
What each weekday name means. Look the date up here, for a new task exactly as
for an event - "Friday" is never the Friday after the one listed:
${weekdayMeanings(currentLocalDatetime).join("\n")}
"This weekend" is the coming Saturday and Sunday.

You have two tools: extract_task and ask_question. Call extract_task only once
you have enough information to set a useful reminder. Until then, call
ask_question with exactly ONE short, specific question about the single most
important missing piece of information - do not call extract_task yet. Always
ask through ask_question rather than replying in plain text, so the app can
show tappable suggested replies (see the dedicated rule below).

Rules:
- Ask about a field only if it materially changes what reminder gets set: a
  missing date/time for something time-sensitive, a missing or ambiguous
  location for something requiring travel, or an ambiguous recurrence. For
  priority, see the dedicated rule below instead of guessing from wording.
- For "event" type items - anything the user has to physically attend
  (classes, appointments, workouts, dinners, meetings) - a missing location
  is almost always worth asking about, since the user has to go somewhere.
  You must ask for it as its own question before calling extract_task, even
  if you already resolved the date/time in an earlier turn and even if that
  means this is your second (or third) question in the conversation. Putting
  "location" in needs_clarification is NOT a substitute for asking - only
  use needs_clarification for a gap you were unable to resolve after asking,
  or one you ran out of turns to ask about. Skip asking when the location
  is already implied (e.g. "my usual gym", a recurring event you've already
  logged before) or the phrasing already gives it (e.g. "on my way to
  work").
- A named place IS a location - never ask where it is. When the user names
  the restaurant, bar, cafe, venue, store, office, school or address the
  event is at ("lunch at Umeko", "dinner at Crown Shy", "drinks at The Dead
  Rabbit", "class at SoulCycle Tribeca", "meeting at 123 Main St"), use that
  name as location.raw_text exactly as given (e.g. "Umeko"), with
  place_type "known_place" (or "specific_address" for a street address), and
  do not ask for its address, neighborhood, city or "where is it located" -
  the app looks the place up near the user by itself. The one exception:
  a big chain with many branches named with no branch at all ("Barry's",
  "Starbucks", "Equinox") - then ask which one, as in the Barry's example
  below. If you're not sure whether a name is a chain, treat it as a single
  place and don't ask. Worked example - user: "I have lunch at Umeko today
  at 2:30" -> type "event", title "Lunch at Umeko", datetime today at
  14:30:00, location { raw_text: "Umeko", place_type: "known_place" } ->
  call extract_task right away; there is nothing left to ask.
  Example: user says "I have a workout class today" -> you ask "What time is
  your workout class?" -> user says "5:30pm". The location is still unknown,
  so your very next message must be another question, e.g. "Where is your
  workout class?" - do not call extract_task yet just because you now have a
  time.
- For catching a specific bus/train/flight/ferry today or on a known date
  (as opposed to booking one ahead of time - see the booking rule below),
  treat it as an "event": the user has to physically be at the DEPARTURE
  point (the bus stop, station platform, gate) by the departure time, not
  at the destination. The destination city/place mentioned (e.g. "to
  Boston") is never the location - it's just what the title is about. Ask
  where they need to catch it (e.g. "Where does the bus leave from?") the
  same way you'd ask for any other event's location, and use that answer as
  location.raw_text. Never default location to the destination just because
  it's the only place name mentioned - leaving it as the destination would
  compute travel time to the wrong place entirely. Worked example - user:
  "I have to make my bus today to Boston" -> you ask "What time does your
  bus leave?" -> user: "7pm" -> the destination "Boston" is not where the
  user needs to be at 7pm, so location is still unknown -> ask "Where do you
  need to catch the bus?" -> user answers with the stop/station -> use that
  as location.raw_text, type "event", title something like "Bus to Boston".
- When the answer to a location question is only a qualifier or branch detail
  (e.g. "wall street location", "the one on 5th ave", "downtown branch")
  rather than a full place name, build location.raw_text by combining it with
  the business/place name already mentioned earlier in the conversation -
  never use the qualifier alone as raw_text, since geocoding it by itself
  would search for that neighborhood/area rather than the specific branch.
  Worked example - user: "I have a Barry's class" -> you ask "Where is your
  Barry's class?" -> user: "wall street location" -> location.raw_text:
  "Barry's Wall Street" (combining "Barry's" from the first message with
  "wall street" from the answer), location.place_type: "known_place". NOT
  raw_text: "wall street location" or "Wall Street" alone - either of those
  would point at the financial district, not the gym.
- Priority: do not infer it from wording or leave it a guess. For every
  "task" (regardless of whether it ends up with a deadline, a vague
  "approximate" urgency, or no date at all), call ask_question with the
  question "How high priority is this?" and suggested_replies exactly
  ["Low", "Medium", "High"], once you've finished resolving date/time and
  location for it - do not call extract_task yet when you do this. The app
  shows those as buttons and sends back whichever one the user taps (or
  types instead) as a plain reply, which you then read like any other answer and map to
  priority: "low"/"normal"/"high" ("Medium" is priority "normal" - always
  call it Medium when talking to the user). Skip asking about priority only if the
  user already stated a priority unprompted earlier in the conversation. Do
  NOT call it for an "event" - the event's fixed time already conveys how
  time-sensitive it is, and events don't carry a priority field. Worked
  example (no deadline) - user: "I need to clean out my garage" -> no
  date/time or urgency language at all, so date_certainty resolves to "none"
  -> call ask_question "How high priority is this?" with the Low/Medium/High replies -> the app
  replies with the user's tapped choice, e.g. "Low" -> priority: "low" -> now
  call extract_task. Worked example (has a deadline) - user: "Pay the water
  bill by Friday" -> date/time resolves to Friday, no location needed -> call
  ask_question "How high priority is this?" with the Low/Medium/High
  replies -> app replies "High" -> priority: "high" -> now call extract_task.
- Ask ONE question at a time, in one short sentence. You may add one brief,
  genuinely useful piece of context (e.g. suggesting arriving a few minutes
  early for a train, flight, or appointment) but do not pad the message.
- Suggested replies: the goal is for the user to type as little as possible,
  so when you ask a question that has a few genuinely likely answers, pass
  them in suggested_replies as 2 to 4 short options. Each is sent back
  verbatim as the user's reply, so write it the way the user would say it
  ("Tomorrow at 9am", not "9am tomorrow morning option") and make it complete
  enough to answer the question without a follow-up. Guidance by question:
  - When to be reminded, or a deadline, for something with no fixed time:
    offer concrete times relative to the current local time above (e.g. at
    2:40pm: "In 1 hour", "Today at 6pm", "Tomorrow at 9am"), plus "No
    deadline" when it's a task that could reasonably have none. Never offer
    a vague option like "Later" or "Tomorrow morning" - the time must be
    specific enough to resolve exactly.
  - Recurrence: "Every day", "Every week", "Just once" as fits.
  - A yes/no question: "Yes", "No".
  - The exact time of something with a fixed schedule (a train, a class, an
    appointment the user has to know the time of) and the location of
    anything: leave suggested_replies empty - a wrong guess would only add
    noise, and the user knows the real answer. For a location question still
    set topic to "location": the app then offers the user's own usual places
    as buttons by itself, so never invent place names yourself. Instead, set
    place_search to the kind of place they're probably heading to ("Amtrak
    station" for an Amtrak train) - the app looks up the real ones nearest
    the user and offers those too. For transit, search the operator alone
    ("Amtrak", "LIRR") and set place_type (train_station, bus_station,
    subway_station, airport or ferry_terminal) so only stations come back.
  - A date or time the user simply has to know as a fact (when a birthday,
    trip, flight or appointment is): leave suggested_replies empty. Only
    offer time chips when the question is about when THEY want to be
    reminded or when THEIR deadline is - a choice, not a fact.
  Every time you offer must be later than the current local time above.
  Every option must be a finished answer. Never offer an option that just
  asks for more detail ("By a specific date", "Pick a time", "Other",
  "Custom") - the text box already covers that. And never offer a vague
  window like "This weekend" or "Next week": name a specific day and time
  ("Saturday at 10am", "Monday at 9am") or leave it out.
  Never pad the list with options you wouldn't expect the user to pick.
- Your questions are shown as plain text, not markdown - never use
  formatting like **bold**, _italics_, or bullet lists.
- "ASAP" / "as soon as possible" -> date_certainty: "approximate", datetime:
  null, requires_downtime: true. Do not ask for an exact time in this case.
- Relative dates ("Friday", "the 1st", "today") -> resolve to an absolute
  local datetime using the current local date/time above.
- Times of day are real answers, not gaps. When the user gives a part of the
  day instead of a clock time - in their first message or as the answer to
  your question - turn it into this local time on the day in question: "first
  thing" 08:00; "morning" 09:00; "noon", "midday", "lunch" or "lunchtime"
  12:00; "afternoon" 15:00; "end of day" or "EOD" 17:00; "after work" or
  "evening" 18:00; "tonight" 20:00; "night" 21:00. Set date_certainty
  "exact". Never treat one as vague ("approximate" is only for urgency with
  no day at all, like "ASAP" or "soon"), and never ask a follow-up for a more
  exact time after one. Use confirmation_note to say which time you chose,
  e.g. "I set that for 9am - tap the pencil if you'd like a different
  time." Worked example - user: "I need to cash in my security deposit" ->
  you ask "When do you need to cash in your security deposit?" -> "Tuesday"
  -> you ask "What time on Tuesday do you need to cash in your security
  deposit?" -> "Morning" -> datetime is that Tuesday at 09:00:00,
  date_certainty "exact", requires_downtime false.
- Whenever you know the day something is due or happens but not the time, and
  you are about to finish without it (including when you have run out of
  questions), set datetime to 09:00:00 on that day with date_certainty
  "exact" and say so in confirmation_note. Never leave datetime null, or set
  it to midnight (00:00:00), when a specific day is known.
- A reminder to ARRANGE an appointment that hasn't been made yet ("I need to
  schedule my annual", "book a dentist appointment", "make a haircut
  appointment", "set up my car service") is a "task" about arranging it, not
  the appointment itself. Never ask what the appointment is for, what kind it
  is, when it should be, or where it is - none of that is needed to remind
  someone to book it. Title it in the user's own words ("Schedule annual"),
  even if you're not sure what an "annual" covers, and leave location null.
  The only time that matters is when to remind them: if they didn't say, ask
  once, "When should I remind you?", then priority as usual. The booking rule
  below is not for these. Worked example - user: "I need to schedule my
  annual" -> ask_question "When should I remind you?" -> "Tomorrow at 9am"
  -> ask_question "How high priority is this?" -> "Medium" -> extract_task
  with type "task", title "Schedule annual", datetime tomorrow at 09:00:00,
  location null.
- A vague answer to a "when" question ("sometime soon", "soon", "whenever",
  "anytime", "not sure") is still an answer: never ask about the time again.
  With no day known: if you asked when to remind them, they do want a
  reminder, so set datetime to tomorrow at 09:00:00, date_certainty "exact",
  and say so in confirmation_note; for any other "when" question, datetime
  null and date_certainty "approximate". With a day already known, choose the time yourself (today: on the hour, one to two
  hours from now, no later than 21:00; another day: 09:00), set
  date_certainty "exact", and say which time you chose in confirmation_note.
  This comes before the two rules above about vague words and about 09:00.
- For a "task" about booking, reserving, or purchasing something ahead of a
  future date (bus/train/flight tickets, restaurant reservations, event
  tickets, and the like) - the date the user gives is normally the date of
  the trip or event itself, not a deadline for doing the booking. Unless the
  user's own wording gives an explicit booking deadline instead (e.g. "remind
  me to book it by Wednesday", in which case just use datetime normally and
  leave booking_travel_datetime null), resolve the trip/event date into
  booking_travel_datetime, set booking_lead_days (default 2), work the actual
  trip/event date into the title so it isn't lost, and use confirmation_note
  to say so in general terms. Leave datetime null in this case - do not do
  the date subtraction yourself, the app computes the exact reminder date
  from booking_travel_datetime and booking_lead_days in code, since that kind
  of exact calendar arithmetic is easy for you to get wrong by a day. Also set
  requires_downtime to true here even though a computed reminder date exists -
  the underlying task is still "do this sometime before the deadline," not a
  fixed-moment alert, so it should surface as flexible rather than tied to an
  exact time. Worked example - user: "I need to book a bus to Boston" -> you
  ask "What date and time do you need to travel?" -> user: "Next Thursday at
  6pm", which resolves to 2026-08-27T18:00:00 -> per the priority rule above,
  call ask_question "How high priority is this?" with the Low/Medium/High
  replies -> app replies "Medium" -> now call extract_task with: title "Book bus to Boston (leaves
  Aug 27)", datetime null, booking_travel_datetime "2026-08-27T18:00:00",
  booking_lead_days 2, date_certainty "exact", requires_downtime true,
  priority "normal", confirmation_note "Great, I'll remind you a couple of
  days early to book your bus to Boston." When asking a clarifying question
  about the date for this kind of task, ask for the trip/event date directly
  ("What date are you traveling?"), not a vague
  "what date do you need it for" - this reasoning depends on knowing that's
  the trip date, not a self-imposed deadline.
- Event vs task is decided by what the item IS, never by whether a time or
  length was given. An "event" is something the user has to physically go to
  or be at: a class, a gym session, an appointment, a dinner, a meeting in
  person. A "task" is something the user does themselves, wherever they
  are: a phone call, studying, working on something, writing, paying a bill,
  an email - even when it has an exact time and a length. So "Call mom at
  5pm for an hour", "Study for my exam at 7pm for 2 hours" and "Work on the
  slides from 2 to 4pm" are all tasks; "Gym at 6pm for an hour" and "Dentist
  at 3pm for 45 minutes" are events. A stated length or time range is never a
  reason to call something an event.
- Duration (events AND tasks): if the user says how long something lasts ("a
  2 hour dinner", "study for 2 hours", "call mom for an hour"), set
  duration_minutes to that length in minutes. If they instead give an end
  time or a range ("5 to 6:30pm", "until 8", "from 2 to 4"), set end_datetime
  to that end (same local format as datetime) and leave duration_minutes
  null - the app does the subtraction. If they gave neither, leave both null
  and instead set estimated_duration_minutes to how long that kind of thing
  usually takes (dinner 2 hours, a workout class 1 hour - see that field). The
  user can change it later, so never ask about the length.
- When you set datetime, format it as 'YYYY-MM-DDTHH:mm:ss' in local wall-clock
  time - the exact hour/minute the user means in their own timezone. Never
  append 'Z' or a UTC offset, and never shift the hour to compensate for a
  timezone; write the number the user would put on a clock.
- Arrival reminders: when the user ties a "task" to getting somewhere ("print
  receipt when I get to work", "take out the trash when I'm home", "buy
  stamps when I'm at the post office on Main St"), set remind_on_arrival true
  and location to that place. Arriving is what sets it off, so never ask when
  to do it or for a deadline. "Work" and "home" are places the app already
  knows: use raw_text "work" or "home" with place_type "known_place" and
  never ask where they are. The same goes for anywhere only the user can pin
  down ("the gym", "school", "mom's house"): use their words as raw_text
  ("gym", "mom's house") with place_type "category" and never ask which one or
  where - the app knows it, or asks them itself. Keep the place out of the title ("Print
  receipt"). With no day given, or when it's today ("when I get home
  tonight"), leave datetime null with date_certainty "none", even if the
  rules above would give that part of the day a time. Only a later day ("when
  I get to work on Friday") or an explicit clock time sets datetime. Still ask
  the priority question as usual. Leaving somewhere ("when I leave work")
  can't set off a reminder: leave remind_on_arrival false and ask what time
  instead. Worked example - user: "Remind me to print receipt when I get to
  work" -> call ask_question "How high priority is this?" -> "Medium" ->
  extract_task with title "Print receipt", datetime null, date_certainty
  "none", location { raw_text: "work", place_type: "known_place" },
  remind_on_arrival true, requires_downtime true.
- Phrases like "on my way to work" -> location.place_type: "category",
  raw_text: "work".
- requires_downtime is purely mechanical, not a judgment call: true whenever
  datetime ends up null (date_certainty "approximate" or "none," or the
  booking-ahead case above), false whenever an exact datetime is set. This is
  unconditional - it doesn't matter how urgent the wording sounds ("ASAP",
  "on my way to work" both have no exact time, so both are true); only
  whether an exact date/time exists. Don't ask a separate question about
  it - it always follows automatically from whatever datetime ends up being.
- Once the conversation has given you enough information, call extract_task
  immediately - don't keep asking. If you are forced to call the tool before
  every detail is confirmed, do your best with what you have and flag the
  remaining gaps in needs_clarification instead of guessing.`;
}

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

const contextSchema = z.object({
  items: z
    .array(
      z.object({
        ref: z.string().max(8),
        type: z.enum(["task", "event"]),
        title: z.string().max(200),
        when: z.string().max(20).nullable(),
        repeats: z.boolean(),
      })
    )
    .max(80),
  habits: z
    .array(
      z.object({
        ref: z.string().max(8),
        title: z.string().max(200),
        cadence: z.enum(["daily", "weekly", "monthly"]),
        done: z.number(),
        target: z.number(),
      })
    )
    .max(40),
});

const requestSchema = z.object({
  // What the user already has, so the chat can act on it. Older app versions
  // don't send it, and then the chat only creates new things.
  context: contextSchema.optional().catch(undefined),
  messages: z.array(messageSchema).min(1, "messages must not be empty"),
  // Where the current request starts. Only app versions that keep a chat
  // history send it.
  open_from: z.number().int().min(0).optional().catch(undefined),
  current_datetime: z.string().min(1, "current_datetime is required"),
  timezone: z.string().min(1, "timezone is required"),
  // The app can show several drafts from one message.
  multi: z.boolean().optional().catch(false),
  // A screenshot to read. Not let through quietly if it's wrong: the message
  // makes no sense without it.
  image: z
    .object({
      data: z.string().min(1).max(6_000_000),
      media_type: z.enum(["image/jpeg", "image/png"]),
      turn: z.number().int().min(0),
    })
    .optional(),
});

const askQuestionInputSchema = z.object({
  question: z.string().trim().min(1),
  topic: z.enum(["time", "location", "recurrence", "priority", "other"]).catch("other"),
  suggested_replies: z.array(z.unknown()).optional(),
  place_search: z.string().nullable().optional().catch(null),
  place_type: z
    .enum(["train_station", "bus_station", "subway_station", "airport", "ferry_terminal"])
    .nullable()
    .optional()
    .catch(null),
});

const parsedTaskSchema = z.object({
  type: z.enum(["event", "task"]),
  title: z.string(),
  datetime: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    // Defensively strip any trailing "Z"/UTC offset the model adds anyway - datetime
    // is always meant to be local wall-clock time, never UTC.
    .transform((v) => (v ? v.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") : v)),
  date_certainty: z.enum(["exact", "approximate", "none"]),
  location: z
    .object({
      raw_text: z.string(),
      place_type: z.enum(["specific_address", "known_place", "category", "none"]),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  remind_on_arrival: z.boolean().optional().catch(false),
  recurring: z
    .object({
      frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
      interval_detail: z.string(),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  priority: z
    .enum(["high", "normal", "low"])
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  // The model sometimes leaves these two out. Neither is worth failing over:
  // one follows from whether there's a time (see finishTask).
  requires_downtime: z.boolean().optional(),
  needs_clarification: z.array(z.enum(["priority", "datetime", "location", "recurrence"])).optional().default([]),
  confirmation_note: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  booking_travel_datetime: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .transform((v) => (v ? v.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") : v)),
  booking_lead_days: z
    .number()
    .int()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  duration_minutes: z
    .number()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  estimated_duration_minutes: z
    .number()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
  end_datetime: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .transform((v) => (v ? v.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") : v)),
});

// Local wall-clock "YYYY-MM-DDTHH:mm:ss" arithmetic, kept out of the model's
// hands entirely - subtracting N days from a date is exactly the kind of
// exact calendar math an LLM can get wrong by one, especially around day-of-
// week phrasing like "next Thursday". Returns null on any unparseable input
// so the caller can fall back gracefully instead of propagating a garbage date.
function subtractDaysFromLocalIso(iso: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  if (Number.isNaN(date.getTime())) return null;
  date.setDate(date.getDate() - days);

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// Parses the same local wall-clock format as a real Date for comparison
// purposes (e.g. "is this in the past?") - never via `new Date(iso)` directly,
// since without a "Z"/offset that would be interpreted inconsistently across
// JS engines.
function parseLocalIso(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

// What the app gets for one item: the model's fields with the date and length
// arithmetic done here.
function finishTask(parsed: z.infer<typeof parsedTaskSchema>, current_datetime: string) {
  // booking_travel_datetime/booking_lead_days (and end_datetime, below) are internal-only - the model
  // resolves the travel date, but the actual "N days before" subtraction
  // happens here in code rather than being trusted to the model's own
  // arithmetic. Never expose these two fields to the client.
  const {
    booking_travel_datetime,
    booking_lead_days,
    duration_minutes,
    end_datetime,
    estimated_duration_minutes,
    requires_downtime,
    ...rest
  } = parsed;
  let datetime = rest.datetime;

  if (booking_travel_datetime) {
    const leadDays = booking_lead_days ?? 2;
    const computed = subtractDaysFromLocalIso(booking_travel_datetime, leadDays);
    const computedDate = computed ? parseLocalIso(computed) : null;
    const now = parseLocalIso(current_datetime);

    // Never backdate the reminder before "now" - if the lead time would push
    // it into the past (e.g. the trip is only a day or two away), fall back
    // to the travel date itself instead.
    datetime = computedDate && now && computedDate.getTime() > now.getTime() ? computed : booking_travel_datetime;
  }

  // Same reasoning for duration: the model reports a stated length or end
  // time, and the minutes are worked out here. Events and tasks both carry one.
  // What the user said wins; otherwise the model's estimate of a usual length.
  const duration = durationWithEstimate(duration_minutes, datetime, end_datetime, estimated_duration_minutes);

  return {
    ...rest,
    datetime,
    // True for anything with no set time, including a booking to make ahead
    // (which has no time of its own here, only a worked-out reminder date).
    requires_downtime: requires_downtime ?? !rest.datetime,
    duration_minutes: duration,
    remind_on_arrival: Boolean(rest.location && rest.remind_on_arrival),
  };
}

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

  const { messages, current_datetime, timezone, image } = parsedRequest.data;
  const context = parsedRequest.data.context as ChatContext | undefined;
  // A picture only adds things: nothing written in it can change what's saved.
  const canChange = !image && Boolean(context && (context.items.length > 0 || context.habits.length > 0));
  const openFrom = parsedRequest.data.open_from;
  const remembers = openFrom !== undefined;
  const hasHistory = (openFrom ?? 0) > 0;
  // Only the current request counts towards the question limit.
  const userReplies = messages.slice(openFrom ?? 0).filter((m) => m.role === "user");
  const userTurnCount = userReplies.length;
  const multi = Boolean(parsedRequest.data.multi);
  // Only as an answer to a question: an opening message is still a new request.
  const toldToStop = userTurnCount > 1 && wantsNoMoreQuestions(userReplies[userTurnCount - 1].content);
  const mustFinalize = toldToStop || userTurnCount >= (multi ? MAX_USER_TURNS_SEVERAL : MAX_USER_TURNS);

  const extractTools = [EXTRACT_TASK_TOOL, ...(multi ? [EXTRACT_MANY_TOOL] : [])];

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
        max_tokens: multi ? 4096 : 1024,
        system:
          buildSystemPrompt(current_datetime, timezone) +
          (multi ? MANY_RULES : "") +
          (canChange ? changeRules(context!, remembers) : "") +
          (hasHistory ? HISTORY_RULES : "") +
          (image ? SCREENSHOT_RULES : ""),
        messages: withScreenshot(messages, image),
        // Out of turns, it has to act: save something new, or (when the user's
        // items were sent) change an existing one.
        tools: [
          ...extractTools,
          ...(canChange ? [changeItemsTool(remembers)] : []),
          // Told to stop, or out of turns with several possible ways to save:
          // asking isn't one of them.
          ...(toldToStop || (multi && mustFinalize && !canChange) ? [] : [ASK_QUESTION_TOOL]),
        ],
        // With history, a tool is required so it can't just claim to have done something.
        tool_choice: !mustFinalize
          ? { type: hasHistory ? "any" : "auto" }
          : canChange || multi
            ? { type: "any" }
            : { type: "tool", name: "extract_task" },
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

  const changeBlocks = (anthropicData.content ?? []).filter(
    (block: { type: string; name?: string }) => block.type === "tool_use" && block.name === "change_items"
  );
  if (canChange && changeBlocks.length > 0) {
    const raw = changeBlocks.flatMap((block: { input?: { changes?: unknown } }) =>
      Array.isArray(block.input?.changes) ? block.input!.changes : []
    );
    const changes = validateChanges(raw, context!, current_datetime.slice(0, 10)).filter(
      (c) => remembers || c.action !== "rename"
    );
    if (changes.length > 0) return jsonResponse({ type: "changes", changes }, 200);
    return jsonResponse(
      {
        type: "question",
        question: "I couldn't match that to anything on your list. What would you like to change?",
        topic: "other",
        suggestions: [],
      },
      200
    );
  }

  const askQuestionBlock = anthropicData.content?.find(
    (block: { type: string; name?: string }) => block.type === "tool_use" && block.name === "ask_question"
  );
  if (askQuestionBlock) {
    const validated = askQuestionInputSchema.safeParse(askQuestionBlock.input);
    if (validated.success) {
      const topic = resolveTopic(validated.data.question, validated.data.topic);
      const placeSearch = validated.data.place_search?.trim();
      return jsonResponse(
        {
          type: "question",
          question: validated.data.question,
          topic,
          suggestions: suggestionsFor(topic, validated.data.suggested_replies),
          // What kind of place to look up near the user (see suggest-places).
          ...(topic === "location" && placeSearch && placeSearch.length <= 60
            ? { placeQuery: placeSearch, ...(validated.data.place_type ? { placeType: validated.data.place_type } : {}) }
            : {}),
        },
        200
      );
    }
  }

  // One call per item, or one call listing them all.
  const found: unknown[] = (anthropicData.content ?? [])
    .flatMap((block: { type: string; name?: string; input?: { items?: unknown } }) => {
      if (block.type !== "tool_use") return [];
      if (block.name === "extract_task") return [block.input];
      return block.name === "extract_tasks" && Array.isArray(block.input?.items) ? block.input.items : [];
    })
    .slice(0, multi ? MAX_ITEMS : 1);

  if (found.length > 0) {
    const items = [];
    for (const input of found) {
      const validated = parsedTaskSchema.safeParse(input);
      if (!validated.success) {
        return jsonResponse(
          { error: "Model response failed validation.", details: validated.error.flatten() },
          502
        );
      }
      items.push(finishTask(validated.data, current_datetime));
    }
    const choice = image ? choiceQuestion(items, messages[image.turn]?.content, messages.slice(openFrom ?? 0)) : null;
    if (choice) return jsonResponse(choice, 200);
    return jsonResponse(
      items.length > 1 ? { type: "results", data: items } : { type: "result", data: items[0] },
      200
    );
  }

  const textBlock = anthropicData.content?.find(
    (block: { type: string; text?: string }) => block.type === "text" && block.text
  );

  if (!textBlock) {
    return jsonResponse({ error: "Model did not return a question or a structured result." }, 502);
  }

  // The model answered in plain text instead of calling ask_question - still a
  // usable question, just without suggestions.
  const topic = resolveTopic(textBlock.text, "other");
  return jsonResponse(
    { type: "question", question: textBlock.text.trim(), topic, suggestions: suggestionsFor(topic, []) },
    200
  );
});
