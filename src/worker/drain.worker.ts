/**
 * 고이는 데 워커(612차): 정한 자세에서 액이나 공기가 남는 자리와, 덜 고이는 자세를 화면 밖에서 셈한다(src/app/drain.ts). 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { bestPose, findPools } from '../app/drain';
import type { DrainRequest, DrainResponse } from '../app/drainask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: DrainResponse): void => ctx.postMessage(m, m.type === 'drain' ? m.result.pools.map((p) => p.skin.buffer) : []);

ctx.onmessage = (ev: MessageEvent<DrainRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id, ask, swing } = req;
  let last = 0;
  try {
    if (swing === undefined) return say({ id, type: 'drain', result: findPools(ask) });
    const { now, best } = bestPose(ask, swing, (done, total) => {
      const t = performance.now();
      if (t - last < 100) return;
      last = t;
      say({ id, type: 'progress', done, total });
    });
    say({ id, type: 'pose', now, best });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
