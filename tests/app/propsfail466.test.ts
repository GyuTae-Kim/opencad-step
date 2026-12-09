// @vitest-environment jsdom
/**
 * 466차: 워커 안 질량 속성 적분이 깨지면(parse.worker.ts integrate의 catch — job.run이 던짐 · 254차 catch — 끝낸 입체의 값을 꺼내거나 보내지 못함)
 * 남은 입체는 값 없이 끝나 화면용 삼각형으로 잰다(값·그림은 그대로). 전에는 적분 소식에 까닭 칸이 없어 속성 탭은 정확도 「근삿값(화면용 삼각형)」뿐이고
 * 시간 한도·워커 멈춤·다른 파일 글 어느 것도 아니었다(README 남은 일 267차 「보고 둔 것」).
 * - 1부 실제 워커 본문(가짜 self — propsflow·workerend254 꼴) → ParseClient(가짜 Worker) → applyDocProps → 속성 탭(physpanel 꼴 — 적분하는 동안 연 채):
 *   첫 입체(원기둥)를 끝낸 뒤 메모리 꼴로 던짐 · 메모리 아닌 오류로 던짐 · 다음 값을 보내지 못함 → 마지막 소식에 failed, 속성 탭에 FAILED 한 줄,
 *   물리 속성 값은 같은 결과에서 멈춘(stopped) 문서와 같고, 끝낸 입체(원기둥)만 고르면 그 줄 없음(정확).
 * - 2부 대조(문서 단위): 끝까지 적분 · 시간 한도 넘음(TIMED 그대로) · 워커 멈춤(BROKEN 그대로 — 267차) · 다른 파일 열기로 그만둠(OTHER 그대로) — FAILED 없음.
 * - ci-guard 13번: 끝남은 vi.waitFor(조건·상한). 351차 격리: stubGlobal ↔ unstubAllGlobals · spyOn ↔ mockRestore(그 시험 안).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ParseClient } from '../../src/app/client';
import { Fmt } from '../../src/app/display';
import { applyDocProps, createDoc, type StepDoc } from '../../src/app/doc';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PHYS from '../../src/app/propsview';
import type { ParseResponse } from '../../src/app/protocol';
import { PROPS_TIMEOUT } from '../../src/massprops';
import { MassPropsJob } from '../../src/propsjob';
import { stepToSceneDeferred } from '../../src/scene';
import { cube, cylinder, StepText } from '../stepText';

/** 466차 새 글(시간 한도 글 꼴 — 적분이 깨져 남은 입체를 삼각형으로) */
const FAILED = '곡면 적분이 중간에 멈춰 남은 입체는 화면용 삼각형으로 구했습니다(메모리가 모자랄 수 있습니다).';
const TIMED = '파일이 커서 시간 한도를 넘은 입체는 곡면 적분 대신 화면용 삼각형으로 구했습니다.';
const BROKEN = '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
const OTHER = '다른 파일을 여느라 곡면 적분을 멈췄습니다';
const APPROX = '근삿값(화면용 삼각형)';
const EXACT = '정확(B-rep 곡면 적분)';
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

/** 원기둥(먼저 적분)과 상자 — 닫힌 입체 둘 */
function twoParts(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('cyl', [cylinder(w, 5, 20)], mm), w.ax2([0, 0, 0]), 'c');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([40, 0, 0]), 'b');
  return w.bytes();
}

function host(d: StepDoc): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [], setDensity: (v: number | null) => (d.density = v) } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => {}),
  }) as unknown as PanelHost;
}
/** 속성 탭 본문은 앱이 뷰어를 만들 때 넣는다 — 시험은 모듈을 바로(physpanel 꼴) */
const panelOf = (h: PanelHost): Panel => Object.assign(new Panel(h), { phys: PHYS });
const rows = (el: HTMLElement) => Object.fromEntries([...el.querySelectorAll('.prop-row')].map((r) => [r.querySelector('.k')?.textContent, r.querySelector('.v')?.textContent]));
/** 연 속성 탭의 물리 속성 줄과 글 */
function view(doc: StepDoc): { rows: Record<string, string | null | undefined>; text: string } {
  const panel = panelOf(host(doc));
  document.body.append(panel.el);
  panel.show(doc);
  panel.setTab('props');
  const out = { rows: rows(panel.el), text: panel.el.textContent ?? '' };
  panel.el.remove();
  return out;
}
/** 안내 넷이 있는지: [FAILED, TIMED, BROKEN, OTHER] */
const notes = (text: string): boolean[] => [FAILED, TIMED, BROKEN, OTHER].map((s) => text.includes(s));

/** 워커 본문이 쓰는 self(받기·보내기) */
const ctx: { onmessage: ((ev: { data: unknown }) => unknown) | null; postMessage: (m: unknown, transfer?: unknown[]) => void } = { onmessage: null, postMessage: () => {} };
/** 워커 본문이 보낸 것 */
const sent: ParseResponse[] = [];
/** 워커 본문의 보내기를 막을 꼴(복제 실패 흉내 — 254차) */
let block: ((m: ParseResponse) => boolean) | null = null;
let live: FakeWorker | null = null;

/**
 * 가짜 Worker(화면 쪽) — 받은 것을 다음 틈에 워커 본문에 그대로 건넨다(workerend254 꼴). structuredClone은 쓰지 않는다: jsdom 환경에서는 그 복사본의
 * 형식 배열이 전역 Int32Array 등과 다른 꼴이라 stepFaceIndex(instanceof)가 면 표를 버려(faces null) 곡면 적분 값을 쓰지 않는 문서가 된다
 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  constructor() {
    live = this;
  }
  postMessage(data: unknown): void {
    setTimeout(() => {
      if (!this.terminated) void ctx.onmessage?.({ data });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

const g = globalThis as unknown as { Worker?: unknown };
const saved = { worker: g.Worker };

beforeAll(async () => {
  ctx.postMessage = (m) => {
    const msg = m as ParseResponse;
    if (block?.(msg)) throw Object.assign(new Error('Data cannot be cloned, out of memory.'), { name: 'DataCloneError' });
    sent.push(msg);
    const w = live;
    if (w && !w.terminated) setTimeout(() => w.onmessage?.({ data: msg }), 0);
  };
  // 워커 본문은 들여올 때 self를 잡는다(workerend254 꼴)
  vi.stubGlobal('self', ctx);
  await import('../../src/worker/parse.worker');
  vi.unstubAllGlobals();
  g.Worker = FakeWorker;
});

afterAll(() => {
  g.Worker = saved.worker;
});

type Way = 'memory' | 'error' | 'send' | null;
/** 1부 깨지는 꼴: [이름, 꼴] — 모두 첫 입체(원기둥)의 값은 받은 뒤 */
const BREAKS: [string, Way][] = [
  ['적분 중 메모리 꼴로 던짐(job.run — RangeError)', 'memory'],
  ['적분 중 메모리 아닌 오류로 던짐(job.run — TypeError)', 'error'],
  ['254차 다음 값을 꺼내거나 보내지 못함(복제 실패 — 빈 결과로 끝냄)', 'send'],
];

/** 해석 → 문서 → 속성 탭을 연 채 적분 맡김(첫 조각은 원기둥 하나만 — 그 뒤 way 꼴로 깨진다) → 끝난 문서·마지막 적분 소식·끝난 뒤 탭 글 */
async function integrate(way: Way): Promise<{ doc: StepDoc; last: ParseResponse | undefined; text: string; rows: Record<string, string | null | undefined> }> {
  sent.length = 0;
  const client = new ParseClient();
  const bytes = twoParts();
  const res = await client.parse('a.stp', bytes.slice().buffer);
  const doc = createDoc('a.stp', bytes.length, res);
  const panel = panelOf(host(doc));
  document.body.append(panel.el);
  panel.show(doc);
  panel.setTab('props');
  const orig = MassPropsJob.prototype.run;
  const spy = vi.spyOn(MassPropsJob.prototype, 'run').mockImplementation(function (this: MassPropsJob, sliceMs?: number): boolean {
    if (this.done < 1) {
      while (this.done < 1) orig.call(this, 0);
      return false;
    }
    if (way === 'memory') throw new RangeError('Array buffer allocation failed');
    if (way === 'error') throw new TypeError("Cannot read properties of undefined (reading 'u')");
    return orig.call(this, sliceMs);
  });
  let posts = 0;
  if (way === 'send') block = (m) => m.type === 'props' && ++posts === 2;
  try {
    expect(
      client.integrateProps((u) => {
        applyDocProps(doc, u);
        panel.onProps();
      }),
    ).toBe(true);
    await vi.waitFor(
      () => {
        if (doc.props.state === 'running') throw new Error('적분 끝 소식 없음');
      },
      { timeout: LIMIT_MS, interval: 5 },
    );
  } finally {
    spy.mockRestore();
    block = null;
  }
  const out = { doc, last: sent.filter((m) => m.type === 'props').at(-1), text: panel.el.textContent ?? '', rows: rows(panel.el) };
  panel.el.remove();
  client.dispose();
  return out;
}

/** 2부: 해석 결과 대신 같은 장면을 바로 미룬 꼴로(physpanel 꼴) */
function docOf(): { doc: StepDoc; job: MassPropsJob } {
  const def = stepToSceneDeferred(twoParts(), { name: 'a.stp' });
  const job = def.props!;
  return { doc: createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } }), job };
}
/** 첫 입체(원기둥)만 끝낸 소식 */
function firstOne(doc: StepDoc, job: MassPropsJob): void {
  while (job.done < 1) job.run(0);
  applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: false, timedOut: 0, ms: 1 });
}

describe('1부 적분이 깨지면 소식에 까닭 칸, 속성 탭에 한 줄(값은 그대로)', () => {
  it.each(BREAKS)('%s → 마지막 소식 failed · FAILED 한 줄(다른 안내 아님) · 값은 멈춘 문서와 같음 · 원기둥만 고르면 줄 없음', async (_name, way) => {
    const r = await integrate(way);
    // 한 단언으로(고치기 전 셈에서 소식 칸·정확도·안내를 함께 보이게)
    const m = r.last as (ParseResponse & { failed?: boolean }) | undefined;
    expect([m?.type, m && 'finished' in m && m.finished, m?.failed, r.rows['정확도'], notes(r.text)]).toEqual(['props', true, true, APPROX, [true, false, false, false]]);
    // 다시 그려도 같음
    expect(notes(view(r.doc).text)).toEqual([true, false, false, false]);
    // 값은 그대로: 같은 결과(원기둥 값만)에서 다른 파일을 열어 멈춘 문서와 물리 속성 줄이 모두 같다
    const ref = docOf();
    firstOne(ref.doc, ref.job);
    applyDocProps(ref.doc, 'stopped');
    expect(r.rows).toEqual(view(ref.doc).rows);
    // 값을 받은 원기둥만 고르면 정확 — 그 줄 없음
    r.doc.items = { ids: [r.doc.scene.meshes[0]!.id], label: '몸체 1개' };
    const one = view(r.doc);
    expect([one.rows['정확도'], notes(one.text)]).toEqual([EXACT, [false, false, false, false]]);
  });
});

/** 2부 대조: [이름, 소식 넣기, 바라는 안내([FAILED, TIMED, BROKEN, OTHER]), 정확도] */
const CONTROLS: [string, (doc: StepDoc, job: MassPropsJob) => void, boolean[], string][] = [
  [
    '끝까지 적분',
    (doc, job) => {
      job.run();
      applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: true, timedOut: 0, ms: 1 });
    },
    [false, false, false, false],
    EXACT,
  ],
  [
    '시간 한도 넘음(상자 — 삼각형 값 표시)',
    (doc, job) => {
      firstOne(doc, job);
      job.run();
      const rest = job.take();
      rest.at(-1)!.props[14] = PROPS_TIMEOUT;
      applyDocProps(doc, { results: rest, done: job.done, total: job.total, finished: true, timedOut: 1, ms: 1 });
    },
    [false, true, false, false],
    '',
  ],
  [
    '워커 멈춤(267차 broken)',
    (doc, job) => {
      firstOne(doc, job);
      applyDocProps(doc, 'stopped', true);
    },
    [false, false, true, false],
    APPROX,
  ],
  [
    '다른 파일 열기로 그만둠',
    (doc, job) => {
      firstOne(doc, job);
      applyDocProps(doc, 'stopped');
    },
    [false, false, false, true],
    APPROX,
  ],
];

describe('2부 대조: 시간 한도·워커 멈춤·다른 파일 글은 그대로, 깨지지 않았으면 FAILED 없음', () => {
  it.each(CONTROLS)('%s', (_name, feed, want, acc) => {
    const { doc, job } = docOf();
    feed(doc, job);
    const v = view(doc);
    expect(notes(v.text)).toEqual(want);
    if (acc) expect(v.rows['정확도']).toBe(acc);
  });
});
