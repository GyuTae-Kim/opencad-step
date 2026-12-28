/**
 * 이 부품을 빼려면 워커(616차): 먼저 체결 부품과 끼움을 찾아 주고(read), 고른 부품을 빼는 차례(src/app/pullout.ts · pullplan.ts)를 화면 밖에서 셈한다. 같은 부품들에서 고른 것이나 값만 바꿔 다시 물으면 본 것을 그대로 쓴다.
 * 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findFasteners } from '../app/fasten';
import { findFits } from '../app/fits';
import type { PullWorkerRequest, PullWorkerResponse } from '../app/pullask';
import { Bench } from '../app/pullout';
import { planPull } from '../app/pullplan';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: PullWorkerResponse): void => ctx.postMessage(m);
let bench: Bench | null = null;

ctx.onmessage = (ev: MessageEvent<PullWorkerRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id } = req;
  let last = 0;
  const progress = (done: number, total: number): void => {
    const t = performance.now();
    if (t - last < 100) return;
    last = t;
    say({ id, type: 'progress', done, total });
  };
  try {
    if (req.type === 'read') say({ id, type: 'read', bolts: findFasteners(req.shapes, req.seats, progress), fits: findFits(req.shapes, req.seats, progress) });
    else {
      if (req.shape) bench = new Bench(req.shape.pieces, req.shape.atoms);
      say({ id, type: 'plan', plan: planPull(bench!, req.ask, req.wrench, progress) });
    }
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
