// The one-tap times offered for a checklist item's reminder.

export interface ReminderChoice {
  label: string;
  at: Date;
}

// Only times still to come, and never the same one twice. `startsAt` is when
// the event the checklist is for begins.
export function reminderChoices(now: Date, startsAt: string | null): ReminderChoice[] {
  const on = (day: Date, offset: number, hour: number) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, hour);
  const choices: ReminderChoice[] = [
    { label: "Tonight", at: on(now, 0, 20) },
    { label: "Tomorrow morning", at: on(now, 1, 9) },
  ];
  if (startsAt) choices.push({ label: "Day before the event", at: on(new Date(startsAt), -1, 9) });
  return choices.filter(
    (choice, i) =>
      choice.at.getTime() > now.getTime() &&
      choices.findIndex((other) => other.at.getTime() === choice.at.getTime()) === i
  );
}
