/**
 * 칠할 넓이 워커(615차): 면마다 닿은 만큼과 막힌 만큼(src/app/coat.ts), 구멍과 마개 · 끼움 · 체결 부품을 화면 밖에서 찾는다. 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findCoat } from '../app/coat';
import type { CoatRequest, CoatResponse } from '../app/coatask';
import { seekCoat } from '../app/coatseek';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: CoatResponse): void => ctx.postMessage(m, m.type === 'coat' ? m.found.coat.bodies.flatMap((b) => b.faces.flatMap((x) => (x.cut ? [x.cut.at.buffer, x.cut.state.buffer] : []))) : []);

ctx.onmessage = (ev: MessageEvent<CoatRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id, ask } = req;
  let last = 0;
  try {
    const coat = findCoat(ask, (done, total) => {
      const t = performance.now();
      if (t - last < 100) return;
      last = t;
      say({ id, type: 'progress', done, total });
    });
    say({ id, type: 'coat', found: seekCoat(ask, coat) });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
