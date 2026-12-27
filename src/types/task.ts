import type { ChatChange } from "../../supabase/functions/_shared/chatChanges";
import type { ExternalEvent } from "../lib/externalEvents";

export type TaskType = "event" | "task";
export type DateCertainty = "exact" | "approximate" | "none";
export type PlaceType = "specific_address" | "known_place" | "category" | "none";
export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";
export type Priority = "high" | "normal" | "low";
export type TravelMode = "transit" | "walking" | "driving";
export type ClarificationField = "priority" | "datetime" | "location" | "recurrence";

// Shape returned by the parse-task Edge Function (mirrors the extract_task tool schema).
export interface ParsedTask {
  type: TaskType;
  title: string;
  datetime: string | null;
  date_certainty: DateCertainty;
  location: {
    raw_text: string;
    place_type: PlaceType;
  } | null;
  recurring: {
    frequency: RecurringFrequency;
    interval_detail: string;
  } | null;
  priority: Priority | null;
  requires_downtime: boolean;
  needs_clarification: ClarificationField[];
  confirmation_note: string | null;
  // How long it lasts, when the user said ("2 hour dinner", "study for 2
  // hours", "5 to 6:30"). Null = unknown; the Day view then draws an event as an
  // hour and a task as half an hour.
  duration_minutes: number | null;
  // Free-form notes the user adds before saving (the AI doesn't fill these in).
  notes?: string | null;
  // Remind them when they get to the location ("when I get to work"). Absent
  // from older deployments of the function.
  remind_on_arrival?: boolean;
}

// One turn in the parse-task conversation, sent to and echoed back by the Edge Function.
export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

// What a follow-up question is asking for. "location" is the one the app acts
// on itself: it offers the user's own previously used places as answers rather
// than anything the model could make up.
export type QuestionTopic = "time" | "location" | "recurrence" | "priority" | "other";

// Shape returned by the parse-task Edge Function: a follow-up question, or the
// final result. A question may carry `suggestions` - short likely answers shown
// as tappable buttons above the text box (the user can still type instead);
// absent or empty when there's nothing worth suggesting. `topic` is absent from
// older deployments of the function.
export type ParseTaskResponse =
  // Several things named in one message.
  | { type: "results"; data: ParsedTask[] }
  | {
      type: "question";
      question: string;
      topic?: QuestionTopic;
      suggestions?: string[];
      // For a location question: the kind of place to look up near the user
      // ("Amtrak station"), so real nearby ones can be offered as answers.
      placeQuery?: string;
      // For a transit place: narrows the lookup to stations/airports.
      placeType?: "train_station" | "bus_station" | "subway_station" | "airport" | "ferry_terminal";
    }
  | { type: "result"; data: ParsedTask }
  // The user asked to act on things they already have ("I cleaned my room").
  | { type: "changes"; changes: ChatChange[] };

// Partial update returned by the edit-task Edge Function (mirrors the update_task tool
// schema). A key is only present when the user's instruction asked to change it; a
// present-but-null value means "clear this field."
export interface TaskPatch {
  type?: TaskType;
  title?: string;
  datetime?: string | null;
  date_certainty?: DateCertainty;
  location?: { raw_text: string; place_type: PlaceType } | null;
  recurring?: { frequency: RecurringFrequency; interval_detail: string } | null;
  priority?: Priority | null;
  requires_downtime?: boolean;
  duration_minutes?: number | null;
  // Only for something that isn't saved yet.
  notes?: string | null;
  remind_on_arrival?: boolean;
}

// Shape returned by the edit-task Edge Function: either a follow-up question or a patch to apply.
export type EditTaskResponse =
  | { type: "question"; question: string }
  | { type: "result"; data: TaskPatch };

// Row shape for the `tasks` table.
export interface TaskRow {
  id: string;
  user_id: string;
  raw_input: string;
  type: TaskType;
  title: string;
  datetime: string | null;
  date_certainty: DateCertainty;
  location_raw_text: string | null;
  location_place_type: PlaceType | null;
  recurring_frequency: RecurringFrequency | null;
  recurring_detail: string | null;
  priority: Priority | null;
  requires_downtime: boolean;
  // Null = no duration set (see ParsedTask.duration_minutes).
  duration_minutes: number | null;
  // Free-form notes - a packing list, a door code, anything. Null when empty.
  notes: string | null;
  is_completed: boolean;
  // When the user ticked it off; null if not completed, completed before this was
  // tracked, or archived automatically (a past event).
  completed_at: string | null;
  latitude: number | null;
  longitude: number | null;
  resolved_address: string | null;
  departure_origin_label: string | null;
  travel_duration_minutes: number | null;
  travel_directions_summary: string | null;
  // How the user chose to get there. Null (or absent, on a database without the
  // column yet) = the app's recommendation.
  travel_mode?: TravelMode | null;
  // Remind them once, on getting to the location (see lib/arrivals.ts), and when
  // that happened. Absent on a database without the columns yet.
  remind_on_arrival?: boolean;
  arrival_reminded_at?: string | null;
  leaving_by: string | null;
  leaving_notification_id: string | null;
  leaving_by_error: boolean;
  // Set by the server once it has started a Live Activity for this task (see
  // liveActivityRestart.ts for when the app clears it again).
  live_activity_started_at: string | null;
  // Separate from leaving_notification_id: fires at the task/event's own
  // datetime (e.g. "pick up dry cleaning" firing at 10am), regardless of
  // whether there's a location to compute a "leaving by" reminder from.
  datetime_notification_id: string | null;
  created_at: string;
  // Set on Aidha's copy of a calendar event (see lib/calendarCopy.ts).
  external_event_id?: string | null;
  // Never stored: the event behind a copy that hasn't been saved yet.
  calendar_draft?: ExternalEvent;
}
