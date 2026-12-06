import { BUSINESS_PROGRAM } from "./business-program.mjs";
import { defaultBusinessEpisode, type BusinessEducationProps } from "./business-data";

// Silent Studio default, measured locally with morioki. Production always replaces
// these timings and audio paths with its own complete measured voice output.
export const defaultBusinessProgramProps: BusinessEducationProps = {
  episode: defaultBusinessEpisode,
  scenes: [
    { id: "hook", from: 0, frames: 155, durationSeconds: 5.041667, audioPath: null, words: [] },
    { id: "english", from: 155, frames: 210, durationSeconds: 2.8995, audioPath: null, words: [] },
    { id: "words", from: 365, frames: 180, durationSeconds: 5.851333, audioPath: null, words: [] },
    { id: "example", from: 545, frames: 257, durationSeconds: 8.4375, audioPath: null, words: [] },
    { id: "scope", from: 802, frames: 155, durationSeconds: 5.0155, audioPath: null, words: [] },
    { id: "why", from: 957, frames: 252, durationSeconds: 8.254667, audioPath: null, words: [] },
    { id: "recap", from: 1209, frames: 235, durationSeconds: 7.706, audioPath: null, words: [] },
  ],
  program: {
    version: BUSINESS_PROGRAM.version,
    hash: "94d5ec3c6c75e9bb9258a5ce25cb1227d36a90014618a4a2c433395ffc0deccd",
    intro: BUSINESS_PROGRAM.intro,
    outro: { ...BUSINESS_PROGRAM.outro, frames: 197, durationSeconds: 6.0865, audioPath: null, words: [] },
  },
};
