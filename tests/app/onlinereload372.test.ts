// @vitest-environment jsdom
/**
 * 372차(371차 남은 일 — 작업자가 고름): 끊긴 때 다시 열 길이 없어(고른·끌어 놓은·연결 프로그램 파일) 단추 없이 뜬 열기 오류 알림이 연결된 뒤에도 단추가 없던 것.
 * 같은 글을 연결된 때 받으면 「새로 고침」(301차 — 새 판 배포 뒤 옛 조각은 다시 열어도 또 받지 못함)인데, 310차가 끊긴 때 그 단추를 뺀 까닭(끊긴 채 다시 읽으면
 * 연 문서와 앱을 잃음)은 연결되면 없어진다. 고친 뒤: 창 online 사건에 아직 떠 있는 그 알림에 toast()와 같은 꼴의 「새로 고침」(닫기 앞 자리 · 글 칸 설명 — 313차)을 단다.
 * 덧붙임 없이 뜬 꼴(3D 보기 글 — 글에 「연결」이 있어 310차 덧붙임 없음)도 같다.
 * 실제 앱(StepApp 생성자 — 알림 칸; 해석 워커는 스크립트를 받지 못함 — online371 꼴), navigator.onLine 가짜, page.reload 가짜.
 * 반례: 다시 열 길이 있는 알림(「다시 시도」)은 그대로 · 두 번째 online 바뀜 0 · 연결된 뒤 같은 열기가 또 받지 못하면 알림은 그대로 하나(289차 — 할 일만 새로).
 * ci-guard 18·19번: 가짜(navigator.onLine·Worker·console.error·page.reload)는 파일 끝에 되돌린다(앱 시계는 공용 설정이 비운다). 13번: 기다림은 vi.waitFor(조건·상한).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { loadFailed, page } from '../../src/app/dom';
import { isolateText } from '../../src/app/ftext';

const NOTE = '인터넷 연결이 끊겼습니다 — 연결되면 다시 시도하십시오.';
const PARSE_GONE = '파일 해석 기능을 받지 못했습니다.';
const VIEW_GONE = '3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.';
const EXPORT = '내보내기 기능을 받지 못했습니다.';
const RETRY = '다시 시도';
const RELOAD = '새로 고침';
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — online371과 같음) */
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

const els = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.toasts > .toast')];
/** 알림 [글, 단추 글(없으면 null), 역할] */
const toasts = (): string => JSON.stringify(els().map((t) => [t.querySelector(':scope > span')?.textContent ?? '', t.querySelector('.toast-act')?.textContent ?? null, t.getAttribute('role')]));
/** 여는 중이 끝날 때까지 */
const settled = () =>
  vi.waitFor(
    () => {
      if (app.loading !== null) throw new Error('여는 중');
    },
    { timeout: 5_000, interval: 10 },
  );

describe('372차: 연결이 돌아오면 끊긴 때 단추 없이 뜬 열기 오류 알림에 「새로 고침」', () => {
  it('고른 파일의 열기 오류·3D 보기 글 알림에 online에 「새로 고침」(toast() 꼴) — 다시 시도 알림·두 번째 online·연결된 뒤 같은 실패는 그대로, 누르면 닫고 다시 읽기', async () => {
    const bad: string[] = [];
    net.online = false;
    if (await app.openFile(fileOf('gone372.stp'))) bad.push('열림(시험 잘못 — 해석 워커를 받지 못해야)');
    await settled();
    // 3D 보기 조각 글(app.ts load — 글에 「연결」이 있어 덧붙임 없음): 다시 열 길이 없는 파일이면 끊긴 때 단추 없이 — 앱 열기 오류와 같은 show 꼴(오류 알림 9초)
    loadFailed(new TypeError(REASON), VIEW_GONE, undefined, (m, a, n) => app.toast(n ? [m, n] : m, 'error', 9000, a));
    app.fail(EXPORT, () => undefined)(new TypeError(REASON));
    const head = `${isolateText('gone372.stp')}: 파일을 열지 못했습니다. ${PARSE_GONE}`;
    const offline = JSON.stringify([
      [`${head} ${NOTE}`, null, 'alert'],
      [VIEW_GONE, null, 'alert'],
      [`${EXPORT} ${NOTE}`, RETRY, 'status'],
    ]);
    if (toasts() !== offline) bad.push(`끊긴 때(시험 차림): ${toasts()}`);
    net.online = true;
    window.dispatchEvent(new Event('online'));
    const want = JSON.stringify([
      [head, RELOAD, 'alert'],
      [VIEW_GONE, RELOAD, 'alert'],
      [EXPORT, RETRY, 'status'],
    ]);
    const after = toasts();
    if (after !== want) bad.push(`online 뒤: ${after}`);
    // 단 단추는 toast()와 같은 꼴: 닫기 앞 자리 · 글 칸 설명(313차) · type button
    for (const t of els()) {
      const act = t.querySelector('.toast-act');
      const say = t.children[1]?.id;
      if (act && (act !== t.lastElementChild?.previousElementSibling || !say || act.getAttribute('aria-describedby') !== say || act.getAttribute('type') !== 'button' || act.className !== 'btn small toast-act')) bad.push(`단추 꼴: ${t.innerHTML}`);
    }
    window.dispatchEvent(new Event('online'));
    if (toasts() !== after) bad.push(`두 번째 online에 바뀜: ${toasts()}`);
    // 연결된 뒤 같은 파일이 또 받지 못하면 알림은 그대로 하나(289차 — 같은 글·같은 단추면 할 일만 새로)
    const first = els()[0]!;
    await app.openFile(fileOf('gone372.stp'));
    await settled();
    if (els().length !== 3 || els()[0] !== first || toasts() !== after) bad.push(`연결된 뒤 같은 실패: ${els().length}개 · 같은 알림 ${els()[0] === first} · ${toasts()}`);
    // 새로 고침을 누르면 그 알림을 닫고 다시 읽기(301차 page.reload)
    const reload = vi.spyOn(page, 'reload').mockImplementation(() => undefined);
    first.querySelector<HTMLButtonElement>('.toast-act')?.click();
    if (reload.mock.calls.length !== 1 || first.isConnected) bad.push(`새로 고침 누름: 다시 읽기 ${reload.mock.calls.length}번 · 알림 남음 ${first.isConnected}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
