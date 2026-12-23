// @vitest-environment jsdom
/**
 * 260차(재발 막기): 옛 문서 메모리 남음 — 새 문서를 연 뒤 옛 문서(StepDoc·장면·메시의 큰 배열·질량 속성·곡면 정의·간섭 결과·측정 기록·분해 손질·PMI)가
 * 앱에서 닿는 자리에 남아 가비지 컬렉션이 거두지 못하면 안 된다(리드가 적어 둔 기준 — 큰 STEP 파일은 수백 MB라 휴대폰에서 두 번째 파일을 열 때 메모리가 모자란다).
 * - 1부 소스 글: StepApp 필드(리드 grep 꼴 — 클래스 몸)가 표(FIELDS — README 개발 절 260차 문단·.runtime 표와 같은 판정)와 같다(표 밖 새 필드면 실패 — 문서에 닿는지 표에 적는다),
 *   바뀜·약함 근거 원문(GUARDS), 260차 고침 줄(FIXES — F1 받지 못한 조각 알림의 닫는 함수를 약하게, F2 패널 물리 속성 묶음을 새 문서 때 놓음,
 *   F3 개체 측정 최소 거리의 짝을 새 문서 때 놓음, F4 나무 거르기 칸을 약하게).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2; 해석은 가짜 Worker가 실제 parse.worker 본문(가짜 self — workerend254 꼴)으로, 간섭 검사는 같은 findInterference로):
 *   문서 A를 열고 질량 속성·간섭 검사·속성 탭·고르기·분해 손질·두 점·개체 측정·「다시 시도」 알림을 한 번씩 쓴 뒤 문서 B를 열어, 앱 객체에서 시작해 닿는 것을 따라가는 걸음
 *   (도달 가능성 — 넓이 우선·본 것은 Set·한도 20만(넘으면 실패가 아니라 「한도」), DOM 마디·window·코어 뷰어 안·함수(닫힌 것)·약속·약한 표·게터·기호 열쇠는 따라가지 않고 센다)으로
 *   A 문서·A 장면·A 메시·A만의 ArrayBuffer(엄격)와 A만의 작은 몫(측정 짝·간섭 결과·손질·측정 기록 등)에 닿지 않음을 단언한다(`===`).
 *   닫힌 함수가 쥐는 것은 겉으로 본다(패널 묶음이 지금 화면에 붙어 있는가·워커 본문이 옛 요청 번호에 null을 주는가). gc는 부르지 않는다(도달 가능성만).
 *   코어 뷰어 안은 같은 걸음으로 보고만 한다(코어 몫).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252~259차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음).
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 필드·근거 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pick3d, PickEvent } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf, type StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { findInterference, type CheckRequest } from '../../src/app/interference';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { recentId, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const texts = new Map<string, string>();
const textOf = (f: string): string => {
  let t = texts.get(f);
  if (t === undefined) texts.set(f, (t = readFileSync(join(ROOT, f), 'utf8')));
  return t;
};

const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const DOC = 'src/app/docmake.ts'; // 555차: 문서 만들기는 doc.ts에서 옮김
const DOM = 'src/app/dom.ts';
const ENTPICK = 'src/app/entpick.ts';
const EXPT = 'src/app/explodetool.ts';
const LOOKS = 'src/app/looks.ts';
const PANEL = 'src/app/panel.ts';
const TANGENT = 'src/app/tangent.ts';
const TREE = 'src/app/treeview.ts';
const WORKER = 'src/worker/parse.worker.ts';

// ───────────────────────── 1부 감사 표 ─────────────────────────

/**
 * StepApp 필드(리드 grep `^  (private |readonly |protected )?[a-zA-Z]+[?]?: |^  private readonly [a-zA-Z]+ = new (Map|Set|WeakMap)` — 클래스 몸 50)와 판정.
 * 바뀜 = 새 문서 때 새 값·null(showDoc·load), 약함 = WeakMap·WeakSet, 앱 = 앱 한 번(문서 자료 없음), 글·수, DOM, 코어 = 코어 몫(setScene),
 * 둠 = 작은 값(문서·메시 배열을 품지 않음 — 쓰기 전에 덮음), 고침 = 260차(새 문서 뒤에도 옛 문서의 몫을 쥐던 것)
 */
type Verdict = '바뀜' | '약함' | '앱' | '글·수' | 'DOM' | '코어' | '둠' | '고침';
const FIELDS: Record<string, Verdict> = {
  doc: '바뀜',
  viewer: '코어',
  loading: '글·수',
  abort: '바뀜',
  // 346차: 여는 중 카드의 닫기 감시(카드를 거두면 null — 문서·메시를 품지 않음)
  busyWatch: '바뀜',
  lastError: '글·수',
  lastErrorParts: '글·수',
  theme: '앱',
  storedTheme: '앱',
  aim: '앱',
  display: '앱',
  fmt: '바뀜',
  panelOpen: '앱',
  root: 'DOM',
  measureKind: '앱',
  measureKindBtns: 'DOM',
  sectionBar: '앱',
  faceBar: '앱',
  ctxFace: '둠',
  snapCenters: '약함',
  pendingView: '앱',
  applyingLink: '앱',
  source: '바뀜',
  upload: '글·수',
  hoverSnapText: '글·수',
  lockFailClose: '앱',
  tangents: '바뀜',
  cube: '앱',
  ent: '앱',
  trackDirEdgeOf: '앱',
  guideLabelOf: '앱',
  curveSnapOf: '앱',
  exactOf: '앱',
  labelAvoid: '앱',
  curveSnaps: '약함',
  faceSurfs: '약함',
  // 559차: 마지막 곡면 정의 받기가 끝나는 때(값 없는 약속 — 받은 정의는 faceSurfs에만)
  surfWait: '글·수',
  barMode: '글·수',
  lookSync: '바뀜',
  pickCb: '앱',
  hi: '바뀜',
  keySnap: '앱',
  explodeMode: '앱',
  explodeAxis: '앱',
  explodeView: '앱',
  explodeUi: '앱',
  explodeLoad: '앱',
  tweakTool: '바뀜',
  recentReading: '글·수',
  // 374차: 최근 문서 때 글 0시 시계의 손잡이(시작 화면 목록 줄만 쥠 — 문서·메시를 품지 않음, 다시 그릴 때마다 지우고 덮음)
  recentDay: '글·수',
  tweakDrops: '앱',
  // 556차: 부품 파일을 더할 조립의 이름 · 다시 읽는 길(고르기 상자를 연 동안만 — 파일을 고르면 비움, 메시를 품지 않음)
  addTo: '글·수',
  // 543차: 떠 있는 고르기 단위 알림을 닫는 함수(알림 칸·그 알림만 쥠 — 초점 돌려줄 자리는 누를 때 앱에서 읽음, 문서 자료 없음)
  unitSaid: '앱',
  // 544차: 떠 있는 열기 실패 알림을 닫는 함수들(그 알림만 쥠 — 다음 문서를 다 열면 비움, 문서 자료 없음)
  errorCloses: '앱',
  startOpen: 'DOM',
  // 위챗 알림(wechat): 시작 화면 맨 위 띠(위챗 안에서만 — 문서 자료 없음, 언어를 바꾸면 갈아 끼움)
  wechatBar: 'DOM',
  checkWorker: '바뀜',
  // 562차: 셈하는 투영도를 멈추는 함수 — 셈이 끝나면 비우고, 새 문서를 올릴 때 멈춰 비운다
  stopDrawing: '바뀜',
  // 565차: 투영도에 넣을 것과 용지 · 축척(글과 수뿐 — 이 창에서만 기억하고 문서를 품지 않음)
  draw: '앱',
  entClosest: '고침',
};

/** 리드 grep 꼴로 StepApp 클래스 몸의 필드 이름 */
function classFields(src: string): string[] {
  const body = src.slice(src.indexOf('\nexport class StepApp {'));
  return [...body.matchAll(/^ {2}(?:(?:private |readonly |protected )?([a-zA-Z]+)\??: |private readonly ([a-zA-Z]+) = new (?:Map|Set|WeakMap))/gm)].map((m) => m[1] ?? m[2]!);
}

/** 바뀜·약함 근거 원문(.runtime 표 id) */
const GUARDS: [id: string, what: string, proof: [file: string, re: RegExp][]][] = [
  ['A1', '문서는 showDoc 한 자리에서만 바뀐다(문서를 닫는 자리는 없다)', [[APP, /^ {4}this\.doc = doc;$/m]]],
  ['A2', '다시 읽기 함수는 다 열었을 때 새 값', [[APP, /this\.source = \{ name, read, input, quality, hidden \};/]]],
  ['A3', '고른 것 강조는 새 문서에서 빈 것', [
    [APP, /paint\(h: Hi = \{\}\): void \{\s*this\.hi = h;/],
    [APP, /this\.lookSync\?\.clear\(\);[\s\S]{0,200}this\.paint\(\);/],
  ]],
  ['A4', '접선 잠금은 새 문서에서 비운다(곡선 끝·지나는 곡선·모서리 색인)', [
    [APP, /this\.doc = doc;\s*this\.tangents\?\.reset\(\);\s*this\.fmt = this\.makeFmt\(\);/],
    [TANGENT, /reset\(\): void \{[\s\S]{0,200}this\.ends = \[\];\s*this\.through = null;\s*this\.endsKey = '';\s*this\.endsSrc = null;/],
  ]],
  ['A5', '건 겉모습·부품 색 표는 새 장면에서 비운다', [[LOOKS, /clear\(\): void \{\s*this\.applied\.clear\(\);\s*this\.want = new Map\(\);\s*this\.colors = null;\s*this\.moveMap = null;/]]],
  ['A6', '앞 문서의 간섭 검사 워커는 새 문서에서 끝내고 놓는다', [[APP, /this\.checkWorker\?\.terminate\(\);\s*this\.checkWorker = null;\s*\/\/[^\n]*\n\s*this\.tweakTool\?\.cancel\(\);/]]],
  ['A7', '막 끈 끌기·고른 것 옮기기 기록은 새 문서의 막대 맞추기(state)가 비운다', [
    [APP, /this\.explodeUi\?\.sync\(d, this\.explodeMode, this\.explodeOpen, this\.explodeAxis, this\.explodeView, this\.tweakTool\?\.state\(d, this\.explodeAxis\)\);/],
    [EXPT, /if \(!a \|\| this\.g \|\| !this\.same\(a\)\) this\.fresh = null;/],
    [EXPT, /if \(!ok\) this\.last = null;/],
  ]],
  ['A8', '최소 거리 짝의 cancel은 짝 열쇠를 놓는다(「새 짝·지우기·문서 바꾸기」)', [[ENTPICK, /cancel\(\): void \{\s*this\.ac\?\.abort\(\);\s*this\.ac = null;\s*this\.key = null;/]]],
  ['A9', '문서마다 표는 약한 표(열쇠가 문서·측정 짝)', [
    [APP, /private readonly snapCenters = new WeakMap<StepDoc,/],
    [APP, /private readonly curveSnaps = new WeakMap<StepDoc,/],
    [APP, /private readonly surfDocs = new WeakSet<StepDoc>\(\);/],
    [APP, /private readonly faceSurfs = new WeakMap<StepDoc,/],
    [APP, /private entLogged = new WeakMap<StepDoc\['ent'\],/],
    [APP, /private diagOf = new WeakMap<StepDoc,/],
  ]],
  ['A12', '해석 손님은 새 해석에서 적분·곡면 받는 곳을 놓는다', [
    [CLIENT, /this\.stopProps\(\);\s*this\.lastDone = 0;\s*this\.dropSurfaces\(\);/],
    [CLIENT, /private dropSurfaces\(\): void \{\s*this\.lastSurf = 0;\s*for \(const r of this\.surfTo\.values\(\)\) r\(null\);\s*this\.surfTo\.clear\(\);/],
  ]],
  ['A13', '해석 워커는 새 해석 요청 머리에서 앞 문서의 적분 거리·곡면 정의를 버린다', [[WORKER, /props = null;\s*surfaces = null;/]]],
  ['A15', '패널은 새 문서에서 문서·그린 목록을 바꾼다', [
    [PANEL, /show\(d: StepDoc \| null\): void \{\s*this\.doc = d;/],
    [PANEL, /this\.tree = this\.groupList = this\.pmi = null;/],
  ]],
  ['A16', '간섭 묶음은 새 문서의 첫 탭(모델 트리)이 바꾼다', [
    [DOC, /panelTab: 'tree',/],
    [PANEL, /this\.interferenceEl = \(d\.interference && kit\?\.interferenceView\?\.\(d, this\.host\)\) \|\| null;/],
  ]],
];

/** 260차 고침(남던 것 넷 — 표 A20·A17·A8·A19) */
const FIXES: [id: string, what: string, proof: [file: string, re: RegExp][]][] = [
  ['F1', '받지 못한 조각 알림의 닫는 함수는 약하게(알림이 떠 있는 동안은 닫기 단추·시계가 쥔다) — 닫힌 알림의 「다시 시도」가 옛 문서를 쥐지 않게', [
    [DOM, /const failing = new Map<string, WeakRef<\(\) => void>>\(\);/],
    // 371차: 덧붙임을 단 알림을 기억하려고 show가 돌려준 닫는 함수를 close로 받아 쥔다(같은 약한 쥠 — online371)
    [DOM, /failing\.get\(msg\)\?\.deref\(\)\?\.\(\);[\s\S]{0,120}?const close = show\(msg, act, note\);\s*failing\.set\(msg, new WeakRef\(close\)\);/],
  ]],
  ['F2', '패널은 새 문서에서 앞 문서의 물리 속성 묶음(다시 그리는 함수가 그 문서를 쥔다)을 놓는다', [[PANEL, /show\(d: StepDoc \| null\): void \{\s*this\.doc = d;\s*\/\/ 260차[^\n]*\n\s*this\.physView = null;/]]],
  ['F3', '새 문서에서 개체 측정 최소 거리(앞 문서의 측정 짝과 답)를 멈추고 놓는다', [[APP, /if \(v\.measureMode\) v\.clearMeasure\(\);\s*\/\/ 260차[^\n]*\n\s*this\.entClosest\?\.cancel\(\);\s*this\.entClosest = null;\s*this\.doc = doc;/]]],
  ['F4', '나무 거르기 칸은 약하게(제품 구조가 없는 새 문서면 나무를 그리지 않아 옛 칸이 남았다)', [
    [TREE, /let findFilter: WeakRef<HTMLInputElement> \| null = null;/],
    [TREE, /f: HTMLInputElement \| null = findFilter\?\.deref\(\) \?\? null/],
    [TREE, /findFilter = new WeakRef\(o\.filter\);/],
  ]],
];

const missing = (rows: [id: string, what: string, proof: [file: string, re: RegExp][]][]): string[] =>
  rows.flatMap(([id, what, proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`));

describe('260차: 옛 문서 메모리 남음 감사 표', () => {
  it('StepApp 필드(리드 grep 꼴 — 클래스 몸 60, 346차 busyWatch·374차 recentDay·위챗 wechatBar·543차 unitSaid·544차 errorCloses·556차 addTo·558차 faceBar 더함, 558차 faceLook·faceCut 뺌, 559차 surfWait 더함, 562차 stopDrawing · 565차 draw 더함)가 표와 같다(표 밖 새 필드면 실패 — 문서에 닿는지 판정을 적는다)', () => {
    const got = classFields(textOf(APP));
    expect(got.length).toBe(60);
    expect([...got].sort()).toEqual(Object.keys(FIELDS).sort());
  });

  it('바뀜·약함 자리의 근거 원문이 있다', () => {
    expect(missing(GUARDS)).toEqual([]);
  });

  it('260차 고침 줄(F1 알림 닫는 함수 약하게·F2 물리 속성 묶음 놓음·F3 최소 거리 짝 놓음·F4 거르기 칸 약하게)', () => {
    expect(missing(FIXES)).toEqual([]);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 걸음 한도(객체 수 — 넘으면 실패가 아니라 「한도」) */
const WALK_LIMIT = 200_000;
const A_NAME = 'a260.stp';
const B_NAME = 'b260.stp';
const EXPLODE_FAIL = '분해 보기를 받지 못했습니다.';

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 해석 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: unknown[]) => void;
}
const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg) };
/** 워커 본문이 보낸 것을 건넬 가짜 Worker(마지막으로 요청을 건넨 것) */
let live: FakeWorker | null = null;
/** 시험이 워커 본문의 응답을 바로 받을 때(겉으로 보기) */
let tap: Msg[] | null = null;

function out(m: Msg): void {
  if (tap) return void tap.push(m);
  const w = live;
  setTimeout(() => w?.reply(m), 0);
}

/** 가짜 Worker(화면 쪽) — 해석은 실제 워커 본문에, 간섭 검사는 같은 findInterference로(겹친 부피는 셈 밖) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  /** 받은 해석 요청 번호(번호만 — 바이트·결과는 쥐지 않는다: 걸음이 시험 가짜를 옛 문서 자리로 세지 않게) */
  readonly parses: number[] = [];
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: Msg): void {
    if (this.kind === 'check') {
      const req = m as unknown as CheckRequest;
      setTimeout(() => {
        if (this.terminated) return;
        const result = findInterference(req.meshes);
        this.reply({ id: req.id, type: 'pairs', result });
        this.reply({ id: req.id, type: 'done', result });
      }, 0);
      return;
    }
    if (m.type === 'parse') this.parses.push(m.id);
    setTimeout(() => {
      if (this.terminated) return;
      live = this;
      void parseCtx.onmessage?.({ data: m });
    }, 0);
  }
  /** 워커가 보낸 것을 화면에 건넨다(끝낸 워커는 건네지 않는다 — 브라우저 꼴) */
  reply(data: unknown): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

// ── 도달 가능성 걸음 ──

/** 걸음이 따라가지 않은 것(센 수) */
interface Blind {
  /** 함수(닫힌 것 — 안은 못 본다) */
  functions: number;
  promises: number;
  /** WeakMap·WeakSet·WeakRef(약한 표 — 통과 꼴) */
  weak: number;
  /** 건너뜀(DOM 마디·window — EventTarget, 코어 뷰어) */
  skipped: number;
  /** 게터(부르지 않는다 — 시험 환경의 모듈 내보내기 꼴도) */
  getters: number;
  /** 기호 열쇠 */
  symbols: number;
  errors: number;
}
interface Walk {
  seen: Set<object>;
  bufs: Set<ArrayBufferLike>;
  hits: string[];
  blind: Blind;
  capped: boolean;
  pathOf: (x: object) => string;
}
const isBuffer = (x: object): x is ArrayBuffer => Object.prototype.toString.call(x) === '[object ArrayBuffer]';

/**
 * 넓이 우선 걸음: 객체 속성(문자열 열쇠의 값)·Map(열쇠·값)·Set·배열을 따라간다. 본 것은 Set(한 번만), limit을 넘으면 더 넣지 않고 capped.
 * 형식 배열은 버퍼만 모으고 안을 보지 않는다. hit가 글을 주면 그 객체에 닿은 길을 적는다
 */
function walk(root: object, name: string, o: { skip?: (x: object) => boolean; hit?: (x: object) => string | null } = {}): Walk {
  const seen = new Set<object>([root]);
  const bufs = new Set<ArrayBufferLike>();
  const from = new Map<object, [object, string]>();
  const queue: object[] = [root];
  const blind: Blind = { functions: 0, promises: 0, weak: 0, skipped: 0, getters: 0, symbols: 0, errors: 0 };
  const hits: string[] = [];
  let capped = false;
  const pathOf = (x: object): string => {
    const parts: string[] = [];
    let at = x;
    for (let n = 0; at !== root && n < 64; n++) {
      const f = from.get(at);
      if (!f) break;
      parts.push(f[1]);
      at = f[0];
    }
    return name + parts.reverse().join('');
  };
  const push = (parent: object, key: string, v: unknown): void => {
    if (v === null || (typeof v !== 'object' && typeof v !== 'function') || seen.has(v)) return;
    if (seen.size >= WALK_LIMIT) return void (capped = true);
    seen.add(v);
    from.set(v, [parent, key]);
    queue.push(v);
  };
  const label = (k: unknown): string => (typeof k === 'string' ? JSON.stringify(k.slice(0, 24)) : typeof k === 'number' ? String(k) : typeof k);
  for (let i = 0; i < queue.length; i++) {
    const x = queue[i]!;
    const why = o.hit?.(x);
    if (why) hits.push(`${pathOf(x)} — ${why}`);
    if (typeof x === 'function') {
      blind.functions++;
      continue;
    }
    if (ArrayBuffer.isView(x)) {
      bufs.add(x.buffer);
      continue;
    }
    if (isBuffer(x)) {
      bufs.add(x);
      continue;
    }
    if (x instanceof Promise) {
      blind.promises++;
      continue;
    }
    if (x instanceof WeakMap || x instanceof WeakSet || x instanceof WeakRef) {
      blind.weak++;
      continue;
    }
    if (o.skip?.(x)) {
      blind.skipped++;
      continue;
    }
    try {
      if (x instanceof Map) {
        for (const [k, v] of x) {
          push(x, '.keys()', k);
          push(x, `.get(${label(k)})`, v);
        }
        continue;
      }
      if (x instanceof Set) {
        for (const v of x) push(x, '.values()', v);
        continue;
      }
      if (Array.isArray(x)) {
        for (let k = 0; k < x.length; k++) push(x, `[${k}]`, x[k]);
        continue;
      }
      blind.symbols += Object.getOwnPropertySymbols(x).length;
      for (const k of Object.getOwnPropertyNames(x)) {
        const d = Object.getOwnPropertyDescriptor(x, k);
        if (!d) continue;
        if (!('value' in d)) {
          blind.getters++;
          continue;
        }
        push(x, `.${k}`, d.value);
      }
    } catch {
      blind.errors++;
    }
  }
  return { seen, bufs, hits, blind, capped, pathOf };
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  client: { busy: boolean; worker: FakeWorker | null };
  busyEl: HTMLElement;
  panel: { setTab(t: string): void; physView: { el: HTMLElement } | null; interferenceEl: HTMLElement | null };
  checkWorker: unknown;
  entClosest: unknown;
  recent: { list: () => Promise<RecentEntry[]> };
  loadExplode: () => Promise<unknown>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('260차 실제 앱: 문서 A를 쓰고 B를 연 뒤 앱에서 닿는 것에 A·A의 배열이 없다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  /** 문서를 열기 전(시작 화면) 앱에서 닿는 것 — A만의 작은 몫에서 뺀다(앱 한 번 것) */
  let base: Set<object> = new Set();
  let A: StepDoc;
  let B: StepDoc;
  /** 걸음 결과(한 번 만든다) */
  let audit: { app: Walk; core: Walk; strict: string[]; small: string[]; reachB: number } | null = null;
  /** 개체 측정 최소 거리 짝이 A에서 쓰였는지(B를 열기 전) */
  let hadClosest = false;

  /** 걸음이 건너뛰는 것: DOM 마디·window(EventTarget)·전역·코어 뷰어 */
  const skip = (x: object): boolean => x === globalThis || x === window || x instanceof EventTarget || (!!app?.viewer && x === app.viewer);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~259차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    // 해석 워커 본문은 들여올 때 self를 잡는다(workerend254 꼴)
    vi.stubGlobal('self', parseCtx);
    await import('../../src/worker/parse.worker');
    vi.unstubAllGlobals();
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253~259차와 같음 — 넓은 화면: 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    base = walk(app, 'app', { skip }).seen;
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 252~259차와 같음) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  /** 조건이 설 때까지(상한) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastOf = (text: string): HTMLElement | undefined => [...toasts().children].find((t) => t.textContent?.includes(text)) as HTMLElement | undefined;
  const count = (text: string): number => [...toasts().children].filter((t) => t.textContent?.includes(text)).length;
  /** 다 열었음: 문서 있음·덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;

  /** A·B를 견준 걸음(한 번): 엄격 = A 문서·A 장면·A 메시 목록·A 메시·A만의 버퍼, 작은 몫 = A에서 닿고 B·시작 때 앱에서 닿지 않는 객체 */
  function audited(): NonNullable<typeof audit> {
    if (audit) return audit;
    const wa = walk(A, 'A', { skip });
    const wb = walk(B, 'B', { skip });
    const strict = new Map<object, string>([
      [A, 'A 문서'],
      [A.scene, 'A 장면'],
      [A.scene.meshes, 'A 메시 목록'],
      ...A.scene.meshes.map((m): [object, string] => [m, `A 메시 ${m.id}`]),
    ]);
    const bufA = new Set([...wa.bufs].filter((b) => !wb.bufs.has(b)));
    const small = new Map<object, string>();
    for (const x of wa.seen) if (!wb.seen.has(x) && !base.has(x) && !strict.has(x) && !ArrayBuffer.isView(x) && !isBuffer(x)) small.set(x, wa.pathOf(x));
    let reachB = 0;
    const w = walk(app, 'app', {
      skip,
      hit: (x) => {
        const buf = ArrayBuffer.isView(x) ? x.buffer : isBuffer(x) ? x : null;
        if (buf && wb.bufs.has(buf)) reachB++;
        const s = strict.get(x) ?? (buf && bufA.has(buf) ? 'A만의 배열' : null);
        if (s) return `엄격: ${s}`;
        const t = small.get(x);
        return t ? `작은 몫: ${t}` : null;
      },
    });
    // 코어 몫(보고만): 뷰어 안을 같은 걸음으로(DOM·창만 건너뜀) — A 장면·메시·A만의 배열에 닿는가
    const core = walk(app.viewer!, 'viewer', {
      skip: (x) => x === globalThis || x === window || x instanceof EventTarget,
      hit: (x) => {
        const buf = ArrayBuffer.isView(x) ? x.buffer : isBuffer(x) ? x : null;
        return strict.has(x) || (buf && bufA.has(buf)) ? 'A' : null;
      },
    });
    const b = w.blind;
    // 통과한 시험의 console 글은 보이지 않는다 — 잰 수는 stderr로 바로(brokenfile253 꼴)
    process.stderr.write(
      `[260 앱 걸음] 본 객체 ${w.seen.size}${w.capped ? '(한도)' : ''} · A만의 버퍼 ${bufA.size} · A만의 작은 몫 ${small.size} · B 버퍼에 닿음 ${reachB} · ` +
        `못 따라감 — 닫힌 함수 ${b.functions}·약속 ${b.promises}·약한 표 ${b.weak}·건너뜀(DOM·창·코어 뷰어) ${b.skipped}·게터 ${b.getters}·기호 열쇠 ${b.symbols}·오류 ${b.errors}\n` +
        `[260 코어 몫] 뷰어에서 본 객체 ${core.seen.size}${core.capped ? '(한도)' : ''} · A 장면·메시·배열에 닿음 ${core.hits.length}${core.hits.length ? ` — ${core.hits.slice(0, 3).join(' | ')}` : ''} · ` +
        `닫힌 함수 ${core.blind.functions}·게터 ${core.blind.getters}·기호 열쇠 ${core.blind.symbols}\n`,
    );
    audit = { app: w, core, strict: w.hits.filter((h) => h.includes('— 엄격:')), small: w.hits.filter((h) => h.includes('— 작은 몫:')), reachB };
    return audit;
  }

  it('문서 A를 열어 질량 속성·간섭 검사·속성 탭·고르기·분해 손질·두 점·개체 측정·「다시 시도」 알림을 쓰고 문서 B를 연다', async () => {
    // A — 열 때 분해 조각을 받지 못했고 최근 문서 항목에 손질이 있는 꼴(restoreTweaks 「다시 시도」 — 그 되살리기가 문서 A를 닫는다)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    inner.loadExplode = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    inner.recent.list = async () => [{ id: recentId(A_NAME, SAMPLE.length), name: A_NAME, size: SAMPLE.length, time: Date.now(), explode: { format: 'opencad-step-explode', v: 2 } }];
    try {
      expect(await app.openFile(fileOf(A_NAME, SAMPLE))).toBe(true);
      await until('「다시 시도」 알림이 아직 없음', () => count(EXPLODE_FAIL) === 1);
    } finally {
      Reflect.deleteProperty(inner, 'loadExplode');
      Reflect.deleteProperty(inner.recent, 'list');
      err.mockRestore();
    }
    A = app.doc!;
    const retry = toastOf(EXPLODE_FAIL)!;
    expect(retry.textContent).toContain('다시 시도');
    // 질량 속성 적분(워커 본문 — 문서를 보인 뒤)
    await until('질량 속성 적분이 아직 끝나지 않음', () => A.props.state === 'done');
    // 간섭 검사(모델 트리 탭 — 묶음을 그린다)
    app.runInterference();
    await until('간섭 검사가 아직 끝나지 않음', () => A.interference?.running === false);
    await settle();
    // 속성 탭(물리 속성 묶음)과 고르기
    inner.panel.setTab('props');
    const key = A.scene.meshes.map((m) => productKeyOf(A.products, m.id)).find((k) => !!k)!;
    app.selectKey(key);
    await settle();
    const phys = !!inner.panel.physView?.el.isConnected;
    // 분해: 열고 다 벌려 고른 것을 거리로 옮긴다(손질 — 되돌리기 단계·막 끈 끌기 기록)
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    app.tweakTool!.enterDistance();
    const moved = app.tweakTool!.typed('1; 2; 3');
    // 측정: 두 점(곡면 정의 받기) → 개체(두 메시의 면을 누른다 — 최소 거리 답까지)
    app.toggleMeasure(true);
    app.setMeasureKind('entities');
    const faced = A.scene.meshes.filter((m) => A.faces?.tableOf.has(m.id)).slice(0, 2);
    expect(faced.length).toBe(2);
    const ev = { pointerType: 'mouse', clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false } as unknown as PickEvent;
    for (const m of faced) app.pickCb!({ kind: 'mesh', id: m.id, point: [m.positions[0]!, m.positions[1]!, m.positions[2]!], index: 0 } as unknown as Pick3d, ev);
    await until('개체 측정 결과가 아직 없음', () => A.ent.picks.length === 2 && !!A.ent.result);
    await settle();
    hadClosest = !!inner.entClosest;
    // 「다시 시도」 알림 닫기(시간이 다 되어 이미 닫혔으면 그대로)
    if (retry.isConnected) retry.querySelector<HTMLButtonElement>('button.icon-btn')!.click();
    expect(count(EXPLODE_FAIL)).toBe(0);
    // B
    expect(await app.openFile(fileOf(B_NAME, SAMPLE))).toBe(true);
    await until('B가 아직 다 열리지 않음', idle);
    await settle();
    B = app.doc!;
    expect([B !== A, B.name, A.props.state, !!A.interference?.result, phys, moved, (A.tweaks?.axes().length ?? 0) > 0, A.ent.picks.length, !!A.ent.result, A.measureLog.length > 0, hadClosest]).toEqual([
      true,
      B_NAME,
      'done',
      true,
      true,
      true,
      true,
      2,
      true,
      true,
      true,
    ]);
  }, 30_000);

  it('B를 연 뒤 앱에서 닿는 것에 A 문서·A 장면·A 메시·A만의 배열이 없다(엄격 — 걸음은 B 배열에는 닿는다)', () => {
    const r = audited();
    expect(r.strict).toEqual([]);
    expect(r.reachB).toBeGreaterThan(0);
  });

  it('A만의 작은 몫(측정 짝·간섭 결과·손질·측정 기록·질량 속성 등)에도 닿지 않는다', () => {
    expect(audited().small).toEqual([]);
  });

  it('겉으로(닫힌 함수가 쥐는 것): 패널 물리 속성·간섭 묶음은 지금 화면에 붙어 있거나 없고, 검사 워커는 없고, 해석 워커 본문은 A 요청 번호에 곡면 정의 null·적분 응답 없음', async () => {
    const p = inner.panel;
    expect([p.physView === null || p.physView.el.isConnected, p.interferenceEl === null || p.interferenceEl.isConnected, inner.checkWorker]).toEqual([true, true, null]);
    const ids = inner.client.worker!.parses;
    const idA = ids[0]!;
    const got: Msg[] = [];
    tap = got;
    try {
      await parseCtx.onmessage!({ data: { id: idA, type: 'surfaces' } });
      await parseCtx.onmessage!({ data: { id: idA, type: 'props' } });
    } finally {
      tap = null;
    }
    expect([ids.length, got]).toEqual([2, [{ id: idA, type: 'surfaces', data: null }]]);
  });

  it('코어 몫(보고만): 뷰어 안을 같은 걸음으로 — A 장면·배열에 닿은 수를 적는다(단언 없음 — 걸음이 돌았는지만)', () => {
    const r = audited();
    expect([r.app.seen.size > 1, r.core.seen.size > 1]).toEqual([true, true]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
