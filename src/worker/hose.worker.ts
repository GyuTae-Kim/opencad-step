/**
 * 호스와 케이블 워커(626차): 부품들을 한 번 받아 쥐고, 줄이 바뀔 때마다 가운데 줄 · 길이 · 가장 급한 데 · 부품까지의 틈을 셈해 돌려준다(src/app/hosenear.ts). 줄을 더하거나 고칠 때만 화면이 묻는다.
 * 627차: 움직이는 동안 구간마다 드는 길이와 반지름(src/app/hosemove.ts)도. 화면은 그 일에 이 워커를 하나 더 띄우고, 물음이 바뀌면 끝내고 다시 띄운다
 */
/// <reference lib="webworker" />
import { ride, type RideAnswer, type RideAsk } from '../app/hosemove';
import { type HoseAnswer, type HoseAsk, HoseNear } from '../app/hosenear';
import { errorText } from '../app/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const tell = (m: HoseAnswer | RideAnswer): void => ctx.postMessage(m);
let held: HoseNear | null = null;

ctx.onmessage = ({ data: req }: MessageEvent<HoseAsk | RideAsk>) => {
  if (!req) return;
  const { id } = req;
  try {
    if (req.type === 'ride') return tell({ id, type: 'ride', spans: ride(req) });
    if (req.first) held = new HoseNear(req.first);
    tell({ id, type: 'hose', ...held!.whole(req.lines, req.on, req.net) });
  } catch (e) {
    tell({ id, type: 'error', message: errorText(e) });
  }
};
// 받은 것을 풀지 못하면 id 0 오류로 — 화면은 워커가 멈춘 것으로 받는다
ctx.onmessageerror = () => tell({ id: 0, type: 'error', message: '' });
