/**
 * 검사표(598차)에 적은 잰 값을 사슬의 치수로(600차 — 순수, DOM 없음. 공차 쌓기 조각): 같은 부품의 검사표에서 그 치수와 꼭 같은 것을 잰 줄을 찾는다.
 *
 * - 공칭이 같다는 것만으로 잇지 않는다: 10 mm인 치수는 여럿이다. 파일의 치수는 가리키는 면이 같아야 하고, 구멍의 지름과 자리는 축이 같아야 하고, 전체 치수는 두 끝이 그 두 면이어야 한다
 * - 여럿인 줄(4× Ø8)은 그 구멍이 몇 번째 자리인지 찾아 그 값을 쓴다. 다 적지 않았으면 어느 것의 값인지 모르므로 쓰지 않는다
 * - 점과 방향은 모두 부품의 제 좌표다(검사표와 같다)
 */
import type { V3 } from '../math';
import { type Dec, readCell, type Row } from './inspect';
import { sectionFrame } from './sectioncut';
import type { Link } from './stack';

/** 치수의 끝 면(부품의 제 좌표) */
export interface End {
  step: number;
  file?: string;
  kind: 'plane' | 'round';
  at: V3;
  dir?: V3;
  r?: number;
  inner?: boolean;
}
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** 점 p가 둥근 면의 축(구는 가운데) 위인지 */
function onAxis(f: End, p: V3, near: number): boolean {
  const w = sub(p, f.at);
  const s = f.dir ? dot(w, f.dir) : 0;
  return len(f.dir ? sub(w, [f.dir[0] * s, f.dir[1] * s, f.dir[2] * s]) : w) <= near;
}
/** 파일의 치수가 든 파일(여러 파일로 나뉜 조립에서 — inspectfind.ts의 code 꼴) */
const fileOf = (x: Row): string => x.code.split('@')[1]?.split(' ').slice(1).join(' ') ?? '';
/** 줄 x가 이 치수를 잰 것이면 몇 번째 자리인지, 아니면 −1. span은 그 방향으로 부품이 놓인 범위 */
export function seatOf(x: Row, link: Pick<Link, 'what' | 'nominal' | 'slant'>, ends: readonly End[], span: (dir: V3) => [number, number], near: number): number {
  if (x.gone || x.nominal === null) return -1;
  const same = (v: number): boolean => Math.abs(Number(x.nominal) - v) <= Math.max(near, 0.5 * 10 ** -(x.nominal!.split('.')[1]?.length ?? 0) * 1.0001);
  const value = Number(link.nominal.n) / 10 ** link.nominal.s;
  const [a, b] = ends;
  if (!a) return -1;
  /** 그 구멍이 몇 번째 자리인지 */
  const seat = (f: End): number => x.at.findIndex((p) => onAxis(f, p, near));
  if (link.what === 'diameter') {
    if (!same(2 * a.r!)) return -1;
    if (x.group === 'hole' ? !(a.inner && /\.d(?:\.\d+)?@/.test(x.code)) : x.group !== 'dim' || !x.faces?.includes(a.step) || fileOf(x) !== (a.file ?? '')) return -1;
    return x.count === 1 && x.group === 'dim' ? 0 : seat(a);
  }
  if (link.what !== 'length' || !b) return -1;
  const long = link.slant ? Number(link.slant.straight.n) / 10 ** link.slant.straight.s : value;
  if (x.group === 'dim') return x.count === 1 && x.faces?.includes(a.step) && x.faces.includes(b.step) && fileOf(x) === (a.file ?? '') && (same(value) || same(long)) ? 0 : -1;
  if (!same(value) || link.slant) return -1;
  if (x.group === 'size') {
    // 두 평면이 그 전체 치수의 두 끝인지
    if (!x.span || a.kind !== 'plane' || b.kind !== 'plane') return -1;
    const [p, q] = x.span;
    const [s, t] = [dot(sub(p, a.at), a.dir!), dot(sub(q, a.at), a.dir!)];
    const other = dot(sub(b.at, a.at), a.dir!);
    return (Math.abs(s) <= near && Math.abs(t - other) <= near) || (Math.abs(t) <= near && Math.abs(s - other) <= near) ? 0 : -1;
  }
  const which = /^hole\.([xy])@/.exec(x.code)?.[1];
  const mark = x.marks[0];
  const [flat, ball] = a.kind === 'plane' ? [a, b] : [b, a];
  if (!which || flat.kind !== 'plane' || ball.kind !== 'round' || seat(ball) < 0 || !mark || mark.axis !== undefined || !mark.n) return -1;
  // 구멍의 자리는 그 구멍을 정면으로 본 그림의 왼쪽 · 아래 끝에서 잰다: 면이 바로 그 끝인지
  const { X, Y } = sectionFrame(mark.n);
  const along = which === 'x' ? X : Y;
  return Math.abs(dot(flat.dir!, along)) > 1 - 1e-6 && Math.abs(dot(flat.at, along) - span(along)[0]) <= near ? 0 : -1;
}
/** 그 자리의 잰 값(적지 않았거나 모두 적지 않았으면 null) */
export function valueAt(x: Row, seat: number, sample: number): Dec | null {
  const l = readCell(x.cells[sample] ?? '', x);
  if (l.length !== x.count) return null;
  const v = l[seat];
  return v && 'd' in v ? v.d : null;
}
