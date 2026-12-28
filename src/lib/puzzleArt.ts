import type { ImageSourcePropType } from "react-native";
import type { CityId } from "./puzzle";

export const CITY_ART: Record<CityId, ImageSourcePropType> = {
  sydney: require("../../assets/puzzles/sydney.jpg"),
  paris: require("../../assets/puzzles/paris.jpg"),
  amsterdam: require("../../assets/puzzles/amsterdam.jpg"),
  tokyo: require("../../assets/puzzles/tokyo.jpg"),
  london: require("../../assets/puzzles/london.jpg"),
  venice: require("../../assets/puzzles/venice.jpg"),
  sanfrancisco: require("../../assets/puzzles/sanfrancisco.jpg"),
  rio: require("../../assets/puzzles/rio.jpg"),
  rome: require("../../assets/puzzles/rome.jpg"),
  istanbul: require("../../assets/puzzles/istanbul.jpg"),
  cairo: require("../../assets/puzzles/cairo.jpg"),
  newyork: require("../../assets/puzzles/newyork.jpg"),
};

// The jigsaw outlines, by pieces across.
export const SEAM_ART: Record<number, ImageSourcePropType> = {
  5: require("../../assets/puzzles/seams-5.png"),
  7: require("../../assets/puzzles/seams-7.png"),
  10: require("../../assets/puzzles/seams-10.png"),
};
