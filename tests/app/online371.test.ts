// @vitest-environment jsdom
/**
 * 371차(SKP 376 꼴 — 작업자가 고름): 연결이 돌아와도 받기 실패 글에 「인터넷 연결이 끊겼습니다 — 연결되면 다시 시도하십시오.」(310차 OFFLINE_NOTE)가 남던 것.
 * 끊긴 때 받지 못한 조각 알림(dom.ts loadFailed)은 그 덧붙임을 달고, 열기 오류는 시작 화면 오류 칸(startError)에도 남는다 — 다음 열기가 될 때까지 「끊겼습니다」였다.
 * 고친 뒤: 창 online 사건에 시작 화면 오류 칸과 아직 떠 있는 알림에서 그 덧붙임만 뗀다(앞 글 조각·단추·역할 그대로, 다시 시도는 누르면 다시 받기).
 * 실제 앱(StepApp 생성자 — 시작 화면·알림 칸; 해석 워커는 스크립트를 받지 못함(까닭 글 없는 Event — offline310 3부 꼴)), navigator.onLine 가짜.
 * 반례: 연결된 때 띄운 받기 실패 알림(덧붙임 없음)은 online에도 글 그대로(끝 조각을 떼지 않음), 두 번째 online은 바꿈 0.
 * ci-guard 18·19번: 가짜(navigator.onLine·Worker·console.error)는 파일 끝에 되돌린다(앱 시계는 공용 설정이 비운다). 13번: 기다림은 vi.waitFor(조건·상한).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { isolateText } from '../../src/app/ftext';

const NOTE = '인터넷 연결이 끊겼습니다 — 연결되면 다시 시도하십시오.';
const PARSE_GONE = '파일 해석 기능을 받지 못했습니다.';
const EXPORT = '내보내기 기능을 받지 못했습니다.';
const SELINK = '보기 링크 기능을 받지 못했습니다.';
const RETRY = '다시 시도';
/** 브라우저가 조각을 받지 못할 때의 까닭 글(Chrome 꼴 — 영어) */
const REASON = 'Failed to fetch dynamically imported module: https://example.test/opencad-step/assets/x-0.js';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const net = { online: false };
const saved = { onLine: Object.getOwnPropertyDescriptor(navigator, 'onLine'), worker: g.Worker };

/** 스크립트를 받지 못하는 워커(브라우저: 까닭 글 없는 Event('error')를 워커 객체에) */
class GoneWorker {
  onmessage: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  constructor() {
    setTimeout(() => this.onerror?.(new Event('error', { cancelable: true })), 0);
  }
  postMessage(): void {}
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — offline310과 같음) */
function fileOf(name: string): File {
  const bytes = new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;\n');
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

let root: HTMLElement;
let app: StepApp;
beforeAll(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => net.online });
  g.Worker = GoneWorker;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = new StepApp(root);
});
afterAll(() => {
  root?.remove();
  vi.restoreAllMocks();
  if (saved.onLine) Object.defineProperty(navigator, 'onLine', saved.onLine);
  else Reflect.deleteProperty(navigator, 'onLine');
  g.Worker = saved.worker;
  net.online = true;
});

/** 알림 [글, 단추 글(없으면 null), 역할] */
const toasts = (): [string, string | null, string | null][] =>
  [...root.querySelectorAll<HTMLElement>('.toasts > .toast')].map((t) => [t.querySelector(':scope > span')?.textContent ?? '', t.querySelector('.toast-act')?.textContent ?? null, t.getAttribute('role')]);
/** 시작 화면 오류 칸 [글, 숨음] */
const startError = (): [string, boolean] => {
  const e = root.querySelector<HTMLElement>('.start-error');
  return [e?.textContent ?? '', e ? e.hidden !== false : true];
};
const shown = (): string => JSON.stringify([startError(), toasts()]);

describe('371차: 연결이 돌아오면 받기 실패 글의 끊김 덧붙임을 뗀다', () => {
  it('끊긴 때 열기 오류(시작 화면 오류 칸·알림)와 받지 못한 조각 경고의 「인터넷 연결이 끊겼습니다 …」를 online에 떼고 글·단추·역할은 그대로 — 연결된 때 띄운 알림은 그대로', async () => {
    const bad: string[] = [];
    net.online = false;
    if (await app.openFile(fileOf('gone371.stp'))) bad.push('열림(시험 잘못 — 해석 워커를 받지 못해야)');
    await vi.waitFor(
      () => {
        if (app.loading !== null) throw new Error('여는 중');
      },
      { timeout: 5_000, interval: 10 },
    );
    let retried = 0;
    app.fail(EXPORT, () => void retried++)(new TypeError(REASON));
    // 연결은 됐지만 online 사건이 오기 전에 받지 못함 — 덧붙임 없는 알림(반례: 끝 조각을 떼지 않아야)
    net.online = true;
    app.fail(SELINK, () => undefined)(new TypeError(REASON));
    const head = `${isolateText('gone371.stp')}: 파일을 열지 못했습니다. ${PARSE_GONE}`;
    const offline = JSON.stringify([
      [`${head} ${NOTE}`, false],
      [
        [`${head} ${NOTE}`, null, 'alert'],
        [`${EXPORT} ${NOTE}`, RETRY, 'status'],
        [SELINK, RETRY, 'status'],
      ],
    ]);
    if (shown() !== offline) bad.push(`끊긴 때(시험 차림): ${shown()}`);
    window.dispatchEvent(new Event('online'));
    // 372차: 다시 열 길이 없어 끊긴 때 단추 없이 뜬 열기 오류 알림은 online에 연결된 때와 같은 「새로 고침」을 단다(onlinereload372)
    const want = JSON.stringify([
      [head, false],
      [
        [head, '새로 고침', 'alert'],
        [EXPORT, RETRY, 'status'],
        [SELINK, RETRY, 'status'],
      ],
    ]);
    const after = shown();
    if (after !== want) bad.push(`online 뒤: ${after}`);
    window.dispatchEvent(new Event('online'));
    if (shown() !== after) bad.push(`두 번째 online에 바뀜: ${shown()}`);
    // 덧붙임을 뗀 알림의 다시 시도는 그대로(누르면 그 명령을 다시)
    const exp = [...root.querySelectorAll<HTMLElement>('.toasts > .toast')].find((t) => t.textContent?.startsWith(EXPORT));
    exp?.querySelector<HTMLButtonElement>('.toast-act')?.click();
    if (retried !== 1) bad.push(`덧붙임을 뗀 알림의 다시 시도 ${retried}번`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
