/**
 * 손이 끼일 데 워커(619차): 움직이는 동안 넣은 굵기가 들어갔다가 물리는 데를 화면 밖에서 찾는다(src/app/pinch.ts). 한 번 물을 때마다 한 번 돌고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { findPinches } from '../app/pinch';
import type { PinchRequest, PinchResponse } from '../app/pinchask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: PinchResponse): void => ctx.postMessage(m, m.type === 'pinches' ? m.answer.list.map((p) => p.spots.buffer) : []);

ctx.onmessage = (ev: MessageEvent<PinchRequest>) => {
  const req = ev.data;
  if (!req) return;
  const { id } = req;
  let last = 0;
  try {
    const answer = findPinches(req.ask, (done, total) => {
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      say({ id, type: 'progress', done, total });
    });
    say({ id, type: 'pinches', answer });
  } catch (e) {
    say({ id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
