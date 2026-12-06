export const BUSINESS_FPS = 30;
// Leave room for the AAC tail: the encoded MP4 must remain below 59 seconds.
export const BUSINESS_MAX_FRAMES = 1767;
export const BUSINESS_SAFE = { left: 92, right: 912, bottom: 1620, captionTop: 1280 } as const;

export type BusinessDiagramKind = "flow" | "comparison" | "equation" | "map" | "model";
export type BusinessDiagramEdge = { from: number; to: number; label?: string };
export type BusinessScene = {
  id: string;
  title?: string;
  narration: string;
  onScreen: string[];
  diagram: string;
  visual?: string;
  diagramKind?: BusinessDiagramKind;
  diagramNodes?: string[];
  diagramEdges?: BusinessDiagramEdge[];
};
export type BusinessEpisode = {
  id: string;
  topic_key?: string;
  primaryTermIds?: string[];
  learningObjective?: string;
  title: string;
  englishNames: { text: string; meaning: string }[];
  classificationAxis: string;
  fictionalExample: boolean;
  fictionalNote?: string;
  caution?: string;
  editorialReview?: { status: "draft" | "reviewed"; checkedOn: string; note: string };
  scenes: BusinessScene[];
  references: { title: string; url: string; checkedOn: string; claimScope: string }[];
  applicationQuiz?: string | { question: string; answer?: string; options?: string[]; correctIndex?: number; explanation?: string };
};
export type BusinessTimedScene = {
  id: string;
  from: number;
  frames: number;
  durationSeconds: number;
  audioPath: string | null;
  words: { text: string; start: number; end: number }[];
};
export type BusinessProgram = {
  version: string;
  hash: string;
  intro: { lines: string[]; frames: number };
  outro: {
    narration: string; lines: string[]; actions: string[];
    frames: number; durationSeconds: number; audioPath: string | null;
    words: { text: string; start: number; end: number }[];
  };
};
export type BusinessEducationProps = { episode: BusinessEpisode; scenes: BusinessTimedScene[]; program?: BusinessProgram };

/** The body remains an independent, contiguous timeline for legacy archive recovery. */
export function businessVideoFrames(props: BusinessEducationProps): number {
  const body = businessFrames(props.scenes);
  if (!props.program) return body;
  const { intro, outro } = props.program;
  if (!props.program.version || !props.program.hash || intro.frames !== 60 ||
      !intro.lines?.length || !outro.lines?.length || !outro.narration ||
      !Number.isInteger(outro.frames) || outro.frames < 1 ||
      !Number.isFinite(outro.durationSeconds) || outro.durationSeconds <= 0 ||
      Math.ceil(outro.durationSeconds * BUSINESS_FPS) > outro.frames) {
    throw new Error("Business program timing is invalid");
  }
  const total = body + intro.frames + outro.frames;
  if (total > BUSINESS_MAX_FRAMES) throw new Error("Business video exceeds the encoded-duration budget");
  return total;
}

/** Timelines must be contiguous. Never silently shorten or replace a malformed episode. */
export function businessFrames(scenes: BusinessTimedScene[]): number {
  if (!Array.isArray(scenes) || !scenes.length) throw new Error("Business video needs measured scenes");
  let end = 0;
  const ids = new Set<string>();
  for (const scene of scenes) {
    if (!scene.id || ids.has(scene.id) || scene.from !== end || !Number.isInteger(scene.frames) || scene.frames < 1 ||
        !Number.isFinite(scene.durationSeconds) || scene.durationSeconds <= 0 || scene.durationSeconds * BUSINESS_FPS > scene.frames + 0.01) {
      throw new Error("Business scene timing is invalid or overlapping");
    }
    ids.add(scene.id);
    end += scene.frames;
  }
  if (end > BUSINESS_MAX_FRAMES) throw new Error("Business video exceeds the encoded-duration budget");
  return end;
}

export function businessTextWidth(text: string): number {
  return Array.from(text).reduce((sum, char) => sum + (char.charCodeAt(0) < 0x2000 ? 0.56 : 1), 0);
}

/** Preserve the original script while keeping captions comfortably within the bottom safe area.
 * Sentence/comma boundaries are preferred; no speech is discarded to make text fit. */
export function businessCaptionPages(text: string, limit = 48): string[] {
  const pages: string[] = [];
  let remaining = text.trim();
  while (businessTextWidth(remaining) > limit) {
    const chars = Array.from(remaining);
    let width = 0;
    let end = 0;
    let preferred = -1;
    for (; end < chars.length; end++) {
      const next = businessTextWidth(chars[end]);
      if (width + next > limit) break;
      width += next;
      if (width >= limit * 0.45 && /[。？！!?、,\s]/u.test(chars[end])) preferred = end + 1;
    }
    const cut = preferred > 0 ? preferred : Math.max(1, end);
    pages.push(chars.slice(0, cut).join(""));
    remaining = chars.slice(cut).join("");
  }
  if (remaining) pages.push(remaining);
  return pages.length ? pages : [""];
}

/** This is a readable caption page, not a claim of exact word-level alignment.
 * Aivis mora text can differ from the kanji script, so retain the author's script. */
export function businessCaptionAt(text: string, seconds: number, durationSeconds: number): string {
  const pages = businessCaptionPages(text);
  const total = pages.reduce((sum, page) => sum + businessTextWidth(page), 0);
  const position = Math.max(0, Math.min(0.999999, seconds / Math.max(durationSeconds, 0.1))) * total;
  let walked = 0;
  return pages.find((page) => (walked += businessTextWidth(page)) > position) ?? pages[pages.length - 1];
}

/** Only an explicit containment relation changes the geometry. No meaning is inferred from prose. */
export function businessContainment(scene: BusinessScene): BusinessDiagramEdge | undefined {
  // A compound relation stays in the general map so no other edge disappears.
  if (scene.diagramEdges?.length !== 1) return undefined;
  return scene.diagramEdges.find((edge) => ["含む", "包含", "contains"].includes(edge.label || ""));
}

// BPO is the reviewed first topic. Studio is silent until production supplies measured local audio.
export const defaultBusinessEpisode: BusinessEpisode = {
  "id": "business-001",
  "topic_key": "business-001-bpo",
  "title": "BPOって何？会社の仕事を外に任せる仕組み",
  "primaryTermIds": [
    "bpo"
  ],
  "learningObjective": "BPOの略語の意味と、給与計算などの具体例を普通の言葉で説明できる",
  "englishNames": [
    {
      "text": "BPO = Business Process Outsourcing",
      "meaning": "業務プロセスの外部委託"
    }
  ],
  "classificationAxis": "会社の業務プロセスをどう担うか",
  "fictionalExample": true,
  "fictionalNote": "給与計算の例は説明用の架空ケースです。実際の分担は契約によって異なります。",
  "scenes": [
    {
      "id": "hook",
      "title": "BPOって何？",
      "narration": "ビー・ピー・オーって何？会社の仕事を、外の専門会社に任せる仕組みです。",
      "onScreen": [
        "BPOって何？",
        "会社の仕事を、外の専門会社へ"
      ],
      "diagram": "自社から外部の専門会社へ、仕事を渡す一本の矢印。最初からBPOと問いを表示する。",
      "diagramKind": "flow",
      "diagramNodes": [
        "自社の業務",
        "外部の専門会社"
      ],
      "diagramEdges": [
        {
          "from": 0,
          "to": 1,
          "label": "業務を委託"
        }
      ]
    },
    {
      "id": "english",
      "title": "何の略？",
      "narration": "ビジネス・プロセス・アウトソーシングの略です。",
      "onScreen": [
        "Business Process Outsourcing"
      ],
      "diagram": "英語の正式名称を、意味が分かれる3単語で縦に表示。",
      "diagramKind": "map",
      "diagramNodes": [
        "Business",
        "Process",
        "Outsourcing"
      ],
      "diagramEdges": []
    },
    {
      "id": "words",
      "title": "単語を分けると、",
      "narration": "ビジネスは業務、プロセスは一連の仕事の流れ、アウトソーシングは外部に任せること。",
      "onScreen": [
        "Business＝業務",
        "Process＝仕事の流れ",
        "Outsourcing＝外部委託"
      ],
      "diagram": "3単語と日本語の意味を、同じ行で対応させる。",
      "diagramKind": "comparison",
      "diagramNodes": [
        "Business：業務",
        "Process：仕事の流れ",
        "Outsourcing：外部委託"
      ],
      "diagramEdges": []
    },
    {
      "id": "example",
      "title": "例えば、毎月の給与計算。",
      "narration": "例えば、毎月の給与計算。勤務の情報を受け取った専門会社が、給与の計算や明細の作成を担当する、といったケースです。",
      "onScreen": [
        "自社：勤務の情報を確認",
        "専門会社：給与計算・明細作成",
        "説明用の架空ケース"
      ],
      "diagram": "自社の勤務情報→専門会社の給与計算→明細という流れ。会社ごとの分担の一例として表示。",
      "diagramKind": "flow",
      "diagramNodes": [
        "勤務の情報",
        "専門会社が給与計算",
        "明細を作成"
      ],
      "diagramEdges": [
        {
          "from": 0,
          "to": 1
        },
        {
          "from": 1,
          "to": 2
        }
      ]
    },
    {
      "id": "scope",
      "title": "業務の運用を任せる。",
      "narration": "業務の運用を任せる、というイメージ。経理や問い合わせ対応でも使われます。",
      "onScreen": [
        "給与計算",
        "経理",
        "問い合わせ対応"
      ],
      "diagram": "BPOの活用例として3つの業務を並べる。すべてを同時に委託するという意味にはしない。",
      "diagramKind": "map",
      "diagramNodes": [
        "給与計算",
        "経理",
        "問い合わせ対応"
      ],
      "diagramEdges": []
    },
    {
      "id": "why",
      "title": "何のために？",
      "narration": "専門家の力を借りて、本業に時間を使いやすくするためです。ただし、任せる範囲や情報の扱いは決める必要があります。",
      "onScreen": [
        "専門家の力を借りる",
        "本業へ時間を使う",
        "分担と情報管理は必要"
      ],
      "diagram": "狙いと注意を同じ画面に置き、必ず安くなる、管理不要とは主張しない。",
      "diagramKind": "comparison",
      "diagramNodes": [
        "狙い：本業へ時間を使う",
        "注意：分担・情報管理"
      ],
      "diagramEdges": []
    },
    {
      "id": "recap",
      "title": "仕事の流れを、専門会社へ。",
      "narration": "会社の仕事の流れを、外の専門会社に任せる。これがビー・ピー・オーです。保存して、あとで見返してみてください。",
      "onScreen": [
        "BPO＝業務プロセスの外部委託",
        "保存して、あとで見返す"
      ],
      "diagram": "最初の自社→専門会社の図へ戻り、英語正式名と日本語の意味を短く再掲。",
      "diagramKind": "flow",
      "diagramNodes": [
        "自社の業務プロセス",
        "外部の専門会社"
      ],
      "diagramEdges": [
        {
          "from": 0,
          "to": 1,
          "label": "BPO"
        }
      ]
    }
  ],
  "applicationQuiz": {
    "question": "BPOの例として当てはまるのは？",
    "options": [
      "毎月の給与計算の業務を専門会社へ委託する",
      "給与明細の色を変える",
      "自社の商品名を変える"
    ],
    "correctIndex": 0,
    "explanation": "会社の業務プロセスを外部の専門会社に任せる例です。実際に任せる範囲は契約によって異なります。"
  },
  "caution": "BPOを人材派遣や全ての単発発注と同義にしない。費用削減を保証しない。分担と情報管理は必要。",
  "references": [
    {
      "title": "IBM: Business process outsourcing",
      "url": "https://www.ibm.com/think/topics/business-process-outsourcing",
      "checkedOn": "2026-12-06",
      "claimScope": "正式名、外部への業務プロセス委託、対象業務、狙いと管理。"
    },
    {
      "title": "ADP: Business process outsourcing guide",
      "url": "https://www.adp.com/resources/articles-and-insights/articles/w/what-is-bpo",
      "checkedOn": "2026-12-06",
      "claimScope": "給与計算・経理・顧客対応などの例と、専門会社による業務運用。"
    }
  ],
  "editorialReview": {
    "status": "reviewed",
    "checkedOn": "2026-12-06",
    "note": "IBM・ADPの一次資料と概念を独立確認。ユーザー指定のBPOから始める入口。音声・実映像の確認は別途。"
  }
};
export const defaultBusinessScenes: BusinessTimedScene[] = [
  {
    "id": "hook",
    "from": 0,
    "frames": 166,
    "durationSeconds": 5.407333,
    "audioPath": null,
    "words": []
  },
  {
    "id": "english",
    "from": 166,
    "frames": 210,
    "durationSeconds": 3.056333,
    "audioPath": null,
    "words": []
  },
  {
    "id": "words",
    "from": 376,
    "frames": 193,
    "durationSeconds": 6.2955,
    "audioPath": null,
    "words": []
  },
  {
    "id": "example",
    "from": 569,
    "frames": 275,
    "durationSeconds": 9.038333,
    "audioPath": null,
    "words": []
  },
  {
    "id": "scope",
    "from": 844,
    "frames": 162,
    "durationSeconds": 5.276667,
    "audioPath": null,
    "words": []
  },
  {
    "id": "why",
    "from": 1006,
    "frames": 274,
    "durationSeconds": 8.986,
    "audioPath": null,
    "words": []
  },
  {
    "id": "recap",
    "from": 1280,
    "frames": 250,
    "durationSeconds": 8.202333,
    "audioPath": null,
    "words": []
  }
];
export const defaultBusinessProps: BusinessEducationProps = { episode: defaultBusinessEpisode, scenes: defaultBusinessScenes };
