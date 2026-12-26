/**
 * 603차: 용접 이음 찾기(src/app/weld.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 부품을 놓고 저장한 STEP을 앱의 길로 다시 읽어, 찾은 이음을 한 줄 글로 적는다.
 * 답은 여기서 따로 셈한다: 길이는 만든 쪽의 치수에서, 새들은 두 원통이 만나는 곡선을 잘게 적분한 것에서
 */
import { findFasteners } from '../src/app/fasten';
import { findWelds, type WeldJoint, type WeldResult } from '../src/app/weld';
import { weldAsk } from '../src/app/weldtable';
import type { Moved } from './centercheck';
import { Kit, n4 } from './fitcheck';
import { rev, type Seg } from './solids';
import type { P3 } from './stepText';

/** 가운데가 원점이고 모의 반지름이 r인 네모(반시계). r이 0이면 각진 것 */
export const soft = (w: number, h: number, r = 0): Seg[] => {
  const [x, y] = [w / 2, h / 2];
  if (!r) return [{ p: [-x, -y] }, { p: [x, -y] }, { p: [x, y] }, { p: [-x, y] }];
  return [{ p: [-x + r, -y] }, { p: [x - r, -y], arc: [x - r, -y + r, true] }, { p: [x, -y + r] }, { p: [x, y - r], arc: [x - r, y - r, true] }, { p: [x - r, y] }, { p: [-x + r, y], arc: [-x + r, y - r, true] }, { p: [-x, y - r] }, { p: [-x, -y + r], arc: [-x + r, -y + r, true] }];
};
/** 각관의 두 고리 */
export const hollow = (w: number, h: number, t: number, r = 0): Seg[][] => [soft(w, h, r), rev(soft(w - 2 * t, h - 2 * t, Math.max(0, r - t)))];

/**
 * z축 관(바깥 r, 안 s — 0이면 봉)의 밑을, 축이 x-z 평면에서 z축과 각 a로 눕고 원점을 지나는 반지름 R인 원통에 맞춰 도려낸 것. 위는 z = h의 평면. 도려낸 테두리는 점 n개의 꺾은선으로 적는다.
 * off는 관의 축이 그 원통의 축에서 y로 비켜난 만큼
 */
export function coped(w: Moved, { r, s, R, a, h, off = 0, n = 96 }: { r: number; s: number; R: number; a: number; h: number; off?: number; n?: number }): { solid: number; long: number } {
  const d: P3 = [Math.sin(a), 0, Math.cos(a)];
  // (x, y, z)에서 축까지의 거리가 R인 위쪽 z: 축에 수직인 성분은 x cos a − z sin a와 y
  const lift = (x: number, y: number): number => (x * Math.cos(a) + Math.sqrt(R * R - (y + off) ** 2)) / Math.sin(a);
  const ring = (q: number): P3[] => Array.from({ length: n }, (_, i) => {
    const [x, y] = [q * Math.cos((2 * Math.PI * i) / n), q * Math.sin((2 * Math.PI * i) / n)];
    return [x, y, lift(x, y)];
  });
  const top: P3 = [0, 0, h];
  const faces: number[] = [];
  const part = (q: number, out: boolean): { low: number; cap: number } => {
    const at = ring(q);
    const v = w.vertex(at[0]!);
    const low = w.edge(v, v, w.add('POLYLINE', `'',(${[...at, at[0]!].map((p) => `#${w.pt(p)}`).join(',')})`));
    const u = w.vertex([q, 0, h]);
    const cap = w.edge(u, u, w.circle(top, q));
    const seam = w.edge(v, u, w.line(at[0]!, [q, 0, h]));
    faces.push(w.face([w.bound(w.loop([w.oe(low, true), w.oe(seam, true), w.oe(cap, false), w.oe(seam, false)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${q}`), out));
    return { low, cap };
  };
  const outer = part(r, true);
  const inner = s ? part(s, false) : null;
  const ends = (e: 'low' | 'cap', up: boolean): number[] => [w.bound(w.loop([w.oe(outer[e], up)])), ...(inner ? [w.bound(w.loop([w.oe(inner[e], !up)]), false)] : [])];
  faces.push(w.face(ends('cap', true), w.plane(top)));
  // 도려낸 면은 원통의 바깥을 뒤집어 본 것이다
  faces.push(w.face(ends('low', false), w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, -off, 0], d, [Math.cos(a), 0, -Math.sin(a)])},${R}`), false));
  const at = ring(r);
  return { solid: w.solid(faces, ''), long: at.reduce((m, p, i) => m + Math.hypot(...p.map((c, k) => c - at[(i + 1) % n]![k]!)), 0) };
}

export const NAMES: Record<WeldJoint['kind'], string> = { fillet: '모서리', butt: '맞대기', lap: '겹치기', corner: '귀', saddle: '새들' };
/** 이음 하나: 「리브→판 모서리 90° 100/100 바퀴 212 두께 6/10」 */
export const wordOf = (x: WeldJoint, name: (seat: number) => string): string => {
  const deg = (v: number): string => String(Math.round((v * 180) / Math.PI));
  return [
    `${name(x.a)}→${name(x.b)} ${NAMES[x.kind]}${x.line ? '(선)' : ''}`,
    x.kind === 'lap' || x.kind === 'butt' ? '' : `${deg(x.angle[0])}${x.angle[1] - x.angle[0] > 0.02 ? `~${deg(x.angle[1])}` : ''}°`,
    x.sides.map((s) => n4(Number(s.long.toFixed(2)))).join('/'),
    `바퀴 ${n4(Number(x.round.toFixed(2)))}`,
    x.flare ? `벌어짐 ${n4(Number(x.flare.toFixed(2)))}` : '',
    x.inner ? `안쪽 ${n4(Number(x.inner.toFixed(2)))}` : '',
    x.hid ? `덮임 ${n4(Number(x.hid.toFixed(2)))}` : '',
    `두께 ${n4(Number(x.ta.toFixed(2)))}/${n4(Number(x.tb.toFixed(2)))}`,
    x.why ? { bolt: '볼트', fit: '끼움' }[x.why] : '',
  ].filter(Boolean).join(' ');
};
export function weldsOf(k: Kit, gap = 0.1): WeldResult & { said: string[] } {
  const d = k.load();
  const { ask, ids } = weldAsk(d, () => true, gap);
  const { shapes, seats, mm } = structuredClone(ask);
  const r = findWelds(shapes, seats, { gap: ask.gap, mm }, findFasteners(shapes, seats));
  const at = d.scene.meshes.map((m) => m.id);
  const name = (i: number): string => k.names[at.indexOf(ids[i]!)]!;
  return { ...r, said: [...r.joints.map((x) => wordOf(x, name)), ...r.bare.map(([a, b]) => `${name(a)}·${name(b)} 가장자리 없음`)] };
}
