// The lock screen card runs outside the app: the "widget" directive turns it
// into a string, and the widget extension runs that with only Expo's UI names
// around it (see node_modules/expo-widgets/bundle/index.ts). A name it doesn't
// have leaves a black box on the phone, which type checks can't catch. So this
// runs the card the same way.
import type { DepartureActivityProps } from "../liveActivity";

jest.mock("expo-widgets", () => ({
  addPushToStartTokenListener: jest.fn(),
  createLiveActivity: (_name: string, layout: unknown) => ({ layout }),
}));
jest.mock("expo-constants", () => ({}));
jest.mock("../supabase", () => ({ supabase: {} }));

declare const require: (id: string) => any;
declare const __dirname: string;
const { readFileSync, readdirSync, statSync } = require("node:fs");
const { join } = require("node:path");

// Every name the two packages export, read from their type declarations.
function exportedNames(folder: string): string[] {
  return (readdirSync(folder) as string[]).flatMap((entry) => {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) return exportedNames(path);
    if (!entry.endsWith(".d.ts")) return [];
    const source: string = readFileSync(path, "utf8");
    return [...source.matchAll(/export (?:declare )?(?:default )?(?:function|const) (\w+)/g)].map((m) => m[1]);
  });
}
const names = [...new Set(exportedNames(join(__dirname, "../../../node_modules/@expo/ui/build/swift-ui")))];

const { DepartureLiveActivity } = require("../liveActivity");
const layout: string = (DepartureLiveActivity as { layout: string }).layout;

function render(props: DepartureActivityProps, device: { isStale?: boolean } = {}) {
  const node = (type: unknown, p: unknown) => ({ type, props: p });
  const stubs = names.map((name) => (...args: unknown[]) => ({ name, args }));
  // Whatever the card was compiled to call to make its elements.
  const factories = ["_jsx", "_jsxs", "jsx", "jsxs"].filter((n) => !names.includes(n));
  const run = new Function(...names, ...factories, `return (${layout});`)(...stubs, ...factories.map(() => node));
  return run(props, device);
}

const props: DepartureActivityProps = {
  taskTitle: "Lunch with Sam",
  locationLabel: "Umeko",
  eventTimeIso: "2026-12-28T12:30:00",
  leavingByIso: "2026-12-28T12:12:00",
  travelMinutes: 25,
  travelMode: "transit",
};

it("is sent to the widget as a string", () => {
  expect(typeof layout).toBe("string");
});

it.each(["06:00", "12:00", "18:00", "23:00"])("draws every part of the card at %s", (time) => {
  const card = render({ ...props, leavingByIso: `2026-12-28T${time}:00` });
  expect(Object.keys(card).sort()).toEqual(
    ["banner", "bannerSmall", "compactLeading", "compactTrailing", "expandedBottom", "expandedLeading", "expandedTrailing", "minimal"].sort()
  );
  expect(JSON.stringify(card.banner)).toContain("25 min to get there");
});

it("draws without a place or a travel time", () => {
  expect(() => render({ ...props, locationLabel: null, travelMinutes: null, travelMode: null })).not.toThrow();
});

it('turns into "Leave now" once the time to leave has passed', () => {
  const card = JSON.stringify(render(props, { isStale: true }).banner);
  expect(card).toContain("Leave now");
  expect(card).toContain("past leave time");
  expect(JSON.stringify(render(props).banner)).not.toContain("Leave now");
});
