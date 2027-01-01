/**
 * 손이 끼일 데 워커(619차): 움직이는 동안 넣은 굵기가 들어갔다가 물리는 데를 화면 밖에서 찾는다(src/app/pinch.ts, 이어 움직일 때는 src/app/linkpinch.ts — 623차). 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findLinkPinches } from '../app/linkpinch';
import { findPinches } from '../app/pinch';
import type { PinchRequest, PinchResponse } from '../app/pinchask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: PinchResponse): void => ctx.postMessage(m, m.type === 'pinches' ? m.answer.list.flatMap((p) => [p.spots.buffer, ...(p.twin ?? []).map((t) => t.spots.buffer)]) : []);

ctx.onmessage = (ev: MessageEvent<PinchRequest>) => {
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
    const answer = 'links' in req.ask ? findLinkPinches(req.ask, tell) : findPinches(req.ask, tell);
    say({ id, type: 'pinches', answer });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
