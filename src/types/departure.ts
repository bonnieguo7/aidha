// One tap of "I left!" (a row in `departures`).
export interface DepartureRow {
  id: string;
  user_id: string;
  // Null once the task is deleted; the departure stays.
  task_id: string | null;
  title: string;
  event_at: string;
  // The leave-by time as it stood when the user left.
  leaving_by: string;
  left_at: string;
}
