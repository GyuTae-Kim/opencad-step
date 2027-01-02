/** 호스와 케이블 워커(626차): 부품들을 한 번 받아 쥐고, 줄이 바뀔 때마다 가운데 줄 · 길이 · 가장 급한 데 · 부품까지의 틈을 셈해 돌려준다(src/app/hosenear.ts). 줄을 더하거나 고칠 때만 화면이 묻는다 */
/// <reference lib="webworker" />
import { type HoseAnswer, type HoseAsk, HoseNear } from '../app/hosenear';
import { errorText } from '../app/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const tell = (m: HoseAnswer): void => ctx.postMessage(m);
let held: HoseNear | null = null;

ctx.onmessage = ({ data: req }: MessageEvent<HoseAsk>) => {
  if (!req) return;
  const { id, first, lines, on } = req;
  try {
    if (first) held = new HoseNear(first);
    tell({ id, type: 'hose', lines: held!.answer(lines, on) });
  } catch (e) {
    tell({ id, type: 'error', message: errorText(e) });
  }
};
// 받은 것을 풀지 못하면 id 0 오류로 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => tell({ id: 0, type: 'error', message: '' });
