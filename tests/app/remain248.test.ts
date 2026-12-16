// @vitest-environment jsdom
/**
 * 248차(244~247차 README 남은 일에서 작게 고칠 수 있는 것 — 재발 막기):
 * - (1) 244차 R5(WCAG 4.1.3 Status Messages): 주소로 받기(`?open=`·공유 받기)의 여는 중 단계 칸(role=status)은 받은 양이 바뀔 때마다(받기 고리 80 ms)
 *   「파일 받는 중 ({받은 양})」으로 글이 바뀌어 그때마다 다시 알렸다. 이제 단계 칸 글은 단계 이름 「파일 받는 중」 하나(받는 동안 그대로 — 처음 한 번만 알림)이고,
 *   받은 양은 알림 칸 밖 백분율 자리(.busy-pct)에 보이는 글로, 진행은 진행 막대 aria-valuenow 그대로(새 원문·사전 바꿈 0).
 *   실제 앱(StepApp — jsdom)의 openUrl을 가짜 fetch(몸통 조각을 시험이 하나씩 넘김)로 돌려 단계 칸 바뀜을 MutationObserver로 센다.
 * - (2) 247차(WCAG 3.3.2·3.3.1): 속성 탭 밀도 직접 입력 칸은 min 0인데 코드는 0보다 큰 수만 받는다(0은 되돌림 + 경고 — 155차) — 브라우저 돌림 단추가 0까지 내려가고
 *   브라우저·화면 읽기(돌림 칸 최솟값)도 0을 받는 값으로 봤다. 이제 min = step = 0.01(간격 위의 가장 작은 받는 값 — 간격 격자 그대로):
 *   브라우저가 맞다고 보는 값(jsdom 제약 검증)은 모두 코드도 받고, 돌림 단추는 받는 값 밖으로 내려가지 않는다.
 * - (3) 247차 분해 거리 칸의 받는 꼴(말풍선·이름에만)은 새 원문이 들거나 화면 배치가 크게 바뀌어 둠(README 남은 일 247차 줄).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stepToScene } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { Panel, type PanelHost } from '../../src/app/panel';
// 속성 탭 본문(222차 — 뷰어 조각, 시험은 모듈을 바로 넣는다)
import * as PHYS from '../../src/app/propsview';
import { Fmt } from '../../src/app/display';
import { formatBytes } from '../../src/app/format';
import { StepApp } from '../../src/app/app';
import { cube, StepText } from '../stepText';

// 문서를 열기 시작하면 앱이 뷰어 조각(viewerkit — 코어 입구)을 기다리지 않고 받기 시작한다(load — ci-guard 5번).
// 이 시험은 받기 단계에서 멈추고 그 조각을 쓰지 않으므로 받지 않게 비운다(끝나지 않는 약속 — 앱은 실패를 조용히 넘긴다)
vi.mock('../../src/app/core', () => ({ loadViewerCore: () => new Promise(() => {}), loadCurveTangents: () => new Promise(() => {}) }));

/** 알림 칸(화면 읽기 프로그램이 바뀐 글을 알리는 칸 — status244와 같은 꼴) */
const LIVE = '[role=status], [role=alert], [role=log], [aria-live]:not([aria-live=off])';
const WAIT = { timeout: 5000 };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/**
 * 칸에 글이 든 바뀜 수(넣은 마디·글 바꿈 기록 — status244 꼴). 사이에 기다림이 끼므로 넘겨받은 기록을 그때그때 센다
 * (MutationObserver는 기록을 마이크로태스크로 넘겨 주어 넘긴 기록은 takeRecords에 남지 않는다)
 */
function watch(el: Element): () => number {
  let n = 0;
  const count = (rs: MutationRecord[]): void => void (n += rs.filter((r) => r.addedNodes.length > 0 || r.type === 'characterData').length);
  const mo = new MutationObserver(count);
  mo.observe(el, { childList: true, subtree: true, characterData: true });
  return () => {
    count(mo.takeRecords());
    mo.disconnect();
    return n;
  };
}

type Read = { done: boolean; value?: Uint8Array };
/** 가짜 주소 받기: 몸통 읽기(reader.read)를 시험이 조각마다 넘긴다. total이 없으면 content-length 머리 없음(받은 양만) */
function feed(total: number | null) {
  const waiting: ((r: Read) => void)[] = [];
  const res = {
    ok: true,
    status: 200,
    headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' && total ? String(total) : null) },
    body: { getReader: () => ({ read: () => new Promise<Read>((r) => waiting.push(r)) }) },
  };
  return {
    res,
    /** 받기 고리가 다음 조각을 기다리는지 */
    ready: (): boolean => waiting.length === 1,
    push: (n: number | null): void => waiting.shift()!(n === null ? { done: true } : { done: false, value: new Uint8Array(n) }),
  };
}

/** 실제 앱으로 주소 파일을 받는 동안 조각마다 [단계 칸 글, 백분율 자리 글, 진행 막대 aria-valuenow]와 단계 칸 바뀜 수 */
async function download(total: number | null, chunks: number[]) {
  const root = document.createElement('div');
  document.body.append(root);
  const app = new StepApp(root);
  const f = feed(total);
  vi.stubGlobal('fetch', vi.fn(async () => f.res));
  const opened = app.openUrl('files/a.stp');
  const stage = root.querySelector<HTMLElement>('.busy-stage')!;
  const pct = root.querySelector<HTMLElement>('.busy-pct')!;
  const bar = root.querySelector<HTMLElement>('.busy-bar')!;
  // 숨었던 카드는 빈 단계 칸을 한 번 그린 뒤 첫 글(157차), 받기 고리가 첫 조각을 기다림
  await vi.waitFor(() => expect([stage.textContent, f.ready()]).toEqual(['파일 받는 중…', true]), WAIT);
  // 받기 고리는 앞 진행에서 80 ms가 지나야 다음 진행을 넘긴다 — 시계를 부를 때마다 100 ms씩
  let t = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
  const changes = watch(stage);
  const seen: [string, string, string | null][] = [];
  for (const n of chunks) {
    f.push(n);
    await vi.waitFor(() => expect(f.ready()).toBe(true), WAIT);
    seen.push([stage.textContent ?? '', pct.textContent ?? '', bar.getAttribute('aria-valuenow')]);
  }
  const n = changes();
  const live = [stage.matches(LIVE), !!pct.closest(LIVE), app.snapshot().stage];
  vi.restoreAllMocks();
  // 취소한 뒤 몸통을 끝내면 열기는 거짓으로 끝난다(해석·뷰어 없음)
  app.cancel();
  f.push(null);
  expect(await opened).toBe(false);
  return { n, seen, live };
}

describe('248차 (1): 주소로 받는 동안 여는 중 단계 칸은 받은 양이 바뀌어도 다시 알리지 않는다(WCAG 4.1.3)', () => {
  it('크기를 아는 받기: 단계 칸은 「파일 받는 중…」 그대로이고, 받은 양은 알림 칸 밖 백분율 자리에·진행은 막대 aria-valuenow로', async () => {
    const total = 3_000_000;
    const amount = (got: number): string => `${formatBytes(got)} / ${formatBytes(total)}`;
    // n: 첫 응답 전부터 「파일 받는 중…」이라 0(511차 — 전에는 「파일 읽는 중…」에서 한 번, 248차 전에는 조각마다 다른 글이라 네 번).
    // live: 단계 칸은 알림 칸, 받은 양 자리는 알림 칸 밖, 앱 상태의 단계는 단계 이름(받은 양 없이)
    // 350차(진행 표시 ①): 받기는 막대 앞 몫(0~30% — 해석은 그 뒤)이라 받은 비율 × 0.3(전에는 17·33·57·67 — 받기 뒤 해석이 0%부터 다시)
    expect(await download(total, [500_000, 500_000, 700_000, 300_000])).toEqual({
      n: 0,
      seen: [
        ['파일 받는 중…', amount(5e5), '5'],
        ['파일 받는 중…', amount(1e6), '10'],
        ['파일 받는 중…', amount(1.7e6), '17'],
        ['파일 받는 중…', amount(2e6), '20'],
      ],
      live: [true, false, '파일 받는 중'],
    });
  });

  it('크기를 모르는 받기(content-length 없음): 단계 칸은 그대로, 받은 양은 백분율 자리에(전에는 늘 「0%」), 막대는 값 없음(350차 — 모름 꼴, 전에는 0)', async () => {
    expect(await download(null, [400_000, 400_000, 400_000])).toEqual({
      n: 0,
      seen: [
        ['파일 받는 중…', formatBytes(4e5), null],
        ['파일 받는 중…', formatBytes(8e5), null],
        ['파일 받는 중…', formatBytes(1.2e6), null],
      ],
      live: [true, false, '파일 받는 중'],
    });
  });
});

/** 닫힌 입체 하나(질량 속성 — 속성 탭 물리 속성 묶음과 재질·밀도 칸) */
function oneBox(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([0, 0, 0]), 'b');
  return w.bytes();
}

describe('248차 (2): 밀도 직접 입력 칸의 min은 받는 값과 같다(WCAG 3.3.2·3.3.1)', () => {
  it('min = step = 0.01 — 브라우저가 맞다고 보는 값은 모두 코드도 받고(0은 브라우저도 범위 밑), 돌림 단추로 끝까지 내려도 받는 값에 머문다', () => {
    const doc = createDoc('a.stp', 1, { scene: stepToScene(oneBox(), { name: 'a.stp' }), ms: 1 });
    doc.density = 7850;
    const set: (number | null)[] = [];
    const told: unknown[][] = [];
    const target: Record<string, unknown> = {
      measuring: false,
      measureKind: 'points',
      touch: false,
      fmt: new Fmt('mm'),
      isVisible: () => true,
      groups: () => [],
      setDensity: (v: number | null) => set.push(v),
      toast: (...a: unknown[]) => told.push(a),
    };
    const host = new Proxy(target, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) as unknown as PanelHost;
    const panel = Object.assign(new Panel(host), { phys: PHYS });
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    const inp = panel.el.querySelector<HTMLInputElement>('input.dlg-input')!;
    // 수 칸·간격 0.01·가장 작은 값 = 간격(돌림 칸 최솟값 — 화면 읽기 프로그램도 이 값을 읽는다)
    expect([inp.type, inp.step, inp.min, inp.value]).toEqual(['number', '0.01', '0.01', '7.85']);
    // [넣은 값, 브라우저 제약 검증이 맞다고 보는가, 코드가 받았는가(setDensity)]
    const take = (v: string): [string, boolean, boolean] => {
      inp.value = v;
      const valid = inp.validity.valid;
      const before = set.length;
      inp.dispatchEvent(new Event('change'));
      return [v, valid, set.length > before];
    };
    const rows = ['0', '-0.01', '-1', '0.01', '0.02', '2.5', '7.85'].map(take);
    expect(rows).toEqual([
      ['0', false, false],
      ['-0.01', false, false],
      ['-1', false, false],
      ['0.01', true, true],
      ['0.02', true, true],
      ['2.5', true, true],
      ['7.85', true, true],
    ]);
    // 받지 않은 셋은 155차대로 되돌림 + 경고 알림
    expect(told).toHaveLength(3);
    // 돌림 단추(stepDown)로 끝까지 내리면 0.01에 머물고(전에는 0 — 넣으면 되돌림·경고), 그 값은 받는다
    inp.value = '0.03';
    for (let i = 0; i < 5; i++) inp.stepDown();
    expect([inp.value, inp.validity.valid]).toEqual(['0.01', true]);
    inp.dispatchEvent(new Event('change'));
    expect([set.at(-1), told.length]).toEqual([10, 3]);
  });
});
