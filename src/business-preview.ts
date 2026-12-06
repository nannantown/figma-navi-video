import { BUSINESS_PROGRAM } from "./business-program.mjs";
import { defaultBusinessEpisode, type BusinessEducationProps } from "./business-data";

// Silent Studio default from measured morioki audio. Production measures every run.
export const defaultBusinessProgramProps: BusinessEducationProps = {
  episode: defaultBusinessEpisode,
  scenes: [
    {"id":"hook","from":0,"frames":164,"durationSeconds":5.329,"audioPath":null,"words":[]},
    {"id":"english","from":164,"frames":96,"durationSeconds":3.056333,"audioPath":null,"words":[]},
    {"id":"words","from":260,"frames":192,"durationSeconds":6.269333,"audioPath":null,"words":[]},
    {"id":"example","from":452,"frames":278,"durationSeconds":9.116667,"audioPath":null,"words":[]},
    {"id":"scope","from":730,"frames":163,"durationSeconds":5.302833,"audioPath":null,"words":[]},
    {"id":"why","from":893,"frames":270,"durationSeconds":8.8555,"audioPath":null,"words":[]},
    {"id":"recap","from":1163,"frames":247,"durationSeconds":8.098,"audioPath":null,"words":[]}
  ],
  program: {
    version: BUSINESS_PROGRAM.version,
    hash: "36e1d09aced84b9faee9b0879d6fed530cf7231b504eb884700b74c77cd3e0af",
    intro: BUSINESS_PROGRAM.intro,
    outro: { ...BUSINESS_PROGRAM.outro, frames: 199, durationSeconds: 6.164833, audioPath: null, words: [] },
  },
};
