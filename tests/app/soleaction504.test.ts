// @vitest-environment jsdom
/**
 * 504차(WCAG 2.2.1 Timing Adjustable — 503차와 같은 근거, 인용만: Understanding 2.2.1 「If the user has no other means of discovering the same information
 * (or performing the same function), then each message would need to meet this success criterion」): 열기 오류 알림의 「IFC 뷰어 열기」(timing243 A6)·
 * 「원래 주소 열기」(A7)는 같은 일을 할 다른 길이 앱 안에 없다(시작 화면 오류 칸은 글만 — IFC 안내 글·사이트 이름뿐). 9초(올림·초점이면 멈춤)는 끄기·고치기·늘이기가
 * 아니라 503차 꼴(20 Hour Exception)로 24시간(SOLE_ACTION_MS = RECENT_UNDO_MS) 남긴다. 동작 없는 오류(받기 끊김·받지 않는 주소)는 9초 그대로(대조).
 * 실제 앱(StepApp — jsdom): 가짜 fetch(받기 전에 끊김 — 브라우저 TypeError 꼴)·가짜 Worker(같은 해석 함수 — IFC는 IFC_MESSAGE로 거절)로 연 뒤
 * 알림 칸의 오류 알림이 10초·20시간 뒤에 남는지, 24시간을 넘기면 닫히는지(가짜 시계 setTimeout·clearTimeout만).
 * ci-guard 13번: 기다림은 vi.waitFor(마감 — 가짜 시계면 간격만큼 앞당김)뿐. 18번·isolation351: 가짜 시계·가짜 전역·spy는 되돌림.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { h } from '../../src/app/dom';
import { parseStepFile } from '../../src/app/job';
import { errorText, type ParseOptions } from '../../src/app/protocol';

const H = 60 * 60 * 1000;
/** IFC 머리(FILE_SCHEMA IFC4) — 해석 함수가 다 읽기 전에 IFC_MESSAGE로 거절 */
const IFC = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('house.ifc','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n";

/** IFC 파일(jsdom의 File 조각에는 arrayBuffer가 없어 — 브라우저에는 있음 — 앞부분 읽기·통째 읽기를 같은 바이트로) */
function ifcFile(): File {
  const bytes = new TextEncoder().encode(IFC);
  return Object.assign(new File([bytes], 'house.ifc'), {
    slice: (a?: number, b?: number) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }),
    arrayBuffer: async () => bytes.slice().buffer,
  });
}

/** 해석 워커 대신(같은 해석 함수 — 시계 없이 약속으로만 답함) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (m.type !== 'parse') return;
    void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
      () => this.onmessage?.({ data: { id: m.id, type: 'error', message: '이 시험은 IFC만 엽니다.' } }),
      (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
    );
  }
  terminate(): void {}
}

/** 가짜 fetch — 어느 주소든 받기 전에 끊김(CORS 막힘·연결 끊김을 브라우저가 가르지 않는 TypeError) */
const fetchFails = (): Promise<never> => Promise.reject(new TypeError('Failed to fetch'));

type Open = (app: StepApp) => Promise<boolean>;
/** [이름, 여는 길, 알림 동작 단추 글(없으면 null), 24시간 남김인지] */
const CASES: [name: string, open: Open, action: string | null, keep: boolean][] = [
  ['A7 다른 사이트에서 받지 못함 — 「원래 주소 열기」', (a) => a.openUrl('https://files.example/m/blocked.stp'), '원래 주소 열기', true],
  ['A6 IFC(건축 BIM) 파일 — 「IFC 뷰어 열기」', (a) => a.openFile(ifcFile(), false), 'IFC 뷰어 열기', true],
  ['대조 E1 같은 사이트에서 받지 못함(인터넷 연결 글 — 동작 없음)', (a) => a.openUrl('/m/gone.stp'), null, false],
  ['대조 E1 받지 않는 주소(file: — 까닭 글, 동작 없음)', (a) => a.openUrl('file:///m/x.stp'), null, false],
];

let app: StepApp;
let root: HTMLElement;
const box = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
const errorsShown = (): HTMLElement[] => [...box().querySelectorAll<HTMLElement>('.toast.error')];

beforeAll(() => {
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('fetch', fetchFails);
  root = h('div', { id: 'app' });
  document.body.append(root);
  app = new StepApp(root);
});
afterAll(() => {
  root.remove();
  vi.unstubAllGlobals();
});
afterEach(() => {
  for (const t of [...box().children]) t.querySelector<HTMLButtonElement>('button.icon-btn[aria-label="알림 닫기"]')?.click();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('504차: 같은 일을 할 다른 길이 없는 열기 오류 알림은 20시간 넘게 남는다(실제 앱 · 가짜 시계)', () => {
  it.each(CASES)('%s', async (_, open, action, keep) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const done = open(app);
    await vi.waitFor(
      () => {
        if (!errorsShown().length) throw new Error('오류 알림 없음');
      },
      { timeout: 3000, interval: 5 },
    );
    expect(await done).toBe(false);
    const t = errorsShown()[0]!;
    expect([errorsShown().length, t.getAttribute('role'), t.querySelector('.toast-act')?.textContent ?? null], t.textContent ?? '').toEqual([1, 'alert', action]);
    // 9초 알림이면 10초 뒤 닫히고, 남김이면 10초·20시간 뒤에도 남는다
    vi.advanceTimersByTime(10_000);
    const at10s = t.isConnected;
    vi.advanceTimersByTime(20 * H);
    const at20h = t.isConnected;
    // 24시간(+ 10초·기다림 간격 몇)을 넘기면 닫힌다
    vi.advanceTimersByTime(4 * H);
    expect([at10s, at20h, t.isConnected]).toEqual([keep, keep, false]);
  });
});
