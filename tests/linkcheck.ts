/**
 * 620차: 이어 움직이기(src/app/linkage.ts · linkask.ts · linkview.ts)를 답을 손으로 아는 합성 기구로 견주는 도우미(실제 CAD 파일 아님). 막대와 핀을 STEP으로 짓고 앱의 길로 다시 읽는다.
 *
 * 무작위로 가기 전에 적은, 화면에서는 움직였는데 실제로 만들고 나서 안 움직일 일 스무 가지:
 * ① 죽는 점에서 다른 갈래로 넘어가 그럴듯하게 계속 움직여 보임 ② 처음과 끝은 되는데 도중에 걸림 ③ 핀이 가장 가까운 구멍이 아니라 다른 구멍에 이어진 것 ④ 평행한 링크가 한 줄이 된 데서 엇갈린 쪽으로 넘어감(둘 다 답임)
 * ⑤ 걸음 사이에 죽는 점을 건너뛰어 아예 보지 못함 ⑥ 슬라이더를 끌 때 크랭크가 한 줄이 되는 데 ⑦ 거의 한 줄이라 셈으로는 지나가지만 틈만으로도 뒤집히는 것 ⑧ 이음 하나를 빠뜨려 한 부품이 제자리에 떠 있는데 움직인다고 함
 * ⑨ 이음이 남아(같은 막대 셋) 치수가 조금만 달라도 끼는 것 ⑩ 축이 나란하지 않아 한 평면에서 못 움직이는 것 ⑪ 미끄럼의 방향이 핀의 축에 기운 것 ⑫ 가만히 있는 부품을 잘못 골라 거꾸로 움직임 ⑬ 두 부품이 이미 붙어 있는데 핀으로 이은 것
 * ⑭ 끄는 축이 아닌 데서 끄는 부품과 밑판을 함께 묶은 것 ⑮ 한 축에 부품 셋(가위의 가운데 핀)인데 둘만 이은 것 ⑯ 좌우 두 핀을 이음 둘로 세어 넘친다고 함(또는 정말 넘치는 것을 모름) ⑰ 조립된 자리가 이미 죽는 점인 것
 * ⑱ 미끄러지는 부품이 홈의 끝에서 빠지는 것 ⑲ 죽는 점 가까이에서 힘이 모자라 먼저 멈추는 것 ⑳ 인치 파일에서 자리와 거리를 mm로 적는 것. ② ⑱ ⑲는 이 차수에서 보지 않고 화면이 그렇게 말한다
 */
import type { StepDoc } from '../src/app/doc';
import { type Form, type Node, write } from './comparecheck';
import { extrude, pts, rev, type Seg } from './solids';
import { readText } from './wallcheck';

export type At = readonly [number, number];
const circle = (r: number, x: number, y: number): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];
/** 핀 구멍들을 지나는 막대: 둘이면 그 둘을 따라 누운 네모, 아니면 둘러싼 네모. 구멍은 Ø6 */
export const bar = (name: string, holes: readonly At[], z0: number, z1: number, r = 3): Node => ({
  name,
  solid: (w) => {
    const [a, b] = [holes[0]!, holes[1] ?? holes[0]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u: At = holes.length === 2 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : [1, 0];
    const on = holes.map(([x, y]): At => [x * u[0] + y * u[1], y * u[0] - x * u[1]]);
    const [x0, x1] = [Math.min(...on.map((p) => p[0])) - 6, Math.max(...on.map((p) => p[0])) + 6];
    const [y0, y1] = [Math.min(...on.map((p) => p[1])) - 6, Math.max(...on.map((p) => p[1])) + 6];
    const back = ([x, y]: At): [number, number] => [x * u[0] - y * u[1], x * u[1] + y * u[0]];
    return extrude(w, [pts(...([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as At[]).map(back)), ...holes.map(([x, y]) => rev(circle(r, x, y)))], z0, z1);
  },
});
export const peg = (name: string, [x, y]: At, z0: number, z1: number, r = 3): Node => ({ name, solid: (w) => extrude(w, [circle(r, x, y)], z0, z1) });
/** 밑판 · 크랭크(O–B) · 링크(B–C) · 팔(C–D)과 핀 넷. 축은 Z */
export const fourBar = (B: At, C: At, D: At): Node[] => [
  bar('Base', [[0, 0], D], -6, 0), bar('Crank', [[0, 0], B], 0, 4), bar('Link', [B, C], 4, 8), bar('Arm', [C, D], 0, 4),
  peg('Pin O', [0, 0], -6, 4), peg('Pin B', B, 0, 8), peg('Pin C', C, 0, 8), peg('Pin D', D, -6, 4),
];
export const readLinks = (kids: Node[], form: Form = {}): StepDoc => readText(write({ name: 'Asm', kids }, form)) as StepDoc;

/** 두 원이 만나는 점 가운데 B에서 D를 볼 때 왼쪽(side > 0)이나 오른쪽. 만나지 않으면 null */
export function meetOf(B: At, b: number, D: At, c: number, side: number): At | null {
  const [x, y] = [D[0] - B[0], D[1] - B[1]];
  const l = Math.hypot(x, y);
  const k = (l * l + b * b - c * c) / (2 * l);
  const q = b * b - k * k;
  return q < 0 ? null : [B[0] + (x * k - y * side * Math.sqrt(q)) / l, B[1] + (y * k + x * side * Math.sqrt(q)) / l];
}
export const spun = ([x, y]: At, t: number): At => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
