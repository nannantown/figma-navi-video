import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import {
  BUSINESS_FPS, BUSINESS_SAFE, businessVideoFrames, businessCaptionAt,
  businessCaptionPages, businessTextWidth, businessContainment,
  type BusinessEducationProps, type BusinessProgram, type BusinessScene, type BusinessTimedScene,
} from "../business-data";

const C = { paper: "#FFFFFF", ink: "#17343B", teal: "#116466", blue: "#375EDD", coral: "#F28C70", light: "#EAF4F1", muted: "#50686D", line: "#CEDDD9" };
const JP = "'Noto Sans JP', 'Noto Sans CJK JP', 'Hiragino Sans', sans-serif";
const EN = "'Noto Sans', 'Noto Sans CJK JP', sans-serif";
const W = BUSINESS_SAFE.right - BUSINESS_SAFE.left;
const text: React.CSSProperties = { whiteSpace: "pre-line", overflowWrap: "anywhere", lineBreak: "strict" };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
type IconName = "office" | "person" | "document" | "calculator" | "clock" | "lock" | "chat";

/** Original vectors: objects have different shapes because they have different roles. */
const Icon: React.FC<{ name: IconName; color?: string; size?: number }> = ({ name, color = C.teal, size = 140 }) => {
  const paths: Record<IconName, React.ReactNode> = {
    office: <><path d="M22 113V24L65 8L108 24V113" fill={C.light}/><path d="M14 113H116M52 113V85H78V113M38 34H48M79 34H89M38 53H48M79 53H89M38 72H48M79 72H89"/></>,
    person: <><circle cx="65" cy="34" r="22" fill={C.light}/><path d="M24 112V96C24 73 43 65 65 65S106 73 106 96V112" fill={C.light}/><path d="M65 69V95M51 87L65 97L79 87M17 113H113"/><path d="M48 17Q66 3 82 18" strokeWidth="9"/></>,
    document: <><path d="M29 8H82L105 31V117H29Z" fill="white"/><path d="M82 8V31H105M45 53H88M45 70H88M45 87H73"/><path d="M45 104H62" stroke={C.coral} strokeWidth="7"/></>,
    calculator: <><rect x="28" y="8" width="76" height="109" rx="11" fill={C.light}/><path d="M42 24H90V48H42Z" fill="white"/><path d="M44 65H50M64 65H70M84 65H90M44 83H50M64 83H70M84 83H90M44 102H50M64 102H70M84 102H90" strokeWidth="7"/></>,
    clock: <><circle cx="65" cy="64" r="48" fill={C.light}/><path d="M65 31V64L88 79"/><path d="M65 9V17M112 64H104M65 111V103M18 64H26"/></>,
    lock: <><path d="M41 53V34A24 24 0 0189 34V53"/><rect x="29" y="53" width="72" height="62" rx="9" fill={C.light}/><circle cx="65" cy="80" r="5" fill={color}/><path d="M65 85V96"/></>,
    chat: <><path d="M15 22H115V90H65L38 113V90H15Z" fill={C.light}/><path d="M35 43H95M35 62H80"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 130 130" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
};

const Brand: React.FC = () => <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 130, display: "flex", gap: 17, alignItems: "center", color: C.teal, fontSize: 28, fontWeight: 650 }}>
  <svg width="36" height="36" viewBox="0 0 36 36"><path d="M3 3H16V16H3ZM21 3H34V16H21ZM3 21H16V34H3Z" fill={C.teal}/><path d="M21 21H34V34H21Z" fill={C.coral}/></svg>
  英語と図で学ぶ ビジネスの基礎
</div>;

const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill lang="ja" style={{ background: C.paper, color: C.ink, fontFamily: JP }}><Brand />{children}</AbsoluteFill>;

const Caption: React.FC<{ scene: BusinessScene; timed: BusinessTimedScene }> = ({ scene, timed }) => {
  const frame = useCurrentFrame();
  return <div data-business-safe="caption" style={{ position: "absolute", left: BUSINESS_SAFE.left, width: W, top: 1310, height: 300, borderTop: `3px solid ${C.line}`, paddingTop: 22, boxSizing: "border-box", display: "flex", alignItems: "center", fontSize: 41, lineHeight: 1.55, fontWeight: 550, ...text }}>{businessCaptionAt(scene.narration, frame / BUSINESS_FPS, timed.durationSeconds)}</div>;
};

const Arrow: React.FC<{ width?: number; label?: string; vertical?: boolean }> = ({ width = 180, label, vertical }) => vertical ?
  <svg width="90" height="78" viewBox="0 0 90 78"><path d="M45 4V65M33 52L45 66L57 52" stroke={C.teal} strokeWidth="4" fill="none"/></svg> :
  <div style={{ width, flexShrink: 0, textAlign: "center", color: C.teal, fontSize: 27, lineHeight: 1.4 }}>
    {label && <div style={{ marginBottom: 12 }}>{label}</div>}<svg width={width} height="35" viewBox={`0 0 ${width} 35`}><path d={`M4 17H${width - 10}M${width - 25} 5L${width - 9} 17L${width - 25} 29`} stroke={C.teal} strokeWidth="4" fill="none"/></svg>
  </div>;

const CompanyFlow: React.FC<{ scene: BusinessScene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const example = scene.id === "example";
  const transfer = interpolate(frame, [25, 60], [0, 1], clamp);
  return <div style={{ height: 690, position: "relative" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: example ? 25 : 90 }}>
      <div style={{ width: 255, textAlign: "center" }}><Icon name="office" color={C.blue} size={185}/><div style={{ fontSize: 37, fontWeight: 700, marginTop: 22 }}>自社</div></div>
      <Arrow width={210} label={example ? "勤務の情報" : scene.id === "recap" ? "BPO" : "業務を委託"}/>
      <div style={{ width: 270, textAlign: "center" }}><Icon name="person" size={185}/><div style={{ fontSize: 36, fontWeight: 700, marginTop: 22 }}>外部の専門会社</div></div>
    </div>
    {example ? <>
      <div style={{ position: "absolute", left: 277 + transfer * 145, top: 40, opacity: interpolate(frame, [12, 25, 70, 90], [0, 1, 1, 0], clamp) }}><Icon name="document" color={C.coral} size={88}/></div>
      <div style={{ position: "absolute", left: 510, top: 300, opacity: interpolate(frame, [50, 65], [0, 1], clamp), width: 300, textAlign: "center" }}>
        <div style={{ fontSize: 34, color: C.teal, marginBottom: 10 }}>給与を計算</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 20 }}><Icon name="calculator" size={100}/><Icon name="document" size={130}/></div>
        <div style={{ fontSize: 36, fontWeight: 700, marginTop: 12 }}>明細を作成</div>
      </div>
      <div style={{ position: "absolute", left: 20, top: 310, width: 345, fontSize: 35, lineHeight: 1.5, color: C.blue }}>勤務の情報を確認</div>
      <div style={{ position: "absolute", left: 20, top: 420, width: 345, fontSize: 29, lineHeight: 1.5, color: C.muted }}>説明用の架空ケース<br/>分担は契約によって異なります</div>
    </> : <div style={{ position: "absolute", left: 15, top: 430, width: W - 30, textAlign: "center", fontSize: 48, fontWeight: 700, lineHeight: 1.5 }}>会社の仕事の流れを、<br/>外の専門会社へ。</div>}
  </div>;
};

/** BPO has a reviewed example, so its objects and roles are explicitly authored here. */
const BpoDiagram: React.FC<{ scene: BusinessScene; frames: number }> = ({ scene, frames }) => {
  const frame = useCurrentFrame();
  if (scene.id === "example") return <CompanyFlow scene={scene}/>;
  if (["hook", "recap"].includes(scene.id)) return <div>
    <div style={{ fontFamily: EN, fontSize: 190, lineHeight: 1.1, fontWeight: 800, color: C.teal }}>BPO</div>
    <div style={{ fontFamily: EN, fontSize: 39, fontWeight: 600, lineHeight: 1.55, marginTop: 24 }}>Business Process Outsourcing</div>
    <div style={{ marginTop: 60, fontSize: 53, lineHeight: 1.5, fontWeight: 700 }}>会社の仕事の流れを、<br/>外の専門会社へ。</div>
    {scene.id === "recap" && <div style={{ marginTop: 35, fontSize: 33, color: C.muted }}>業務プロセスの外部委託</div>}
  </div>;
  if (["english", "words"].includes(scene.id)) {
    const words = ["Business", "Process", "Outsourcing"];
    const meanings = ["業務", "仕事の流れ", "外部委託"];
    const active = Math.min(2, Math.floor(frame / frames * 3));
    return <div style={{ paddingTop: 10 }}>
      {words.map((word, i) => <div key={word} style={{ display: "grid", gridTemplateColumns: "150px 1fr", alignItems: "center", minHeight: 190, borderBottom: i < 2 ? `2px solid ${C.line}` : undefined, color: active === i ? C.teal : C.ink }}>
        <div style={{ fontFamily: EN, fontSize: 133, lineHeight: 1, fontWeight: 750, color: C.teal }}>{word[0]}</div>
        <div><div style={{ fontFamily: EN, fontSize: 62, fontWeight: 750, lineHeight: 1.3 }}>{word}</div>
        {scene.id === "words" && <div style={{ fontSize: 39, lineHeight: 1.5, fontWeight: 600, marginTop: 10 }}>{meanings[i]}</div>}</div>
      </div>)}
    </div>;
  }
  if (scene.id === "scope") return <div style={{ display: "flex", flexDirection: "column", gap: 44, paddingTop: 12 }}>
    {(["calculator", "document", "chat"] as IconName[]).map((name, i) => <div key={name} style={{ display: "flex", alignItems: "center", gap: 40, borderBottom: i < 2 ? `2px solid ${C.line}` : undefined, paddingBottom: 28 }}><Icon name={name} size={95}/><div style={{ fontSize: 59, fontWeight: 700 }}>{scene.diagramNodes![i]}</div></div>)}
  </div>;
  return <div style={{ display: "flex", flexDirection: "column", gap: 65, paddingTop: 25 }}>
    <div><div style={{ fontSize: 31, color: C.teal, marginBottom: 20 }}>狙い</div><div style={{ fontSize: 55, lineHeight: 1.5, fontWeight: 700 }}>専門家の力を借りて、<br/>本業へ時間を使う。</div></div>
    <div style={{ borderTop: `2px solid ${C.line}`, paddingTop: 40 }}><div style={{ fontSize: 31, color: C.blue, marginBottom: 16 }}>気をつけること</div><div style={{ fontSize: 45, lineHeight: 1.5 }}>任せる範囲と<br/>情報の扱いは決めておく。</div></div>
  </div>;
};

const Reading: React.FC<{ nodes: string[]; frames: number }> = ({ nodes, frames }) => {
  const frame = useCurrentFrame();
  const pages = nodes.flatMap((node) => businessCaptionPages(node, 60));
  const page = pages[Math.min(pages.length - 1, Math.floor(frame / frames * pages.length))];
  return <div style={{ minHeight: 500, display: "flex", alignItems: "center", fontSize: 48, lineHeight: 1.6, fontWeight: 650, borderLeft: `8px solid ${C.teal}`, paddingLeft: 36, ...text }}>{page}</div>;
};

const GenericDiagram: React.FC<{ scene: BusinessScene; frames: number; height: number }> = ({ scene, frames, height }) => {
  const nodes = scene.diagramNodes?.length ? scene.diagramNodes : scene.onScreen;
  if (!nodes.length || nodes.length > 4) throw new Error("Business diagram needs one to four explicit nodes");
  for (const edge of scene.diagramEdges || []) if (!Number.isInteger(edge.from) || !Number.isInteger(edge.to) || edge.from < 0 || edge.to < 0 || edge.from >= nodes.length || edge.to >= nodes.length || edge.from === edge.to) throw new Error("Invalid business diagram relation");
  const relation = businessContainment(scene);
  if (relation) return <div style={{ border: `4px solid ${C.blue}`, borderRadius: 90, padding: 42, minHeight: 370, fontSize: 43, fontWeight: 700, lineHeight: 1.45, ...text }}>
    {nodes[relation.from]}<div style={{ fontSize: 27, color: C.muted, marginTop: 25 }}>この中に含まれる</div><div style={{ border: `3px solid ${C.teal}`, borderRadius: 55, background: C.light, marginTop: 20, padding: 35 }}>{nodes[relation.to]}</div>
    {nodes.filter((_, i) => i !== relation.from && i !== relation.to).map((node) => <div key={node} style={{ fontSize: 35, marginTop: 24 }}>{node}</div>)}
  </div>;
  const pairs = nodes.map((node) => { const at = node.search(/[：:]/u); return at > 0 ? [node.slice(0, at), node.slice(at + 1)] : null; });
  if (scene.diagramKind === "comparison" && pairs.every(Boolean) && nodes.every((node) => businessTextWidth(node) < 27)) return <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
    {pairs.map((pair, i) => <div key={i} style={{ padding: "18px 0 24px", borderBottom: `2px solid ${C.line}`, lineHeight: 1.4, ...text }}><div style={{ fontFamily: EN, fontSize: 53, fontWeight: 750, color: C.teal }}>{pair![0]}</div><div style={{ fontSize: 38, marginTop: 10 }}>{pair![1]}</div></div>)}
  </div>;
  // Distinct relations remain explicit. A list does not acquire arrows merely for decoration.
  const edges = scene.diagramEdges || [];
  if (edges.some((edge) => edge.to !== edge.from + 1)) {
    // Nonlinear maps use their authored relation list, never a fabricated linear sequence.
    const descriptions = edges.map((edge) => `${nodes[edge.from]} → ${edge.label || ""} → ${nodes[edge.to]}`);
    return <Reading nodes={descriptions} frames={frames}/>;
  }
  const row = (height - (nodes.length - 1) * 64) / nodes.length;
  if (nodes.some((node) => Math.ceil(businessTextWidth(node) / 16) * 63 > row)) return <Reading nodes={nodes} frames={frames}/>;
  return <div style={{ height, display: "flex", flexDirection: "column", justifyContent: "center" }}>
    {nodes.map((node, i) => <React.Fragment key={i}>
      <div style={{ minHeight: row, display: "flex", alignItems: "center", fontSize: 48, lineHeight: 1.32, fontWeight: 650, color: i === nodes.length - 1 && edges.length ? C.teal : C.ink, ...text }}>{node}</div>
      {i < nodes.length - 1 && <div style={{ minHeight: 64, display: "flex", alignItems: "center", gap: 15, color: C.teal, fontSize: 29 }}>{edges.find((edge) => edge.from === i && edge.to === i + 1) ? <><Arrow vertical/>{edges.find((edge) => edge.from === i && edge.to === i + 1)?.label}</> : <div style={{ height: 2, width: W, background: C.line }}/>}</div>}
    </React.Fragment>)}
  </div>;
};

const Body: React.FC<{ episode: BusinessEducationProps["episode"]; scene: BusinessScene; timed: BusinessTimedScene; index: number }> = ({ episode, scene, timed, index }) => {
  const frame = useCurrentFrame();
  const bpo = episode.id === "business-001";
  const titlePages = businessCaptionPages(scene.title || episode.title, 22);
  const title = titlePages[Math.min(titlePages.length - 1, Math.floor(frame / timed.frames * titlePages.length))];
  const english = !bpo && index === 1 ? episode.englishNames : [];
  const diagramTop = english.length ? 485 + english.length * 82 : 500;
  return <Page>
    <div data-business-safe="title" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 245, width: W, fontSize: bpo && scene.id === "hook" ? 94 : 70, fontWeight: 800, lineHeight: 1.3, ...text }}>{title}</div>
    {!!english.length && <div data-business-safe="english" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 450, width: W, fontFamily: EN, fontSize: 34, lineHeight: 1.4, color: C.teal }}>{english.map((name) => <div key={name.text} style={{ marginBottom: 12, ...text }}>{name.text}</div>)}</div>}
    <div data-business-safe="diagram" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: diagramTop, width: W, height: 1210 - diagramTop }}>{bpo ? <BpoDiagram scene={scene} frames={timed.frames}/> : <GenericDiagram scene={scene} frames={timed.frames} height={1210 - diagramTop}/>}</div>
    {!bpo && episode.fictionalExample && /架空/u.test(scene.title || "") && <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 1240, color: C.muted, fontSize: 27 }}>説明用の架空ケースです</div>}
    <Caption scene={scene} timed={timed}/>
  </Page>;
};

const Intro: React.FC<{ program: BusinessProgram; topic: string }> = ({ program, topic }) => <Page>
  <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 430, width: W }}>
    <div style={{ fontSize: 57, lineHeight: 1.5, color: C.teal, fontWeight: 650 }}>{program.intro.lines[0]}</div>
    <div style={{ fontSize: 87, lineHeight: 1.5, fontWeight: 800, marginTop: 12 }}>{program.intro.lines[1]}</div>
    <div style={{ marginTop: 95, fontSize: 48, lineHeight: 1.6, fontWeight: 600, color: C.teal }}>言葉の意味から、<br/>仕事の仕組みまで。</div>
    <div style={{ borderTop: `3px solid ${C.line}`, marginTop: 100, paddingTop: 35, fontSize: 36, lineHeight: 1.5, ...text }}>今日は「{topic}」</div>
  </div>
</Page>;

const Outro: React.FC<{ program: BusinessProgram }> = ({ program }) => <Page>
  <div style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 430, width: W }}>
    <div style={{ fontFamily: EN, fontSize: 78, lineHeight: 1.3, fontWeight: 750, marginBottom: 80, color: C.teal }}>BPO　D2C　SaaS</div>
    {program.outro.lines.map((line, i) => <div key={line} style={{ fontSize: i === 0 ? 58 : 64, lineHeight: 1.5, fontWeight: 750, color: i ? C.teal : C.ink, marginTop: 12 }}>{line}</div>)}
    <div style={{ marginTop: 95, borderTop: `3px solid ${C.line}`, paddingTop: 40, fontSize: 37, lineHeight: 1.6 }}>保存して見返す。<br/>フォローして、次の学びへ。</div>
  </div>
  <div data-business-safe="caption" style={{ position: "absolute", left: BUSINESS_SAFE.left, top: 1370, width: W, fontSize: 32, lineHeight: 1.6, color: C.muted }}>ビジネスの言葉と知識を、ひとつずつ。</div>
</Page>;

const audio = (path: string | null) => {
  if (path && (/^(?:https?:|\/)/i.test(path) || path.split("/").includes(".."))) throw new Error("Business narration must use a local public audio file");
  return path ? <Audio src={staticFile(path)}/> : null;
};

export const BusinessLessonDesign: React.FC<BusinessEducationProps> = (props) => {
  const totalFrames = businessVideoFrames(props);
  const { episode, scenes, program } = props;
  if (!program) throw new Error("New business design needs its saved program");
  if (episode.scenes.length !== scenes.length || new Set(episode.scenes.map((scene) => scene.id)).size !== scenes.length) throw new Error("Business script and measured scene IDs do not match");
  const topic = episode.scenes[0].title || episode.title;
  return <AbsoluteFill>
    <Sequence durationInFrames={program.intro.frames}><Intro program={program} topic={topic}/></Sequence>
    {scenes.map((timed, index) => {
      const scene = episode.scenes.find((item) => item.id === timed.id);
      if (!scene) throw new Error(`Missing measured business scene: ${timed.id}`);
      return <Sequence key={timed.id} from={program.intro.frames + timed.from} durationInFrames={timed.frames}><Body episode={episode} scene={scene} timed={timed} index={index}/>{audio(timed.audioPath)}</Sequence>;
    })}
    <Sequence from={totalFrames - program.outro.frames} durationInFrames={program.outro.frames}><Outro program={program}/>{audio(program.outro.audioPath)}</Sequence>
  </AbsoluteFill>;
};
