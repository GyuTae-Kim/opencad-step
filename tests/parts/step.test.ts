/**
 * 규격 부품 CAD 생성기의 STEP(src/parts/step.ts): 모든 부품·크기(길이는 그 크기의 가장 짧은·가운데·가장 긴 것)를 앱이 파일을 여는 길
 * (src/app/job.ts parseStepFile — 워커가 부르는 것과 같은 함수)로 읽어
 *  - 경고 없이 입체 하나(그물 하나·제품 하나 — 이름은 호칭)가 나오고
 *  - 그물이 닫혔고(열린·어긋난 모서리 0) 바깥 법선이며
 *  - B-rep 질량 속성(massprops — 곡면 적분)의 부피가 해석식 부피와 1% 안(실제로는 반올림 수준)에서 맞고, 상자가 치수와 맞는지 본다.
 * 파일 머리·단위·이름 부호(× → \X2\)와 같은 고르기의 같은 바이트도 본다.
 */
import { describe, expect, it } from 'vitest';
import { meshVolume, type StepFaceTable, watertightness } from '../../src/index';
import { parseStepFile } from '../../src/app/job';
import { PROPS_BREP } from '../../src/massprops';
import { designation, KINDS, lengthsOf, type PartChoice, rowOf, sizesOf, hasLength } from '../../src/parts/catalog';
import { partModel } from '../../src/parts/step';

/** 부품·크기마다(길이는 처음·가운데·끝) */
function choices(): PartChoice[] {
  const out: PartChoice[] = [];
  for (const kind of KINDS)
    for (const size of sizesOf(kind)) {
      if (!hasLength(kind)) {
        out.push({ kind, size });
        continue;
      }
      const ls = lengthsOf(kind, size);
      for (const length of new Set([ls[0]!, ls[Math.floor(ls.length / 2)]!, ls[ls.length - 1]!])) out.push({ kind, size, length });
    }
  return out;
}

/** 축 방향 범위(z)와 가로 범위(x·y 최대 반폭) — 치수와 견줄 값 */
function expectBox(c: PartChoice): { z: [number, number]; half: number; halfY?: number } {
  switch (c.kind) {
    case 'iso4762': {
      const r = rowOf('iso4762', c.size);
      return { z: [-c.length!, r.k], half: r.dk / 2 };
    }
    case 'iso4017': {
      const r = rowOf('iso4017', c.size);
      return { z: [-c.length!, r.k], half: r.s / Math.sqrt(3), halfY: r.s / 2 };
    }
    case 'iso4032': {
      const r = rowOf('iso4032', c.size);
      return { z: [0, r.m], half: r.s / Math.sqrt(3), halfY: r.s / 2 };
    }
    case 'iso7089': {
      const r = rowOf('iso7089', c.size);
      return { z: [0, r.h], half: r.d2 / 2 };
    }
    case 'bearing': {
      const r = rowOf('bearing', c.size);
      return { z: [0, r.B], half: r.D / 2 };
    }
    case 'key': {
      const r = rowOf('key', c.size);
      return { z: [0, r.h], half: c.length! / 2, halfY: r.b / 2 };
    }
  }
}

const ALL = choices();

describe('규격 부품 STEP: 앱 해석 길로 열기', () => {
  it(`부품·크기·길이 ${ALL.length}가지 — 경고 0·입체 하나·닫힌 그물·B-rep 부피가 해석식과 1% 안·상자가 치수와 같다`, async () => {
    const bad: string[] = [];
    let worst = 0;
    for (const c of ALL) {
      const m = partModel(c);
      const tag = `${m.fileName}`;
      const res = await parseStepFile(m.fileName, new TextEncoder().encode(m.text));
      const sc = res.scene;
      if (sc.warnings?.length) bad.push(`${tag}: 경고 ${sc.warnings.join(' | ')}`);
      if (sc.units !== 'mm') bad.push(`${tag}: 단위 ${sc.units}`);
      if (sc.meshes.length !== 1) {
        bad.push(`${tag}: 그물 ${sc.meshes.length}`);
        continue;
      }
      const mesh = sc.meshes[0]!;
      const wt = watertightness(mesh.positions, mesh.indices);
      if (wt.open || wt.bad || wt.ratio !== 1) bad.push(`${tag}: 닫히지 않음 ${JSON.stringify(wt)}`);
      const tri = meshVolume(mesh.positions, mesh.indices);
      if (!(tri > 0)) bad.push(`${tag}: 삼각형 부피 ${tri}(바깥 법선 아님)`);
      const tables = (sc.meta as { faceTables?: StepFaceTable[] }).faceTables ?? [];
      const props = tables[0]?.props;
      if (!props) bad.push(`${tag}: 질량 속성 없음`);
      else {
        if (props[14] !== PROPS_BREP) bad.push(`${tag}: 곡면 적분 아님(${props[14]})`);
        const rel = Math.abs(props[0]! - m.volume) / m.volume;
        worst = Math.max(worst, rel);
        if (rel > 0.01) bad.push(`${tag}: 부피 ${props[0]} ≠ ${m.volume}`);
      }
      const box = expectBox(c);
      const { min, max } = sc.bounds!;
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
      if (!near(min[2], box.z[0]) || !near(max[2], box.z[1])) bad.push(`${tag}: z 범위 ${min[2]}~${max[2]} ≠ ${box.z.join('~')}`);
      // 원은 이음선 꼭짓점이 +X 축 위라 최대 반폭이 반지름 그대로. 키의 반원 끝은 삼각형 꼭짓점이 끝점에 오지 않을 수 있어 현 높이(반지름의 3% — 큰 모형은 삼각화 허용 오차가 크다)까지
      const slack = c.kind === 'key' ? rowOf('key', c.size).b * 0.015 : 0;
      if (max[0] > box.half + 1e-6 || max[0] < box.half - slack - 1e-6) bad.push(`${tag}: x 최대 ${max[0]} ≠ ${box.half}`);
      if (box.halfY !== undefined && !near(max[1], box.halfY)) bad.push(`${tag}: y 최대 ${max[1]} ≠ ${box.halfY}`);
      const names = JSON.stringify((sc.meta as { tree?: unknown }).tree ?? sc.meta);
      if (!names.includes(designation(c))) bad.push(`${tag}: 제품 이름 「${designation(c)}」 없음`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
    // 평면·원기둥·원뿔만이라 곡면 적분은 반올림 수준
    expect(worst).toBeLessThan(1e-6);
  });

  it('파일 머리: AP214·mm·이름 부호(× → \\X2\\00D7\\X0\\)·자료 판 시각, 같은 고르기는 같은 바이트, 파일 이름은 ASCII', () => {
    const c: PartChoice = { kind: 'iso4762', size: 'M10', length: 30 };
    const m = partModel(c);
    expect(m.fileName).toBe('iso4762-m10x30.step');
    expect(m.name).toBe('ISO 4762 M10×30');
    expect(m.text).toContain("FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));");
    expect(m.text).toContain("FILE_NAME('iso4762-m10x30.step','2026-12-10T00:00:00'");
    expect(m.text).toContain("PRODUCT('ISO 4762 M10\\X2\\00D7\\X0\\30'");
    expect(m.text).toContain('SI_UNIT(.MILLI.,.METRE.)');
    expect(m.text.match(/MANIFOLD_SOLID_BREP\(/g)).toHaveLength(1);
    expect(partModel(c).text).toBe(m.text);
    // 모든 글자가 ASCII(Part 21 문자열 부호)
    expect(/^[\x0a\x20-\x7e]*$/.test(m.text)).toBe(true);
    for (const x of ALL) expect(partModel(x).fileName, designation(x)).toMatch(/^[a-z0-9.-]+\.step$/);
    expect(partModel({ kind: 'bearing', size: '6205' }).fileName).toBe('bearing-6205-envelope.step');
    expect(partModel({ kind: 'key', size: '8x7', length: 40 }).fileName).toBe('key-a-8x7x40.step');
    // 베어링 설명에 외형 모형이라는 말(한국어·영어)
    const b = partModel({ kind: 'bearing', size: '6205' }).text;
    expect(b).toContain('envelope model');
    expect(b).toContain('balls and raceways not modelled');
  });
});
