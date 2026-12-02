// @vitest-environment jsdom
/**
 * 283차(재발 막기): 탭 숨김·되돌아옴(백그라운드 탭·절전) 견딤 — 사용자는 큰 파일을 여는 동안 다른 탭·앱으로 갔다 돌아오고, 휴대폰은 화면이 꺼지거나 앱을 바꾸면
 * 탭이 숨는다. 숨은 탭에서는 requestAnimationFrame이 멈추고 setTimeout은 1초 이상으로 늦춰지며(5분 넘게 숨으면 1분 단위까지), 돌아오면 밀린 일이 한꺼번에 돈다
 * (리드가 적어 둔 기준). (가) 숨은 동안 뜬 알림(오류·경고·「다시 시도」)이 돌아오기 전에 저절로 닫히면 어김(WCAG 2.2.1·4.1.3 — 숨은 동안 시계를 멈추고 보일 때
 * 다시 잰다), (나) rAF·시각 차로 도는 앱 일이 돌아온 뒤 긴 틈으로 건너뛰거나 깨지면 어김, (다) 숨은 탭에서 쓸데없이 도는 시계·폴링이면 어김, (라) 돌아왔을 때
 * 화면이 옛 상태로 남으면 어김. 코어 안(3D 그리기·카메라 움직임)·site-kit 안·서비스 워커는 셈 밖.
 * - 1부 소스 글: 숨김 자리 셈(visibilitychange·document.hidden·visibilityState·rAF·setInterval), 앱 rAF 콜백이 그림 시각을 받지 않음(시각 차로 도는 일 0),
 *   283차 고침 줄(F1 알림 시계·F2 최근 문서 다시 읽기·F3 질량 속성 맡기 미룸).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — bfcache274 꼴): 숨김·보임은
 *   document.hidden·visibilityState를 이 파일 동안만 덮어 바꾸고 visibilitychange를 보낸다. 시간은 가짜 setTimeout으로 흘리고, 그림(rAF)은 숨은 동안 멈춘
 *   줄(frames)로 받아 보일 때 늦은 시각으로 한꺼번에 돌린다. 알림 시계(F1)·질량 속성 맡기 미룸(F3 — 앱 함수를 작은 가짜 this로)·최근 문서(F2)·가상 목록과
 *   다음 그림 부름(rAF 묶임 — 통과 확인). 시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 가짜 시계·마이크로태스크만 비우는 고리(13번 예외)·마감 안 조건.
 *   18·19번: 가짜 시계·rAF 바꿈·문서 숨김 속성·문서 듣개 감쌈은 시험마다 finally와 파일 끝에서 되돌린다. 12번: src를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { h, nextFrame } from '../../src/app/dom';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { recentTimeLabel, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { VList } from '../../src/app/treeview';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252차 listeners252·264차 clockjump264와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 파일마다 맞는 수(0은 뺌) */
const count = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`))?.length ?? 0]).filter(([, n]) => n > 0));

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const KSNAP = 'src/app/keysnap.ts';
const TREE = 'src/app/treeview.ts';

/** 283차 고침 줄(표 F1~F3) */
const FIXES: [id: string, file: string, line: string][] = [
  ['F1 알림 시계 — 올림·초점·탭 숨김이면 멈춤', DOM, 'timer = over || inside || document.hidden ? undefined : setTimeout(close, ms);'],
  ['F1 알림마다 탭 숨김 듣개', DOM, "document.addEventListener('visibilitychange', arm);"],
  // 297차: 떼는 함수가 그 알림 시계도 지운다(contextlost297)
  ['F1 떼는 함수', DOM, "offVisible.set(t, () => (clearTimeout(timer), document.removeEventListener('visibilitychange', arm)));"],
  ['F1 알림이 빠질 때 뗌', DOM, 'offVisible.get(x)?.();'],
  ['F2 숨었던 탭이 보이면 최근 문서 다시 읽기', APP, "document.addEventListener('visibilitychange', () => {"],
  ['F3 올리는 중 질량 속성 맡기 미룸은 다음 그림 뒤에', APP, 'requestAnimationFrame(() => setTimeout(go, 100));'],
];

// ───────────────────────── 1부: 소스 글 ─────────────────────────

describe('283차 감사 표(소스 글): 탭 숨김 자리', () => {
  it('숨김 자리 셈(visibilitychange는 알림 시계 듣고 떼기·최근 문서 다시 읽기, document.hidden 둘, visibilityState 0)·rAF 자리(앱 8·dom 2·keysnap 1·나무 1)·setInterval 0, 앱 rAF 콜백은 그림 시각을 받지 않는다(시각 차로 도는 앱 일 0), 283차 고침 줄', () => {
    const off: string[] = [];
    const want: [string, RegExp, Record<string, number>][] = [
      ["'visibilitychange'", /'visibilitychange'/g, { [APP]: 1, [DOM]: 2 }],
      ['document.hidden', /\bdocument\.hidden\b/g, { [APP]: 1, [DOM]: 1 }],
      ['visibilityState', /\bvisibilityState\b/g, {}],
      // 288차: dom.ts 하나 더(hearLate — 알림 칸 마디를 한 번 그린 뒤 알리기, 그림 시각을 받지 않음) 1 → 2
      ['requestAnimationFrame(', /\brequestAnimationFrame\(/g, { [APP]: 8, [DOM]: 2, [KSNAP]: 1, [TREE]: 1 }],
      ['setInterval(', /\bsetInterval\(/g, {}],
      // 그림 시각(t)을 받는 rAF 콜백 — 앱에는 없다(움직임은 모두 코어 몫)
      ['rAF 콜백 (t) =>', /\brequestAnimationFrame\(\s*\(?\s*[A-Za-z_$][\w$]*\s*\)?\s*=>/g, {}],
    ];
    for (const [name, re, w] of want) {
      const got = count(re);
      if (JSON.stringify(got) !== JSON.stringify(w)) off.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(w)}`);
    }
    // nextFrame을 부르는 곳도 그림 시각을 받지 않는다
    const nf = [...codeAt(APP).matchAll(/\bnextFrame\([^,]+,\s*(\([^)]*\))\s*=>/g)].map((m) => m[1]);
    if (nf.join() !== '()') off.push(`nextFrame 콜백 인자: ${nf.join(' · ')}`);
    for (const [id, file, line] of FIXES) if (!codeAt(file).includes(line)) off.push(`${id}: ${file}에 「${line}」 없음`);
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const LIMIT_MS = 5_000;
/** 숨은 동안 흘리는 시간(5분 넘게 — Chrome 강한 늦춤 구간) */
const AWAY_MS = 10 * 60_000;

/** 이 기기의 최근 문서 저장(메모리 — 탭마다 RecentStore를 따로 세워 함께 쓴다: 266·274차 꼴, 일은 마이크로태스크로만) */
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
/** 마이크로태스크만 비운다(메모리 저장·다시 그리기는 마이크로태스크로만 — ci-guard 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}

/** 해석 워커 대신(화면 쪽 — bfcache274 꼴: 같은 해석 함수) */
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

/** 앱 안쪽(시험에서만 읽고 바꾼다) */
interface Inner {
  recent: RecentStore;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 이 파일 동안 탭 숨김 상태(문서 hidden·visibilityState를 덮어 읽는다) */
let hidden = false;
/** 탭을 숨기거나 보이고 visibilitychange를 보낸다(브라우저 차례 — 상태가 먼저 바뀐 뒤 사건) */
function setHidden(on: boolean): void {
  hidden = on;
  document.dispatchEvent(new Event('visibilitychange'));
}

/** 그림 줄: 숨은 탭처럼 rAF를 바로 돌리지 않고 모았다가 flush(시각)로 한꺼번에(앞 예약 지우기 cancelAnimationFrame도) */
function holdFrames(): { pending(): number; flush(t: number): void; restore(): void } {
  const saved = { raf: g.requestAnimationFrame, caf: g.cancelAnimationFrame };
  const q = new Map<number, FrameRequestCallback>();
  let id = 0;
  g.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    q.set(++id, cb);
    return id;
  };
  g.cancelAnimationFrame = (n: number): void => void q.delete(n);
  return {
    pending: () => q.size,
    flush: (t) => {
      const now = [...q.values()];
      q.clear();
      for (const cb of now) cb(t);
    },
    restore: () => {
      g.requestAnimationFrame = saved.raf;
      g.cancelAnimationFrame = saved.caf;
    },
  };
}

/** 문서에 다는 visibilitychange 듣개를 센다(다는 것·떼는 것) — 되돌리기 함수 */
function watchVisibilityListeners(): { live: Set<unknown>; stop(): void } {
  const live = new Set<unknown>();
  const d = document as unknown as Record<string, unknown>;
  const add = document.addEventListener.bind(document);
  const remove = document.removeEventListener.bind(document);
  d.addEventListener = (type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    if (type === 'visibilitychange') live.add(fn);
    add(type, fn, o);
  };
  d.removeEventListener = (type: string, fn: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
    if (type === 'visibilitychange') live.delete(fn);
    remove(type, fn, o);
  };
  return {
    live,
    stop: () => {
      Reflect.deleteProperty(d, 'addEventListener');
      Reflect.deleteProperty(d, 'removeEventListener');
    },
  };
}

describe('283차 실제 앱: 탭이 숨었다 돌아와도 알림이 먼저 닫히지 않고, 숨은 동안 헛도는 시계가 없으며, 돌아온 화면이 옛 상태로 남지 않는다', () => {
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
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(bfcache274와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // 이 파일 동안 탭 숨김을 시험이 정한다(파일 끝에 지워 jsdom 원래 값으로)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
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
    // main.ts와 같은 차례: 앱 → 번역층 → start. jsdom에는 IndexedDB가 없어 최근 문서는 메모리 저장으로(start가 처음 그리기 전에)
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await vi.waitFor(() => {
      if (!root.querySelector('.toasts')) throw new Error('알림 칸 없음');
    }, { timeout: LIMIT_MS, interval: 10 });
  });

  afterEach(() => {
    // 18·19번: 가짜 시계가 남지 않게(시험마다 finally에서도 되돌린다)
    vi.useRealTimers();
    hidden = false;
  });

  afterAll(async () => {
    closeMenu();
    closeDialog();
    // 남은 알림을 닫기 단추로(시계·듣개를 떼는 길)
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    Reflect.deleteProperty(document, 'hidden');
    Reflect.deleteProperty(document, 'visibilityState');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    await mem.clear();
  });

  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.querySelector(':scope > span')?.textContent ?? '');
  const closeAll = (): void => {
    for (const b of toasts().querySelectorAll<HTMLButtonElement>('[aria-label="알림 닫기"]')) b.click();
  };
  const run = { label: '다시 시도', run: () => {} };

  it('(가) 고침 F1 — 숨은 동안 뜬 오류·경고(「다시 시도」)·안내 알림은 숨은 10분 동안 남고, 보인 뒤 제 시간(9·8·3.5초)이 지나야 닫힌다 · 보이는 동안 뜨고 숨으면 멈췄다 보인 뒤 처음 시간 · 올린 채면 보인 뒤에도 멈춤 · 듣개는 알림마다 하나(빠지면 뗌)', () => {
    const off: string[] = [];
    const watch = watchVisibilityListeners();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      closeAll();
      // A: 숨은 동안 뜸(열기 실패·조각 받지 못함·안내)
      setHidden(true);
      app.toast(['a.stp: 파일을 열지 못했습니다.'], 'error', 9000, run);
      app.toast('내보내기 조각을 받지 못했습니다.', 'warn', 8000, run);
      app.toast('PNG를 저장했습니다.', 'info', 3500);
      const born = toastTexts().length;
      if (watch.live.size !== 3) off.push(`A 듣개 ${watch.live.size} — 알림마다 하나여야 3`);
      vi.advanceTimersByTime(AWAY_MS);
      if (toastTexts().length !== 3) off.push(`A 숨은 10분 뒤 남은 알림 ${toastTexts().length}/${born}`);
      setHidden(false);
      const at = (ms: number): number => (vi.advanceTimersByTime(ms), toastTexts().length);
      const seq = [at(3499), at(1), at(4499), at(1), at(999), at(1)];
      if (JSON.stringify(seq) !== JSON.stringify([3, 2, 2, 1, 1, 0])) off.push(`A 보인 뒤 3.499·3.5·7.999·8·8.999·9초에 남은 수 ${JSON.stringify(seq)} — [3,2,2,1,1,0]이어야`);
      if (watch.live.size !== 0) off.push(`A 다 닫힌 뒤 듣개 ${watch.live.size}`);
      // B: 보이는 동안 뜨고 3초 뒤 숨음 → 숨은 10분 동안 남고, 보인 뒤 처음 시간(3.5초)
      app.toast('보기 링크를 복사했습니다.', 'info', 3500);
      vi.advanceTimersByTime(3000);
      setHidden(true);
      vi.advanceTimersByTime(AWAY_MS);
      const away = toastTexts().length;
      setHidden(false);
      const back = [at(3499), at(1)];
      if (away !== 1 || JSON.stringify(back) !== '[1,0]') off.push(`B 숨은 동안 ${away}·보인 뒤 3.499·3.5초 ${JSON.stringify(back)} — 1·[1,0]이어야`);
      // C: 숨은 동안 넷 — 한도(셋)로 빠진 안내의 듣개도 뗀다
      setHidden(true);
      app.toast(['b.stp: 파일을 열지 못했습니다.'], 'error', 9000, run);
      app.toast('먼저 안내', 'info', 3500);
      app.toast('경고', 'warn', 8000);
      app.toast('나중 안내', 'info', 3500);
      if (toastTexts().length !== 3 || watch.live.size !== 3) off.push(`C 알림 ${toastTexts().length}·듣개 ${watch.live.size} — 한도로 빠진 알림의 듣개를 떼어 3·3이어야`);
      closeAll();
      setHidden(false);
      if (watch.live.size !== 0) off.push(`C 닫기 단추로 다 닫은 뒤 듣개 ${watch.live.size}`);
      // D: 올린 채(마우스) 숨었다 보이면 그대로 멈춤, 떠나면 처음 시간
      app.toast('올린 안내', 'info', 3500);
      const t = toasts().lastElementChild!;
      t.dispatchEvent(new Event('pointerenter'));
      setHidden(true);
      setHidden(false);
      vi.advanceTimersByTime(60_000);
      const held = toastTexts().length;
      t.dispatchEvent(new Event('pointerleave'));
      const left = [at(3499), at(1)];
      if (held !== 1 || JSON.stringify(left) !== '[1,0]') off.push(`D 올린 채 숨김·보임 뒤 1분 ${held}·떠난 뒤 ${JSON.stringify(left)} — 1·[1,0]이어야`);
      if (watch.live.size !== 0) off.push(`D 뒤 듣개 ${watch.live.size}`);
    } finally {
      closeAll();
      vi.useRealTimers();
      watch.stop();
      hidden = false;
    }
    expect(off).toEqual([]);
  });

  it('(다) 고침 F3 — 화면에 올리는 중 질량 속성 맡기 미룸은 숨은 동안 시계로 헛돌지 않고(올리기는 그림이 돌아야 끝남 — 코어 whenMerged), 보인 뒤 첫 그림에 이어 맡긴다', () => {
    const off: string[] = [];
    const frames = holdFrames();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const startProps = (StepApp.prototype as unknown as { startProps(this: unknown, d: unknown): void }).startProps;
      const doc = { props: { state: 'running' } };
      let up: number | null = 0.3;
      let reads = 0;
      let given = 0;
      const self = {
        doc,
        get upload(): number | null {
          reads++;
          return up;
        },
        client: { integrateProps: () => (given++, true) },
        panel: { onProps: () => {} },
      };
      startProps.call(self, doc);
      // 보이는 동안: 그린 뒤 맡기려다 올리는 중이라 미룸
      frames.flush(16);
      vi.advanceTimersByTime(0);
      const first = reads;
      setHidden(true);
      // 숨은 동안 그림이 멈춤(frames를 돌리지 않음) — 10분
      vi.advanceTimersByTime(AWAY_MS);
      const away = reads - first;
      if (away > 1) off.push(`숨은 10분 동안 올리기 확인 ${away}번(시계 고리) — 그림이 멈춘 동안은 1번 이하여야`);
      // 돌아옴: 그림이 다시 돌아 올리기가 끝나고(코어 whenMerged는 그림에서 풂) 첫 그림 뒤 맡긴다
      up = null;
      setHidden(false);
      for (let i = 0; i < 3 && !given; i++) {
        frames.flush(AWAY_MS + 16 * (i + 2));
        vi.advanceTimersByTime(100);
      }
      if (given !== 1) off.push(`보인 뒤 질량 속성 맡김 ${given}번 — 한 번이어야`);
      if (first !== 1) off.push(`처음 확인 ${first}번 — 1이어야`);
    } finally {
      vi.useRealTimers();
      frames.restore();
      hidden = false;
    }
    expect(off).toEqual([]);
  });

  it('(나)(라) rAF 꼴(통과 확인) — 숨은 동안 그림이 멈춘 사이 가상 목록 굴림·다음 그림 부름을 50번씩 해도 둘 다 하나로 묶이고, 돌아와 첫 그림(10분 뒤 시각)에 한 번씩만 돈다', () => {
    const frames = holdFrames();
    const scroller = h('div');
    const list = h('div');
    scroller.append(list);
    document.body.append(scroller);
    // 줄 높이는 이 파일의 getBoundingClientRect 가짜 높이(600)와 같게 — 다르면 처음 그린 줄을 잰 뒤 한 번 더 그린다(묶임과 상관없는 다시 그리기)
    const v = new VList(list, scroller, 100, (i) => h('div', { 'data-i': i }, `r${i}`), 600);
    try {
      const up = vi.spyOn(v, 'update');
      setHidden(true);
      for (let i = 0; i < 50; i++) scroller.dispatchEvent(new Event('scroll'));
      let ran = 0;
      let id = 0;
      for (let i = 0; i < 50; i++) id = nextFrame(id, () => ran++);
      const queued = frames.pending();
      setHidden(false);
      frames.flush(AWAY_MS + 16);
      expect([queued, up.mock.calls.length, ran, frames.pending()]).toEqual([2, 1, 1, 0]);
    } finally {
      v.dispose();
      scroller.remove();
      frames.restore();
      hidden = false;
    }
  });

  /** 최근 문서 줄 이름(차례 그대로) */
  const rows = (): string[] => [...root.querySelectorAll('.recent-list > .recent-row .recent-name')].map((e) => e.textContent ?? '');
  /** 최근 문서 줄의 시각 글(「크기 · 시각」의 뒤 조각) */
  const metaOf = (name: string): string | undefined =>
    [...root.querySelectorAll('.recent-list > .recent-row')]
      .find((r) => r.querySelector('.recent-name')?.textContent === name)
      ?.querySelector('.recent-meta')
      ?.textContent?.split(' · ')[1];
  const openOf = (name: string): HTMLElement | undefined =>
    [...root.querySelectorAll<HTMLElement>('.recent-list > .recent-row')].find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLElement>('.recent-open') ?? undefined;
  const label = (time: number, now: number): string => recentTimeLabel(time, now, document.documentElement.lang || 'ko');

  it('(라) 고침 F2 — 숨었던 탭이 보이면 최근 문서를 다시 읽는다: 숨은 사이 다른 탭이 남긴 파일이 보이고, 날이 바뀐 시각 글이 날짜와 함께 · 목록 줄에 있던 초점은 같은 자리 줄로 · 숨을 때와 초점이 목록 밖이면 그대로', async () => {
    const off: string[] = [];
    const T0 = new Date(2026, 11, 1, 23, 58).getTime();
    const T1 = new Date(2026, 11, 1, 23, 59).getTime();
    const T2 = new Date(2026, 11, 2, 0, 5).getTime();
    const now = vi.spyOn(Date, 'now').mockReturnValue(T1);
    try {
      await new RecentStore(mem, () => T0).add('night.stp', new Blob([SAMPLE]));
      await inner.refreshRecent();
      await drain();
      const before = [rows(), metaOf('night.stp')];
      openOf('night.stp')?.focus();
      setHidden(true);
      await drain();
      // 숨은 사이: 다른 탭이 파일 하나를 남기고(이 탭은 storage 사건을 듣지 않는다 — 266차) 날이 바뀐다
      await new RecentStore(mem, () => T2 - 60_000).add('other.stp', new Blob([SAMPLE]));
      now.mockReturnValue(T2);
      await drain();
      const away = [rows(), document.activeElement === openOf('night.stp')];
      setHidden(false);
      await drain();
      const got = [rows(), metaOf('night.stp')];
      const want = [['other.stp', 'night.stp'], label(T0, T2)];
      if (JSON.stringify(before) !== JSON.stringify([['night.stp'], label(T0, T1)])) off.push(`처음 ${JSON.stringify(before)}`);
      if (JSON.stringify(away) !== JSON.stringify([['night.stp'], true])) off.push(`숨은 동안 바뀜 ${JSON.stringify(away)} — 숨을 때는 그대로여야`);
      if (JSON.stringify(got) !== JSON.stringify(want)) off.push(`보인 뒤 ${JSON.stringify(got)} — ${JSON.stringify(want)}이어야`);
      const a = document.activeElement as HTMLElement | null;
      if (!a?.classList.contains('recent-open') || a !== openOf(rows()[0]!)) off.push(`보인 뒤 초점 ${a?.className ?? 'null'} — 같은 자리(첫) 줄 열기 단추여야`);
      // 초점이 목록 밖(문서)이면 다시 읽어도 초점을 옮기지 않는다(「파일 열기」로 끌고 가지 않음)
      a?.blur();
      setHidden(true);
      setHidden(false);
      await drain();
      if (document.activeElement !== document.body) off.push(`목록 밖 초점이 ${(document.activeElement as HTMLElement | null)?.className}로 옮김`);
      expect(label(T0, T1)).not.toBe(label(T0, T2));
    } finally {
      now.mockRestore();
      hidden = false;
      await mem.clear();
      await inner.refreshRecent();
      await drain();
    }
    expect(off).toEqual([]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
