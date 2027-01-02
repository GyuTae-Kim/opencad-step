// @vitest-environment jsdom
/**
 * 257차(재발 막기): 내보내기·복사 실패 견딤 — 사용자가 그림 저장·파일 내보내기·표(CSV) 복사·보기 링크 복사·분해 손질 내보내기를 눌렀는데 브라우저가 거절하거나
 * 실패해도(그림 만들기 — 캔버스 toBlob이 null을 주거나 던짐·화면 밖 그림 한도·문맥 잃음, 복사 — navigator.clipboard가 없음(보안 문맥이 아님·액자)·writeText가
 * NotAllowedError로 거절, 내려받기 — URL.createObjectURL이 던짐(메모리)·아주 큰 모형의 STL 버퍼·OBJ 글이 RangeError) 앱은 (가) 잡히지 않은 예외·약속 거부 0,
 * (나) 알아볼 실패 글(이미 있는 「그림을 저장하지 못했습니다: {0}」 꼴 — 성공 알림이 실패 때 뜨면 어김), (다) 바쁨·덮개가 남지 않고 다시 누르면 됨, (라) 분석 기록
 * (trackExport)은 건넸을 때만, (마) 만든 임시 주소는 쓴 뒤 거둠(리드가 적어 둔 기준).
 * - 감사 표(README 개발 절 257차 문단·.runtime 표와 같은 id — X1~X9): src 전체 .ts에서 내보내기·복사 꼴을 파일마다 세어 표(SITES)와 같다 — 표 밖으로 새 자리가 생기면
 *   실패. 파일을 건네는 줄·클립보드 쓰기 줄은 바로 위 4줄 안에 try, 기록 줄은 표 그대로(건넨 뒤·건넸을 때만).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — storage256 꼴): 도구 막대 「내보내기」
 *   단추 → 메뉴 항목(큰 그림은 대화 상자 「저장」까지)을 눌러 본다. 메뉴는 앱이 부른 약속을 버리므로(`void`) 시험이 그 약속을 받아(앱 인스턴스에 감싼 함수) 끝과 거부를 본다.
 *   가짜: 캔버스 toBlob(null·던짐 — 화면 그림은 실제 코어 길), 뷰어 toBlob(큰 그림 — 화면 밖 그리기는 큰 버퍼라 가짜 뷰어로: null·거절·동기 던짐), 클립보드(없음·거절),
 *   URL.createObjectURL·revokeObjectURL(jsdom에 없다 — 던짐·센다), 내려받기 a.click(jsdom 이동 대신 이름만 센다), 공유 시트(손가락 기기 — 그만둠), 내보내기 조각의 STL·OBJ
 *   (RangeError — 큰 글·버퍼를 실제로 만들지 않는다), trackExport(센다). 끝나면 모두 거둬 원래대로(같은 조각의 다른 파일에 새지 않게).
 * - 임시 주소 거둠(4초 시계)은 누르는 동안만 가짜 시계(setTimeout)로 — 끝난 뒤 4초를 돌려 센다(ci-guard 13번: 기다림은 가짜 시계와 조건·상한).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(256차와 같은 목록). src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 내보내기 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { ExplodeAxis } from '../../src/app/explode';
import { tweakFileName } from '../../src/app/explodefile';
import { SAMPLE_NAME, stemName } from '../../src/app/files';
import { imageFileName } from '../../src/app/filename';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 가짜가 함께 쓰는 값(vi.mock 공장은 맨 위로 끌려 올라가므로 vi.hoisted) */
const H = vi.hoisted(() => ({ tracked: [] as string[], fail: { stl: false, obj: false } }));

// 분석 기록: 보낸 형식만 센다(site-kit trackExport는 send 한 줄 — 보고만)
vi.mock('opencad-site-kit/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('opencad-site-kit/analytics')>()),
  trackExport: (format: string) => void H.tracked.push(format),
}));
// 내보내기 조각: 아주 큰 모형의 STL 버퍼·OBJ 글이 던지는 RangeError를 가짜로(큰 버퍼·글을 만들지 않는다), 끄면 실제 함수
vi.mock('../../src/app/export', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/export')>();
  return {
    ...m,
    meshesToStl: (...a: Parameters<typeof m.meshesToStl>) => {
      if (H.fail.stl) throw new RangeError('Array buffer allocation failed');
      return m.meshesToStl(...a);
    },
    meshesToObj: (...a: Parameters<typeof m.meshesToObj>) => {
      if (H.fail.obj) throw new RangeError('Invalid string length');
      return m.meshesToObj(...a);
    },
  };
});

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);

const APP = 'src/app/app.ts';
const TOOL = 'src/app/explodetool.ts';
const RECENT = 'src/app/recent.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 세는 꼴(차례 그대로 SITES의 수) */
const KINDS: [name: string, re: RegExp][] = [
  ['toBlob(', /\.toBlob\(/g],
  ['clipboard.writeText(', /\bclipboard\.writeText\(/g],
  ['createObjectURL(', /\bcreateObjectURL\(/g],
  ['revokeObjectURL(', /\brevokeObjectURL\(/g],
  ['trackExport(', /\btrackExport\(/g],
  ['deliver(', /\bdeliver\(/g],
  ['new Blob(', /\bnew Blob\(/g],
  ['.share(', /\.share\(/g],
];
/**
 * 파일 → [toBlob, clipboard.writeText, createObjectURL, revokeObjectURL, trackExport, deliver, new Blob, share] — 257차 표.
 * 리드 셈은 toBlob·writeText·createObjectURL·trackExport 넷만 셌다 — 파일을 건네는 deliver(정의 하나 + 부름 다섯: PNG·큰 PNG·STL/OBJ·복사 실패 뒤 파일·분해 손질 도구에
 * 넘기는 줄은 `deliver: (b, name) => this.deliver(b, name)`)와 분해 손질 도구의 건네기(explodetool — 꼴 정의 하나 + 부름 하나)도 넣었다. recent.ts의 new Blob은 저장소 읽기(셈 밖)
 * — 314차: 지우기 전에 읽어 둔 되돌리기용 바이트 사본(keep — undo314)도 저장소 꼴이라 셈 밖(1 → 2)
 * 파일 주소로 열기(openurl): 주소로 연 파일의 「파일 링크 복사」(copyFileLink — 링크 글만, 통계 기록 없음)가 클립보드 쓰기 셋째(2 → 3)
 * 공유용 HTML로 저장(sharehtml): saveShareHtml이 건네기(deliver) 하나·기록(trackExport html) 하나, load가 예제·주소 바이트를 붙잡는 Blob 하나(new Blob — 해석에 넘기기 전 원본),
 * 규격 부품 CAD 쪽 STEP 받기 기록(trackExport step) 하나
 * 553차 부품표 CSV(saveBomCsv): 기록 · 건네기 · Blob 하나씩(6 → 7, 7 → 8, 4 → 5)
 */
const SITES: Record<string, number[]> = {
  // 556차: STL·OBJ·GLB의 Blob을 한 줄에서(5 → 4)
  [APP]: [2, 3, 1, 1, 7, 8, 4, 1],
  [TOOL]: [0, 0, 0, 0, 0, 2, 1, 0],
  [RECENT]: [0, 0, 0, 0, 0, 0, 2, 0],
  // 566차: 지금 문서를 다시 읽은 바이트를 견주기 워커에 넘기는 Blob(내보내기가 아니다)
  'src/app/compareview.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // 589차: 고른 부품의 STEP — 워커가 만든 파일(한 파일로 · 하나만 골랐을 때)과, 원본을 다시 읽은 바이트를 워커에 넘기는 Blob. 건네기는 saveDxf(app.ts)가 한다
  'src/app/stepjob.ts': [0, 0, 0, 0, 0, 0, 2, 0],
  'src/app/stepsave.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // 625차: 정보를 지운 STEP — 같은 꼴(워커가 만든 파일 · 원본을 다시 읽은 바이트). 이름 표까지 건네기는 saveDxf(app.ts)
  'src/app/scrubjob.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  'src/app/scrubview.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // 605차: 고른 자세의 STL — 건네기와 기록은 saveDxf(app.ts)
  'src/app/printpaper.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // 595차: 지금 문서를 다시 읽은 바이트를 견주기 워커에 넘기는 Blob(내보내기가 아니다)
  'src/app/revisefield.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // 617차: 지금 문서를 다시 읽은 바이트를 전에 만든 부품 찾기의 워커에 넘기는 Blob(내보내기가 아니다)
  'src/app/madeview.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 결과 Blob(make.ts — 워커가 준 STL·OBJ 바이트), 내려받기·ZIP 저장(tool.ts — 임시 주소 만들고 거둠·trackExport 하나: 파일 하나·ZIP이 함께 쓰는 track — 556차, 통계에 갈래가 없는 GLB는 남기지 않는다),
  // ZIP 쓰기(zip.ts — deflate에 넘길 Blob·조각을 묶은 ZIP Blob)
  'src/convert/make.ts': [0, 0, 0, 0, 0, 0, 1, 0],
  'src/convert/tool.ts': [0, 0, 1, 1, 1, 0, 0, 0],
  'src/convert/zip.ts': [0, 0, 0, 0, 0, 0, 2, 0],
  // 규격 부품 CAD 쪽(앱 밖 다른 쪽): 내려받기(saveBlob — STEP STL 변환 쪽과 같은 꼴: 임시 주소 만들고 거둠), STEP·DXF 받기 trackExport('step')·('dxf') 둘(site-kit #41부터 공용 형식에 step),
  // 만든 글을 담는 Blob 둘(STEP — 받기·3D 뷰어 넘기기가 함께 쓰는 stepFile, DXF)
  'src/parts/page.ts': [0, 0, 1, 1, 2, 0, 2, 0],
};

describe('257차 감사 표(소스 글): 내보내기·복사 자리', () => {
  it('내보내기·복사 꼴을 파일마다 센 수가 표(SITES)와 같다(표 밖 새 자리면 실패), 클립보드는 writeText뿐(ClipboardItem·execCommand 0)', () => {
    const got: Record<string, number[]> = {};
    for (const [f, text] of SRC) {
      const n = KINDS.map(([, re]) => [...text.matchAll(re)].length);
      if (n.some(Boolean)) got[f] = n;
    }
    expect(got).toEqual(SITES);
    expect(SRC.filter(([, t]) => /\bClipboardItem\b|execCommand\(|\btoDataURL\(/.test(t)).map(([f]) => f)).toEqual(['src/app/shot.ts']); // 598차: PDF에 넣을 그림의 JPEG 바이트(클립보드도 내려받기도 아니다)
  });

  it('파일을 건네는 줄(this.deliver·host.deliver 부름)과 클립보드 쓰기 줄은 바로 위 4줄 안에 try(던지면 실패 알림 길로), 분해 손질 도구에 넘기는 줄은 뺀다', () => {
    const calls: string[] = [];
    const bad: string[] = [];
    for (const [f, t] of SRC) {
      const lines = t.split('\n');
      lines.forEach((l, i) => {
        if (!/\b(this|host)\.deliver\(|\bclipboard\.writeText\(/.test(l) || /deliver: \(/.test(l)) return;
        calls.push(`${f}:${l.trim().slice(0, 40)}`);
        if (!lines.slice(Math.max(0, i - 4), i + 1).some((x) => /\btry \{/.test(x))) bad.push(`${f}:${i + 1} ${l.trim()}`);
      });
    }
    // 파일 주소로 열기(openurl): 파일 링크 복사의 writeText 하나 더(7 → 8). 공유용 HTML로 저장의 deliver 하나 더(8 → 9 — 같은 try 안)
    // 553차: 부품표 CSV의 deliver 하나 더(9 → 10)
    expect(calls).toHaveLength(10);
    expect(bad).toEqual([]);
  });

  it('257차 고침 줄: 실패 알림 틀 「파일로 내보내지 못했습니다: {0}」(STL·OBJ·복사 뒤 파일·분해 손질), 기록은 건넨 뒤·건넸을 때만(표 그대로)', () => {
    const app = textOf(APP);
    // 267차: 까닭은 failReason(메모리 꼴은 알기 쉬운 메모리 글 — lowmem267, 그 밖은 errorText 그대로)
    expect([
      app.includes('function exportFailed(e: unknown): string {\n  return `파일로 내보내지 못했습니다: ${failReason(e)}`;'),
      app.match(/this\.toast\(exportFailed\(e\), 'error'\);/g)?.length,
      textOf(TOOL).includes("this.host.toast(`파일로 내보내지 못했습니다: ${failReason(e)}`, 'error');"),
    ]).toEqual([true, 3, true]);
    expect(app.split('\n').flatMap((l) => (/\btrackExport\(/.test(l) && !/^\s*import /.test(l) ? [l.trim()] : []))).toEqual([
      "trackExport('png');",
      "trackExport('png');",
      // 556차: GLB는 통계의 공용 형식에 없어 남기지 않는다
      "if (format !== 'glb') trackExport(format);",
      "if (ok) trackExport('csv');",
      "if (ok) trackExport('csv');",
      // 553차 부품표 CSV: 건넨 뒤(취소 아님)
      "trackExport('csv');",
      // 공유용 HTML로 저장(sharehtml): 건넨 뒤(취소 아님)
      "trackExport('html');",
    ]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 앱이 임시 주소를 거두는 시계(app.ts deliver — 4초) */
const REVOKE_MS = 4_000;
const STEM = stemName(SAMPLE_NAME);
/** 상한을 재는 실제 시계(누르는 동안 앱 시계만 가짜) */
const realSetTimeout = globalThis.setTimeout.bind(globalThis) as (f: () => void, ms: number) => unknown;
const realClearTimeout = globalThis.clearTimeout.bind(globalThis) as (id: unknown) => void;

/** 해석 워커 대신(화면 쪽 — storage256 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 가짜 캔버스 toBlob(화면 그림 — 실제 코어가 부름): ok — 작은 PNG, null — 캔버스가 너무 큼, throw — SecurityError(오염된 캔버스) */
const shot = { mode: 'ok' as 'ok' | 'null' | 'throw' };
const TAINTED = new DOMException("Failed to execute 'toBlob' on 'HTMLCanvasElement': Tainted canvases may not be exported.", 'SecurityError');
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
/** 가짜 클립보드: ok — 받은 글을 둔다, denied — writeText가 NotAllowedError로 거절(권한·문서에 초점 없음), none — navigator.clipboard 없음(보안 문맥이 아님·액자) */
const clip = { mode: 'ok' as 'ok' | 'denied' | 'none', text: null as string | null };
const DENIED = new DOMException('Write permission denied.', 'NotAllowedError');
/** 가짜 임시 주소: throw — 메모리(던짐), Blob이 아니면 브라우저처럼 TypeError. 만든 것·거둔 것·내려받은 이름을 센다 */
const urls = { mode: 'ok' as 'ok' | 'throw', made: [] as string[], revoked: [] as string[], n: 0, downloads: [] as string[] };
const NO_MEMORY = new Error('Out of memory');
/** 267차: 메모리 꼴 까닭(큰 버퍼·글·임시 주소)의 알림 글 — protocol.ts failReason(전에는 영어 원문 그대로) */
const MEMORY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';
const NOT_BLOB = new TypeError("Failed to execute 'createObjectURL' on 'URL': Overload resolution failed.");

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  viewer: { toBlob: unknown; snapshotSize(o: { scale: number }): { width: number; height: number } } | null;
  coarse: { matches: boolean } | null;
  imageOpts: { scale: number; transparent: boolean; overlays: boolean };
  loadExplode(): Promise<unknown>;
  explodeUi: { plan(d: unknown, mode: string, axis: ExplodeAxis, view: unknown): { units: Map<string, { token?: string; level?: number }> } } | null;
  tweakTool: { of(d: unknown): { replace(axis: ExplodeAxis, e: [string, number[]][]): boolean }; exportFile(): Promise<boolean> } | null;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 메뉴가 버리는 약속을 받으려고 감싸는 앱 함수(메뉴 항목·대화 상자 「저장」이 부르는 것) */
const WRAPPED = ['savePng', 'saveImage', 'exportMesh', 'copyMeasureCsv', 'copyPmiCsv', 'copyViewLink'] as const;

describe('257차 실제 앱: 그림 저장·내보내기·복사가 실패해도 알리고 다시 누를 수 있다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const calls: Promise<unknown>[] = [];
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    toBlob: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob'),
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
    href: location.href,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(256차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 마우스 기기)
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
    Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
      configurable: true,
      writable: true,
      value(this: HTMLCanvasElement, cb: (b: Blob | null) => void, type?: string): void {
        if (shot.mode === 'throw') throw TAINTED;
        const b = shot.mode === 'null' ? null : new Blob([PNG], { type: type ?? 'image/png' });
        queueMicrotask(() => cb(b));
      },
    });
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) urls.downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(b: unknown): string {
        if (!(b instanceof Blob)) throw NOT_BLOB;
        if (urls.mode === 'throw') throw NO_MEMORY;
        const u = `blob:fake-${++urls.n}`;
        urls.made.push(u);
        return u;
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: (u: string) => void urls.revoked.push(u) });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () =>
        clip.mode === 'none'
          ? undefined
          : { writeText: (t: string): Promise<void> => (clip.mode === 'denied' ? Promise.reject(DENIED) : ((clip.text = t), Promise.resolve())) },
    });
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    // 메뉴가 버리는 약속(`void this.savePng()` 등)을 받는다 — 앱 인스턴스에 같은 이름으로(원래 함수를 그대로 부른다)
    const own = app as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const proto = StepApp.prototype as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    for (const k of WRAPPED)
      own[k] = (...a: unknown[]) => {
        const p = proto[k]!.apply(app, a);
        calls.push(p);
        return p;
      };
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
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
    // 가짜를 거둬 원래대로(같은 조각의 다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLCanvasElement.prototype, 'toBlob', saved.toBlob);
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    put(navigator, 'clipboard', saved.clipboard);
    history.replaceState(history.state, '', saved.href);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 [종류, 글](차례 그대로) */
  const shown = (): [string, string][] =>
    [...toasts().children].map((t) => [['info', 'warn', 'error'].find((k) => t.classList.contains(k)) ?? '?', t.querySelector(':scope > span')?.textContent ?? '']);
  /** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
  const idle = (): unknown[] => [app.loading, inner.busyEl.hidden, inner.client.busy];
  const IDLE = [null, true, false];

  /** 도구 막대 「내보내기」 단추 → 메뉴 항목을 누른다(사용자 길 그대로) */
  function menuItem(label: string): void {
    root.querySelector<HTMLButtonElement>('nav.toolbar button[data-tool="image"]')!.click();
    const b = [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-label')?.textContent === label);
    expect([label, !!b, b?.disabled]).toEqual([label, true, false]);
    b!.click();
  }
  /** 큰 그림: 메뉴 항목 → 대화 상자 「저장」 */
  function bigImage(): void {
    menuItem('PNG 크게·투명 배경…');
    const save = document.querySelector<HTMLButtonElement>('.dlg-actions .btn.primary');
    expect(!!save).toBe(true);
    save!.click();
  }

  interface Pressed {
    /** 앱 함수의 끝(fulfilled — 거부면 앱에서는 잡히지 않은 거부) */
    settled: string[];
    toasts: [string, string][];
    tracked: string[];
    downloads: string[];
    /** [만든 임시 주소 수, 4초 전 거둔 수, 4초 뒤 거둔 수] */
    urls: [number, number, number];
    idle: unknown[];
  }
  /** 한 번 누르기: 알림·기록·주소를 비우고, 누르는 동안 setTimeout만 가짜 시계 — 앱 약속이 끝나면 4초를 돌려 거둠을 센다 */
  async function press(act: () => void): Promise<Pressed> {
    toasts().replaceChildren();
    H.tracked.length = 0;
    urls.made = [];
    urls.revoked = [];
    urls.downloads = [];
    clip.text = null;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let limit: unknown;
    try {
      act();
      const list = calls.splice(0);
      expect(list.length).toBe(1);
      // 상한은 실제 시계로(앱 시계만 가짜)
      const done = await Promise.race([Promise.allSettled(list), new Promise<null>((r) => (limit = realSetTimeout(() => r(null), LIMIT_MS)))]);
      realClearTimeout(limit);
      expect(done, '앱 함수가 상한 안에 끝나지 않음').not.toBeNull();
      const out: Pressed = {
        settled: done!.map((s) => (s.status === 'fulfilled' ? 'fulfilled' : `rejected: ${errorText(s.reason)}`)),
        toasts: shown(),
        tracked: [...H.tracked],
        downloads: [...urls.downloads],
        urls: [urls.made.length, urls.revoked.length, 0],
        idle: idle(),
      };
      vi.advanceTimersByTime(REVOKE_MS);
      out.urls[2] = urls.made.filter((u) => urls.revoked.includes(u)).length;
      return out;
    } finally {
      vi.useRealTimers();
      closeMenu();
      closeDialog();
    }
  }
  const OK = ['fulfilled'];
  /** 실패: 끝은 이루어지고, 알림 하나, 기록·내려받기·임시 주소 0, 앱은 쉼 */
  const failed = (toast: [string, string]): Pressed => ({ settled: OK, toasts: [toast], tracked: [], downloads: [], urls: [0, 0, 0], idle: IDLE });

  it('PNG 그림(X1 — 실제 코어 화면 그림): 캔버스 toBlob이 null·던짐, 임시 주소가 던짐이면 「그림을 저장하지 못했습니다: …」 하나·기록 0, 되면 저장 알림·기록 png·주소를 4초 뒤 거둠', async () => {
    // 336차(WCAG 3.1.2): 틀 끝 자리의 날 오류 글(영어 예외 문구)은 lang="en" 마디 — 앞 글 끝 FSI·마디 뒤 PDI(번역층이 그 자리를 갇힌 값으로 끼움 — warnparts.ts)
    const IMAGE_FAIL = (e: unknown): [string, string] => ['error', `그림을 저장하지 못했습니다: ${String.fromCharCode(0x2068)}${errorText(e)}${String.fromCharCode(0x2069)}`];
    shot.mode = 'null';
    expect(await press(() => menuItem('PNG 그림'))).toEqual(failed(['error', '그림을 저장하지 못했습니다: 그림을 만들지 못했습니다']));
    shot.mode = 'throw';
    expect(await press(() => menuItem('PNG 그림'))).toEqual(failed(IMAGE_FAIL(TAINTED)));
    shot.mode = 'ok';
    urls.mode = 'throw';
    expect(await press(() => menuItem('PNG 그림'))).toEqual(failed(['error', `그림을 저장하지 못했습니다: ${MEMORY}`]));
    urls.mode = 'ok';
    // 다시 누르면 된다(다)
    expect(await press(() => menuItem('PNG 그림'))).toEqual({
      settled: OK,
      toasts: [['info', '지금 화면을 PNG로 저장했습니다.']],
      tracked: ['png'],
      downloads: [`${STEM}.png`],
      urls: [1, 0, 1],
      idle: IDLE,
    });
  });

  it('PNG 크게·투명 배경(X2 — 가짜 뷰어 toBlob): null(계약 밖)·거절(그림 한도)·동기 던짐이면 같은 실패 알림·기록 0, 되면 화소 수 알림·기록 png·주소 거둠', async () => {
    const v = inner.viewer!;
    const big = { mode: 'null' as 'null' | 'reject' | 'throw' | 'ok' };
    const LIMIT = new Error('그림을 만들지 못했습니다(3200×2400)');
    const LOST = new Error('3D 보기 문맥이 없어 그림을 만들 수 없습니다');
    Object.defineProperty(v, 'toBlob', {
      configurable: true,
      writable: true,
      value: (): Promise<Blob | null> => {
        if (big.mode === 'throw') throw LOST;
        return big.mode === 'reject' ? Promise.reject(LIMIT) : Promise.resolve(big.mode === 'null' ? null : new Blob([PNG], { type: 'image/png' }));
      },
    });
    try {
      // 336차: 날 오류 글은 lang="en" 마디(앞 글 끝 FSI·마디 뒤 PDI)
      expect(await press(bigImage)).toEqual(failed(['error', `그림을 저장하지 못했습니다: ${String.fromCharCode(0x2068)}${errorText(NOT_BLOB)}${String.fromCharCode(0x2069)}`]));
      big.mode = 'reject';
      expect(await press(bigImage)).toEqual(failed(['error', '그림을 저장하지 못했습니다: 그림을 만들지 못했습니다(3200×2400)']));
      big.mode = 'throw';
      expect(await press(bigImage)).toEqual(failed(['error', '그림을 저장하지 못했습니다: 3D 보기 문맥이 없어 그림을 만들 수 없습니다']));
      big.mode = 'ok';
      const o = inner.imageOpts;
      const size = v.snapshotSize({ scale: o.scale });
      expect(await press(bigImage)).toEqual({
        settled: OK,
        toasts: [['info', `PNG를 저장했습니다(${size.width} × ${size.height} 화소).`]],
        tracked: ['png'],
        downloads: [imageFileName(STEM, o)],
        urls: [1, 0, 1],
        idle: IDLE,
      });
      // 544차: 덧그림 「형상만」은 그리는 동안만 격자를 끄고 되돌린다(격자를 끈 화면은 끈 채, 그리다 던져도 되돌림) — 「담기」는 화면 격자 그대로
      const gv = v as unknown as { toBlob(): Promise<Blob | null>; gridVisible: boolean; setGridVisible(on: boolean): void };
      const seen: boolean[] = [];
      const make = gv.toBlob;
      gv.toBlob = () => (seen.push(gv.gridVisible), make());
      const was: [boolean, Inner['imageOpts']] = [gv.gridVisible, inner.imageOpts];
      for (const [grid, overlays, mode] of [[true, true, 'ok'], [true, false, 'ok'], [true, false, 'throw'], [false, false, 'ok']] as const) {
        gv.setGridVisible(grid);
        inner.imageOpts = { scale: 1, transparent: true, overlays };
        big.mode = mode;
        await press(bigImage);
        seen.push(gv.gridVisible);
      }
      gv.setGridVisible(was[0]);
      inner.imageOpts = was[1];
      expect(seen).toEqual([true, true, false, true, false, true, false, false]);
    } finally {
      Reflect.deleteProperty(v, 'toBlob');
    }
  });

  it('STL·OBJ(X4): 아주 큰 모형의 STL 버퍼·OBJ 글 RangeError, 임시 주소가 던짐이면 잡히지 않은 거부 없이 「파일로 내보내지 못했습니다: …」 하나·기록 0, 되면 내보냄 알림·기록 stl·주소 거둠', async () => {
    try {
      H.fail.stl = true;
      // 267차: 메모리 꼴 까닭은 영어 원문이 아니라 알기 쉬운 메모리 글(failReason)
      expect(await press(() => menuItem('STL — 보이는 것'))).toEqual(failed(['error', `파일로 내보내지 못했습니다: ${MEMORY}`]));
      H.fail.stl = false;
      H.fail.obj = true;
      expect(await press(() => menuItem('OBJ — 보이는 것'))).toEqual(failed(['error', `파일로 내보내지 못했습니다: ${MEMORY}`]));
      H.fail.obj = false;
      urls.mode = 'throw';
      expect(await press(() => menuItem('STL — 보이는 것'))).toEqual(failed(['error', `파일로 내보내지 못했습니다: ${MEMORY}`]));
    } finally {
      H.fail.stl = H.fail.obj = false;
      urls.mode = 'ok';
    }
    const got = await press(() => menuItem('STL — 보이는 것'));
    expect([got.settled, got.toasts.length, got.toasts[0]?.[0], /^STL로 내보냈습니다: 메시 [\d,]+개 · 삼각형 [\d,]+개 · 단위 mm\.$/.test(got.toasts[0]?.[1] ?? '')]).toEqual([OK, 1, 'info', true]);
    expect([got.tracked, got.downloads, got.urls, got.idle]).toEqual([['stl'], [`${STEM}.stl`], [1, 0, 1], IDLE]);
  });

  /** 측정 기록 한 줄(사용자가 잰 거리 — CSV 복사 항목을 켠다) */
  const measured = (): void => {
    const d = app.doc!;
    if (!d.measureLog.length) d.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 });
  };
  const CSV: [label: string, what: string, file: string][] = [
    ['측정 기록 CSV 복사', '측정 기록 CSV', `${STEM}-measure.csv`],
    ['PMI 표 CSV 복사', 'PMI 표 CSV', `${STEM}-pmi.csv`],
  ];

  it('CSV 복사(X5~X7): 클립보드가 되면 복사 알림·기록 csv, writeText 거절(NotAllowedError)·clipboard 없음이면 파일로 저장 알림(warn)·기록 csv·주소 거둠', async () => {
    measured();
    for (const [label, what, file] of CSV) {
      clip.mode = 'ok';
      const ok = await press(() => menuItem(label));
      expect([label, ok, clip.text?.startsWith('﻿')]).toEqual([
        label,
        { settled: OK, toasts: [['info', `${what}을(를) 클립보드에 복사했습니다.`]], tracked: ['csv'], downloads: [], urls: [0, 0, 0], idle: IDLE },
        true,
      ]);
      for (const mode of ['denied', 'none'] as const) {
        clip.mode = mode;
        expect([label, mode, await press(() => menuItem(label))]).toEqual([
          label,
          mode,
          { settled: OK, toasts: [['warn', `클립보드를 쓸 수 없어 ${what}을(를) 파일로 저장했습니다.`]], tracked: ['csv'], downloads: [file], urls: [1, 0, 1], idle: IDLE },
        ]);
      }
    }
    clip.mode = 'ok';
  });

  it('CSV 복사(X5~X7): 클립보드도 파일도 안 되면(임시 주소 던짐) 잡히지 않은 거부 없이 실패 알림 하나·기록 0, 손가락 기기 공유를 그만두면 「파일로 저장했습니다」·기록 없음', async () => {
    measured();
    const nav = navigator as unknown as Record<string, unknown>;
    const coarse = inner.coarse;
    try {
      clip.mode = 'denied';
      for (const [label] of CSV) {
        urls.mode = 'throw';
        expect([label, await press(() => menuItem(label))]).toEqual([label, failed(['error', `파일로 내보내지 못했습니다: ${MEMORY}`])]);
        urls.mode = 'ok';
        // 손가락 기기: 클립보드가 안 되면 공유 시트 — 그만두면(AbortError) 아무것도 건네지 않았다
        inner.coarse = { matches: true };
        nav.share = (): Promise<void> => Promise.reject(new DOMException('Share canceled.', 'AbortError'));
        nav.canShare = (): boolean => true;
        expect([label, await press(() => menuItem(label))]).toEqual([label, { settled: OK, toasts: [], tracked: [], downloads: [], urls: [0, 0, 0], idle: IDLE }]);
        inner.coarse = coarse;
        Reflect.deleteProperty(nav, 'share');
        Reflect.deleteProperty(nav, 'canShare');
      }
    } finally {
      urls.mode = 'ok';
      clip.mode = 'ok';
      inner.coarse = coarse;
      Reflect.deleteProperty(nav, 'share');
      Reflect.deleteProperty(nav, 'canShare');
    }
  });

  it('보기 링크 복사(X8): 되면 복사 알림·클립보드에 주소, writeText 거절·clipboard 없음이면 주소 막대에 넣었다는 알림(warn)·주소 막대가 그 링크 — 기록·임시 주소 0', async () => {
    clip.mode = 'ok';
    const ok = await press(() => menuItem('보기 링크 복사'));
    const link = clip.text;
    expect([ok, typeof link === 'string' && link.startsWith(location.origin) && link !== saved.href]).toEqual([
      { settled: OK, toasts: [['info', '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).']], tracked: [], downloads: [], urls: [0, 0, 0], idle: IDLE },
      true,
    ]);
    try {
      for (const mode of ['denied', 'none'] as const) {
        clip.mode = mode;
        history.replaceState(history.state, '', saved.href);
        expect([mode, await press(() => menuItem('보기 링크 복사')), location.href === link]).toEqual([
          mode,
          { settled: OK, toasts: [['warn', '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.']], tracked: [], downloads: [], urls: [0, 0, 0], idle: IDLE },
          true,
        ]);
      }
    } finally {
      clip.mode = 'ok';
      history.replaceState(history.state, '', saved.href);
    }
  });

  it('분해 손질 JSON(X9 — 분해 막대 「손질 내보내기」가 부르는 exportFile): 임시 주소가 던지면 잡히지 않은 거부 없이 같은 실패 알림·false, 되면 내보냄 알림·주소 거둠', async () => {
    await inner.loadExplode();
    app.toggleExplode(true);
    await settle();
    try {
      const d = app.doc!;
      const tool = inner.tweakTool!;
      const plan = inner.explodeUi!.plan(d, app.explodeMode, app.explodeAxis, app.explodeView);
      const token = [...plan.units.values()].find((u) => u.token && u.level)?.token;
      expect(!!token).toBe(true);
      expect(tool.of(d).replace(app.explodeAxis, [[token!, [1, 2, 3]]])).toBe(true);
      let ok: boolean | undefined;
      urls.mode = 'throw';
      // 메뉴가 부르는 길 그대로(약속은 메뉴가 버린다 — 시험이 받는다)
      const run = (): void => void calls.push(tool.exportFile().then((v) => (ok = v)));
      expect([await press(run), ok]).toEqual([failed(['error', `파일로 내보내지 못했습니다: ${MEMORY}`]), false]);
      urls.mode = 'ok';
      ok = undefined;
      expect([await press(run), ok]).toEqual([
        { settled: OK, toasts: [['info', '분해 손질을 파일로 내보냈습니다(방향 1개 · 손질 1개).']], tracked: [], downloads: [tweakFileName(STEM)], urls: [1, 0, 1], idle: IDLE },
        true,
      ]);
    } finally {
      urls.mode = 'ok';
      app.toggleExplode(false);
      await settle();
    }
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
