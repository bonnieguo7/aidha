// Picking a screenshot of an event or email to send to the chat.
import { requireOptionalNativeModule } from "expo";

export interface Screenshot {
  uri: string;
  // JPEG, without a data: prefix.
  base64: string;
}

// The longest side that's sent. Bigger costs more without reading any better.
export const MAX_SIDE = 1568;

// What to resize a picture to, or null if it's small enough already. Only one
// side is given, so the shape is kept.
export function resizeFor(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= MAX_SIDE) return null;
  return width > height ? { width: MAX_SIDE } : { height: MAX_SIDE };
}

// False on a build made before the picker was added.
export function canPickScreenshot(): boolean {
  return Boolean(
    requireOptionalNativeModule("ExponentImagePicker") && requireOptionalNativeModule("ExpoImageManipulator")
  );
}

// Resolves to null if the user closes the picker. The system picker only hands
// over the chosen picture, so no photo access is asked for.
export async function pickScreenshot(): Promise<Screenshot | null> {
  // Loaded here, once canPickScreenshot has passed: importing them on a build
  // without them would take the whole app down.
  const ImagePicker = require("expo-image-picker") as typeof import("expo-image-picker");
  const { ImageManipulator, SaveFormat } = require("expo-image-manipulator") as typeof import("expo-image-manipulator");

  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;

  const context = ImageManipulator.manipulate(asset.uri);
  const size = resizeFor(asset.width, asset.height);
  if (size) context.resize(size);
  // Saved as JPEG whatever it was (a photo may be HEIC).
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!saved.base64) throw new Error("The picture couldn't be read.");
  return { uri: saved.uri, base64: saved.base64 };
}
