// @vitest-environment jsdom
/**
 * 340차(보이지 않는 글자 감사 — NC 329차와 같은 주제, 재발 막기):
 * ㉠ 앱이 화면에만 더하는 표시 글자(파일 글 가둠 FSI U+2068·PDI U+2069 — ftext.ts isolateText·clipText(339차 bidiEdges 짝 맞춤), 제어 글자 그림 U+2400~U+2421 — clipText)가
 *   값(그림 저장·OBJ 내려받기 이름과 OBJ 글, 측정·PMI CSV·보기 링크 클립보드 글, 최근 문서 기록 이름·id, 언어를 바꾼 뒤 번역층이 다시 읽은 document.title)으로 새지 않는지.
 *   고치기 전부터 새는 길 0 — 값은 모두 원문(d.name·파일 글)에서 만든다(.runtime/r340 값 자리 표 22).
 * ㉡ 파일·ZIP 항목 이름의 보이지 않는 글자(U+200B·U+200D·U+200E·U+2060·U+00AD·U+FEFF·끝 빈칸·U+00A0)가 확장자·형식 판정을 깨는지 — 깨졌다: 그런 이름의 STEP·압축 STEP 항목만
 *   든 ZIP은 「ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다」로 거절(STEP-XML 항목은 STEP-XML 안내 대신 같은 거절), 여러 파일을 놓으면(끌어 놓기·연결 프로그램·넣은 쪽) 그 STEP 파일을
 *   고르지 못하고 첫 파일을 열다 거절 → archive.ts kindName(판정에 쓰는 이름에서만 그 글자들과 끝 빈칸을 뺌 — NC 329차 payload.ts kindName 꼴)을 isStepXmlName·unpackStep 항목 판정·
 *   files.ts isStepName·isPackedStepName이 쓴다. 문서 이름·최근 문서·저장 이름·ZIP 항목 이름·알림 글은 원문 그대로(새 원문 0). 한 파일 열기는 전에도 앞부분 내용 판정으로 열렸다.
 * - 1부 조각: 이름 판정(STEP 넷·압축 넷·STEP-XML 둘, 아닌 이름 일곱)과 ZIP 항목 고르기(unpackStep).
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수 뒤 파일 글 칸을 이름으로 바꿈 — bidi339 꼴, 최근 문서는 메모리 저장).
 * 결정 거리(사용자 — 시험하지 않음): 보이지 않는 글자만 다른 이름을 같은 최근 문서로 볼지·찾기 칸이 건너뛸지·보이지 않는 글자뿐인 이름을 빈 이름으로 볼지.
 * 공용 규칙 15번: 보이지 않는 글자·방향 글자는 String.fromCharCode로만. 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함.
 * 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { isOpenableName, isPackedStepName, isStepName, stemName } from '../../src/app/files';
import { safeFileName } from '../../src/app/filename';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { recentId, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { isStepXmlName, STEP_XML_MESSAGE, unpackStep } from '../../src/archive';
import { makeZip } from '../zipText';
import { fake2d, fakeGL } from './fakeview';

const C = (...codes: number[]): string => String.fromCharCode(...codes);
/** 보이지 않는 글자(공용 규칙 15번 — 날 글자 없이): 너비 없는 빈칸·잇개·왼쪽 표시·낱말 잇개·여린 붙임표·BOM·끊지 않는 빈칸 */
const [ZW, ZWJ, LRM, WJ, SHY, BOM, NBSP] = [C(0x200b), C(0x200d), C(0x200e), C(0x2060), C(0xad), C(0xfeff), C(0xa0)];
const [PDI, RLI, RLO] = [C(0x2069), C(0x2067), C(0x202e)];
/** 앱이 화면에만 더하는 표시 글자: 가둠 글자(LRI·RLI·FSI·PDI)·제어 글자 그림(U+2400~U+2421) */
const MARK = new RegExp(`[${C(0x2066)}-${C(0x2069)}${C(0x2400)}-${C(0x2421)}]`, 'g');
/** ㉠ 이름 다섯의 바탕(확장자 앞): ① 아랍 글자 ② U+202E ③ 닫지 않은 RLI(clipText가 끝에 PDI) ④ 짝 없는 PDI 뒤 RLO(PDI 앞에 FSI) ⑤ 제어 글자 U+0001(그림 U+2401) */
const BASES = [C(0x645, 0x62b, 0x627, 0x644), `a${RLO}gnp`, `x${RLI}y`, `x${PDI}${RLO}y`, `c${C(1)}d`] as const;
const NAMES5 = BASES.map((b) => `${b}.stp`);
/** ㉡ 확장자 뒤·앞·안에 보이지 않는 글자나 끝 빈칸이 든 이름 일곱 */
const ODD = (ext: string): string[] => [`a${ext}${ZW}`, `a${ext} `, `${BOM}a${ext}`, `a${SHY}b${ext}`, `a${ext}${ZWJ}`, `a${ext}${WJ}${NBSP}`, `a${ext}${LRM}`];
/** 메시지에서 보이게: ASCII·한글 밖 글자는 <코드> */
const show = (s: string): string =>
  JSON.stringify(
    [...s]
      .map((ch) => {
        const c = ch.codePointAt(0)!;
        return (c >= 0x20 && c < 0x7f) || (c >= 0xac00 && c <= 0xd7a3) ? ch : `<${c.toString(16)}>`;
      })
      .join(''),
  );
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const SAMPLE = enc(sampleStepText());
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/** 값 v에서 원문 이름(사용자 자료 — 셈 밖)을 긴 것부터 모두 뺀 뒤 남은 앱 표시 글자 */
function leaked(v: string, raws: Iterable<string>): string[] {
  let r = v;
  for (const n of [...raws].sort((a, b) => b.length - a.length)) r = r.split(n).join('');
  return r.match(MARK) ?? [];
}
const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// ───────────────────────── 1부 조각 ─────────────────────────

describe('340차 1부 조각: 보이지 않는 글자가 든 이름의 형식 판정(㉡)', () => {
  it('확장자 끝·앞·안에 보이지 않는 글자나 끝 빈칸이 있어도 STEP·압축 STEP·STEP-XML로 가리고, 다른 확장자·보이지 않는 글자뿐인 이름은 그대로 아니다', () => {
    const bad: string[] = [];
    for (const ext of ['.stp', '.step', '.p21', '.STEP'])
      for (const n of ODD(ext)) if (!isStepName(n) || isPackedStepName(n) || !isOpenableName(n)) bad.push(`${show(n)}: STEP으로 가리지 못함`);
    for (const ext of ['.stpz', '.stp.gz', '.zip', '.GZ'])
      for (const n of ODD(ext)) if (isStepName(n) || !isPackedStepName(n) || !isOpenableName(n)) bad.push(`${show(n)}: 압축 STEP으로 가리지 못함`);
    for (const n of [...ODD('.stpx'), ...ODD('.stpxz')]) if (!isStepXmlName(n)) bad.push(`${show(n)}: STEP-XML로 가리지 못함`);
    for (const n of [ZW, `${BOM}${ZW} `, `a${ZW}`, `a.txt${ZW}`, `a.step${ZW}.txt`, `a.dxf `, `a.st${ZW} p`])
      if (isOpenableName(n) || isStepXmlName(n)) bad.push(`${show(n)}: STEP이 아닌데 가림`);
    none(bad);
  });

  it('ZIP 항목 이름에 보이지 않는 글자·끝 빈칸이 있어도 그 STEP·압축 STEP 항목을 열고(항목 이름은 원문 — 앞 BOM은 TextDecoder가 이미 뺌), STEP-XML 항목만 든 ZIP은 STEP-XML 안내', async () => {
    const bad: string[] = [];
    const gz = new Uint8Array(gzipSync(SAMPLE));
    for (const n of [...ODD('.step'), ...ODD('.stp.gz')]) {
      const got = await unpackStep(makeZip([{ name: 'readme.txt', data: enc('hi') }, { name: n, data: n.includes('.gz') ? gz : SAMPLE }])).then(
        (u) => (u.entry === (n.startsWith(BOM) ? n.slice(1) : n) && same(u.bytes, SAMPLE) ? '열림' : `다른 항목 ${show(u.entry ?? '')}`),
        (e: unknown) => errorText(e),
      );
      if (got !== '열림') bad.push(`${show(n)}: ${got}`);
    }
    for (const n of ODD('.stpx')) {
      const msg = await unpackStep(makeZip([{ name: n, data: enc('<?xml version="1.0"?>') }])).then(
        () => '열림',
        (e: unknown) => errorText(e),
      );
      if (msg !== STEP_XML_MESSAGE) bad.push(`${show(n)}: ${msg}`);
    }
    none(bad);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

/** 해석 결과의 파일 글 칸(열쇠 이름 — 262차 filetext·339차 bidi339와 같다) */
const TEXT_KEYS = new Set(['name', 'productId', 'instance', 'description', 'plane', 'model', 'value', 'version', 'definition', 'material', 'densityText', 'group', 'items', 'timeStamp', 'author', 'organization', 'preprocessorVersion', 'originatingSystem', 'authorization', 'implementationLevel', 'schemas', 'schema', 'lengthUnit']);
/** 가짜 워커가 결과의 파일 글 칸을 바꿀 것(문서마다 앞에 정한다) */
const P = { to: null as ((s: string) => string) | null };
/** 앱에 흘린 원문 이름 모두(값에서 셈 밖 — 사용자 자료) */
const RAW = new Set<string>(NAMES5);
function rename(scene: unknown, to: (s: string) => string): void {
  const seen = new Set<object>();
  const swap = (v: unknown): unknown => (typeof v === 'string' ? to(v) : Array.isArray(v) ? v.map(swap) : v);
  const visit = (o: unknown): void => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o) || o instanceof ArrayBuffer) return;
    seen.add(o);
    if (Array.isArray(o)) return void o.forEach(visit);
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (TEXT_KEYS.has(k) && (typeof v === 'string' || Array.isArray(v))) rec[k] = swap(v);
      else visit(v);
    }
  };
  visit(scene);
}
/** 파일 글 칸 → 이름 다섯 바탕을 돌린 이름(같은 글은 같은 이름) */
const namer = (): ((s: string) => string) => {
  const memo = new Map<string, string>();
  return (s) => {
    let v = memo.get(s);
    if (v === undefined) {
      v = `${BASES[memo.size % BASES.length]}${memo.size}`;
      memo.set(s, v);
      RAW.add(v);
    }
    return v;
  };
};

/** 해석 워커 대신(262차 꼴 — 같은 해석 함수로 해석한 뒤 파일 글 칸을 바꿔 준다) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void this.onmessage?.({ data });
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (P.to) rename(result.scene, P.to);
            say({ id: m.id, type: 'done', result });
          },
          (e: unknown) => say({ id: m.id, type: 'error', message: errorText(e) }),
        );
      else if (m.type === 'surfaces') say({ id: m.id, type: 'surfaces', data: null });
      else if (m.type === 'props') say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 });
    }, 0);
  }
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 262차와 같음) */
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

/** 이 기기의 최근 문서 저장(메모리 — bfcache274 꼴) */
const disk = { list: new Map<string, RecentEntry>(), data: new Map<string, Blob>() };
const mem: RecentBackend = {
  entries: async () => [...disk.list.values()].map((e) => ({ ...e })),
  put: async (e, d) => {
    disk.list.set(e.id, { ...e });
    disk.data.set(e.id, d);
  },
  touch: async (e) => {
    if (disk.list.has(e.id)) disk.list.set(e.id, { ...e });
  },
  data: async (id) => disk.data.get(id) ?? null,
  remove: async (ids) => {
    for (const id of ids) {
      disk.list.delete(id);
      disk.data.delete(id);
    }
  },
  clear: async () => {
    disk.list.clear();
    disk.data.clear();
  },
};

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  viewer: object | null;
  recent: RecentStore;
  firstFile(files: File[]): File | undefined;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 최근 문서에 남기는 때(고정 — 진짜 시계를 읽지 않는다) */
const T = Date.UTC(2026, 11, 4, 6, 0);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
/** 앱이 건넨 값: 내려받기 이름(a download)·만든 Blob(임시 주소)·클립보드 글 */
const out = { downloads: [] as string[], blobs: [] as Blob[], clips: [] as string[] };
const readText = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(b);
  });

describe('340차 2부 실제 앱: 값에 앱 표시 글자가 새지 않고(㉠), 보이지 않는 글자가 든 이름도 연다(㉡)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어 메뉴가 받는 사전을 먼저(bidi339와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    await import('../../site/locales/en.json');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    // 내려받기(a download — jsdom 이동 대신 이름만)·임시 주소(jsdom에 없다 — Blob을 둔다)·클립보드(받은 글을 둔다)
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) out.downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (b: Blob): string => `blob:fake-${out.blobs.push(b)}` });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: (t: string): Promise<void> => (out.clips.push(t), Promise.resolve()) }) });
    history.replaceState(null, '', '/');
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem, () => T);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    document.documentElement.lang = 'ko';
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    put(navigator, 'clipboard', saved.clipboard);
    P.to = null;
    disk.list.clear();
    disk.data.clear();
  });

  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, bidi339와 같음) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }

  it('㉠ 이름 다섯으로 연 문서의 값 — 그림 저장·OBJ 이름(원문 줄기를 다듬은 그대로)과 OBJ 글, 측정·PMI CSV·보기 링크 클립보드 글, 최근 문서 기록에 앱이 더한 가둠 글자·제어 글자 그림이 없다', async () => {
    const bad: string[] = [];
    let pmi = 0;
    for (const name of NAMES5) {
      P.to = namer();
      out.downloads.length = 0;
      out.blobs.length = 0;
      out.clips.length = 0;
      expect([show(name), await app.openFile(fileOf(name, SAMPLE), true)]).toEqual([show(name), true]);
      await settle();
      const d = app.doc!;
      // 그림 저장은 가짜 뷰어 그림(exportname279 꼴), OBJ·CSV·보기 링크는 실제 길
      const v = inner.viewer!;
      Object.defineProperty(v, 'toBlob', { configurable: true, writable: true, value: () => Promise.resolve(new Blob([PNG], { type: 'image/png' })) });
      try {
        await app.savePng();
      } finally {
        Reflect.deleteProperty(v, 'toBlob');
      }
      await app.exportMesh('obj', 'visible');
      if (!d.measureLog.length) d.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 });
      await app.copyMeasureCsv();
      const before = out.clips.length;
      await app.copyPmiCsv();
      pmi += out.clips.length - before;
      await app.copyViewLink();
      await settle();
      const want = ['.png', '.obj'].map((t) => safeFileName(stemName(name), t));
      if (JSON.stringify(out.downloads) !== JSON.stringify(want)) bad.push(`${show(name)} 내려받기 이름 ${out.downloads.map(show).join(', ')} — 바람 ${want.map(show).join(', ')}`);
      const obj = out.blobs.find((b) => b.type === 'model/obj');
      if (!obj) bad.push(`${show(name)}: OBJ를 건네지 않음`);
      if (out.clips.length < 2) bad.push(`${show(name)}: 클립보드 글 ${out.clips.length}(측정 CSV·보기 링크 — 둘 이상이어야)`);
      const values: [string, string][] = [['OBJ 글', obj ? await readText(obj) : ''], ...out.clips.flatMap((c, i): [string, string][] => [[`클립보드 ${i + 1}`, c], [`클립보드 ${i + 1}(퍼센트 풀기)`, decode(c)]])];
      for (const [what, s] of values) {
        const m = leaked(s, RAW);
        if (m.length) bad.push(`${show(name)} ${what}: 앱 표시 글자 ${m.length}(${show([...new Set(m)].join(''))})`);
      }
      const id = recentId(name, SAMPLE.length);
      if (disk.list.get(id)?.name !== name || d.recentKey !== id) bad.push(`${show(name)} 최근 문서: ${show(disk.list.get(id)?.name ?? '없음')} · ${show(d.recentKey ?? '없음')}`);
    }
    none(bad);
    // PMI CSV(파일의 의미 PMI 이름·값 — 원문)를 적어도 한 번 건넸는지(예제 모형에 의미 PMI가 있다)
    expect(pmi).toBeGreaterThan(0);
    expect(uncaught).toEqual([]);
  }, 30_000);

  it('㉠ 제목: ③ 이름 문서의 document.title은 「{isolateText(이름)} - 앱 이름」 — 영어로 바꾸고 한국어로 돌아와도 번역층이 다시 읽은 제목에 가둠 글자가 쌓이지 않는다', async () => {
    P.to = null;
    const name = NAMES5[2]!;
    expect(await app.openFile(fileOf(name, SAMPLE), false)).toBe(true);
    await settle();
    const head = `${isolateText(name)} - `;
    const marks = (s: string): number => (s.match(MARK) ?? []).length;
    const titles: string[] = [document.title];
    for (const lang of ['en', 'ko']) {
      document.querySelector<HTMLButtonElement>(`.language-list [data-language="${lang}"]`)!.click();
      const end = Date.now() + 5_000;
      while (document.documentElement.lang !== lang && Date.now() < end) await settle();
      await settle();
      titles.push(document.title);
    }
    expect(document.documentElement.lang).toBe('ko');
    expect(titles.map((t) => [show(t), t.startsWith(head), marks(t) === marks(head)])).toEqual(titles.map((t) => [show(t), true, true]));
    expect([titles[2] === titles[0], titles[1] !== titles[0]]).toEqual([true, true]);
    expect(uncaught).toEqual([]);
  }, 20_000);

  it('㉡ 보이지 않는 글자가 붙은 이름: 바로 열고 문서 이름·최근 문서는 원문, 그런 이름의 STEP 항목만 든 ZIP도 열며, 여러 파일을 받으면(끌어 놓기·연결 프로그램·넣은 쪽) 그 STEP 파일을 고른다', async () => {
    P.to = null;
    const n = `a.step${ZW}`;
    const opened = await app.openFile(fileOf(n, SAMPLE), true);
    await settle();
    const kept = [app.doc?.name === n, disk.list.get(recentId(n, SAMPLE.length))?.name === n];
    const zipped = await app.openFile(fileOf('box.zip', makeZip([{ name: 'readme.txt', data: enc('hi') }, { name: `in.stp ${ZW}`, data: SAMPLE }])), false);
    await settle();
    const two = [fileOf('readme.txt', enc('hi')), fileOf(`b.stp${WJ} `, SAMPLE)];
    const pick = inner.firstFile(two);
    await settle();
    expect({ opened, kept, zipped, picked: pick === two[1] }).toEqual({ opened: true, kept: [true, true], zipped: true, picked: true });
    expect(uncaught).toEqual([]);
  }, 20_000);
});
