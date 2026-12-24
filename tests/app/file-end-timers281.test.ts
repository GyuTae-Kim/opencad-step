// @vitest-environment jsdom
/**
 * 281차(CI — 공용 규칙 19번, NC 266차 file-end-timers266 꼴): 모든 시험 파일 앞에서 읽히는 tests/file-end-timers.ts(vite.config.ts test.setupFiles)가
 * jsdom 파일이 건 시계를 적어 두고 파일 끝에 비우며, 끝난 뒤에 울리는 것은 부르지 않는지 본다. 설정에서 빠지거나 감싸기가 풀리면 실패한다(18번의 재발 막기 —
 * STEP은 앱을 세우고 파일 끝 시계 정리가 없는 시험이 18개였다, 280차 셈). STEP의 파일 끝 시계 장부(276~280차 — 이 감싼 시계를 한 겹 더 감쌌다가 되돌림)와
 * 가짜 시계(vi.useFakeTimers)가 위에 얹혔다 돌아와도 공용 기록이 그대로인지도 본다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fileTimers } from '../file-end-timers';

const ROOT = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('jsdom 시험 파일 끝 시계 비우기(281차 — 공용 규칙 19번)', () => {
  it('설정이 모든 시험 파일 앞에서 읽고, 파일 끝 고리로 비운다', () => {
    expect(read('vite.config.ts')).toMatch(/^\s*setupFiles: \['\.\/tests\/compile-cache\.ts', '\.\/tests\/file-end-timers\.ts', '\.\/tests\/idle-wait\.ts', '\.\/tests\/fast-dom\.ts'\],$/m);
    const src = read('tests/file-end-timers.ts');
    expect(src).toMatch(/^ {2}afterAll\(\(\) => \{$/m);
    expect(src.match(/^ {2}g\.(?:setTimeout|setInterval|clearTimeout|clearInterval) = /gm)?.length).toBe(4);
  });

  it('이 파일이 건 setTimeout·setInterval은 울리거나 비울 때까지 적혀 있고, 파일이 끝난 뒤에 울리는 것은 부르지 않는다', async () => {
    const s = fileTimers()!;
    expect(s.open).toBe(true);
    const long = setTimeout(() => {}, 60_000);
    const tick = setInterval(() => {}, 60_000);
    expect([s.pending.has(long), s.pending.has(tick)]).toEqual([true, true]);
    clearTimeout(long);
    clearInterval(tick);
    expect([s.pending.has(long), s.pending.has(tick)]).toEqual([false, false]);
    // 파일 끝(afterAll이 하는 것)을 흉내: 끝나기 전에 건 것·끝난 뒤에 건 것 모두 울려도 부르지 않는다
    let called = 0;
    const before = setTimeout(() => called++, 0);
    s.open = false;
    const after = setTimeout(() => called++, 0);
    try {
      await vi.waitFor(() => expect([s.pending.has(before), s.pending.has(after)]).toEqual([false, false]), { timeout: 2000, interval: 10 });
    } finally {
      s.open = true;
    }
    expect(called).toBe(0);
    // 다시 연 뒤에 건 것은 그대로 부른다
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });

  it('STEP 시계 장부(276~280차 꼴 — 공용 시계를 한 겹 더 감쌌다가 되돌림)·가짜 시계가 위에 얹혔다 돌아와도 공용 기록이 그대로', () => {
    const s = fileTimers()!;
    const base = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
    // 장부 꼴: 모듈 맨 위에서 적은 real(= 공용이 감싼 시계)을 다시 감싼다
    const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
    const ledger = new Set<unknown>();
    g.setTimeout = (fn: () => void, ms?: number): unknown => {
      const id: unknown = real.setTimeout(() => {
        ledger.delete(id);
        fn();
      }, ms);
      ledger.add(id);
      return id;
    };
    let id: unknown;
    try {
      id = setTimeout(() => {}, 60_000);
      expect([ledger.has(id), s.pending.has(id)]).toEqual([true, true]);
      // 장부의 끝 비우기(real.clearTimeout)는 공용 기록에서도 지운다
      real.clearTimeout(id as ReturnType<typeof setTimeout>);
      expect(s.pending.has(id)).toBe(false);
    } finally {
      Object.assign(g, real);
    }
    expect(globalThis.setTimeout === base.setTimeout && globalThis.clearTimeout === base.clearTimeout).toBe(true);
    // 가짜 시계: 건 것은 공용 기록 밖(가짜 시계 몫), 되돌리면 공용 감싼 시계
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const fake = setTimeout(() => {}, 10);
      expect(s.pending.has(fake)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    expect(globalThis.setTimeout).toBe(base.setTimeout);
    const t = setTimeout(() => {}, 60_000);
    expect(s.pending.has(t)).toBe(true);
    clearTimeout(t);
    expect(s.pending.has(t)).toBe(false);
  });
});
