/**
 * 3D 프린트 표 워커(605차): 서로 다른 형상마다 놓는 쪽과 받침, 얇은 벽 · 좁은 틈 · 작은 구멍 · 막힌 빈 속을 잰다(src/app/print.ts). 화면이 한 번 물을 때마다 한 번 재고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { type PrintAnswer, readPrint } from '../app/print';
import type { PrintRequest, PrintResponse } from '../app/printask';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: PrintResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

ctx.onmessage = (ev: MessageEvent<PrintRequest>) => {
  const req = ev.data;
  if (!req) return;
  let last = 0;
  try {
    const total = req.shapes.length;
    const result = req.shapes.map((s, i): PrintAnswer => {
      const step = (part: number): void => {
        const now = performance.now();
        if (now - last < 100) return;
        last = now;
        say({ id: req.id, type: 'progress', done: Math.floor((i + part) * 100) / 100, total });
      };
      step(0);
      return readPrint(s, req.mm, req, req.down[i]!, step) ?? { why: 'mesh' };
    });
    say({ id: req.id, type: 'prints', result }, result.flatMap((r) => ('why' in r ? [] : r.poses.map((p) => p.paint.buffer))));
  } catch (e) {
    say({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
