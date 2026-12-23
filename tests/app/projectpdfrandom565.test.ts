/**
 * 565차: 무작위 모형의 투영도를 DXF와 PDF로 저장해 두 읽개로 읽고 견준다(pdfcheck.ts): 선 · 원 · 글의 자리가 축척을 곱한 DXF와 같은지, 치수의 화살촉 사이가 적힌 값의 축척인지, 글끼리 · 표와 그림이
 * 겹치지 않는지, 모두 테두리 안쪽인지. 모형의 종류 · 자리 · 크기 · 단위 · 숨김 · 배율 · 나무 없음과 그림 · 용지 · 축척이 표의 칸마다 한 번은 나온다(더 많은 씨앗은 고칠 때 따로 돌렸다 — README 565차)
 */
import { expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import type { ProjectWhat } from '../../src/app/projectrun';
import { type Loaded, load, randomAxes } from '../centercheck';
import { randomPlates } from '../holecheck';
import { comparePdf, tallyPdf } from '../pdfcheck';

/** 축(회전체 · 판 · 공 · 그물 …)의 자리 · 크기 · 단위 · 자세, 아니면 구멍 판과 그 손질 */
type Row = [seed: number, model: Parameters<typeof randomAxes>[1] | string, what: ProjectWhat['how'], paper: string, scale: number, n?: number[]];
const ROWS: Row[] = [
  [3, { free: true }, 'third', '', 0],
  [6, { unit: 'inch', far: 3000 }, 'first', 'A3', 1],
  [8, { scale: 500, free: true }, 'view', '', 0, [0.3, -0.7, 0.4]],
  [11, { scale: 0.02, far: 1e5 }, 'third', 'A2', 0],
  [17, { kinds: ['그물', '돔'] }, 'section', 'A4P', 0],
  [21, { kinds: ['장원', '공', '얇은판'] }, 'first', 'A1P', 5],
  [2, { kinds: ['선'] }, 'third', '', 0],
  [7, '', 'third', '', 0],
  [9, '', 'view', 'A4', 5, [0, 0, 1]],
  [12, '숨김', 'first', '', 0],
  [14, '배율', 'third', '', 0.1],
  [22, 'm', 'section', '', 0],
  [25, '나무 없음', 'view', 'A3P', 0, [0, 0, -1]],
  [30, '단위 없음', 'third', 'A0', 0],
];
function model(seed: number, how: Row[1]): { d: Loaded; meshes: Loaded['scene']['meshes'] } {
  const d = typeof how === 'string' ? randomPlates(seed).d : load(randomAxes(seed, how).w);
  if (how === 'm') d.scene.units = 'm';
  if (how === '단위 없음') d.scene.units = 'unknown';
  if (how === '나무 없음') d.products = [];
  if (how === '배율')
    for (const m of d.scene.meshes.slice(1)) {
      const M = m.matrix ? [...m.matrix] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      m.matrix = Float64Array.from(M.map((v, i) => (i % 4 < 3 && i < 12 ? v * 2 : v)));
    }
  return { d, meshes: how === '숨김' ? d.scene.meshes.slice(1) : d.scene.meshes };
}

it('무작위 모형: PDF의 선 · 치수 · 글이 축척을 곱한 DXF와 같고 아무것도 겹치거나 용지 밖으로 나가지 않는다', () => {
  const sum = tallyPdf();
  const bad = ROWS.flatMap(([seed, how, what, paper, scale, n], i) => {
    const { d, meshes } = model(seed, how);
    const { min, max } = d.scene.bounds!;
    return comparePdf(d, { how: what, notes: i % 5 > 0, holes: DEFAULT_DISPLAY, ...(what === 'section' ? { plane: { normal: [0, 0, 1], offset: min[2]! + (max[2]! - min[2]!) * 0.43 } } : {}) }, { paper, scale }, sum, n, meshes).map((x) => `${seed} ${what}: ${x}`);
  });
  expect(bad).toEqual([]);
  const { worst, ...counts } = sum;
  // 뺀 것 하나: 선만 있는 파일은 투영도를 만들지 않는다
  expect(counts).toEqual({ files: 13, empty: 1, paths: 1174, curved: 207, centers: 217, dims: 40, tags: 66, cells: 297, pages: 14 });
  expect(worst).toBeLessThan(0.006);
});
