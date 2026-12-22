// @vitest-environment jsdom
/**
 * 461차: 여는 중 덮개의 「취소」는 그 전에 시작해 아직 기다리는 여는 입구도 버린다 — 최근 문서의 저장한 파일 읽기(openRecent)·공유 받기의 최근 목록 읽기
 * (openRecentId)·이름이 STEP이 아닌 파일의 앞부분 읽기(openFile). 고치기 전에는 cancel()이 여는 입구 차례(openSeq — 255차)를 올리지 않아, 덮개가 보이는
 * 열기(예제)를 「취소」해도 그 사이 누른 최근 문서가 읽은 뒤 열렸다(README 255차 「보고 둔 것」 줄 — 취소한 뒤 문서가 열림).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — latecb255 꼴).
 *   입구 기다림은 약속을 붙잡아 흉내(255차 틀): 덮개 열기(예제) → 입구 기다림 시작 → 「취소」 단추 → 기다림을 풀면 그 문서를 열지 않는다(문서·제목·덮개 그대로).
 * - 대조: 취소 없이 풀면 엶 · 취소 뒤 새로 누르면 엶 · 「취소」 두 번 뒤 바로 다시 열면 엶(reentry259 X5 꼴) · 덮개가 없으면 cancel은 돌아가 입구 기다림 그대로
 *   (「취소」 단추가 숨어 있고 Esc·뒤로 단추도 덮개가 있을 때만 cancel — 첫 줄 `if (!this.loading) return;`).
 * - 알림: 버린 입구는 말없이(이미 있던 `turn !== this.openSeq` 길) — 취소 알림 「열기를 취소했습니다.」 하나뿐(겹 알림 0).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(latecb255와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함(settle — latecb255와 같음).
 * src를 소스 글로 읽는다(ci-guard 12번 — cancel 몸을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { SAMPLE_NAME } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import type { RecentEntry, RecentRead } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const APP_TEXT = readFileSync(join(__dirname, '../../src/app/app.ts'), 'utf8');
const SAMPLE = new TextEncoder().encode(sampleStepText());
const CANCELLED = '열기를 취소했습니다.';

/** 해석 워커 대신(화면 쪽 — latecb255 꼴: 같은 해석 함수) */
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — latecb255와 같음). head를 주면 앞부분 읽기는 그 약속 */
function fileOf(name: string, bytes: Uint8Array, head?: Promise<ArrayBuffer>): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: () => head ?? Promise.resolve(bytes.slice(s, e).buffer) }),
  } as unknown as File;
}
const entry = (id: string): RecentEntry => ({ id, name: `${id}.stp`, size: SAMPLE.length, time: Date.now() });
/** 붙잡아 둔 약속과 놓는 함수 */
function held<T>(): { p: Promise<T>; give: (v: T) => void } {
  let give!: (v: T) => void;
  const p = new Promise<T>((r) => (give = r));
  return { p, give };
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  recent: { read: (id: string) => Promise<RecentRead>; list: () => Promise<RecentEntry[]> };
  openRecent(r: RecentEntry): Promise<boolean>;
  openRecentId(id: string): Promise<boolean>;
}

/** 붙잡은 입구 기다림 하나: 시작(열기 약속) · 풀기 · 열리면 붙는 문서 이름 */
interface Gate {
  start: () => Promise<boolean>;
  release: () => void;
  name: string;
}
/** 입구 꼴마다 붙잡는 법(id는 파일 이름 바탕 — 알림·제목에서 찾는다) */
type Entrance = (app: StepApp, inner: Inner, id: string) => Gate;

/** 최근 문서: 저장한 파일 읽기(recent.read)를 붙잡음 */
const RECENT: Entrance = (_app, inner, id) => {
  const r = held<RecentRead>();
  inner.recent.read = () => r.p;
  return { start: () => inner.openRecent(entry(id)), release: () => r.give({ kind: 'ok', file: fileOf(`${id}.stp`, SAMPLE) }), name: `${id}.stp` };
};
/** 공유 받기(?recent=): 최근 목록 읽기(recent.list)를 붙잡음 — 찾은 뒤 읽기는 곧바로 */
const SHARE: Entrance = (_app, inner, id) => {
  const l = held<RecentEntry[]>();
  inner.recent.list = () => l.p;
  inner.recent.read = async () => ({ kind: 'ok', file: fileOf(`${id}.stp`, SAMPLE) });
  return { start: () => inner.openRecentId(id), release: () => l.give([entry(id)]), name: `${id}.stp` };
};
/** 이름이 STEP이 아닌 파일: 앞부분 읽기(file.slice().arrayBuffer)를 붙잡음 — 내용은 STEP 글이라 풀면 연다 */
const HEAD: Entrance = (app, _inner, id) => {
  const h = held<ArrayBuffer>();
  return { start: () => app.openFile(fileOf(`${id}.dat`, SAMPLE, h.p), false), release: () => h.give(SAMPLE.slice(0, 64 * 1024).buffer), name: `${id}.dat` };
};

/** 덮개 열기(예제) 중 입구 기다림 → 「취소」 → 풀면 열지 않음 */
const CANCEL_CASES = [
  ['최근 문서의 저장한 파일 읽기', RECENT, 'c461-recent'],
  ['공유 받기의 최근 목록 읽기', SHARE, 'c461-share'],
  ['이름이 STEP이 아닌 파일의 앞부분 읽기', HEAD, 'c461-head'],
] as const;

/** 대조(최근 문서): 앞 「취소」 수 — 0이면 취소 없이 풀고, 1·2면 취소(2는 단추 두 번 + 시험 API 한 번) 뒤 새로 눌러 푼다. 모두 연다 */
const OPEN_CASES = [
  ['취소 없이 풀면 연다', 0, 'o461-none'],
  ['취소 뒤 새로 누르면 연다', 1, 'o461-after'],
  ['「취소」 두 번 뒤 바로 다시 누르면 연다(reentry259 X5 꼴)', 2, 'o461-twice'],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('461차 소스 꼴: cancel은 덮개가 있을 때만, 여는 차례(loadSeq)와 함께 여는 입구 차례(openSeq)도 올린다', () => {
  it('cancel 몸 — 첫 줄 돌아감(덮개 없음) 뒤 loadSeq·openSeq를 함께 올리고, 입구 넷의 견줌 줄은 그대로(다섯 — 556차 함께 공유한 파일 하나 더)', () => {
    expect(/\n {2}cancel\(\): void \{\s*if \(!this\.loading\) return;\s*this\.loadSeq\+\+;\s*(?:\/\/[^\n]*\n\s*)+this\.openSeq\+\+;\s*this\.abort\?\.abort\(\);/.test(APP_TEXT)).toBe(true);
    expect([...APP_TEXT.matchAll(/if \(turn !== this\.openSeq\) return false;/g)].length).toBe(5);
  });
});

describe('461차 실제 앱: 여는 중 「취소」 뒤 그 전에 시작한 입구 기다림이 끝나도 문서를 열지 않는다', () => {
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

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(latecb255와 같은 목록)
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, latecb255와 같음) */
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
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const count = (text: string): number => toastTexts().filter((t) => t.includes(text)).length;
  const cancelButton = (): HTMLButtonElement => inner.busyEl.querySelector<HTMLButtonElement>('button')!;
  /** 문서 하나를 연 채로(예제) 시작 — 연 문서 */
  async function base(): Promise<NonNullable<StepApp['doc']>> {
    if (!app.doc) {
      expect(await app.openSample()).toBe(true);
      await settle();
    }
    toasts().replaceChildren();
    return app.doc!;
  }
  /** 덮어쓴 저장소 읽기를 원형으로 */
  function restore(): void {
    Reflect.deleteProperty(inner.recent, 'read');
    Reflect.deleteProperty(inner.recent, 'list');
  }

  it.each(CANCEL_CASES)('예제를 여는 중 %s를 시작하고 「취소」를 누르면, 읽기가 끝나도 그 문서를 열지 않는다(취소 알림 하나·말없이 버림)', async (_what, how, id) => {
    const d = await base();
    try {
      const sample = app.openSample();
      expect([!!app.loading, inner.busyEl.hidden]).toEqual([true, false]);
      const gate = how(app, inner, id);
      const opened = gate.start();
      cancelButton().click();
      expect([app.loading, inner.busyEl.hidden]).toEqual([null, true]);
      gate.release();
      expect([await opened, await sample]).toEqual([false, false]);
      await settle();
      expect([app.doc === d, app.doc?.name, document.title.includes(gate.name), app.loading, inner.busyEl.hidden, inner.client.busy]).toEqual([true, SAMPLE_NAME, false, null, true, false]);
      expect([count(CANCELLED), toastTexts().filter((t) => t.includes(id))]).toEqual([1, []]);
    } finally {
      restore();
    }
  }, 20_000);

  it.each(OPEN_CASES)('대조 — 예제를 여는 중 최근 문서: %s', async (_what, cancels, id) => {
    await base();
    try {
      void app.openSample();
      expect(!!app.loading).toBe(true);
      if (cancels > 0) cancelButton().click();
      if (cancels > 1) {
        cancelButton().click();
        app.cancel();
      }
      const gate = RECENT(app, inner, id);
      const opened = gate.start();
      gate.release();
      expect(await opened).toBe(true);
      await settle();
      expect([app.doc?.name, document.title.includes(gate.name), app.loading, inner.busyEl.hidden, count(CANCELLED)]).toEqual([gate.name, true, null, true, cancels > 0 ? 1 : 0]);
    } finally {
      restore();
    }
  }, 20_000);

  it('대조 — 덮개가 없을 때(여는 것 없음) 최근 문서를 읽는 중에는 「취소」 단추가 숨어 있고, cancel은 돌아가 읽은 뒤 그 문서를 연다(알림 없음)', async () => {
    await base();
    try {
      const gate = RECENT(app, inner, 'o461-idle');
      const opened = gate.start();
      expect([app.loading, inner.busyEl.hidden]).toEqual([null, true]);
      app.cancel();
      gate.release();
      expect(await opened).toBe(true);
      await settle();
      expect([app.doc?.name, count(CANCELLED)]).toEqual([gate.name, 0]);
    } finally {
      restore();
    }
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
