/**
 * 접는 차례 워커(607차): 판금 하나의 차례를 찾는다(src/app/foldorder.ts). 화면이 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import type { FoldRequest, FoldResponse } from '../app/foldask';
import { Bench, findOrder, sheetOf } from '../app/foldorder';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: FoldResponse): void => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<FoldRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id, plan, wide, k, brake } = req;
  let last = 0;
  try {
    for (const work = findOrder(new Bench(sheetOf(plan, (b) => wide[b]!, k), brake)); ; ) {
      const { value, done } = work.next();
      if (done) return say({ id, type: 'order', answer: value });
      const now = performance.now();
      if (now - last < 100) continue;
      last = now;
      say({ id, type: 'progress', part: value });
    }
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
