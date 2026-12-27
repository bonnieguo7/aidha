import { freshChecklist, notesPreview, parseNotes, serializeNotes, tidyNotes } from "../notes";

describe("notesPreview", () => {
  it("joins a one-item-per-line list into one line", () => {
    expect(notesPreview("Bathing suit\nSunscreen\nCharger")).toBe("Bathing suit, Sunscreen, Charger");
  });

  it("drops list markers and blank lines", () => {
    expect(notesPreview("- Bathing suit\n\n* Sunscreen\n• Hat\n1. Passport\n2) Charger\n   ")).toBe(
      "Bathing suit, Sunscreen, Hat, Passport, Charger"
    );
  });

  it("handles Windows line endings and stray spaces", () => {
    expect(notesPreview("  Bathing suit  \r\n  Sunscreen ")).toBe("Bathing suit, Sunscreen");
  });

  it("keeps free-form text as it is", () => {
    expect(notesPreview("Door code is 4321")).toBe("Door code is 4321");
  });

  it("cuts long notes off with an ellipsis at 100 characters", () => {
    const preview = notesPreview("x".repeat(300))!;
    expect(preview).toHaveLength(100);
    expect(preview.endsWith("…")).toBe(true);
  });

  it("is null when there's nothing to show", () => {
    expect(notesPreview(null)).toBeNull();
    expect(notesPreview(undefined)).toBeNull();
    expect(notesPreview("")).toBeNull();
    expect(notesPreview(" \n - \n")).toBeNull();
  });
});

describe("checklists", () => {
  const items = [
    { text: "Passport", done: false },
    { text: "Charger", done: true },
  ];

  it("splits free text from the list and puts them back", () => {
    const notes = "Door code is 4321\n[ ] Passport\n[x] Charger";
    expect(parseNotes(notes)).toEqual({ text: "Door code is 4321", items });
    expect(serializeNotes("Door code is 4321", items)).toBe(notes);
  });

  it("keeps free text exactly as typed, blank lines and all", () => {
    for (const text of ["", "a", "a\n", "\n", "a\n\nb ", "[not a box]"]) {
      expect(parseNotes(serializeNotes(text, items)).text).toBe(text);
      expect(serializeNotes(text, [])).toBe(text);
    }
  });

  it("keeps an item that hasn't been typed in yet, until saving", () => {
    const notes = serializeNotes("", [{ text: "", done: false }]);
    expect(parseNotes(notes).items).toEqual([{ text: "", done: false }]);
    expect(tidyNotes(notes)).toBe("");
    expect(tidyNotes("  Hi \n[ ] \n[ ] Hat")).toBe("Hi\n[ ] Hat");
  });

  it("previews only what's left to tick, without the boxes", () => {
    expect(notesPreview("[ ] Passport\n[x] Charger\n[ ] Hat")).toBe("Passport, Hat");
    expect(notesPreview("[x] Charger")).toBeNull();
  });
});

describe("checklist reminders", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const notes = `[ ] Book hotel ^${id}\n[ ] Socks`;

  it("reads which task an item belongs to, and writes it back", () => {
    const { text, items } = parseNotes(notes);
    expect(items).toEqual([
      { text: "Book hotel", done: false, taskId: id },
      { text: "Socks", done: false },
    ]);
    expect(serializeNotes(text, items)).toBe(notes);
  });

  it("keeps the link while the item's text is being edited", () => {
    for (const text of ["", "Book ", "2^10"]) {
      expect(parseNotes(serializeNotes("", [{ text, done: false, taskId: id }])).items[0]).toEqual({
        text,
        done: false,
        taskId: id,
      });
    }
  });

  it("never shows the id in a preview", () => {
    expect(notesPreview(notes)).toBe("Book hotel, Socks");
  });

  it("starts the next repeat with nothing ticked and no reminders", () => {
    expect(freshChecklist(`Hi\n[x] Book hotel ^${id}\n[x] Socks`)).toBe("Hi\n[ ] Book hotel\n[ ] Socks");
    expect(freshChecklist(null)).toBeNull();
  });
});
