// Something held for a birthday, or a chore about one, rather than the birthday.
const ABOUT_ONE =
  /\b(?:birthday|b-?day)['’]?s?\s+(?:party|dinner|lunch|brunch|breakfast|drinks|celebration|bash|gift|present|card|cake|shopping|trip|weekend|planning|call|reservations?)/i;

// Whether an event is someone's birthday: it comes from a birthdays calendar, or
// its title says so.
export function isBirthday(title: string, calendarTitle?: string | null): boolean {
  if (calendarTitle && /^birthdays$/i.test(calendarTitle.trim())) return true;
  return /\b(?:birthday|b-?day)\b/i.test(title) && !ABOUT_ONE.test(title);
}
