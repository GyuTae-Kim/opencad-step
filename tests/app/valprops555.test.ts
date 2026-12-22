// @vitest-environment jsdom
/**
 * 555차: 파일이 적은 형상 검증 값(geometric validation property — 부피 · 겉넓이 · 무게중심)을 앱이 셈한 값과 견준 줄. 기대값은 손셈이다.
 * 재료는 합성 파일(실제 CAD 파일 아님)이고, 적는 꼴은 CAx-IF 권장 관행의 흔한 꼴을 본떴다(그 문서를 직접 읽고 대조하지는 않았다)
 */
import { describe, expect, it } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { createDoc, type StepDoc } from '../../src/app/doc';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { PanelHost } from '../../src/app/panel';
import { propsView } from '../../src/app/propsview';
import { compared, comparedPoint } from '../../src/app/validation';
import { StepFile } from '../../src/part21';
import { siUnit } from '../../src/props';
import { stepToScene } from '../../src/scene';
import { extrude, rect } from '../solids';
import { cube, cylinder, StepText, type P3 } from '../stepText';

const SR = 'SHAPE_REPRESENTATION';
const NAMES = ['파일이 적은 부피', '파일이 적은 겉넓이', '파일이 적은 무게중심'];

/** 길이 단위의 거듭제곱 단위(부피 3 · 넓이 2). how: DERIVED_UNIT · 하위 형(VOLUME_UNIT) · 여러 갈래 */
function power(w: StepText, si: string, k: 2 | 3, how: 'derived' | 'sub' | 'both' = 'derived'): number {
  const el = w.add('DERIVED_UNIT_ELEMENT', `#${w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(${si},.METRE.))`)},${k}.`);
  const sub = k === 3 ? 'VOLUME_UNIT' : 'AREA_UNIT';
  return how === 'both' ? w.raw(`(DERIVED_UNIT((#${el})) ${sub}())`) : w.add(how === 'sub' ? sub : 'DERIVED_UNIT', `(#${el})`);
}
/** 검증 속성 하나(부피 · 넓이 · 점) */
function note(w: StepText, ctx: number, pd: number, items: number[], name = 'geometric validation property', desc = ''): void {
  const p = w.add('PROPERTY_DEFINITION', `'${name}','${desc}',#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${pd}`)}`);
  w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${p},#${w.add('REPRESENTATION', `'',(${items.map((x) => `#${x}`).join()}),#${ctx}`)}`);
}
const volume = (w: StepText, v: number, unit: number) => w.add('MEASURE_REPRESENTATION_ITEM', `'volume measure',VOLUME_MEASURE(${v.toExponential()}),#${unit}`);
const area = (w: StepText, v: number, unit: number) => w.add('MEASURE_REPRESENTATION_ITEM', `'surface area measure',AREA_MEASURE(${v.toExponential()}),#${unit}`);
const center = (w: StepText, [x, y, z]: P3) => w.add('CARTESIAN_POINT', `'centre point',(${[x, y, z].map((v) => v.toFixed(6)).join()})`);

const open = (w: StepText, hidden = false): StepDoc => createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { hidden }), ms: 1 });
/** 속성 탭의 「파일이 적은 …」 줄 → [값, 견준 글] */
function rows(d: StepDoc, key: string | null = null): Record<string, string[]> {
  d.selKey = key;
  const host = new Proxy({ fmt: new Fmt(d.scene.units, DEFAULT_DISPLAY, 'ko-KR') } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) as unknown as PanelHost;
  const box = document.createElement('div');
  box.append(...propsView(d, host).els);
  const out: Record<string, string[]> = {};
  for (const r of box.querySelectorAll('.prop-row')) if (NAMES.includes(r.querySelector('.k')!.textContent!)) out[r.querySelector('.k')!.textContent!.slice(7)] = [...r.querySelectorAll('.v span')].map((x) => x.textContent!);
  return out;
}

describe('555차 파일이 적은 형상 검증 값', () => {
  it('부피 · 겉넓이 · 무게중심이 셈한 값과 같고, 단위(mm³ · cm³ · m³)와 단위 적는 꼴이 달라도 같다', () => {
    // 10 × 20 × 30 mm 상자: 6000 mm³, 2200 mm², 가운데 (5, 10, 15)
    for (const [si, k, how] of [['.MILLI.', 1, 'derived'], ['.CENTI.', 0.1, 'sub'], ['$', 0.001, 'both']] as const) {
      const w = new StepText();
      const c = w.context();
      const p = w.product('상자', [extrude(w, [rect(0, 0, 10, 20)], 0, 30)], c);
      note(w, c, p.pd, [volume(w, 6000 * k ** 3, power(w, si, 3, how))], 'geometric validation property', 'volume');
      note(w, c, p.pd, [area(w, 2200 * k ** 2, power(w, si, 2, how)), center(w, [5, 10, 15])]);
      expect(rows(open(w)), si).toEqual({ 부피: ['6,000 mm³', '셈한 값과 같음'], 겉넓이: ['2,200 mm²', '셈한 값과 같음'], 무게중심: ['5, 10, 15 mm', '셈한 값과 같음'] });
    }
  });

  it('다르면 차를 적는다 — 0.3 % · 1 mm. 곡면(원기둥)도 삼각형 값이 아니라 적분한 값과', () => {
    const w = new StepText();
    const c = w.context();
    const p = w.product('축', [cylinder(w, 5, 20)], c);
    const v = Math.PI * 25 * 20;
    note(w, c, p.pd, [volume(w, v / 1.003, power(w, '.MILLI.', 3)), area(w, 2 * Math.PI * 25 + 2 * Math.PI * 5 * 20, power(w, '.MILLI.', 2)), center(w, [0, 1, 10])]);
    const got = rows(open(w));
    expect([got.부피![1], got.겉넓이![1], got.무게중심![1]]).toEqual(['셈한 값과 다름(차 0.3%)', '셈한 값과 같음', '셈한 값과 다름(1 mm 떨어짐)']);
  });

  it('같음의 끝은 0.01 %와 어림 오차, 어림 오차를 모르는 값은 「다름」이라 하지 않는다', () => {
    const n = (v: number, d: number) => String(Number(v.toFixed(d)));
    expect([1000.09, 1000.12, 990].map((x) => compared(1000, x, 0, n))).toEqual(['셈한 값과 같음', '셈한 값과 다름(차 0.01%)', '셈한 값과 다름(차 1%)']);
    expect([compared(1000, 990, 12, n), compared(1000, 990, null, n), compared(1000, 1000, null, n)]).toEqual(['셈한 값과 같음', '화면용 삼각형으로 잰 값과 차 1%', '셈한 값과 같음']);
    expect([comparedPoint(0.009, 100, true, ''), comparedPoint(2, 100, true, '2 mm'), comparedPoint(2, 100, false, '2 mm')]).toEqual(['셈한 값과 같음', '셈한 값과 다름(2 mm 떨어짐)', '화면용 삼각형으로 잰 값과 2 mm 떨어짐']);
    for (const s of [...NAMES, '셈한 값과 다름(차 0.3%)', '셈한 값과 다름(1 mm 떨어짐)', '화면용 삼각형으로 잰 값과 차 1%', '화면용 삼각형으로 잰 값과 2 mm 떨어짐'])
      for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) expect(translate(s, lang), s).not.toMatch(/[가-힣]/);
  });

  /** 인치 조립: 한 변 1 in 상자를 x = 4 in에 Z 둘레 90°로 하나, 원점에 하나 */
  const pair = (touch: (w: StepText, c: number, part: { pd: number; rep: number }) => void = () => {}, total = 2) => {
    const w = new StepText();
    const c = w.context('inch');
    const at = [w.ax2([0, 0, 0]), w.ax2([4, 0, 0], [0, 0, 1], [0, 1, 0])];
    const root = w.product('조립', at, c, SR);
    const part = w.product('상자', [cube(w, 1).solid], c);
    at.forEach((a, i) => w.place(root, part, a, `b${i}`));
    note(w, c, root.pd, [volume(w, total * 25.4 ** 3, power(w, '.MILLI.', 3)), center(w, [2, 0.5, 0.5])]);
    note(w, c, part.pd, [volume(w, 25.4 ** 3, power(w, '.MILLI.', 3)), center(w, [0.5, 0.5, 0.5])]);
    touch(w, c, part);
    return w;
  };

  it('조립은 부품을 모두 더한 값과, 부품은 놓인 자리로 옮긴 무게중심과 견준다', () => {
    // 돌린 상자는 x 3 ~ 4, y 0 ~ 1 in — 두 상자의 가운데는 x (0.5 + 3.5) / 2 = 2
    const d = open(pair());
    expect(rows(d)).toEqual({ 부피: ['2 in³', '셈한 값과 같음'], 무게중심: ['2, 0.5, 0.5 in', '셈한 값과 같음'] });
    expect(rows(d, '0/1')).toEqual({ 부피: ['1 in³', '셈한 값과 같음'], 무게중심: ['3.5, 0.5, 0.5 in', '셈한 값과 같음'] });
    // 조립에 하나 분의 부피만 적혔으면 다르다
    expect(rows(open(pair(undefined, 1))).부피![1]).toBe('셈한 값과 다름(차 100%)');
  });

  it('파일이 숨겨 그리지 않은 형상이 있으면 견주지 않고, 그것도 그리면 견준다', () => {
    const w = pair((x, _c, p) => void x.add('INVISIBILITY', `(#${p.rep})`));
    expect(rows(open(w)).부피).toEqual(['2 in³', '파일이 숨긴 형상이 빠져 견주지 않음']);
    expect(rows(open(w, true)).부피![1]).toBe('셈한 값과 같음');
  });

  it('제품 전체의 값이 아닌 것은 견주지 않는다 — 한 제품에 다른 부피 둘 · 따로 놓인 곡선 · 단위 없음 · 조립 자리. 사용자 속성 줄에는 전처럼 남는다', () => {
    const w = new StepText();
    const c = w.context();
    const p = w.product('상자', [cube(w, 10).solid], c);
    const mm3 = power(w, '.MILLI.', 3);
    note(w, c, p.pd, [volume(w, 400, mm3)], 'geometric validation property', 'volume of solid 1');
    note(w, c, p.pd, [volume(w, 600, mm3)], 'geometric validation property', 'volume of solid 2');
    note(w, c, p.pd, [center(w, [1, 1, 1])], 'geometric validation property', 'independent curve');
    note(w, c, p.pd, [w.add('MEASURE_REPRESENTATION_ITEM', `'surface area measure',AREA_MEASURE(600.),$`)]);
    note(w, c, p.pd, [volume(w, 1000, mm3)], 'user defined attribute', '부어 넣는 양');
    const d = open(w);
    expect(rows(d)).toEqual({});
    expect(d.products[0]!.props!.items).toEqual([['volume of solid 1', '400 mm^3'], ['volume of solid 2', '600 mm^3'], ['geometric validation property', '600'], ['부어 넣는 양', '1000 mm^3']]);
  });

  it('넓이 · 부피 단위의 하위 형도 길이의 거듭제곱으로 읽는다(전에는 단위를 몰랐다)', () => {
    const w = new StepText();
    const ids = [power(w, '.MILLI.', 3, 'sub'), power(w, '.MILLI.', 2, 'both'), power(w, '.CENTI.', 3)];
    const f = new StepFile(w.bytes());
    expect(ids.map((id) => siUnit(f, id)!.symbol)).toEqual(['mm^3', 'mm^2', 'cm^3']);
    expect(siUnit(f, ids[0]!)!.factor).toBeCloseTo(1e-9, 20);
  });
});
