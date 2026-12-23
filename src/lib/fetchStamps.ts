import { departureStamp, fetchDepartures } from "./departures";
import { fetchCompletedItems } from "./fetchAccomplishments";
import { stampKindFor, type Stamp } from "./stamps";

// Every stamp earned in [start, end), in the order they were earned. Null if the
// completed items can't be read; departures that can't be are just left out.
export async function fetchStamps(start: Date, end: Date): Promise<Stamp[] | null> {
  const [items, departures] = await Promise.all([fetchCompletedItems(start, end), fetchDepartures(start, end)]);
  if (!items) return null;
  const stamps: Stamp[] = [
    ...items.map((item) => ({ id: item.id, kind: stampKindFor(item.title), title: item.title, at: item.completed_at })),
    ...(departures ?? []).map(departureStamp),
  ];
  return stamps.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}
