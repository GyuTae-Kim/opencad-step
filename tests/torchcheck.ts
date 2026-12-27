/**
 * 611차: 용접 토치(src/app/torch.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). STEP으로 읽은 이음에서 토치를 대어 본 구간을 한 줄 글로 적는다
 */
import { findFasteners } from '../src/app/fasten';
import { findTorch, type Torch, type TorchAsk, type TorchResult } from '../src/app/torch';
import { startTorch, torchAsk } from '../src/app/torchask';
import { findWelds } from '../src/app/weld';
import { weldAsk } from '../src/app/weldtable';
import type { Kit } from './fitcheck';

export interface Tried {
  ask: TorchAsk;
  result: TorchResult;
  /** 구간들: 「리브→판 1: ok 0~99.02 · no 99.02~100 먼저 벽」 */
  said: string[];
}
/** pair는 볼 이음의 두 부품(찾은 차례 상관없이), change는 물음을 바꾸는 것 */
export function tryTorch(k: Kit, pair: [string, string], want: Partial<Torch> = {}, mm = 1, change: (a: TorchAsk) => void = () => {}): Tried {
  const d = k.load();
  const { ask, ids } = weldAsk(d, () => true, 0.1);
  const { shapes, seats } = structuredClone(ask);
  const at = d.scene.meshes.map((m) => m.id);
  const nameOf = (id: string): string => k.names[at.indexOf(id)]!;
  const joints = findWelds(shapes, seats, { gap: ask.gap, mm: ask.mm }, findFasteners(shapes, seats)).joints.filter((j) => [ids[j.a]!, ids[j.b]!].map(nameOf).sort().join() === [...pair].sort().join());
  const t = torchAsk(d, joints.map((j) => ({ pick: { on: true }, places: [j] })) as never, ids, at, mm, { ...startTorch(), ...want });
  change(t.ask);
  const result = findTorch(structuredClone(t.ask));
  const n = (v: number): string => String(Number(v.toFixed(1)));
  const said = result.seams.flatMap((x, i) => x.sides.flatMap((s, k2) => (s.runs.length ? [`${[joints[i]!.a, joints[i]!.b].map((q) => nameOf(ids[q]!)).join('→')} ${k2 + 1}: ${s.runs.map((r) => `${r.state} ${n(r.from)}~${n(r.to)}${r.hits.length ? ` ${r.before ? '먼저' : '막음'} ${r.hits.map((q) => nameOf(t.ids[q]!)).join('+')}` : ''}`).join(' · ')}`] : [])));
  return { ask: t.ask, result, said };
}
