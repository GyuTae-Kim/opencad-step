/**
 * 564차: 실제 앱(jsdom) 시험의 기다림을 시간이 아니라 「앱이 할 일이 없음」으로 본다. 많은 시험이 저마다 두던 settle은 누를 때마다 그림 두 번(16 ms씩)과 DOM이
 * 40 ms 조용한 것을 진짜 시계로 기다렸다 — 한 번에 75 ms 남짓이라, 한 파일이 600번 넘게 부르면 앱이 하는 일보다 기다림이 길었다(twoways511).
 *
 * fastApp()을 앱을 세우기 앞(beforeAll)에 부른다. 돌려주는 settle은 다음을 모두 볼 때까지 기다린다(마감 15 s — ci-guard 13번):
 *  - 그림 두 번(앱이 그림 뒤로 미룬 일 — 흔한 꼴은 requestAnimationFrame 뒤 setTimeout 0)
 *  - 잇달아 세 번, 그림 한 번을 지나도 DOM이 그대로이고 40 ms 안에 울릴 앱 시계가 없음 — 마지막 차례에는 받는 조각(동적 import)도 없음
 * 그림(requestAnimationFrame)은 화면 주사율(16 ms) 대신 다음 차례에 곧바로 부른다. 40 ms보다 먼 시계(알림 닫기 · 늦춘 다시 그리기)는 전의 settle처럼 기다리지 않는다.
 * 파일 끝(afterAll)에 restore로 전역을 되돌린다(ci-guard 19번).
 */
import { vi } from 'vitest';

type Fn = (...a: unknown[]) => unknown;
type Globals = { setTimeout: Fn; clearTimeout: Fn; requestAnimationFrame: Fn; cancelAnimationFrame: Fn };

/** 이만큼 안에 울릴 앱 시계는 기다린다(ms — 전의 settle이 조용한지 보던 시간) */
const SOON = 40;

export function fastApp(): { settle: () => Promise<void>; restore: () => void } {
  const g = globalThis as unknown as Globals;
  const real: Globals = { setTimeout: g.setTimeout, clearTimeout: g.clearTimeout, requestAnimationFrame: g.requestAnimationFrame, cancelAnimationFrame: g.cancelAnimationFrame };
  /** 앱이 건 시계 → 울릴 때 */
  const due = new Map<unknown, number>();
  g.setTimeout = (fn, ms, ...rest) => {
    const id: unknown = real.setTimeout(
      (...a: unknown[]) => {
        due.delete(id);
        (fn as Fn)(...a);
      },
      ms,
      ...rest,
    );
    due.set(id, performance.now() + (Number(ms) || 0));
    return id;
  };
  g.clearTimeout = (id) => {
    due.delete(id);
    return real.clearTimeout(id);
  };
  let frames = new Map<number, Fn>();
  let last = 0;
  let armed = false;
  g.requestAnimationFrame = (cb) => {
    frames.set(++last, cb as Fn);
    if (!armed) {
      armed = true;
      setImmediate(() => {
        // 한 그림 안에서 다시 부탁한 것은 다음 그림에
        const now = frames;
        frames = new Map();
        armed = false;
        for (const f of now.values()) f(performance.now());
      });
    }
    return last;
  };
  g.cancelAnimationFrame = (id) => frames.delete(id as number);

  /** 그림 한 번과 그 뒤 차례 하나 */
  const frame = (): Promise<void> => new Promise((r) => g.requestAnimationFrame(() => setImmediate(r)));
  const soon = (): boolean => {
    const t = performance.now() + SOON;
    for (const at of due.values()) if (at <= t) return true;
    return false;
  };
  const settle = async (): Promise<void> => {
    const end = performance.now() + 15_000;
    let quiet = 0;
    const mo = new MutationObserver(() => (quiet = 0));
    await frame();
    await frame();
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (quiet < 3) {
        if (performance.now() > end) throw new Error('기다림 끝: 앱이 조용해지지 않음');
        await frame();
        // 받는 조각은 마지막 차례에 한 번만 본다(모듈을 모두 훑는다). 받은 조각이 DOM을 바꾸면 처음부터
        if (++quiet === 3) await vi.dynamicImportSettled();
        if (soon()) quiet = 0;
      }
    } finally {
      mo.disconnect();
    }
  };
  return { settle, restore: () => void Object.assign(g, real) };
}
