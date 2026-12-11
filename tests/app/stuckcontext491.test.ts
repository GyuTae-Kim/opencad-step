/**
 * 491차: 그래픽 문맥(WebGL)을 잃은 뒤 되찾음이 끝내 오지 않을 때의 할 일 안내(gpucontext.ts — 리드 결정 12-11, SKP 480과 같은 꼴).
 * 근거: WebGL 규격의 문맥 되돌림 단계 「Await a restorable drawing buffer」에는 기한이 없어 되찾음이 오지 않을 수 있다(SKP 480이 읽은 글).
 * 고치기 전: 되찾음이 오지 않으면 잃음 경고(「되찾으면 바로 다시 그립니다」)만 남아 사용자가 할 일(새로 고침)을 알 수 없었다.
 * 고친 뒤: 잃은 뒤 10초 안에 되찾지 못하면 할 일 안내 하나(info · 되찾을 때까지 남김 — 잃음 경고는 덮지 않음), 잃을 때마다 새 시계,
 * 되찾거나 듣기를 풀면 시계와 안내를 거둔다. 새 원문은 네 언어 사전에(한국어는 원문).
 * 가짜 뷰어(듣기 두 가지만)·가짜 시계(시험마다 걸고 거둠 — 351차 격리), 진짜 시계·고정 대기 0 — 로컬 2초 안.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTEXT_LOST_MESSAGE, CONTEXT_RESTORED_MESSAGE, CONTEXT_STUCK_MESSAGE, watchGraphicsContext } from '../../src/app/gpucontext';
import { translate } from '../../site/i18n.mjs';

const DAY = 24 * 60 * 60 * 1000;
type Step = 'lose' | 'restore' | 'off' | number;
const NAME: Record<string, string> = { [CONTEXT_LOST_MESSAGE]: '잃음', [CONTEXT_RESTORED_MESSAGE]: '되찾음', [CONTEXT_STUCK_MESSAGE]: '할 일' };

/** 듣기 두 가지만 있는 가짜 뷰어와 알림 기록(닫혔는지 함께) */
function setup() {
  const lost = new Set<() => void>();
  const back = new Set<() => void>();
  const listen = (s: Set<() => void>) => (cb: () => void) => (s.add(cb), () => void s.delete(cb));
  const v = { onContextLost: listen(lost), onContextRestore: listen(back) } as unknown as Parameters<typeof watchGraphicsContext>[0];
  const list: { msg: string; kind: string; ms: number; keep: boolean; open: boolean }[] = [];
  const off = watchGraphicsContext(v, (msg, kind, ms, keep = false) => {
    const t = { msg, kind, ms, keep, open: true };
    list.push(t);
    return () => void (t.open = false);
  });
  const run = (s: Step): void => {
    if (s === 'lose') for (const cb of lost) cb();
    else if (s === 'restore') for (const cb of back) cb();
    else if (s === 'off') off();
    else vi.advanceTimersByTime(s);
  };
  return { list, run };
}

interface Case {
  what: string;
  steps: Step[];
  /** 끝에 떠 있는 알림(띄운 차례) */
  open: string[];
  /** 띄운 할 일 안내 수 */
  stuck: number;
}

/** 고친 뒤 할 일 안내가 서는 꼴(고치기 전 실패) */
const FIXED: Case[] = [
  { what: '잃고 10초 — 할 일 안내를 더하고 잃음 경고는 그대로', steps: ['lose', 10_000], open: ['잃음', '할 일'], stuck: 1 },
  { what: '잃고 10초 뒤 되찾음 — 안내·경고를 거두고 되찾음 알림', steps: ['lose', 10_000, 'restore'], open: ['되찾음'], stuck: 1 },
  { what: '잃고 9.9초에 다시 잃음 — 새 시계(둘째 잃음 뒤 10초에 하나)', steps: ['lose', 9_900, 'lose', 10_000], open: ['잃음', '할 일'], stuck: 1 },
  { what: '안내가 뜬 뒤 다시 잃음 — 앞 안내를 닫고 10초 뒤 하나', steps: ['lose', 10_000, 'lose', 10_000], open: ['잃음', '할 일'], stuck: 2 },
  { what: '안내가 뜬 뒤 듣기를 풂 — 안내·경고를 거둠', steps: ['lose', 10_000, 'off'], open: [], stuck: 1 },
];
/** 대조 — 전과 같음(할 일 안내 0) */
const SAME: Case[] = [
  { what: '잃고 5초에 되찾음 — 그 뒤 20초 지나도 안내 없음', steps: ['lose', 5_000, 'restore', 20_000], open: ['되찾음'], stuck: 0 },
  { what: '되찾음만 — 띄우지 않음', steps: ['restore', 20_000], open: [], stuck: 0 },
  { what: '잃고 곧 듣기를 풂 — 20초 지나도 안내 없음', steps: ['lose', 'off', 20_000], open: [], stuck: 0 },
  { what: '잃고 9.9초 — 아직 안내 없음', steps: ['lose', 9_900], open: ['잃음'], stuck: 0 },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

function check({ steps, open, stuck }: Case): void {
  const { list, run } = setup();
  for (const s of steps) run(s);
  expect(list.filter((t) => t.open).map((t) => NAME[t.msg] ?? t.msg)).toEqual(open);
  const hints = list.filter((t) => t.msg === CONTEXT_STUCK_MESSAGE);
  expect(hints).toHaveLength(stuck);
  // 할 일 안내는 info · 되찾을 때까지 남김(알림 칸 한도에 밀리지 않음 — 144차 keep), 끝에 남은 시계 0(되찾음·풂·울림)
  for (const t of hints) expect([t.kind, t.ms, t.keep]).toEqual(['info', DAY, true]);
  if (steps.at(-1) !== 9_900) expect(vi.getTimerCount()).toBe(0);
}

describe('문맥을 끝내 되찾지 못하면 10초 뒤 할 일 안내(491차 — SKP 480 꼴)', () => {
  it.each(FIXED)('$what', (c) => check(c));
});

describe('대조 — 10초 안에 되찾거나 듣기를 풀면 안내 없음(491차)', () => {
  it.each(SAME)('$what', (c) => check(c));
});

describe('할 일 안내 원문(491차)', () => {
  it('새 원문은 네 언어 사전에 있다', () => {
    for (const lang of ['en', 'ja', 'zh-CN', 'de']) expect(translate(CONTEXT_STUCK_MESSAGE, lang), lang).not.toMatch(/[가-힣]/);
  });
});
