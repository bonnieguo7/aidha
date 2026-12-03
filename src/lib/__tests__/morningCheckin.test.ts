import { checkinStatus } from "../morningCheckin";

jest.mock("../supabase", () => ({ supabase: {} }));

const at = (clock: string) => `2026-12-02T${clock}`;

describe("checkinStatus", () => {
  it("says when it's coming, and keeps waiting", () => {
    const status = checkinStatus("22:00", at("21:30"), null);
    expect(status.waiting).toBe(true);
    expect(status.text).toMatch(/^Next: today at 10:00/);
  });

  it("says it's being written just after the time", () => {
    expect(checkinStatus("08:00", at("08:01"), null)).toEqual({ text: "Writing today's summary…", waiting: true });
  });

  it("points to tomorrow when the time passed long ago", () => {
    const status = checkinStatus("08:00", at("22:00"), null);
    expect(status.waiting).toBe(false);
    expect(status.text).toMatch(/^Next: tomorrow at 8:00/);
  });

  it("says there's one a day once it's written, even if the time is changed", () => {
    const status = checkinStatus("23:30", at("23:00"), "10:58 PM");
    expect(status.waiting).toBe(false);
    expect(status.text).toMatch(/^Written at 10:58 PM\. Next: tomorrow at 11:30/);
  });
});
