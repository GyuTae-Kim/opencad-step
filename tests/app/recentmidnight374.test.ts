// @vitest-environment jsdom
/**
 * 374차(DWG 484차 꼴 — 리드가 정함): 시작 화면 최근 문서 줄의 때 글(recentTimeLabel — 그린 날 기준: 오늘이면 시각만, 올해면 연도 없이)은
 * 시작·남김·지움·언어 바꿈·되살림(274차 pageshow)·탭이 다시 보임(283차 visibilitychange)에만 다시 그려, 시작 화면을 숨기지 않고 켜 둔 채 0시를 넘기면
 * 어제 연 파일이 날짜 없이 시각만(해를 넘기면 연도 없이) 남았다.
 * 고친 뒤: 목록을 그릴 때마다 다음 0시(이 기기 시각) 1초 뒤 시계 하나를 다시 걸고(앞 시계는 거둠·빈 목록은 걸지 않음), 울리면 줄을 새로 만들지 않고 그 자리
 * 때 글만 다시 쓴다(줄의 키보드 초점 그대로). 울릴 때 시작 화면이 숨었으면(문서를 연 뒤) 쓰지도 다시 걸지도 않는다.
 * 실제 앱(StepApp 생성자 + start — 최근 문서는 메모리 저장, 해석 워커는 아무것도 하지 않음)에 가짜 시계(setTimeout·clearTimeout·Date)로 본다.
 * ci-guard 18·19번: 가짜 시계·가짜 전역·시작 화면 숨김은 시험마다 finally·파일 끝에 되돌린다(앱 시계는 공용 설정이 비운다). 13번: 기다림은 가짜 시계와
 * 마이크로태스크만 비우는 고리(13번 예외)뿐.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { screenLanguage } from '../../src/app/display';
import { recentTimeLabel, RecentStore, untilNextDay, type RecentBackend, type RecentEntry } from '../../src/app/recent';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

/** 아무것도 하지 않는 워커(start가 미리 띄우는 해석 워커 — jsdom에는 Worker가 없다) */
class IdleWorker {
  onmessage: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

/** 이 기기의 최근 문서 저장(메모리 — jsdom에는 IndexedDB가 없다, 일은 마이크로태스크로만) */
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

/** 앱 안쪽(시험에서만 읽고 바꾼다) */
interface Inner {
  recent: RecentStore;
  startEl: HTMLElement;
  refreshRecent(): Promise<void>;
}

let root: HTMLElement;
let app: StepApp;
let inner: Inner;

beforeAll(async () => {
  g.Worker = IdleWorker;
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = new StepApp(root);
  inner = app as unknown as Inner;
  inner.recent = new RecentStore(mem);
  await app.start();
});
afterAll(async () => {
  vi.useRealTimers();
  root?.remove();
  g.Worker = saved.worker;
  await mem.clear();
});

/** 최근 문서 줄(이름으로) */
const rowOf = (name: string): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>('.recent-list > .recent-row')].find((r) => r.querySelector('.recent-name')?.textContent === name);
/** 그 줄의 때 글(「크기 · 때」의 뒤 조각) */
const metaOf = (name: string): string | undefined => rowOf(name)?.querySelector('.recent-meta')?.textContent?.split(' · ')[1];
const label = (time: number, now: number): string => recentTimeLabel(time, now, screenLanguage());

/** 가짜 시계(setTimeout·clearTimeout·Date — 지금을 now로) 안에서 이름마다 그 때 남긴 목록을 그린 뒤 run */
async function at(now: number, files: [name: string, time: number][], run: () => Promise<void> | void): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  try {
    vi.setSystemTime(now);
    await mem.clear();
    for (const [name, time] of files) await new RecentStore(mem, () => time).add(name, new Blob(['ISO-10303-21;']));
    await inner.refreshRecent();
    await drain();
    await run();
  } finally {
    // 비운 목록을 가짜 시계 안에서 다시 그려 앱 시계를 가짜 쪽에서 거둔 뒤 되돌린다
    inner.startEl.hidden = false;
    (document.activeElement as HTMLElement | null)?.blur();
    await mem.clear();
    await inner.refreshRecent();
    await drain();
    vi.useRealTimers();
  }
}

describe('374차: 시작 화면을 켜 둔 채 0시를 넘겨도 최근 문서 때 글이 낡지 않는다', () => {
  it('0시를 넘기면(1초 뒤) 어제 연 파일의 때 글이 시각만 → 날짜와 함께 — 줄을 새로 만들지 않고 그 자리(열기 단추 초점 그대로), 다음 날 0시에도 다시 건다', async () => {
    const bad: string[] = [];
    const T0 = new Date(2026, 11, 1, 21, 5).getTime();
    const T1 = new Date(2026, 11, 1, 23, 59, 30).getTime();
    await at(T1, [['night.stp', T0], ['older.stp', new Date(2026, 10, 3, 9, 0).getTime()]], async () => {
      const row = rowOf('night.stp');
      const open = row?.querySelector<HTMLElement>('.recent-open');
      open?.focus();
      const first = metaOf('night.stp');
      vi.advanceTimersByTime(29_000);
      const before = metaOf('night.stp');
      vi.advanceTimersByTime(2_000);
      const after = metaOf('night.stp');
      const want = label(T0, Date.now());
      if (first !== label(T0, T1) || before !== first) bad.push(`0시 전 ${JSON.stringify([first, before])} — ${label(T0, T1)} 그대로여야`);
      if (after !== want) bad.push(`0시 1초 뒤 ${after} — ${want}이어야(어제 연 파일은 날짜와 함께)`);
      if (rowOf('night.stp') !== row) bad.push('줄을 새로 만듦 — 그 자리 때 글만 다시 써야');
      if (document.activeElement !== open) bad.push(`초점이 ${(document.activeElement as HTMLElement | null)?.className ?? 'null'}로 — 그 줄 열기 단추 그대로여야`);
      // 다음 날 0시(하루 뒤)에도 울린다 — 걸린 것은 시계 하나
      const next = new Date(2026, 11, 3, 0, 0, 1).getTime();
      vi.advanceTimersByTime(next - Date.now());
      if (metaOf('night.stp') !== label(T0, next)) bad.push(`이튿날 0시 뒤 ${metaOf('night.stp')} — ${label(T0, next)}이어야`);
      if (metaOf('older.stp') !== label(new Date(2026, 10, 3, 9, 0).getTime(), next)) bad.push(`older.stp ${metaOf('older.stp')}`);
    });
    expect(label(T0, T1)).not.toBe(label(T0, T1 + 31_000));
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('해를 넘기면(1월 1일 0시) 작년 12월 31일에 연 파일의 때 글에 연도가 붙는다', async () => {
    const T0 = new Date(2026, 11, 31, 18, 0).getTime();
    const T1 = new Date(2026, 11, 31, 23, 59, 50).getTime();
    let got: (string | undefined)[] = [];
    await at(T1, [['eve.stp', T0]], () => {
      const before = metaOf('eve.stp');
      vi.advanceTimersByTime(11_000);
      got = [before, metaOf('eve.stp')];
    });
    expect(got).toEqual([label(T0, T1), label(T0, T1 + 11_000)]);
    expect(label(T0, T1 + 11_000)).toContain('2026');
    expect(label(T0, T1)).not.toContain('2026');
  });

  it('반례 — 울릴 때 시작 화면이 숨었으면(문서를 연 뒤) 쓰지도 다시 걸지도 않고, 빈 목록은 걸지 않으며, 다시 그리면 앞 시계를 거둔다(걸린 시계 하나)', async () => {
    const bad: string[] = [];
    const T0 = new Date(2026, 11, 1, 21, 5).getTime();
    const T1 = new Date(2026, 11, 1, 23, 59, 30).getTime();
    await at(T1, [['night.stp', T0]], async () => {
      if (vi.getTimerCount() !== 1) bad.push(`그린 뒤 걸린 시계 ${vi.getTimerCount()} — 1이어야`);
      await inner.refreshRecent();
      await drain();
      await inner.refreshRecent();
      await drain();
      if (vi.getTimerCount() !== 1) bad.push(`세 번 그린 뒤 걸린 시계 ${vi.getTimerCount()} — 앞 것을 거둬 1이어야`);
      inner.startEl.hidden = true;
      vi.advanceTimersByTime(60_000);
      if (metaOf('night.stp') !== label(T0, T1)) bad.push(`숨은 시작 화면의 때 글을 씀: ${metaOf('night.stp')}`);
      if (vi.getTimerCount() !== 0) bad.push(`숨은 시작 화면에서 다시 건 시계 ${vi.getTimerCount()} — 0이어야`);
    });
    await at(T1, [], () => {
      if (vi.getTimerCount() !== 0) bad.push(`빈 목록에 건 시계 ${vi.getTimerCount()} — 0이어야`);
    });
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('다음 0시까지(이 기기 시각): 0시 반 초 전이면 500 ms, 0시 바로이면 하루(0이 아님 — 곧바로 다시 울리지 않음)', () => {
    const day = new Date(2026, 11, 3).getTime() - new Date(2026, 11, 2).getTime();
    expect([untilNextDay(new Date(2026, 11, 1, 23, 59, 59, 500).getTime()), untilNextDay(new Date(2026, 11, 2).getTime()), untilNextDay(new Date(2026, 11, 31, 12, 0).getTime())]).toEqual([500, day, 12 * 3_600_000]);
  });
});
