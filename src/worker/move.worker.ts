/**
 * 움직여 보기 워커(597차): 고른 바디들을 돌리거나 밀 때 처음 걸리는 데를 화면 밖에서 찾는다(src/app/movesweep.ts). 한 번 셈한 형상을 두고, 화면이 자세를 멈출 때마다 그 자세에서 겹친 짝을 답한다.
 * 진행은 100 ms에 한 번 이하로 알린다. 걸리는 데를 다 찾으면 그것부터 답하고(seeking), 가장 가까운 틈은 이어서 찾는다.
 * 이어 움직이기(621차 — src/app/linksweep.ts)는 그때까지 찾은 것을 그대로 보낸다: 멈추면 거기까지 본 것이 남는다
 */
/// <reference lib="webworker" />
import { LinkSweep } from '../app/linksweep';
import { type MotionAsk, overlapsAt, sweep } from '../app/movesweep';
import type { MoveRequest, MoveResponse } from '../app/moveask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: MoveResponse): void => ctx.postMessage(m);
let asked: MotionAsk | null = null;
let linked: LinkSweep | null = null;

ctx.onmessage = (ev: MessageEvent<MoveRequest>) => {
  const req = ev.data;
  if (!req) return;
  try {
    if (req.type === 'pose') {
      say({ id: req.id, type: 'pose', pairs: linked ? linked.overlaps(req.s, req.pairs) : asked ? overlapsAt(asked, req.s, req.pairs) : [] });
      return;
    }
    if ('links' in req) {
      linked = new LinkSweep(req);
      if (req.type === 'linkhold') return;
      let told = performance.now();
      const answer = linked.run((now) => {
        if (performance.now() - told < 100) return;
        told = performance.now();
        say({ id: req.id, type: 'linked', answer: now(), done: false });
      });
      say({ id: req.id, type: 'linked', answer, done: true });
      return;
    }
    asked = req;
    if (req.type === 'hold') return;
    let last = performance.now();
    const answer = sweep(req, (done, total) => {
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      say({ id: req.id, type: 'progress', done, total });
    }, (first) => say({ id: req.id, type: 'moved', answer: first, seeking: true }));
    say({ id: req.id, type: 'moved', answer });
  } catch (e) {
    say({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
