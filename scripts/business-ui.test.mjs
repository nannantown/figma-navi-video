import test from "node:test";
import assert from "node:assert/strict";
import { businessFrames, businessVideoFrames, businessCaptionPages, businessCaptionAt, businessTextWidth, businessContainment, defaultBusinessProps } from "../src/business-data.ts";
import { BUSINESS_PROGRAM } from "../src/business-program.mjs";

test("reviewed Studio example has a complete bounded timeline without requiring missing narration files", () => {
  assert.equal(businessFrames(defaultBusinessProps.scenes), 1530);
  assert.ok(defaultBusinessProps.scenes.every((scene) => scene.audioPath === null));
  assert.deepEqual(defaultBusinessProps.episode.primaryTermIds, ["bpo"]);
  assert.match(defaultBusinessProps.episode.englishNames[0].text, /Business Process Outsourcing/);
  assert.equal(defaultBusinessProps.episode.editorialReview.status, "reviewed");
  assert.ok(defaultBusinessProps.episode.scenes.flatMap((scene) => scene.onScreen).includes("Business Process Outsourcing"));
  assert.deepEqual(defaultBusinessProps.scenes.map((scene) => scene.id), defaultBusinessProps.episode.scenes.map((scene) => scene.id));
});

test("overlap, missing timing, truncated speech and an overlong encoded-video budget fail", () => {
  const scene = { id: "s", from: 0, frames: 90, durationSeconds: 2.5, audioPath: null, words: [] };
  assert.throws(() => businessFrames([]));
  assert.throws(() => businessFrames([{ ...scene, from: 1 }]));
  assert.throws(() => businessFrames([{ ...scene, durationSeconds: 4 }]));
  assert.throws(() => businessFrames([{ ...scene, frames: NaN }]));
  assert.throws(() => businessFrames([{ ...scene, frames: 1768 }]));
  assert.throws(() => businessFrames([scene, { ...scene, from: 90 }]));
});

test("shared intro and complete measured closing count toward the same encoded budget", () => {
  const program = { ...BUSINESS_PROGRAM, hash: "measured-fixture", outro: { ...BUSINESS_PROGRAM.outro, frames: 197, durationSeconds: 6.0865, audioPath: null, words: [] } };
  const measured = { ...defaultBusinessProps, scenes: [{ ...defaultBusinessProps.scenes[0], frames: 155, durationSeconds: 5.041667 }], program };
  assert.equal(businessVideoFrames(defaultBusinessProps), 1530);
  assert.equal(businessVideoFrames(measured), 412);
  assert.equal(measured.program.intro.frames, 60);
  const invalid = structuredClone(measured);
  invalid.program.outro.frames = 180;
  assert.throws(() => businessVideoFrames(invalid), /timing/);
  const overlong = { ...defaultBusinessProps, program };
  assert.throws(() => businessVideoFrames(overlong), /budget/);
});

test("long narration is paged with every character retained, including a long English formal name", () => {
  const text = "顧客価値は、相手にとっての、うれしさ。画像を短時間で作れて、本業に戻れる。お金や手間に見合うと、感じてもらえるかが大切です。Customer Acquisition Cost は顧客獲得費用です。";
  const pages = businessCaptionPages(text);
  assert.equal(pages.join(""), text);
  assert.ok(pages.length > 1);
  assert.ok(pages.every((page) => businessTextWidth(page) <= 48));
  assert.equal(businessCaptionAt(text, 0, 10), pages[0]);
  assert.equal(businessCaptionAt(text, 11, 10), pages.at(-1));
});

test("all reviewed narration pages fit the readable three-line caption budget", () => {
  for (const scene of defaultBusinessProps.episode.scenes) {
    const pages = businessCaptionPages(scene.narration);
    assert.equal(pages.join(""), scene.narration);
    assert.ok(pages.every((page) => businessTextWidth(page) <= 48));
  }
});

test("map nesting requires an explicit containment relation rather than inferred business prose", () => {
  const scene = { diagram: "D2C is part of B2C", diagramEdges: [{ from: 0, to: 1, label: "届ける" }] };
  assert.equal(businessContainment(scene), undefined);
  const edge = { from: 0, to: 1, label: "含む" };
  assert.deepEqual(businessContainment({ ...scene, diagramEdges: [edge] }), edge);
  assert.equal(businessContainment({ ...scene, diagramEdges: [edge, { from: 0, to: 2, label: "届ける" }] }), undefined);
});
