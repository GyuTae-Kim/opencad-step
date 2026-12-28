/**
 * 담기 워커(614차): 부품을 두른 네모(src/app/hug.ts)와, 상자와 팔레트에 담는 셈(src/app/pack.ts)을 화면 밖에서 한다. 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { hug } from '../app/hug';
import { solve } from '../app/pack';
import type { PackRequest, PackResponse } from '../app/packask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: PackResponse): void => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<PackRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id } = req;
  let last = 0;
  const step = (done: number, total: number): void => {
    const t = performance.now();
    if (t - last < 100) return;
    last = t;
    say({ id, type: 'progress', done, total });
  };
  try {
    if (req.type === 'hugs') {
      const { shapes, pieces, mm, up } = req;
      say({ id, type: 'hugs', hugs: pieces.map((seats, i) => (step(i, pieces.length), [hug(shapes, seats, mm, null), hug(shapes, seats, mm, up)] as const)) });
    } else say({ id, type: 'pack', answer: solve(req.job, step) });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
