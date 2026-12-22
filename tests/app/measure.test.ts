import { describe, expect, it } from 'vitest';
import { Fmt } from '../../src/app/display';
import type { FacePick } from '../../src/app/faces';
import type { EdgePick } from '../../src/app/edges';
import { edgeSummary, faceHint, faceSummary, measureHint, measureLabelLines, measureLines, panelMeasureHint, selectionSize } from '../../src/app/measure';

const MM = new Fmt('mm');
const NONE = new Fmt('unknown');

const face = (kind: string, extra: Partial<FacePick> = {}): FacePick => ({
  meshId: 'm',
  face: 0,
  stepId: 12,
  kind,
  triStart: 0,
  triangles: 4,
  area: 150.79645,
  perimeter: 62.83185,
  exact: true,
  center: [0, 0, 0],
  boundary: new Float32Array(),
  ...extra,
});

describe('측정 띠 안내(휴대폰·터치)', () => {
  it('손가락 기기는 키(Esc·Shift) 설명 대신 길게 누르기를 알리고, 마우스 글은 그대로', () => {
    for (const [n, has] of [[0, false], [1, false], [2, true], [0, true]] as const) {
      const t = measureHint(n, has, true);
      expect(t).not.toMatch(/Esc|Shift/);
      // 앞부분(다음에 누를 곳)은 같다
      expect(t.split(' · ')[0]).toBe(measureHint(n, has).split(' · ')[0]);
    }
    expect(measureHint(0, false, true)).toBe('측정: 잴 시작점을 누르십시오 · 길게 누르면 정밀 조준');
    expect(measureHint(1, false, true)).toBe('측정: 끝점을 누르십시오');
    expect(measureHint(1, false)).toBe('측정: 끝점을 누르십시오 · Esc 취소');
    expect(measureHint(2, false)).toContain('Esc 지우기');
    expect(faceHint(true)).toContain('길게 누르면 정밀 조준');
    expect(faceHint(false)).toBe('면 고르기: 면이나 모서리를 누르십시오');
    expect(faceHint(false)).not.toContain('길게');
    // 패널 아래 띠: 마우스 글은 예전 그대로, 손가락 기기는 Esc 대신 길게 누르기
    expect(panelMeasureHint()).toBe('측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기');
    expect(panelMeasureHint(true)).not.toMatch(/Esc/);
    expect(panelMeasureHint(true)).toContain('길게 누르면 정밀 조준');
  });

  it('3D 보기 위 측정 글(코어 setMeasureFormat): 표시 단위·소수 자리·언어, 이름표는 번역', () => {
    expect(measureLabelLines({ distance: 25.4, dx: 25.4, dy: 0, dz: -12.7 }, MM)).toEqual(['거리 25.4 mm', 'ΔX 25.4  ΔY 0  ΔZ -12.7']);
    const inch = new Fmt('mm', { unit: 'in', decimals: 2, quality: 'normal' });
    expect(measureLabelLines({ distance: 25.4, dx: 25.4, dy: 0, dz: -12.7 }, inch, (k) => (k === '거리' ? 'Distance' : k))).toEqual(['Distance 1 in', 'ΔX 1  ΔY 0  ΔZ -0.5']);
    const de = new Fmt('mm', { unit: 'mm', decimals: 3, quality: 'normal' }, 'de');
    expect(measureLabelLines({ distance: 1234.5678, dx: 0.5, dy: 0, dz: 0 }, de)[0]).toBe('거리 1.234,568 mm');
  });

  it('거리와 dx·dy·dz(패널 아래 띠와 같은 꼴)', () => {
    expect(measureLines({ distance: 50, dx: 30, dy: -40, dz: 0 }, MM)).toEqual({ value: '50 mm', axes: 'dx 30 · dy -40 · dz 0' });
    expect(measureLines({ distance: 1234.56789, dx: 1, dy: 0, dz: 0 }, NONE).value).toBe('1,234.568');
  });

  it('고른 면의 주요 치수: 원기둥·구는 지름, 원환은 큰 반지름, 원뿔은 반각, 그 밖은 둘레 — 넓이는 늘', () => {
    expect(faceSummary(face('cylinder', { radius: 6 }), MM)).toEqual({
      kind: '원기둥 면',
      main: 'Ø12 mm',
      facts: [
        ['반지름', '6 mm'],
        ['넓이', '150.796 mm²'],
      ],
    });
    expect(faceSummary(face('sphere', { radius: 2.5 }), MM).main).toBe('Ø5 mm');
    expect(faceSummary(face('torus', { radius: 20, minorRadius: 3 }), MM)).toMatchObject({ kind: '원환 면', main: 'R20 mm', facts: [['작은 반지름', '3 mm'], ['넓이', '150.796 mm²']] });
    expect(faceSummary(face('cone', { radius: 4, halfAngleDeg: 30 }), MM)).toMatchObject({ kind: '원뿔 면', main: null, facts: [['반각', '30°'], ['전체 각', '60°'], ['넓이', '150.796 mm²']] });
    expect(faceSummary(face('cone', { radius: 4, halfAngleDeg: 45, endRadii: [3.3, 6] }), MM).facts).toEqual([['반각', '45°'], ['전체 각', '90°'], ['양 끝 지름', 'Ø6.6 mm – Ø12 mm'], ['넓이', '150.796 mm²']]);
    expect(faceSummary(face('plane'), NONE)).toEqual({
      kind: '평면',
      main: null,
      facts: [
        ['넓이', '150.796'],
        ['둘레', '62.832'],
      ],
    });
    // B-rep에서 정확히 구하지 못한 값(B-스플라인 등)은 ≈
    expect(faceSummary(face('bspline', { exact: false }), MM).facts).toEqual([
      ['넓이', '≈ 150.796 mm²'],
      ['둘레', '≈ 62.832 mm'],
    ]);
  });
});

describe('고른 모서리 요약(면 고르기 띠)', () => {
  const edge = (kind: string, extra: Partial<EdgePick> = {}): EdgePick => ({
    meshId: 'm',
    edge: 0,
    stepId: 5,
    kind,
    segStart: 0,
    segCount: 8,
    length: 31.41593,
    ends: [
      [10, 0, 0],
      [10, 0, 0],
    ],
    mid: [-10, 0, 0],
    segs: new Float32Array(),
    segOrigin: [0, 0, 0],
    ...extra,
  });
  it('원은 지름·반지름·둘레, 원호는 R·호 각·호 길이, 타원은 두 반지름, 직선은 길이', () => {
    expect(edgeSummary(edge('circle', { radius: 5, sweepDeg: 360 }), MM)).toEqual({
      kind: '원 모서리',
      main: 'Ø10 mm',
      facts: [
        ['반지름', '5 mm'],
        ['둘레', '31.416 mm'],
      ],
    });
    expect(edgeSummary(edge('circle', { radius: 20, sweepDeg: 90 }), MM)).toEqual({
      kind: '원호 모서리',
      main: 'R20 mm',
      facts: [
        ['호 각', '90°'],
        ['호 길이', '31.416 mm'],
      ],
    });
    expect(edgeSummary(edge('ellipse', { radius: 6, minorRadius: 3 }), MM).facts).toEqual([
      ['긴 반지름', '6 mm'],
      ['짧은 반지름', '3 mm'],
      ['길이', '31.416 mm'],
    ]);
    expect(edgeSummary(edge('line', { length: 12.5 }), MM)).toEqual({ kind: '직선 모서리', main: '12.5 mm', facts: [] });
    expect(edgeSummary(edge('bspline', { length: 3 }), NONE)).toEqual({ kind: 'B-스플라인 모서리', main: '3', facts: [] });
  });
});

describe('고른 부품 외형 크기', () => {
  it('고른 메시·선의 축에 나란한 범위를 합치고, 고른 형상이 없으면 null', () => {
    const mesh = (id: string, pts: number[]) => ({ id, positions: Float32Array.from(pts), indices: Uint32Array.from([0, 1, 2]), color: [1, 1, 1, 1] as [number, number, number, number] });
    const scene = {
      meshes: [mesh('a', [0, 0, 0, 10, 0, 0, 0, 5, 0]), mesh('b', [0, 0, 2, 1, 1, 3, 2, 2, 7])],
      lines: [{ id: 'l', positions: Float32Array.from([-4, 0, 0, 0, 0, 0]) }],
    };
    expect(selectionSize(scene, ['a'])).toEqual([10, 5, 0]);
    expect(selectionSize(scene, ['a', 'b', 'l'])).toEqual([14, 5, 7]);
    expect(selectionSize(scene, ['없음'])).toBeNull();
  });
});
