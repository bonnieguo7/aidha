import { batchIntro, draftFor } from "../draftBatch";

const drafts = [{ title: "Dinner with Sam" }, { title: "Workout class" }];

describe("draftFor", () => {
  it("picks the draft the change names", () => {
    expect(draftFor("move the class to 6", drafts, 0)).toBe(1);
    expect(draftFor("dinner at 8", drafts, 1)).toBe(0);
  });

  it("stays on the selected one when none or both are named", () => {
    expect(draftFor("make it 7pm", drafts, 1)).toBe(1);
    expect(draftFor("class before dinner", drafts, 0)).toBe(0);
    expect(draftFor("go with that", drafts, 1)).toBe(1);
  });

  it("introduces them", () => {
    expect(batchIntro(2)).toBe("Got both. Use the arrows to flip through.");
    expect(batchIntro(3)).toContain("all 3");
  });
});
