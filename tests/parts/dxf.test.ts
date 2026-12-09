/**
 * 규격 부품 2D 도면(src/parts/drawing.ts)과 DXF R12 쓰기(src/parts/dxf.ts):
 *  - DXF 꼴: 머리(AC1009·범위)·표(선 종류 CONTINUOUS·CENTER·HIDDEN, 레이어 0·OUTLINE·HIDDEN·CENTER·THIN·DIM, 글꼴 STANDARD)·도형·EOF,
 *    SECTION/ENDSEC 짝, 그룹 코드·값 짝, 도형은 LINE·CIRCLE·ARC·TEXT만(R12 밖 LWPOLYLINE 없음), 지름 기호는 %%c
 *  - 모든 부품·크기(길이는 처음·끝): 도형 범위가 머리 범위 안이고, 정면도 외형선 범위가 치수와 같다(볼트 −k~l·머리 지름, 너트 m·맞모서리, 와셔 h·d2, 베어링 B·D, 키 l)
 *  - 나사 관례(볼트 골지름 가는 실선, 너트 안지름 굵은 원과 바깥지름 3/4 가는 원)·베어링 간략 기호·치수 글
 */
import { describe, expect, it } from 'vitest';
import { hasLength, hexRadius, KINDS, lengthsOf, minorExternal, minorInternal, type PartChoice, rowOf, sizesOf } from '../../src/parts/catalog';
import { type Drawing, type Entity, partDrawing } from '../../src/parts/drawing';
import { DXF_LAYERS, drawingToDxf } from '../../src/parts/dxf';

function choices(): PartChoice[] {
  return KINDS.flatMap((kind) =>
    sizesOf(kind).flatMap((size) => {
      if (!hasLength(kind)) return [{ kind, size }];
      const ls = lengthsOf(kind, size);
      return [...new Set([ls[0]!, ls[ls.length - 1]!])].map((length) => ({ kind, size, length }));
    }),
  );
}

/** DXF 글 → (코드, 값) 짝 */
function pairsOf(text: string): [number, string][] {
  const lines = text.split('\r\n');
  expect(lines.pop()).toBe('');
  expect(lines.length % 2).toBe(0);
  const out: [number, string][] = [];
  for (let i = 0; i < lines.length; i += 2) {
    expect(lines[i], `${i}`).toMatch(/^-?\d+$/);
    out.push([Number(lines[i]), lines[i + 1]!]);
  }
  return out;
}

/** 외형선 선 범위(x 범위 lo~hi 안의 것만) */
function outlineBox(d: Drawing, lo = -Infinity, hi = Infinity): { x: [number, number]; y: [number, number] } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const e of d.entities)
    if (e.type === 'line' && e.layer === 'OUTLINE')
      for (const p of [e.a, e.b])
        if (p[0] >= lo - 1e-9 && p[0] <= hi + 1e-9) {
          xs.push(p[0]);
          ys.push(p[1]);
        }
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const ALL = choices();

describe('DXF R12 꼴', () => {
  it('머리·표·도형·EOF, SECTION/ENDSEC 짝, 레이어·선 종류 표, 도형은 LINE·CIRCLE·ARC·TEXT, 지름 기호 %%c', () => {
    const d = partDrawing({ kind: 'iso4762', size: 'M10', length: 30 });
    const text = drawingToDxf(d);
    const p = pairsOf(text);
    const zeros = p.filter(([c]) => c === 0).map(([, v]) => v);
    expect(zeros.filter((v) => v === 'SECTION').length).toBe(3);
    expect(zeros.filter((v) => v === 'ENDSEC').length).toBe(3);
    expect(zeros.at(-1)).toBe('EOF');
    const sections = p.filter(([c], i) => c === 2 && p[i - 1]?.[1] === 'SECTION').map(([, v]) => v);
    expect(sections).toEqual(['HEADER', 'TABLES', 'ENTITIES']);
    expect(text).toContain('$ACADVER\r\n1\r\nAC1009\r\n');
    // 표: 선 종류 셋, 레이어 여섯(선 종류·색), 글꼴
    const names = (type: string) => p.filter(([c], i) => c === 2 && p[i - 1]?.[1] === type).map(([, v]) => v);
    expect(names('LTYPE')).toEqual(['CONTINUOUS', 'CENTER', 'HIDDEN']);
    expect(names('LAYER')).toEqual(['0', 'OUTLINE', 'HIDDEN', 'CENTER', 'THIN', 'DIM']);
    expect(names('STYLE')).toEqual(['STANDARD']);
    expect(DXF_LAYERS.CENTER.ltype).toBe('CENTER');
    expect(DXF_LAYERS.HIDDEN.ltype).toBe('HIDDEN');
    // 도형: R12 도형만, 개수는 도면과 같다
    const ents = zeros.filter((v) => ['LINE', 'CIRCLE', 'ARC', 'TEXT', 'LWPOLYLINE', 'POLYLINE', 'DIMENSION'].includes(v));
    expect(new Set(ents)).toEqual(new Set(['LINE', 'CIRCLE', 'TEXT']));
    expect(ents.length).toBe(d.entities.length);
    expect(text).toContain('\r\n1\r\n%%c16\r\n');
    expect(text).not.toContain('Ø');
    expect(/^[\x0a\x0d\x20-\x7e]*$/.test(text)).toBe(true);
  });
});

describe('부품마다 도면', () => {
  it(`${ALL.length}가지: 레이어는 다섯 가운데, 도형이 머리 범위 안, 정면도 외형선 범위가 치수와 같다`, () => {
    const bad: string[] = [];
    for (const c of ALL) {
      const d = partDrawing(c);
      const tag = `${c.kind} ${c.size} ${c.length ?? ''}`;
      const layers = new Set(d.entities.map((e) => e.layer));
      for (const l of layers) if (!(l in DXF_LAYERS)) bad.push(`${tag}: 레이어 ${l}`);
      for (const l of ['OUTLINE', 'CENTER', 'DIM'] as const) if (!layers.has(l)) bad.push(`${tag}: ${l} 없음`);
      // 도형 범위(머리 $EXTMIN·$EXTMAX)
      const inside = (x: number, y: number) => x >= d.min[0] - 1e-9 && x <= d.max[0] + 1e-9 && y >= d.min[1] - 1e-9 && y <= d.max[1] + 1e-9;
      for (const e of d.entities) {
        const pts: (readonly [number, number])[] = e.type === 'line' ? [e.a, e.b] : e.type === 'label' ? [e.at] : [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]];
        if (!pts.every((q) => inside(q[0], q[1]))) bad.push(`${tag}: 범위 밖 ${e.type}`);
      }
      const dxf = drawingToDxf(d);
      if (!dxf.includes(`$EXTMIN\r\n10\r\n`)) bad.push(`${tag}: EXTMIN`);
      // 정면도 외형선 범위
      switch (c.kind) {
        case 'iso4762': {
          const r = rowOf('iso4762', c.size);
          const b = outlineBox(d, -r.k, c.length!);
          if (!near(b.x[0], -r.k) || !near(b.x[1], c.length!) || !near(b.y[1] - b.y[0], r.dk)) bad.push(`${tag}: 정면도 ${JSON.stringify(b)}`);
          break;
        }
        case 'iso4017': {
          const r = rowOf('iso4017', c.size);
          const b = outlineBox(d, -r.k, c.length!);
          if (!near(b.x[0], -r.k) || !near(b.x[1], c.length!) || !near(b.y[1] - b.y[0], 2 * hexRadius(r.s))) bad.push(`${tag}: 정면도 ${JSON.stringify(b)}`);
          break;
        }
        case 'iso4032': {
          const r = rowOf('iso4032', c.size);
          const b = outlineBox(d, 0, r.m);
          if (!near(b.x[1] - b.x[0], r.m) || !near(b.y[1] - b.y[0], 2 * hexRadius(r.s))) bad.push(`${tag}: 정면도 ${JSON.stringify(b)}`);
          break;
        }
        case 'iso7089': {
          const r = rowOf('iso7089', c.size);
          const b = outlineBox(d, 0, r.h);
          if (!near(b.x[1] - b.x[0], r.h) || !near(b.y[1] - b.y[0], r.d2)) bad.push(`${tag}: 정면도 ${JSON.stringify(b)}`);
          break;
        }
        case 'bearing': {
          const r = rowOf('bearing', c.size);
          const b = outlineBox(d, 0, r.B);
          if (!near(b.x[1] - b.x[0], r.B) || !near(b.y[1] - b.y[0], r.D)) bad.push(`${tag}: 정면도 ${JSON.stringify(b)}`);
          break;
        }
        case 'key': {
          const r = rowOf('key', c.size);
          // 정면도(y 0~h)와 평면도(위)
          const lines = d.entities.filter((e): e is Extract<Entity, { type: 'line' }> => e.type === 'line' && e.layer === 'OUTLINE');
          const front = lines.filter((e) => e.a[1] <= r.h + 1e-9 && e.b[1] <= r.h + 1e-9);
          const xs = front.flatMap((e) => [e.a[0], e.b[0]]);
          if (!near(Math.max(...xs) - Math.min(...xs), c.length!)) bad.push(`${tag}: 정면도 길이`);
          const arcs = d.entities.filter((e) => e.type === 'arc');
          if (arcs.length !== 2 || !arcs.every((a) => a.type === 'arc' && near(a.r, r.b / 2))) bad.push(`${tag}: 양끝 반원`);
          break;
        }
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('나사 관례: 볼트는 골지름 d3 가는 실선(부분 나사는 나사 끝 선과 참고 치수 (b)), 너트는 안지름 D1 굵은 원과 바깥지름 3/4 가는 원', () => {
    const thinYs = (d: Drawing) => [...new Set(d.entities.filter((e) => e.type === 'line' && e.layer === 'THIN').flatMap((e) => (e.type === 'line' ? [Math.abs(e.a[1])] : [])))];
    const full = partDrawing({ kind: 'iso4762', size: 'M10', length: 30 });
    expect(thinYs(full).map((y) => y.toFixed(4))).toEqual([(minorExternal(10, 1.5) / 2).toFixed(4)]);
    const texts = (d: Drawing) => d.entities.flatMap((e) => (e.type === 'label' ? [e.text] : []));
    expect(texts(full).sort()).toEqual(['10', '30', '8', 'M10', 'Ø16'].sort());
    const partial = partDrawing({ kind: 'iso4762', size: 'M10', length: 60 });
    expect(texts(partial)).toContain('(32)');
    // 나사 끝 선: x = l − b의 외형선
    expect(partial.entities.some((e) => e.type === 'line' && e.layer === 'OUTLINE' && near(e.a[0], 28) && near(e.b[0], 28))).toBe(true);
    const nut = partDrawing({ kind: 'iso4032', size: 'M10' });
    const circles = nut.entities.filter((e) => e.type === 'circle');
    expect(circles.map((e) => (e.type === 'circle' ? [e.layer, e.r.toFixed(4)] : []))).toEqual([['OUTLINE', (minorInternal(10, 1.5) / 2).toFixed(4)]]);
    const arc = nut.entities.find((e) => e.type === 'arc');
    expect(arc).toMatchObject({ layer: 'THIN', r: 5, start: 90, end: 360 });
    expect(texts(nut).sort()).toEqual(['16', '8.4', 'M10'].sort());
  });

  it('베어링: 링 단면 둘에 간략 기호(세운 십자 — 가는 실선 넷), 측면도 원 넷(D·D−2r·d+2r·d), 치수 B·Ød·ØD', () => {
    const d = partDrawing({ kind: 'bearing', size: '6205' });
    expect(d.entities.filter((e) => e.layer === 'THIN').length).toBe(4);
    const radii = d.entities.flatMap((e) => (e.type === 'circle' ? [e.r] : [])).sort((a, b) => a - b);
    expect(radii).toEqual([12.5, 13.5, 25, 26]);
    expect(d.entities.flatMap((e) => (e.type === 'label' ? [e.text] : [])).sort()).toEqual(['15', 'Ø25', 'Ø52'].sort());
  });

  it('치수 글 높이는 도면 크기에 맞춰 0.7~5 mm, DXF 선 무늬 길이도 그 높이에 맞춘다', () => {
    const hs = ALL.map((c) => partDrawing(c).textHeight);
    expect(Math.min(...hs)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...hs)).toBeLessThanOrEqual(5);
    const d = partDrawing({ kind: 'key', size: '28x16', length: 320 });
    expect(d.textHeight).toBe(5);
    expect(drawingToDxf(d)).toContain('CENTER\r\n70\r\n0\r\n3\r\nCenter ____ _ ____ _\r\n72\r\n65\r\n73\r\n4\r\n40\r\n45.0\r\n');
  });
});
