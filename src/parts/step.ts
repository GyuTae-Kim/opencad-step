/**
 * 규격 부품 STEP(AP214, mm): 부품 하나 = 닫힌 B-rep 입체 하나(MANIFOLD_SOLID_BREP), 제품 이름은 호칭(「ISO 4762 M10×30」).
 * 단순화(쪽 「모형과 도면」 절과 같은 말): 나사는 나선 없이 호칭 지름 원기둥(끝은 골지름까지 45° 모따기), 육각 머리·너트의 30° 모따기와 자리면,
 * 육각 구멍 바닥의 원뿔은 그리지 않는다(구멍 바닥은 깊이 t의 평면). 베어링은 경계 치수 외형 모형(안·바깥 링 한 덩어리, 모서리 r 45° 모따기).
 * 축은 z: 볼트는 머리 자리면이 z = 0(머리 +z, 나사 −z), 너트·와셔·베어링·키는 z = 0에서 위로.
 */
import { StepText, stepString } from '../app/stepText';
import { designation, fileStem, minorExternal, type PartChoice, rowOf } from './catalog';
import { cap, hexagon, ring, wall } from './solid';

/** 파일 머리의 만든 때: 치수 자료 판(같은 고르기는 늘 같은 바이트 — 시계를 읽지 않는다) */
export const PARTS_EDITION = '2026-12-10T00:00:00';

export interface PartModel {
  /** STEP 글 */
  text: string;
  /** 파일 이름(iso4762-m10x30.step) */
  fileName: string;
  /** 제품 이름(호칭) */
  name: string;
  /** 해석식 부피(mm³) */
  volume: number;
}

const HEX_AREA = (s: number): number => (Math.sqrt(3) / 2) * s * s;
const disc = (rad: number): number => Math.PI * rad * rad;
/** 원뿔대 부피(높이 h, 두 반지름) */
const frustum = (h: number, r1: number, r2: number): number => (Math.PI * h * (r1 * r1 + r1 * r2 + r2 * r2)) / 3;

/** 모형 설명(STEP 제품 설명 — 한국어 뒤 영어) */
export function modelNote(c: PartChoice): string {
  if (c.kind === 'bearing') return '외형(경계 치수) 모형 — 볼·궤도는 그리지 않음 / boundary-dimension envelope model; balls and raceways not modelled';
  if (c.kind === 'key') return '단순화 모형 — 키 모서리 모따기 없음 / simplified model; no edge chamfers';
  if (c.kind === 'iso7089') return 'ISO 7089 평와셔 / plain washer';
  return '단순화 모형 — 나사산 나선·육각 모따기 없음 / simplified model; no thread helix or hexagon chamfers';
}

/**
 * 나사 몸통(z = 0에서 −l까지, 지름 d): 끝은 골지름 d3까지 45° 모따기. 위 고리(z = 0, 반지름 d/2)와 몸통 부피를 돌려준다 —
 * 위 고리는 머리 아랫면의 구멍 고리가 된다
 */
function shank(w: StepText, faces: number[], d: number, P: number, l: number): { top: ReturnType<typeof ring>; volume: number } {
  const d3 = minorExternal(d, P);
  const ch = (d - d3) / 2;
  const e0 = ring(w, { kind: 'circle', r: d3 / 2 }, -l);
  const e1 = ring(w, { kind: 'circle', r: d / 2 }, -l + ch);
  const top = ring(w, { kind: 'circle', r: d / 2 }, 0);
  faces.push(cap(w, e0, [], false), ...wall(w, e0, e1, true), ...wall(w, e1, top, true));
  return { top, volume: frustum(ch, d3 / 2, d / 2) + disc(d / 2) * (l - ch) };
}

/** 고른 부품의 입체(면 번호들)와 해석식 부피 */
function build(w: StepText, c: PartChoice): { faces: number[]; volume: number } {
  const faces: number[] = [];
  switch (c.kind) {
    case 'iso4762': {
      const { d, P, dk, k, s, t } = rowOf('iso4762', c.size);
      const sh = shank(w, faces, d, P, c.length!);
      const hb = ring(w, { kind: 'circle', r: dk / 2 }, 0);
      const ht = ring(w, { kind: 'circle', r: dk / 2 }, k);
      const st = ring(w, { kind: 'polygon', pts: hexagon(s) }, k);
      const sb = ring(w, { kind: 'polygon', pts: hexagon(s) }, k - t);
      faces.push(cap(w, hb, [sh.top], false), ...wall(w, hb, ht, true), cap(w, ht, [st], true), ...wall(w, sb, st, false), cap(w, sb, [], true));
      return { faces, volume: sh.volume + disc(dk / 2) * k - HEX_AREA(s) * t };
    }
    case 'iso4017': {
      const { d, P, s, k } = rowOf('iso4017', c.size);
      const sh = shank(w, faces, d, P, c.length!);
      const hb = ring(w, { kind: 'polygon', pts: hexagon(s) }, 0);
      const ht = ring(w, { kind: 'polygon', pts: hexagon(s) }, k);
      faces.push(cap(w, hb, [sh.top], false), ...wall(w, hb, ht, true), cap(w, ht, [], true));
      return { faces, volume: sh.volume + HEX_AREA(s) * k };
    }
    case 'iso4032': {
      const { d, s, m } = rowOf('iso4032', c.size);
      const o0 = ring(w, { kind: 'polygon', pts: hexagon(s) }, 0);
      const o1 = ring(w, { kind: 'polygon', pts: hexagon(s) }, m);
      const i0 = ring(w, { kind: 'circle', r: d / 2 }, 0);
      const i1 = ring(w, { kind: 'circle', r: d / 2 }, m);
      faces.push(cap(w, o0, [i0], false), ...wall(w, o0, o1, true), cap(w, o1, [i1], true), ...wall(w, i0, i1, false));
      return { faces, volume: (HEX_AREA(s) - disc(d / 2)) * m };
    }
    case 'iso7089': {
      const { d1, d2, h } = rowOf('iso7089', c.size);
      const o0 = ring(w, { kind: 'circle', r: d2 / 2 }, 0);
      const o1 = ring(w, { kind: 'circle', r: d2 / 2 }, h);
      const i0 = ring(w, { kind: 'circle', r: d1 / 2 }, 0);
      const i1 = ring(w, { kind: 'circle', r: d1 / 2 }, h);
      faces.push(cap(w, o0, [i0], false), ...wall(w, o0, o1, true), cap(w, o1, [i1], true), ...wall(w, i0, i1, false));
      return { faces, volume: (disc(d2 / 2) - disc(d1 / 2)) * h };
    }
    case 'bearing': {
      const { d, D, B, r: ch } = rowOf('bearing', c.size);
      const R = D / 2;
      const ri = d / 2;
      const circle = (rad: number, z: number) => ring(w, { kind: 'circle', r: rad }, z);
      const [oa, ob, oc, od] = [circle(R - ch, 0), circle(R, ch), circle(R, B - ch), circle(R - ch, B)];
      const [ia, ib, ic, id] = [circle(ri + ch, 0), circle(ri, ch), circle(ri, B - ch), circle(ri + ch, B)];
      faces.push(cap(w, oa, [ia], false), ...wall(w, oa, ob, true), ...wall(w, ob, oc, true), ...wall(w, oc, od, true), cap(w, od, [id], true));
      faces.push(...wall(w, ia, ib, false), ...wall(w, ib, ic, false), ...wall(w, ic, id, false));
      // 모따기 넷이 빼는 부피: 직각 이등변 삼각형(c²/2)을 무게중심 반지름으로 돌린 것(파푸스)
      const cut = Math.PI * ch * ch * ((R - ch / 3) + (ri + ch / 3)) * 2;
      return { faces, volume: (disc(R) - disc(ri)) * B - cut };
    }
    case 'key': {
      const { b, h } = rowOf('key', c.size);
      const l = c.length!;
      const s0 = ring(w, { kind: 'slot', l, b }, 0);
      const s1 = ring(w, { kind: 'slot', l, b }, h);
      faces.push(cap(w, s0, [], false), ...wall(w, s0, s1, true), cap(w, s1, [], true));
      return { faces, volume: (b * (l - b) + disc(b / 2)) * h };
    }
  }
}

/** 고른 부품의 STEP 파일 */
export function partModel(c: PartChoice): PartModel {
  const w = new StepText();
  const name = designation(c);
  const { faces, volume } = build(w, c);
  const solid = w.solid(faces, stepString(name));
  const ctx = w.context('mm');
  w.product(stepString(name), [solid], ctx, 'ADVANCED_BREP_SHAPE_REPRESENTATION', stepString(modelNote(c)));
  const fileName = `${fileStem(c)}.step`;
  const text = w.toString(fileName, 'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }', {
    description: `${name} — ${modelNote(c)}`,
    timeStamp: PARTS_EDITION,
    author: 'OpenCAD',
    organization: 'OpenCAD',
    preprocessor: 'OpenCAD standard parts',
    system: 'https://gyutae-kim.github.io/opencad-step/standard-parts/',
  });
  return { text, fileName, name, volume };
}
