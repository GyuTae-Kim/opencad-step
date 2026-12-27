/** 접는 차례의 시험 도우미(607차): 표의 판금(sheetText.ts)을 STEP으로 지어 열고, 공구 하나로 차례를 찾아 짧은 글로 */
import { Bench, type Brake, type Fold, type FoldAnswer, findOrder, sheetOf, type Why } from '../src/app/foldorder';
import { sheetShape } from '../src/app/flatpaper';
import { allowance } from '../src/app/sheetflat';
import { readSheet } from '../src/app/sheetmetal';
import { load, Moved } from './centercheck';
import { type Bend, foldSheet, type Panel, rectangle } from './sheetText';

export const K = 0.4468;
export const BRAKE: Brake = { vee: 8, punch: 'straight', tip: 88, high: 120, body: 20, back: 20, dieWide: 40, dieHigh: 80, beam: 80, long: 3000 };
/** 변 하나 전체에 붙는 날개 */
export const flange = (edge: number, wide: number, h: number, more: Partial<Bend> & { bends?: Bend[] } = {}): Bend => {
  const { bends, ...rest } = more;
  return { edge, at: 0, wide, r: 2, angle: Math.PI / 2, up: true, panel: { ring: rectangle(wide, h), ...(bends ? { bends } : {}) }, ...rest };
};
export function benchOf(root: Panel, t: number, m: Partial<Brake> = {}): Bench {
  const w = new Moved();
  w.product('판', [foldSheet(w, root, t)], w.context('mm'));
  const d = load(w);
  const p = readSheet(sheetShape(d, d.scene.meshes[0]!)!);
  if ('why' in p) throw new Error(p.why);
  return new Bench(sheetOf(p, (b) => allowance(p.bends[b]!, p.t, K), 1), { ...BRAKE, ...m });
}
export function solve(b: Bench): FoldAnswer {
  for (const work = findOrder(b); ; ) {
    const { value, done } = work.next();
    if (done) return value;
  }
}
const n = (v: number): string => String(Number(v.toFixed(1)));
export const whyOf = (w: Why): string => [w.why, ...(w.at === undefined ? [] : [w.at > 0 ? '도중' : '처음부터']), ...(w.has === undefined ? [] : [`${n(w.has)} < ${n(w.need!)}`])].join(' ');
export const stepOf = (x: Fold): string => [`${x.up ? '위' : '아래'}`, ...(x.flip ? ['뒤집기'] : []), ...(x.turn ? [`${Math.abs(Math.round(x.turn))}°`] : []), x.gauge === null ? '-' : `${n(x.gauge)}${x.low ? '(낮춤)' : ''}`, ...(x.stuck ? [`✗${whyOf(x.stuck)}`] : [])].join(' ');
