/**
 * 깎기 표 워커(604차): 서로 다른 형상마다 깎는 방향과 안쪽 모서리 · 홈 · 벽 · 구멍을 잰다(src/app/mill.ts). 굽힌 판금과 굽힌 관은 깎는 부품이 아니므로 까닭만 돌려준다.
 * 화면이 한 번 물을 때마다 한 번 재고, 화면이 끝낸다. 진행은 100 ms에 한 번 이하로 알린다
 */
/// <reference lib="webworker" />
import { type MillAnswer, readMill } from '../app/mill';
import type { MillRequest, MillResponse } from '../app/millask';
import { readSheet } from '../app/sheetmetal';
import { bentStock } from '../app/tubes';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const say = (m: MillResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

ctx.onmessage = (ev: MessageEvent<MillRequest>) => {
  const req = ev.data;
  if (!req) return;
  let last = 0;
  try {
    const { mm, reach } = req;
    const total = req.shapes.length;
    const result = req.shapes.map((s, i): MillAnswer => {
      const step = (part: number): void => {
        const now = performance.now();
        if (now - last < 100) return;
        last = now;
        say({ id: req.id, type: 'progress', done: Math.floor((i + part) * 100) / 100, total });
      };
      step(0);
      const sheet = readSheet({ ...s, mm: 1 / mm }, true);
      if (!('why' in sheet) && sheet.bends.length) return { why: 'sheet' };
      if (bentStock({ ...s, mm: 1 / mm }, null)?.bent) return { why: 'tube' };
      return readMill(s, mm, { reach }, step) ?? { why: 'mesh' };
    });
    const paints = result.flatMap((r) => ('why' in r ? [] : [r.paint]));
    say({ id: req.id, type: 'mills', result }, paints.flatMap((p) => [p.kind.buffer, p.tri.buffer, p.corner.buffer, p.part.buffer]));
  } catch (e) {
    say({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
ctx.onmessageerror = () => say({ id: 0, type: 'error', message: '' });
