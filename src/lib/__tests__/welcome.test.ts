jest.mock("../supabase", () => ({ supabase: { auth: {} } }));

import { needsWelcome, WELCOME_SINCE } from "../welcome";

describe("needsWelcome", () => {
  const later = "2027-01-01T00:00:00Z";

  it("is for new accounts that haven't been through it", () => {
    expect(needsWelcome({ created_at: later, user_metadata: {} })).toBe(true);
    expect(needsWelcome({ created_at: WELCOME_SINCE, user_metadata: { full_name: "Sam" } })).toBe(true);
    expect(needsWelcome({ created_at: later, user_metadata: { welcomed: true } })).toBe(false);
    expect(needsWelcome({ created_at: "2026-09-01T00:00:00Z", user_metadata: {} })).toBe(false);
  });
});
