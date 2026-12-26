/**
 * 원판에 앉히기 워커(606차): 묶음마다 네모로 놓은 답을 먼저 내놓고, 윤곽 그대로 앉히며 더 나은 답이 나올 때마다 보낸다(src/app/nest.ts). 화면이 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다:
 * 멈추면 그때까지 받은 답을 쓴다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { nest, type NestAsk } from '../app/nest';
import type { NestRequest, NestResponse } from '../app/nestask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: NestResponse): void => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<NestRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id, asks } = req;
  let last = 0;
  const run = (ask: NestAsk, at: number): void => {
    for (const work = nest(ask); ; ) {
      const { value, done } = work.next();
      if (typeof value === 'object') say({ id, type: 'best', at, result: value });
      if (done) return;
      const now = performance.now();
      if (typeof value !== 'number' || now - last < 100) continue;
      last = now;
      say({ id, type: 'progress', at, part: value });
    }
  };
  try {
    // 멈춰도 묶음마다 답이 하나는 있게 네모로 놓은 것부터
    if (asks.length > 1) asks.forEach((ask, at) => ask.how === 'shape' && !ask.fixed && run({ ...ask, how: 'box', turns: ask.turns === 'fine' ? 'quarter' : ask.turns }, at));
    asks.forEach(run);
    say({ id, type: 'nests' });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
