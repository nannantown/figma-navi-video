import React from "react";
import { BusinessLessonDesign } from "./BusinessLessonDesign";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import {
  BUSINESS_FPS, BUSINESS_SAFE, businessFrames, businessCaptionAt, businessCaptionPages,
  businessContainment, businessTextWidth,
  type BusinessEducationProps, type BusinessScene, type BusinessTimedScene,
} from "../business-data";

const C = { paper: "#F2F6FC", ink: "#15243A", blue: "#2855D9", teal: "#087A78", light: "#DCE8FA", cost: "#B86418", muted: "#5B6C81", line: "#C7D4E7" };
const JP = "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif";
const EN = "'Avenir Next', 'Noto Sans', sans-serif";
const WIDTH = BUSINESS_SAFE.right - BUSINESS_SAFE.left;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const MODEL_LABELS = ["誰に", "何を", "どう届ける", "対価・費用"];
const PALETTE = [C.teal, C.teal, C.blue, C.cost];
const textStyle: React.CSSProperties = { whiteSpace: "pre-line", overflowWrap: "anywhere", lineBreak: "strict" };

const Bookmark = () => <svg width="35" height="44" viewBox="0 0 36 46"><path d="M4 3H32V42L18 31L4 42Z" fill="none" stroke={C.blue} strokeWidth="4" /></svg>;
const labelColor = (i: number) => PALETTE[i % PALETTE.length];
const nodeList = (scene: BusinessScene) => scene.diagramNodes?.length ? scene.diagramNodes : scene.onScreen;

/** Long explanations use a fixed reading panel, rather than shrinking or clipping text. */
const ReadingPanel: React.FC<{ nodes: string[]; height: number; frames: number }> = ({ nodes, height, frames }) => {
  const frame = useCurrentFrame();
  const pages = nodes.flatMap((text, node) => businessCaptionPages(text, 70).map((text) => ({ text, node })));
  const page = pages[Math.min(pages.length - 1, Math.floor(frame / Math.max(1, frames) * pages.length))];
  return <div style={{ height, display: "flex", flexDirection: "column", justifyContent: "center" }}>
    <div style={{ display: "flex", gap: 18, marginBottom: 34 }}>{nodes.map((_, i) => <div key={i} style={{ width: 70, height: 70, borderRadius: 35, border: `3px solid ${labelColor(i)}`, background: page.node === i ? labelColor(i) : "transparent", color: page.node === i ? "white" : labelColor(i), display: "grid", placeItems: "center", fontSize: 34, fontWeight: 700 }}>{i + 1}</div>)}</div>
    <div style={{ minHeight: 280, padding: 34, borderLeft: `7px solid ${labelColor(page.node)}`, background: "white", fontSize: 43, lineHeight: 1.5, fontWeight: 650, ...textStyle }}>{page.text}</div>
  </div>;
};

const ModelDiagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = ({ scene, height, frames }) => {
  const frame = useCurrentFrame();
  const nodes = nodeList(scene);
  if (nodes.length !== 4 || nodes.some((n) => businessTextWidth(n) > 30)) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  const gap = 22;
  const rowHeight = (height - gap * 3) / 4;
  const focus = ({ customer: 0, value: 1, delivery: 2, money: 3 } as Record<string, number>)[scene.id] ?? -1;
  return <div style={{ position: "relative", height }}>
    {nodes.map((node, i) => <React.Fragment key={i}>
      <div style={{ position: "absolute", left: 0, top: i * (rowHeight + gap), width: WIDTH, height: rowHeight, border: `${focus < 0 || focus === i ? 4 : 2}px solid ${focus < 0 || focus === i ? labelColor(i) : C.line}`, borderRadius: 18, boxSizing: "border-box", display: "flex", alignItems: "center", background: focus < 0 || focus === i ? "white" : "#E8EEF7" }}>
        <div style={{ width: 210, boxSizing: "border-box", flexShrink: 0, paddingLeft: 27, fontSize: 34, fontWeight: 700, color: labelColor(i) }}>{MODEL_LABELS[i]}</div>
        <div style={{ flex: 1, minWidth: 0, padding: "0 24px", borderLeft: `2px solid ${C.light}`, fontSize: 36, lineHeight: 1.35, fontWeight: 650, ...textStyle }}>{node}</div>
      </div>
      {i < 3 && <svg style={{ position: "absolute", left: WIDTH / 2 - 16, top: i * (rowHeight + gap) + rowHeight }} width="32" height={gap} viewBox="0 0 32 30"><path d="M16 0V23M8 16L16 24L24 16" fill="none" stroke={C.blue} strokeWidth="4" strokeLinecap="round" strokeDasharray="50" strokeDashoffset={interpolate(frame, [i * 6, i * 6 + 15], [50, 0], clamp)} /></svg>}
    </React.Fragment>)}
  </div>;
};

const FlowDiagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = ({ scene, height, frames }) => {
  const frame = useCurrentFrame();
  const nodes = nodeList(scene);
  const gap = 54;
  const rowHeight = (height - gap * Math.max(0, nodes.length - 1)) / nodes.length;
  if (nodes.some((n) => Math.ceil(businessTextWidth(n) / 18) * 53 + 32 > rowHeight)) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  return <div style={{ position: "relative", height }}>
    {scene.diagramEdges?.map((edge, i) => {
      const y1 = edge.from * (rowHeight + gap) + rowHeight;
      const y2 = edge.to * (rowHeight + gap);
      return <svg key={i} width={WIDTH} height={height} style={{ position: "absolute", inset: 0 }}>
        <path d={`M${WIDTH / 2} ${y1 + 4}V${y2 - 9}m-8 -9l8 9 8 -9`} fill="none" stroke={C.blue} strokeWidth="4" opacity={interpolate(frame, [i * 5, i * 5 + 12], [0, 1], clamp)} />
        {edge.label && <text x={WIDTH / 2 + 22} y={(y1 + y2) / 2 + 9} fontSize="29" fontFamily={JP} fill={C.blue}>{edge.label}</text>}
      </svg>;
    })}
    {nodes.map((node, i) => <div key={i} style={{ position: "absolute", top: i * (rowHeight + gap), width: WIDTH, height: rowHeight, border: `3px solid ${labelColor(i)}`, borderRadius: 18, background: "white", padding: "14px 34px", boxSizing: "border-box", display: "flex", alignItems: "center", fontSize: 41, lineHeight: 1.3, fontWeight: 650, ...textStyle }}>{node}</div>)}
  </div>;
};

const ComparisonDiagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = ({ scene, height, frames }) => {
  const nodes = nodeList(scene);
  const pairs = nodes.map((node) => {
    const at = node.search(/[：:]/u);
    return at > 0 ? [node.slice(0, at), node.slice(at + 1)] : null;
  });
  const pairRowHeight = (height - 22 * (nodes.length - 1)) / nodes.length;
  if (pairs.every(Boolean) && pairs.some((pair) => Math.max(
    Math.ceil(businessTextWidth(pair![0]) / (310 / 40)) * 54,
    Math.ceil(businessTextWidth(pair![1]) / ((WIDTH - 384) / 40)) * 56,
  ) + 40 > pairRowHeight)) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  // Explicit term:meaning pairs are a reading table, so each English word stays
  // on the same row as its Japanese meaning rather than breaking across narrow columns.
  if (pairs.every(Boolean)) return <div style={{ height, display: "grid", gridTemplateRows: `repeat(${nodes.length}, 1fr)`, gap: 22 }}>
    {pairs.map((pair, i) => <div key={i} style={{ display: "grid", gridTemplateColumns: "330px 1fr", alignItems: "center", background: "white", borderLeft: `6px solid ${labelColor(i)}`, padding: "20px 24px", boxSizing: "border-box" }}>
      <div style={{ fontFamily: EN, fontSize: 40, fontWeight: 700, lineHeight: 1.35, color: labelColor(i), paddingRight: 20, overflowWrap: "anywhere" }}>{pair![0]}</div>
      <div style={{ fontSize: 40, fontWeight: 650, lineHeight: 1.4, ...textStyle }}>{pair![1]}</div>
    </div>)}
  </div>;
  const columns = nodes.length === 3 ? 3 : 2;
  const rows = nodes.length === 4 ? 2 : 1;
  const fontSize = columns === 3 ? 35 : 40;
  const cellWidth = (WIDTH - 24 * (columns - 1)) / columns;
  const cellHeight = (height - 24 * (rows - 1)) / rows;
  if (nodes.some((n) => Math.ceil(businessTextWidth(n) / ((cellWidth - 48) / fontSize)) * fontSize * 1.45 + 60 > cellHeight)) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns},1fr)`, gridTemplateRows: nodes.length === 4 ? "1fr 1fr" : "1fr", gap: 24, height }}>
    {nodes.map((node, i) => <div key={i} style={{ borderTop: `8px solid ${labelColor(i)}`, background: "white", padding: "30px 24px", boxSizing: "border-box", fontSize: columns === 3 ? 35 : 40, lineHeight: 1.45, fontWeight: 650, ...textStyle }}>{node}</div>)}
  </div>;
};

const EquationDiagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = ({ scene, height, frames }) => {
  const nodes = nodeList(scene);
  const needed = nodes.reduce((sum, node, i) => {
    const size = i === nodes.length - 1 ? 62 : 51;
    return sum + Math.ceil(businessTextWidth(node) / (WIDTH / size)) * size * 1.35;
  }, 30 * (nodes.length - 1) + 28);
  if (needed > height) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  return <div style={{ height, display: "flex", flexDirection: "column", justifyContent: "center", gap: 30 }}>
    {nodes.map((node, i) => <div key={i} style={{ fontSize: i === nodes.length - 1 ? 62 : 51, lineHeight: 1.35, fontWeight: 750, color: i === nodes.length - 1 ? C.blue : i === 1 ? C.cost : C.ink, borderTop: i === nodes.length - 1 ? `4px solid ${C.line}` : undefined, paddingTop: i === nodes.length - 1 ? 24 : 0, ...textStyle }}>{node}</div>)}
  </div>;
};

type Box = { x: number; y: number; w: number; h: number };
const boundary = (a: Box, b: Box, inset: number) => {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
  const distance = Math.min(Math.abs(ux) > 0 ? a.w / 2 / Math.abs(ux) : Infinity, Math.abs(uy) > 0 ? a.h / 2 / Math.abs(uy) : Infinity);
  return { x: a.x + a.w / 2 + ux * (distance + inset), y: a.y + a.h / 2 + uy * (distance + inset) };
};

const MapDiagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = ({ scene, height, frames }) => {
  const nodes = nodeList(scene);
  const relation = businessContainment(scene);
  // A group without explicit relations is read top-to-bottom, with no implied arrows.
  if (!scene.diagramEdges?.length) return <FlowDiagram scene={scene} height={height} frames={frames} />;
  if (nodes.some((n) => businessTextWidth(n) > 24)) return <ReadingPanel nodes={nodes} height={height} frames={frames} />;
  if (relation) {
    const other = nodes.map((text, i) => ({ text, i })).filter(({ i }) => i !== relation.from && i !== relation.to);
    return <div style={{ height, display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ border: `4px solid ${C.blue}`, background: "white", borderRadius: 24, padding: 30, flex: 1, fontSize: 40, fontWeight: 700, ...textStyle }}>
        {nodes[relation.from]}
        <div style={{ marginTop: 28, padding: 30, border: `4px solid ${C.teal}`, borderRadius: 20, color: C.teal, fontSize: 39, lineHeight: 1.4, ...textStyle }}>{nodes[relation.to]}</div>
      </div>
      {other.map(({ text, i }) => <div key={i} style={{ padding: 24, border: `3px solid ${C.line}`, borderRadius: 18, fontSize: 37, lineHeight: 1.4, ...textStyle }}>{text}</div>)}
    </div>;
  }
  const w = nodes.length === 1 ? WIDTH : 350, h = Math.min(215, height / 2 - 35);
  const boxes: Box[] = nodes.length === 1 ? [{ x: 0, y: height / 2 - h / 2, w, h }] : nodes.length === 2 ?
    [{ x: 0, y: height / 2 - h / 2, w, h }, { x: WIDTH - w, y: height / 2 - h / 2, w, h }] :
    nodes.length === 3 ? [{ x: (WIDTH - w) / 2, y: 0, w, h }, { x: 0, y: height - h, w, h }, { x: WIDTH - w, y: height - h, w, h }] :
      [{ x: 0, y: 0, w, h }, { x: WIDTH - w, y: 0, w, h }, { x: 0, y: height - h, w, h }, { x: WIDTH - w, y: height - h, w, h }];
  return <div style={{ position: "relative", height }}>
    <svg width={WIDTH} height={height} style={{ position: "absolute", inset: 0 }}><defs><marker id="business-map-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0L10 5L0 10" fill="none" stroke={C.blue} strokeWidth="2" /></marker></defs>
      {scene.diagramEdges?.map((edge, i) => {
        const a = boundary(boxes[edge.from], boxes[edge.to], 8), b = boundary(boxes[edge.to], boxes[edge.from], 15);
        return <g key={i}><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke={C.blue} strokeWidth="4" fill="none" markerEnd="url(#business-map-arrow)" />{edge.label && <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 14} textAnchor="middle" fontSize="29" fontFamily={JP} fill={C.blue} stroke={C.paper} strokeWidth="9" paintOrder="stroke">{edge.label}</text>}</g>;
      })}
    </svg>
    {nodes.map((node, i) => <div key={i} style={{ position: "absolute", left: boxes[i].x, top: boxes[i].y, width: boxes[i].w, height: boxes[i].h, boxSizing: "border-box", padding: 26, display: "flex", alignItems: "center", border: `3px solid ${labelColor(i)}`, borderRadius: 24, background: "white", fontSize: 36, lineHeight: 1.35, fontWeight: 650, ...textStyle }}>{node}</div>)}
  </div>;
};

const Diagram: React.FC<{ scene: BusinessScene; height: number; frames: number }> = (props) => {
  const nodes = nodeList(props.scene);
  if (!nodes.length || nodes.length > 4) throw new Error("Business diagram needs one to four explicit nodes");
  for (const edge of props.scene.diagramEdges || []) if (!Number.isInteger(edge.from) || !Number.isInteger(edge.to) || edge.from < 0 || edge.to < 0 || edge.from >= nodes.length || edge.to >= nodes.length || edge.from === edge.to) throw new Error("Invalid business diagram relation");
  if ((props.scene.diagramKind || "flow") === "flow" && props.scene.diagramEdges?.some((edge) => edge.to !== edge.from + 1)) throw new Error("Nonlinear business relations must use the map diagram");
  const Component = ({ flow: FlowDiagram, comparison: ComparisonDiagram, equation: EquationDiagram, map: MapDiagram, model: ModelDiagram })[props.scene.diagramKind || "flow"];
  return <div data-business-diagram-kind={props.scene.diagramKind || "flow"}><Component {...props} /></div>;
};

const BusinessFrame: React.FC<{ episode: BusinessEducationProps["episode"]; scene: BusinessScene; timed: BusinessTimedScene; index: number; total: number }> = ({ episode, scene, timed, index, total }) => {
  const frame = useCurrentFrame();
  const english = index === Math.min(1, total - 1) ? episode.englishNames : [];
  const diagramTop = Math.max(510, 440 + english.length * 50 + 24);
  const titlePages = businessCaptionPages(scene.title || episode.title, index === 0 ? 20 : 22);
  const title = titlePages[Math.min(titlePages.length - 1, Math.floor(frame / timed.frames * titlePages.length))];
  const comma = title.indexOf("、");
  const displayTitle = !title.includes("\n") && businessTextWidth(title) > 12 && comma >= 0 &&
    businessTextWidth(title.slice(0, comma + 1)) <= 12 && businessTextWidth(title.slice(comma + 1)) <= 12 ?
    `${title.slice(0, comma + 1)}\n${title.slice(comma + 1)}` : title;
  const callouts = [...scene.onScreen, ...(episode.fictionalExample && episode.fictionalNote ? [episode.fictionalNote] : [])].flatMap((text) => businessCaptionPages(text, 48));
  const callout = callouts[Math.min(callouts.length - 1, Math.floor(frame / timed.frames * callouts.length))];
  return <AbsoluteFill lang="ja" style={{ background: C.paper, color: C.ink, fontFamily: JP }}>
    <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 125, width: WIDTH, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 29, color: C.muted, fontWeight: 650 }}><span>ビジネスの基礎</span>{episode.fictionalExample && <span style={{ fontSize: 27 }}>例は架空</span>}<span>{index + 1} / {total}</span></div>
    <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 195, width: WIDTH, height: 4, background: C.line }}><div style={{ width: `${(index + 1) / total * 100}%`, height: 4, background: C.blue }} /></div>
    <div data-business-safe="title" style={{ position: "absolute", top: 245, left: BUSINESS_SAFE.left, width: WIDTH, fontSize: index === 0 ? 76 : 68, lineHeight: 1.3, fontWeight: 800, ...textStyle }}>{displayTitle}</div>
    {!!english.length && <div data-business-safe="english" style={{ position: "absolute", top: 440, left: BUSINESS_SAFE.left, width: WIDTH, fontFamily: EN, fontSize: 36, lineHeight: "50px", color: C.teal, fontWeight: 700 }}>{english.map((name) => <div key={name.text} style={{ overflowWrap: "anywhere" }}>{name.text}</div>)}</div>}
    <div data-business-safe="diagram" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: diagramTop, width: WIDTH, height: 1165 - diagramTop }}><Diagram scene={scene} height={1165 - diagramTop} frames={timed.frames} /></div>
    <div data-business-safe="callout" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 1190, width: WIDTH, height: 76, fontSize: 29, lineHeight: 1.3, color: C.muted, ...textStyle }}>{scene.id === "save" && <span style={{ display: "inline-block", verticalAlign: "middle", marginRight: 16 }}><Bookmark /></span>}{callout}</div>
    <div data-business-safe="caption" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: BUSINESS_SAFE.captionTop, width: WIDTH, bottom: 300, boxSizing: "border-box", borderTop: `2px solid ${C.line}`, paddingTop: 18, display: "flex", alignItems: "center", fontSize: 41, lineHeight: 1.55, fontWeight: 650, ...textStyle }}>{businessCaptionAt(scene.narration, frame / BUSINESS_FPS, timed.durationSeconds)}</div>
    <div style={{ position: "absolute", left: BUSINESS_SAFE.left, width: WIDTH, bottom: 105, fontSize: 24, color: C.muted }}>ビジネスの基礎 / {episode.id}</div>
  </AbsoluteFill>;
};

const LegacyBusinessEducation: React.FC<BusinessEducationProps> = ({ episode, scenes }) => {
  businessFrames(scenes);
  if (episode.scenes.length !== scenes.length || new Set(episode.scenes.map((s) => s.id)).size !== scenes.length) throw new Error("Business script and measured scene IDs do not match");
  return <AbsoluteFill>{scenes.map((timed, index) => {
    const scene = episode.scenes.find((item) => item.id === timed.id);
    if (!scene) throw new Error(`Missing measured business scene: ${timed.id}`);
    if (timed.audioPath && (/^(?:https?:|\/)/i.test(timed.audioPath) || timed.audioPath.split("/").includes(".."))) throw new Error("Business narration must use a local public audio file");
    return <Sequence key={timed.id} from={timed.from} durationInFrames={timed.frames}>
      <BusinessFrame episode={episode} scene={scene} timed={timed} index={index} total={scenes.length} />
      {timed.audioPath && <Audio src={staticFile(timed.audioPath)} />}
    </Sequence>;
  })}</AbsoluteFill>;
};

// Old archived props retain their original presentation; new shared program copy
// belongs to the saved render, not to a retry that only fills a missing platform.
export const BusinessEducation: React.FC<BusinessEducationProps> = (props) =>
  props.program ? <BusinessLessonDesign {...props} /> : <LegacyBusinessEducation {...props} />;
