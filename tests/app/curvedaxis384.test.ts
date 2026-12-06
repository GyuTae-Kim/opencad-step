/**
 * 384차: 원기둥·원뿔 자리(AXIS2_PLACEMENT_3D)의 축 방향이 0 길이면 그 면 경계의 원(CIRCLE) 모서리 축으로 곡면 축을 다시 구한다
 * (383차 평면 꼴 — 정점·경계에서 다시 셀 수 있으면 다시 구함, 리드가 정함).
 * 전: 0 길이 축은 생략(`$`)처럼 (0,0,1)로 채워, 축이 z가 아닌 기운 원기둥·원뿔 옆면은 빠지고(「한 바퀴 도는 경계 하나로는 닫을 수 없는 면」)
 * 기운 구멍 판의 구멍 벽은 경고 없이 z축 원기둥으로 그려 넓이·부피·질량 속성·면 표가 틀렸다. 축이 −z인 원뿔도 채운 +z가 거꾸로라 빠졌다.
 * 후: 원이 모두 서로 평행하고 중심이 모두 파일 원점을 지나는 그 축 위이며 원 반지름·경계 점이 다시 구한 곡면 위일 때만 축 = 원 축
 * (원뿔은 축 부호를 둘 다 맞춰 보고 하나만 맞을 때). 아니면(원 없음·원 축도 0 길이·원 축이 어긋남·중심이 축 밖) 지금 길 그대로.
 * 셈 도구(.runtime/r384/fuzz.mjs — 원기둥·구멍 판·원뿔과 그 기운 판 × 축 칸 24입력)에서 찾은 꼴의 최소 재현.
 */
import { describe, expect, it } from 'vitest';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { cone, cylinder, plateWithHole, StepText } from '../stepText';

function oneSolid(make: (w: StepText) => number): string {
  const w = new StepText();
  const ctx = w.context();
  w.product('part', [make(w)], ctx);
  return w.toString();
}

const real = (v: number): string => (v === 0 ? '0.' : v.toExponential(15).toUpperCase());
const DEG = Math.PI / 180;
/** 돌림 Ry(20°)·Rx(35°) — 축 (0,0,1)이 z가 아닌 방향으로 */
const R = [
  [Math.cos(20 * DEG), Math.sin(20 * DEG) * Math.sin(35 * DEG), Math.sin(20 * DEG) * Math.cos(35 * DEG)],
  [0, Math.cos(35 * DEG), -Math.sin(35 * DEG)],
  [-Math.sin(20 * DEG), Math.cos(20 * DEG) * Math.sin(35 * DEG), Math.cos(20 * DEG) * Math.cos(35 * DEG)],
];
/** 글의 모든 점·방향을 돌려 입체를 통째로 기울인다 */
function tilt(text: string): string {
  return text.replace(/^#(\d+)=(CARTESIAN_POINT|DIRECTION)\('',\(([^)]*)\)\);$/gm, (_, id: string, type: string, body: string) => {
    const v = body.split(',').map(Number);
    return `#${id}=${type}('',(${R.map((row) => real(row[0]! * v[0]! + row[1]! * v[1]! + row[2]! * v[2]!)).join(',')}));`;
  });
}

/**
 * 첫 type 곡면의 자리를 새 AXIS2_PLACEMENT_3D로 갈아 축을 axis 방향 글로(0 길이 또는 채운 값과 같은 (0,0,1)), circle이면 첫 원(또는 모든 원)의 자리도 바꾼다:
 * skew — 첫 원 축을 참조 방향 쪽으로 30° · shift — 첫 원 중심을 참조 방향으로 1 · zero — 모든 원 축 0 길이
 */
function broken(text: string, type: string, axis: string, circle?: 'skew' | 'shift' | 'zero'): Uint8Array {
  let id = 900000;
  const extra: string[] = [];
  const add = (body: string) => {
    extra.push(`#${++id}=${body};`);
    return String(id);
  };
  const ax2 = (t: string, ref: string) => new RegExp(`^#${ref}=AXIS2_PLACEMENT_3D\\('',#(\\d+),#(\\d+),#(\\d+)\\);`, 'm').exec(t)!.slice(1);
  const nums = (t: string, ref: string) => new RegExp(`^#${ref}=(?:DIRECTION|CARTESIAN_POINT)\\('',\\(([^)]*)\\)\\);`, 'm').exec(t)![1]!.split(',').map(Number);
  const s = new RegExp(`^#(\\d+)=${type}\\('',#(\\d+)`, 'm').exec(text)!;
  const [pt, , x] = ax2(text, s[2]!);
  let out = text.replace(`#${s[1]}=${type}('',#${s[2]}`, `#${s[1]}=${type}('',#${add(`AXIS2_PLACEMENT_3D('',#${pt},#${add(`DIRECTION('',${axis})`)},#${x})`)}`);
  const circles = [...text.matchAll(/^#(\d+)=CIRCLE\('',#(\d+),/gm)];
  for (const c of circle ? (circle === 'zero' ? circles : circles.slice(0, 1)) : []) {
    let [cp, cz, cx] = ax2(text, c[2]!) as [string, string, string];
    const xd = nums(text, cx);
    if (circle === 'zero') cz = add(`DIRECTION('',(0.,0.,0.))`);
    else if (circle === 'skew') cz = add(`DIRECTION('',(${nums(text, cz).map((v, k) => real(Math.cos(30 * DEG) * v + Math.sin(30 * DEG) * xd[k]!)).join(',')}))`);
    else cp = add(`CARTESIAN_POINT('',(${nums(text, cp).map((v, k) => real(v + xd[k]!)).join(',')}))`);
    out = out.replace(`#${c[1]}=CIRCLE('',#${c[2]},`, `#${c[1]}=CIRCLE('',#${add(`AXIS2_PLACEMENT_3D('',#${cp},#${cz},#${cx})`)},`);
  }
  const end = out.lastIndexOf('ENDSEC;');
  return new TextEncoder().encode(out.slice(0, end) + extra.join('\n') + '\n' + out.slice(end));
}

const meta = (s: ReturnType<typeof stepToScene>) => s.meta as unknown as StepMeta;
const round = (v: number) => +v.toFixed(9) + 0;

/** 빠진 면·경고·면 종류·면 표 8칸(면마다)·질량 속성 부피·삼각형 넓이 */
function summary(s: ReturnType<typeof stepToScene>) {
  const t = meta(s).faceTables![0]!;
  const m = s.meshes[0]!;
  const p = m.positions;
  const ix = m.indices!;
  let area = 0;
  for (let k = 0; k + 2 < ix.length; k += 3) {
    const [a, b, c] = [ix[k]! * 3, ix[k + 1]! * 3, ix[k + 2]! * 3];
    const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return {
    failed: meta(s).stats.failedFaces,
    warnings: s.warnings ?? [],
    kinds: Array.from(t.kinds, (k) => FACE_KINDS[k]),
    params: Array.from(t.params, round),
    volume: t.props ? round(t.props[0]!) : null,
    area: round(area),
  };
}
const open = (t: string | Uint8Array) => summary(stepToScene(typeof t === 'string' ? new TextEncoder().encode(t) : t));

const SEEDS: [string, string, string][] = [
  ['원기둥', oneSolid((w) => cylinder(w, 5, 10)), 'CYLINDRICAL_SURFACE'],
  ['구멍 판', oneSolid((w) => plateWithHole(w)), 'CYLINDRICAL_SURFACE'],
  ['원뿔', oneSolid((w) => cone(w, 5, 10)), 'CONICAL_SURFACE'],
];
const ZERO = '(0.,0.,0.)';

describe('원기둥·원뿔 축이 0 길이일 때 경계 원 모서리의 축으로 다시 구함(384차)', () => {
  it.each(SEEDS)('기운 %s 곡면 축 0 길이: 면을 빼지 않고 넓이·부피·질량 속성·면 표가 원래와 같음', (_, text, type) => {
    const base = open(tilt(text));
    expect(base.failed).toBe(0);
    expect(open(broken(tilt(text), type, ZERO))).toEqual(base);
  });

  it('축이 −z인 원뿔(기울지 않음) 축 −0 길이: 채운 +z로 뒤집지 않고 원래와 같음(꼭짓점으로 축 부호를 가름)', () => {
    const [, text, type] = SEEDS[2]!;
    const base = open(text);
    expect(base.volume).toBeCloseTo((Math.PI * 25 * 10) / 3, 6);
    expect(open(broken(text, type, '(-0.,-0.,-0.)'))).toEqual(base);
  });

  it('정상 — 축이 +z인 원기둥(기울지 않음) 축 0 길이는 원래와 같음', () => {
    const [, text, type] = SEEDS[0]!;
    expect(open(broken(text, type, ZERO))).toEqual(open(text));
  });

  it.each(['skew', 'shift', 'zero'] as const)('반례 — 경계 원이 %s(첫 원 축 30° 어긋남·첫 원 중심이 축 밖·원 축도 0 길이)면 다시 구하지 않고 지금 길((0,0,1) 채움)', (circle) => {
    const [, text, type] = SEEDS[0]!;
    const filled = open(broken(tilt(text), type, '(0.,0.,1.)', circle));
    expect(open(broken(tilt(text), type, ZERO, circle))).toEqual(filled);
    expect(filled.failed).toBe(1);
  });
});
