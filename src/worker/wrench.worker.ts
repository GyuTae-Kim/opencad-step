/**
 * 볼트를 조일 공구 워커(609차): 볼트마다 공구가 들어가고 도는지를 화면 밖에서 셈한다(src/app/wrench.ts). 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findWrench, tryTools } from '../app/wrench';
import type { WrenchRequest, WrenchResponse } from '../app/wrenchask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: WrenchResponse): void => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<WrenchRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id } = req;
  let last = 0;
  try {
    const tell = (done: number, total: number): void => {
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      say({ id, type: 'progress', done, total });
    };
    if (req.trials) say({ id, type: 'tries', says: tryTools(req, req.trials, tell) });
    else say({ id, type: 'wrench', result: findWrench(req, tell) });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
