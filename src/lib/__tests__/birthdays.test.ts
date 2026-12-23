import { isBirthday } from "../birthdays";

it("knows a birthday by its title or its calendar", () => {
  for (const title of ["Sam's birthday", "Happy birthday!", "Mom’s Birthday 🎂", "Alex 30th bday", "Birthday: Kim", "Lee's b-day"]) {
    expect([title, isBirthday(title)]).toEqual([title, true]);
  }
  expect(isBirthday("Sam Lee", "Birthdays")).toBe(true);
});

it("leaves out plans around a birthday, and everything else", () => {
  for (const title of ["Birthday dinner with Sam", "Sam's birthday party", "Order birthday cake", "Dentist", "Anniversary"]) {
    expect([title, isBirthday(title)]).toEqual([title, false]);
  }
  expect(isBirthday("Standup", "Work")).toBe(false);
});
