// @vitest-environment jsdom
/**
 * 속성 탭 물리 속성 묶음과 미룬 질량 속성: 워커가 적분하는 동안 부피·질량·무게중심·관성은 "계산 중…", 정확도 줄에는 끝낸 입체 수.
 * 값이 오면(onProps) 그 묶음만 다시 그려 한 번에 구한 문서와 같은 글을 보이고, 멈추면(stopped) 삼각형 값과 안내를 보인다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepToScene, stepToSceneDeferred, type StepMeta } from '../../src/scene';
import { infoView } from '../../src/app/infoview';
import { applyDocProps, carryDocState, createDoc, type StepDoc } from '../../src/app/doc';
import { edgeDetails } from '../../src/app/edges';
import { faceDetails } from '../../src/app/faces';
import { edgeSummary, faceSummary, measureLines } from '../../src/app/measure';
import { measureRows } from '../../src/app/export';
import { hiddenNote } from '../../src/app/looks';
import { SectionBar } from '../../src/app/sectionbar';
import * as TV from '../../src/app/treeview';
import * as PV from '../../src/app/panelview';
import { Panel, type PanelHost } from '../../src/app/panel';
// 222차: 패널 phys에 넣는 것은 속성 탭 본문(propsview.ts — panel.ts에서 옮김, 물리 속성 계산 physics.ts를 가져간다)
import * as PHYS from '../../src/app/propsview';
import { DEFAULT_DISPLAY, Fmt, type DisplaySettings } from '../../src/app/display';
import { extrude, rect } from '../solids';
import { cube, cylinder, StepText } from '../stepText';
import { translate } from '../../site/i18n.mjs';
import { installLocalization } from '../../src/app/i18n';

function twoParts(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('cyl', [cylinder(w, 5, 20)], mm), w.ax2([0, 0, 0]), 'c');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([40, 0, 0]), 'b');
  return w.bytes();
}

function host(d: StepDoc): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [], setDensity: (v: number | null) => (d.density = v) } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => {}),
  }) as unknown as PanelHost;
}

/** 물리 속성 계산(53차)과 속성 탭 본문(222차)은 뷰어 조각에 들어 있어 앱이 뷰어를 만들 때 패널에 넣는다 — 시험은 모듈을 바로 넣는다 */
const panelOf = (h: PanelHost): Panel => Object.assign(new Panel(h), { phys: PHYS });

/** 묶음들을 한 상자에 */
const all = (els: HTMLElement[]): HTMLElement => {
  const box = document.createElement('div');
  box.append(...els);
  return box;
};
const rows = (el: HTMLElement) => Object.fromEntries([...el.querySelectorAll('.prop-row')].map((r) => [r.querySelector('.k')?.textContent, r.querySelector('.v')?.textContent]));

describe('549차: 물리 속성의 값과 단위 — 손으로 셈한 상자', () => {
  /** 가로 a · 세로 b · 높이 c(그 단위)인 상자 하나의 속성 탭 줄 */
  const shown = (unit: 'mm' | 'cm' | 'm' | 'inch', [a, b, c]: [number, number, number], density: number | null, settings: Partial<DisplaySettings> = {}, at = 0) => {
    const w = new StepText();
    const ctx = w.context(unit === 'inch' ? 'inch' : 'mm');
    w.product('상자', [extrude(w, [rect(at, 0, at + a, b)], 0, c)], ctx);
    const text = new TextDecoder().decode(w.bytes());
    // 길이 단위만 바꾼다(수는 그대로)
    const bytes = new TextEncoder().encode(unit === 'm' ? text.replace('.MILLI.,.METRE.', '$,.METRE.') : unit === 'cm' ? text.replace('.MILLI.,.METRE.', '.CENTI.,.METRE.') : text);
    const d = createDoc('a.stp', 1, { scene: stepToScene(bytes, { name: 'a.stp' }), ms: 1 });
    d.density = density;
    const h = host(d);
    (h as { fmt: Fmt }).fmt = new Fmt(d.scene.units, { ...DEFAULT_DISPLAY, ...settings }, 'ko-KR');
    const panel = panelOf(h);
    panel.show(d);
    panel.setTab('props');
    const r = rows(panel.el);
    return ['부피', '겉넓이', '질량', '무게중심', '외형 크기'].map((k) => r[k]);
  };

  it('mm · cm · m · inch 파일: 부피 · 겉넓이 · 질량 · 무게중심 · 외형 크기가 손셈과 같고, m 파일의 작은 값도 유효 숫자가 남는다', () => {
    // 123.4 × 56.8 × 34.6 mm = 242515.552 mm³, 겉넓이 26488.08 mm², 강철 7850 kg/m³이면 1.903747 kg
    const mm = ['242,515.552 mm³', '26,488.08 mm²', '1.904 kg', '61.7, 28.4, 17.3 mm', '≈ 123.4 × 56.8 × 34.6 mm'];
    expect(shown('mm', [123.4, 56.8, 34.6], 7850)).toEqual(mm);
    expect(shown('cm', [12.34, 5.68, 3.46], 7850)).toEqual(mm);
    // 전에는 0 m³ · 0.026 m² · 0.062, 0.028, 0.017 m · 0.123 × 0.057 × 0.035 m
    expect(shown('m', [0.1234, 0.0568, 0.0346], 7850)).toEqual(['0.000243 m³', '0.0265 m²', '1.904 kg', '0.0617, 0.0284, 0.0173 m', '≈ 0.1234 × 0.0568 × 0.0346 m']);
    // 같은 m 파일을 mm로 보면 mm 파일과 같은 글
    expect(shown('m', [0.1234, 0.0568, 0.0346], 7850, { unit: 'mm' })).toEqual(mm);
    // 1.234 × 0.568 × 0.346 in = 0.242515552 in³ = 3974.118 mm³
    expect(shown('inch', [1.234, 0.568, 0.346], 7850)).toEqual(['0.243 in³', '2.649 in²', '31.197 g', '0.617, 0.284, 0.173 in', '≈ 1.234 × 0.568 × 0.346 in']);
    // 밀도를 바꾸면 질량만: 2.7 g/cm³ × 242.515552 cm³
    expect(shown('m', [0.1234, 0.0568, 0.0346], 2700)[2]).toBe('654.792 g');
    expect(shown('mm', [123.4, 56.8, 34.6], null)[2]).toBeUndefined();
  });

  it('1 이상인 값 · 설정 소수 자리는 그대로이고, 원점에서 먼 작은 모형은 그 크기에 맞춰, 적분 찌꺼기는 0으로', () => {
    expect(shown('mm', [12.3456, 7.891, 2], null)).toEqual(['194.838 mm³', '275.785 mm²', undefined, '6.173, 3.946, 1 mm', '≈ 12.346 × 7.891 × 2 mm']);
    expect(shown('mm', [12.3456, 7.891, 2], null, { decimals: 1 })).toEqual(['194.8 mm³', '275.8 mm²', undefined, '6.2, 3.9, 1 mm', '≈ 12.3 × 7.9 × 2 mm']);
    // 5 m 떨어진 0.1234 m 상자: 무게중심 5.0617 m
    expect(shown('m', [0.1234, 0.0568, 0.0346], null, {}, 5)[3]).toBe('5.0617, 0.0284, 0.0173 m');
    // 원점을 가운데에 둔 상자: 0은 0
    expect(shown('m', [0.1234, 0.0568, 0.0346], null, {}, -0.0617)[3]).toBe('0, 0.0284, 0.0173 m');
  });
});

describe('550차: 길이 · 좌표 · 넓이 글의 자리 — 같은 부품을 mm · cm · m · inch 파일로', () => {
  /** (1.25, -4.25, 0)에서 시작하는 상자(123.4 × 56.8 × 34.6)와 (200.5, 20, 0)에 놓은 R4.25 · 높이 12.5 원기둥을 k배 크기로, 길이 단위만 바꾼 파일 */
  const open = (unit: 'mm' | 'cm' | 'm' | 'inch', k: number, settings: Partial<DisplaySettings> = {}) => {
    const w = new StepText();
    const ctx = w.context(unit === 'inch' ? 'inch' : 'mm');
    const root = w.product('asm', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
    w.place(root, w.product('상자', [extrude(w, [rect(1.25 * k, -4.25 * k, 124.65 * k, 52.55 * k)], 0, 34.6 * k)], ctx), w.ax2([0, 0, 0]), 'b');
    w.place(root, w.product('축', [cylinder(w, 4.25 * k, 12.5 * k)], ctx), w.ax2([200.5 * k, 20 * k, 0]), 'c');
    const text = new TextDecoder().decode(w.bytes());
    const d = createDoc('a.stp', 1, { scene: stepToScene(new TextEncoder().encode(unit === 'm' ? text.replace('.MILLI.,.METRE.', '$,.METRE.') : unit === 'cm' ? text.replace('.MILLI.,.METRE.', '.CENTI.,.METRE.') : text), { name: 'a.stp' }), ms: 1 });
    return { d, f: new Fmt(d.scene.units, { ...DEFAULT_DISPLAY, ...settings }, 'ko-KR', d.scene.bounds) };
  };
  /** 원기둥 옆면 · 원 모서리 · 상자의 긴 모서리의 측정 띠 글, 거리, 정보 탭 범위 */
  const shown = ({ d, f }: ReturnType<typeof open>) => {
    const { scene } = d;
    const [box, cyl] = scene.meshes as [(typeof scene.meshes)[0], (typeof scene.meshes)[0]];
    const ft = d.faces!;
    const et = d.edges!;
    const faceT = ft.tables[ft.tableOf.get(cyl.id)!]!;
    const edges = (m: typeof box) => {
      const t = et.tables[et.tableOf.get(m.id)!]!;
      return Array.from({ length: t.kinds.length }, (_, i) => edgeDetails(m, t, i, et.kinds)!);
    };
    const side = Array.from({ length: faceT.kinds.length }, (_, i) => faceDetails(cyl, faceT, i, ft.kinds)!).find((x) => x.kind === 'cylinder')!;
    const ring = edges(cyl).find((e) => e.kind === 'circle')!;
    const long = edges(box).sort((a, b) => b.length - a.length)[0]!;
    const r = rows(all(infoView(d, f)));
    const scale = scene.units === 'm' ? 0.001 : 1;
    const v = (x: number) => x * scale;
    const dist = measureLines({ distance: v(12.345), dx: v(3), dy: v(-4.125), dz: v(0) }, f);
    const fs = faceSummary(side, f);
    const es = edgeSummary(ring, f);
    const csv = measureRows(
      [
        { type: 'face', kind: 'cylinder', stepId: 1, area: side.area, perimeter: side.perimeter, exact: true, radius: side.radius } as never,
        { type: 'edge', kind: 'line', stepId: 2, length: long.length } as never,
      ],
      { factor: f.factor, unit: f.unit },
    );
    return {
      strip: [fs.main, ...fs.facts.map((x) => x[1]), es.main, ...es.facts.map((x) => x[1]), edgeSummary(long, f).main, dist.value, dist.axes],
      info: [r['범위 크기'], r['최소'], r['최대'], r['소수 자리']],
      csv: [csv[1]![2], Number(csv[1]![9]), csv[2]![2]].map((x) => Number(Number(x).toPrecision(6))),
    };
  };

  it('mm · cm 파일은 같은 글, m 파일은 mm의 1,000분의 1을 같은 눈금으로 — CSV 값도 띠와 같다', () => {
    const mm = {
      strip: ['Ø8.5 mm', '4.25 mm', '333.794 mm²', 'Ø8.5 mm', '4.25 mm', '26.704 mm', '123.4 mm', '12.345 mm', 'dx 3 · dy -4.125 · dz 0'],
      info: ['203.5 × 56.8 × 34.6 mm', '1.25, -4.25, 0', '204.75, 52.55, 34.6', '3'],
      csv: [8.5, 333.794, 123.4],
    };
    expect(shown(open('mm', 1))).toEqual(mm);
    expect(shown(open('cm', 0.1))).toEqual(mm);
    // 전에는 Ø0.009 m · 0.004 m · 0 m² · 0.027 m · 0.123 m · 0.012 m, 범위 0.204 × 0.057 × 0.035 m
    expect(shown(open('m', 0.001))).toEqual({
      strip: ['Ø0.0085 m', '0.00425 m', '0.000334 m²', 'Ø0.0085 m', '0.00425 m', '0.026704 m', '0.1234 m', '0.012345 m', 'dx 0.003 · dy -0.004125 · dz 0'],
      info: ['0.2035 × 0.0568 × 0.0346 m', '0.00125, -0.00425, 0', '0.20475, 0.05255, 0.0346', '3 (길이 · 좌표 6)'],
      csv: [0.0085, 0.000333794, 0.1234],
    });
    // m 파일을 mm로 보면 mm 파일과 같은 글
    expect(shown(open('m', 0.001, { unit: 'mm' })).strip.slice(0, 7)).toEqual(mm.strip.slice(0, 7));
    expect(shown(open('m', 0.001, { unit: 'mm' })).info).toEqual(mm.info);
    for (const l of ['de', 'en', 'ja', 'zh-CN'] as const) expect(translate('3 (길이 · 좌표 6)', l)).toMatch(/^3.*6/);
  });

  it('inch: 1인치 이상 모형은 설정 자리 그대로, 1인치보다 작은 모형은 그 크기의 유효 숫자 넷', () => {
    const inch = shown(open('inch', 0.02));
    expect(inch.strip.slice(0, 7)).toEqual(['Ø0.17 in', '0.085 in', '0.134 in²', 'Ø0.17 in', '0.085 in', '0.534 in', '2.468 in']);
    expect(inch.info).toEqual(['4.07 × 1.136 × 0.692 in', '0.025, -0.085, 0', '4.095, 1.051, 0.692', '3']);
    // 외형 0.407 in → 네 자리
    const tiny = shown(open('inch', 0.002));
    expect(tiny.strip.slice(0, 7)).toEqual(['Ø0.017 in', '0.0085 in', '0.00134 in²', 'Ø0.017 in', '0.0085 in', '0.0534 in', '0.2468 in']);
    expect(tiny.info[3]).toBe('3 (길이 · 좌표 4)');
  });

  it('자리 규칙: m는 설정 + 3, 최대 6 · 각과 1 이상 넓이는 설정 그대로 · 0은 0', () => {
    const f = (u: 'mm' | 'inch' | 'm' | 'unknown', decimals: number, size?: number) => new Fmt(u, { ...DEFAULT_DISPLAY, decimals }, 'ko-KR', size === undefined ? undefined : { min: [0, 0, 0], max: [size, size / 2, 0] });
    expect([f('mm', 3), f('mm', 3, 500), f('m', 0), f('m', 3), f('m', 5), f('unknown', 3), f('inch', 3, 0.5), f('m', 0, 0.02), f('mm', 3, 0), f('mm', 1, 1e-9)].map((x) => x.places)).toEqual([3, 3, 3, 6, 6, 3, 4, 5, 3, 6]);
    const m = f('m', 3);
    expect([m.deg(12.34567), m.area(12.34567), m.area(0), m.vol(0.0000123456), m.len(-0), m.len(2e-9), m.pt([1, 0.0000004, -0.0125])]).toEqual(['12.346°', '12.346 m²', '0 m²', '0.0000123 m³', '0 m', '0 m', '1, 0, -0.0125']);
    expect([m.len(undefined), m.area(null)]).toEqual(['— m', '— m²']);
    expect(new Fmt('m', DEFAULT_DISPLAY, 'de').len(0.01234567)).toBe('0,012346 m');
  });

  it('단면 위치 칸: m 파일도 쳐 넣은 값이 뭉개지지 않는다(전에는 0.0125가 0.013으로), mm 파일의 칸은 그대로', () => {
    const at = (f: Fmt, position: number, max: number) => {
      const bar = new SectionBar({ viewerRef: { section: null, sectionHandle: () => null }, fmt: f, hasDoc: true, setSectionAxis: () => {}, toast: () => {} } as never);
      bar.sync({ normal: [1, 0, 0], offset: position, axis: 'x', dir: [1, 0, 0], flip: false, position, min: 0, max, t: position / max, caps: {} } as never);
      const n = bar.el.querySelector<HTMLInputElement>('.section-num')!;
      return [n.value, n.step, n.min, n.max];
    };
    const { f } = open('m', 0.001);
    expect(at(f, 0.0125, 0.20475)).toEqual(['0.0125', '0.000001', '0', '0.20475']);
    expect(at(new Fmt('mm'), 12.5, 204.75)).toEqual(['12.5', '0.001', '0', '204.75']);
  });
});

describe('550차: 파일이 숨긴 형상(INVISIBILITY)은 이름만 남은 까닭을 화면에서 말한다', () => {
  const NOTE = '파일이 숨긴 형상(INVISIBILITY)이 있습니다 — 3D에 그리지 않고 물리 속성 · 간섭 검사 · 내보내기에서도 뺐습니다.';
  const SHOWN = '파일이 숨긴 형상(INVISIBILITY)도 보이는 중입니다 — 물리 속성 · 간섭 검사 · 내보내기에도 듭니다.';
  /** 뿌리 아래 판 · 못(표현을 숨김) · 줄만 있는 부품(숨김) */
  const open = (hide = true, hidden = false, all = false) => {
    const w = new StepText();
    const ctx = w.context();
    const root = w.product('뿌리', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
    const line = w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([9, 0, 0])})`)})`);
    const parts = [w.product('판', [cube(w, 10).solid], ctx), w.product('못', [cube(w, 5).solid], ctx), w.product('줄', [line], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION')];
    parts.forEach((p, i) => w.place(root, p, w.ax2([20 * i, 0, 0]), `자리-${i}`));
    w.place(root, parts[1]!, w.ax2([90, 0, 0]), '자리-3');
    if (hide) w.add('INVISIBILITY', `(${all ? `#${parts[0]!.rep},` : ''}#${parts[1]!.rep},#${parts[2]!.rep})`);
    const d = createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp', hidden }), ms: 1 });
    const calls: boolean[] = [];
    const h = new Proxy(host(d), { get: (t, k) => (k === 'showFileHidden' ? (on: boolean) => calls.push(on) : (t as unknown as Record<string | symbol, unknown>)[k]) });
    const panel = Object.assign(panelOf(h), { kit: { ...TV, ...PV } });
    document.body.append(panel.el);
    panel.show(d);
    return { d, panel, calls };
  };
  const hints = (el: HTMLElement) => [...el.querySelectorAll('.hint')].map((x) => x.textContent!);

  it('나무 줄: 흐린 이름 · 「숨김」 칩(줄 이름에도) · 못 누르는 눈(화면에는 없음), 보이는 부품과 숨기지 않은 파일은 그대로', () => {
    const { panel } = open();
    const row = (name: string, i = 0) => [...panel.el.querySelectorAll<HTMLElement>('.tree-row')].filter((r) => r.textContent!.includes(name))[i]!;
    const read = (r: HTMLElement) => {
      const eye = r.querySelector<HTMLButtonElement>('.eye')!;
      return [r.classList.contains('hidden-node'), eye.disabled, eye.getAttribute('aria-pressed'), eye.title, r.querySelector('.dim-chip')?.textContent ?? null];
    };
    const gone = [true, true, 'true', '파일이 숨긴 형상(INVISIBILITY)', '숨김'];
    expect(read(row('못'))).toEqual(gone);
    expect(read(row('못', 1))).toEqual(gone);
    expect(read(row('줄'))).toEqual(gone);
    expect(read(row('판'))).toEqual([false, false, 'false', '숨기기', null]);
    expect(read(row('뿌리'))).toEqual([false, false, 'false', '숨기기', null]);
    // 줄 이름: 이름 칸 · 놓인 수 · 숨김
    const ids = row('못').getAttribute('aria-labelledby')!.split(' ');
    expect(ids.map((id) => row('못').querySelector(`[id="${id}"]`)!.textContent!.trim()).join(' / ')).toMatch(/^못.* \/ ×2 \/ 숨김$/);
    panel.el.remove();
    const plain = open(false).panel;
    expect(plain.el.querySelectorAll('.tree-row')).toHaveLength(5);
    expect(plain.el.querySelector('.tree-row .dim-chip, .tree-row.hidden-node')).toBeNull();
    plain.el.remove();
  });

  it('속성 탭(고른 부품 · 모형 전체) · 정보 탭 통계 · 「모두 보이기」 알림', () => {
    const { d, panel } = open();
    const at = (key: string | null) => {
      d.selKey = key;
      panel.setTab('tree');
      panel.setTab('props');
      return hints(panel.el);
    };
    expect(at('0/1')).toContain(NOTE);
    // 전에는 숨긴 입체에 「닫힌 입체가 없어 …(열린 면·얇은 판)」
    expect(at('0/1').join()).not.toContain('닫힌 입체가 없어');
    expect(at('0/0')).not.toContain(NOTE);
    expect(at(null)).toContain(NOTE);
    expect(rows(all(infoView(d, new Fmt('mm'))))['파일이 숨긴 형상(INVISIBILITY)']).toBe('2');
    const vis = d.vis;
    expect(hiddenNote(vis, d.scene, undefined, undefined, d.products)).toBe(NOTE);
    expect(hiddenNote(vis, d.scene, [d.scene.meshes[0]!.id], undefined, d.products)).toBeNull();
    panel.el.remove();
    const plain = open(false);
    expect(rows(all(infoView(plain.d, new Fmt('mm'))))['파일이 숨긴 형상(INVISIBILITY)']).toBeUndefined();
    plain.panel.setTab('props');
    expect(hints(plain.panel.el)).not.toContain(NOTE);
    expect(hiddenNote(plain.d.vis, plain.d.scene, undefined, undefined, plain.d.products)).toBeNull();
    plain.panel.el.remove();
  });

  it('551차 속성 탭 단추: 숨긴 것이 든 마디에 「숨긴 형상도 보이기」, 그린 문서면 드는 곳을 말하고 「다시 숨기기」(그린 것이 그것뿐이면 단추 없음)', () => {
    const btn = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('.btn')].filter((b) => /숨긴 형상도|다시 숨기기/.test(b.textContent!));
    const see = (x: ReturnType<typeof open>, key: string | null) => {
      x.d.selKey = key;
      x.panel.setTab('tree');
      x.panel.setTab('props');
      return [hints(x.panel.el).filter((t) => t.includes('INVISIBILITY')), btn(x.panel.el).map((b) => b.textContent), rows(x.panel.el)['부피']];
    };
    const off = open();
    expect(see(off, null)).toEqual([[NOTE], ['숨긴 형상도 보이기'], '1,000 mm³']);
    expect(see(off, '0/0')).toEqual([[], [], '1,000 mm³']);
    expect(see(off, '0/1')).toEqual([[NOTE], ['숨긴 형상도 보이기'], undefined]);
    btn(off.panel.el)[0]!.click();
    expect(off.calls).toEqual([true]);
    off.panel.el.remove();
    // 상자 10³ + 5³ 둘
    const on = open(true, true);
    expect(see(on, null)).toEqual([[SHOWN], ['다시 숨기기'], '1,250 mm³']);
    expect(see(on, '0/1')).toEqual([[SHOWN], ['다시 숨기기'], '125 mm³']);
    expect(see(on, '0/0')).toEqual([[], [], '1,000 mm³']);
    // 선만 든 부품은 전처럼 닫힌 입체가 없다고
    expect(see(on, '0/2')[1]).toEqual(['다시 숨기기']);
    expect(hints(on.panel.el).join()).toContain('닫힌 입체가 없어');
    btn(on.panel.el)[0]!.click();
    expect(on.calls).toEqual([false]);
    // 나무는 흐리지 않은 보통 줄이고 552차부터 숨긴 세 줄(못 둘 · 선)에 「숨김」 칩이 남는다, 정보 탭 수의 말풍선은 그린 문서 글
    on.panel.setTab('tree');
    expect([on.panel.el.querySelectorAll('.tree-row .dim-chip').length, on.panel.el.querySelector('.tree-row.hidden-node')]).toEqual([3, null]);
    const tip = (d: StepDoc) => [...all(infoView(d, new Fmt('mm'))).querySelectorAll<HTMLElement>('.prop-row')].find((r) => r.textContent!.includes('INVISIBILITY'))!.outerHTML;
    expect(tip(on.d)).toContain(SHOWN);
    expect(tip(off.d)).not.toContain(SHOWN);
    on.panel.el.remove();
    const every = open(true, true, true);
    expect(see(every, null)).toEqual([[SHOWN], [], '1,250 mm³']);
    // 모두 숨긴 파일은 가릴 것이 없어 칩이 없다
    every.panel.setTab('tree');
    expect(every.panel.el.querySelector('.tree-row .dim-chip')).toBeNull();
    every.panel.el.remove();
  });

  it('551차 간섭 검사 결과: 숨긴 부품을 검사하지 않았으면 그렇다고(그린 문서 · 숨긴 것이 없는 파일은 그대로)', () => {
    const note = (x: ReturnType<typeof open>) => {
      x.d.interference = { running: false, done: 0, total: 0, result: { pairs: [], tested: 0, ms: 1 } } as unknown as StepDoc['interference'];
      const el = PV.interferenceView(x.d, host(x.d));
      x.panel.el.remove();
      return hints(el).filter((t) => t.includes('INVISIBILITY'));
    };
    expect([open(), open(true, true), open(false)].map(note)).toEqual([[NOTE], [], []]);
  });

  it('551차 다시 해석한 문서로 잇기: 레이어 켜고 끄기는 이름으로(숨긴 것만 든 레이어가 목록 사이에 들어와도), 새 레이어는 파일대로', () => {
    const layered = (hidden: boolean) => {
      const w = new StepText();
      const ctx = w.context();
      const s = ['A', 'B', 'C'].map((n, i) => [w.product(n, [cube(w, 5, [10 * i, 0, 0]).solid], ctx).rep, n] as const);
      const solids = [...w.toString().matchAll(/#(\d+)=MANIFOLD_SOLID_BREP/g)].map((m) => m[1]!);
      const l = s.map(([, n], i) => w.add('PRESENTATION_LAYER_ASSIGNMENT', `'${n}','',(#${solids[i]})`));
      // A는 표현을, B는 레이어를 숨긴다
      w.add('INVISIBILITY', `(#${s[0]![0]},#${l[1]})`);
      return createDoc('l.stp', 1, { scene: stepToScene(w.bytes(), { hidden }), ms: 1 });
    };
    const state = (d: StepDoc) => d.layers.map((x, i) => `${x.name}${d.vis.layerOn(i) ? '' : '(끔)'}`);
    const from = layered(false);
    expect(state(from)).toEqual(['B(끔)', 'C']);
    from.vis.setLayer(0, true);
    from.vis.setLayer(1, false);
    const to = layered(true);
    expect(state(to)).toEqual(['A', 'B(끔)', 'C']);
    carryDocState(from, to);
    expect(state(to)).toEqual(['A', 'B', 'C(끔)']);
    const back = layered(false);
    carryDocState(to, back);
    expect(state(back)).toEqual(['B', 'C(끔)']);
  });
});

describe('물리 속성: 질량 속성을 기다리는 동안 "계산 중"', () => {
  const bytes = twoParts();

  it('계산 중 → 값이 오면 그 묶음만 다시 그려 한 번에 구한 문서와 같은 글', () => {
    const def = stepToSceneDeferred(bytes, { name: 'a.stp' });
    const job = def.props!;
    const doc = createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
    doc.density = 7850;
    const panel = panelOf(host(doc));
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    let r = rows(panel.el);
    expect(r['부피']).toBe('계산 중…');
    expect(r['질량']).toBe('계산 중…');
    expect(r['무게중심']).toBe('계산 중…');
    expect(r['주 관성 모멘트']).toBe('계산 중…');
    expect(r['정확도']).toBe('곡면 적분 계산 중(입체 0/2)');
    // 계산 중 글은 번역된다(값 칸에 translate="no"가 없다)
    expect(panel.el.querySelector('.prop-row.pending .v')?.getAttribute('translate')).toBeNull();
    // 해석 덮개(.busy — 3D 보기를 덮는 절대 위치 막)와 같은 이름을 쓰지 않는다(쓰면 그 줄이 패널을 덮는다)
    expect(panel.el.querySelector('.busy')).toBeNull();
    expect(translate('계산 중…', 'en')).not.toBe('계산 중…');
    expect(translate('곡면 적분 계산 중(입체 1/2)', 'en')).toMatch(/1\/2/);
    // 겉넓이·외형 크기는 질량 속성과 상관없어 바로 보인다
    expect(r['겉넓이']).toMatch(/\d/);
    const density = panel.el.querySelector('input.dlg-input');
    // 입체 하나가 끝남: 아직 계산 중이면 수 글만 고친다(재질 칸은 그대로)
    job.run(0);
    while (job.done < 1) job.run(0);
    applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: false, timedOut: 0, ms: 1 });
    panel.onProps();
    r = rows(panel.el);
    expect(r['정확도']).toBe('곡면 적분 계산 중(입체 1/2)');
    expect(panel.el.querySelector('input.dlg-input')).toBe(density);
    // 다 끝남
    job.run();
    applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: true, timedOut: 0, ms: 1 });
    panel.onProps();
    r = rows(panel.el);
    const inlineDoc = createDoc('a.stp', 1, { scene: stepToScene(bytes, { name: 'a.stp' }), ms: 1 });
    inlineDoc.density = 7850;
    const p2 = panelOf(host(inlineDoc));
    document.body.append(p2.el);
    p2.show(inlineDoc);
    p2.setTab('props');
    const want = rows(p2.el);
    expect(r).toEqual(want);
    expect(r['정확도']).toBe('정확(B-rep 곡면 적분)');
    expect(panel.el.querySelector('.prop-row.pending')).toBeNull();
    panel.el.remove();
    p2.el.remove();
  });

  it('고른 부품의 값이 먼저 오면 다른 부품이 계산 중이어도 그 값을 보인다', () => {
    const def = stepToSceneDeferred(bytes, { name: 'a.stp' });
    const job = def.props!;
    const doc = createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
    // 첫 입체(원기둥)를 고른다
    doc.items = { ids: [def.scene.meshes[0]!.id], label: '몸체 1개' };
    const panel = panelOf(host(doc));
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    expect(rows(panel.el)['부피']).toBe('계산 중…');
    while (job.done < 1) job.run(0);
    applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: false, timedOut: 0, ms: 1 });
    panel.onProps();
    const r = rows(panel.el);
    expect(r['부피']).toMatch(/^1[,.]?570[.,]79/);
    expect(r['정확도']).toBe('정확(B-rep 곡면 적분)');
    expect(doc.props.state).toBe('running');
    panel.el.remove();
  });

  it('멈추면(다른 파일) 기다리던 입체는 삼각형 값(≈)과 멈춤 안내', () => {
    const def = stepToSceneDeferred(bytes, { name: 'a.stp' });
    const doc = createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: def.props!.tables(), solids: def.props!.total } });
    const panel = panelOf(host(doc));
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    applyDocProps(doc, 'stopped');
    panel.onProps();
    const r = rows(panel.el);
    expect(r['부피']).toMatch(/^≈ /);
    expect(r['정확도']).toBe('근삿값(화면용 삼각형)');
    expect(panel.el.textContent).toContain('다른 파일을 여느라 곡면 적분을 멈췄습니다');
    expect((def.scene.meta as unknown as StepMeta).faceTables!.every((t) => !t.props)).toBe(true);
    panel.el.remove();
  });

  it('값이 다 오거나 멈춰 묶음을 다시 그려도 재질 고르기·밀도 칸의 초점은 새 묶음의 같은 칸으로(139차)', () => {
    const def = stepToSceneDeferred(bytes, { name: 'a.stp' });
    const job = def.props!;
    const doc = createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
    const panel = panelOf(host(doc));
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    const pick = () => panel.el.querySelector<HTMLElement>('select.dlg-select')!;
    const sel0 = pick();
    sel0.focus();
    // 입체 하나가 끝남(아직 계산 중 — 수 글만 고침): 칸 그대로
    while (job.done < 1) job.run(0);
    applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: false, timedOut: 0, ms: 1 });
    panel.onProps();
    expect(pick()).toBe(sel0);
    expect(document.activeElement).toBe(sel0);
    // 다 끝남(묶음을 다시 그림): 새 재질 고르기 칸에
    job.run();
    applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished: true, timedOut: 0, ms: 1 });
    panel.onProps();
    expect(pick()).not.toBe(sel0);
    expect(document.activeElement).toBe(pick());
    panel.el.remove();
    // 밀도 칸에 초점이 있는 채 멈춤(다른 파일): 새 밀도 칸에
    const def2 = stepToSceneDeferred(bytes, { name: 'a.stp' });
    const doc2 = createDoc('a.stp', 1, { scene: def2.scene, ms: 1, props: { tables: def2.props!.tables(), solids: def2.props!.total } });
    const p2 = panelOf(host(doc2));
    document.body.append(p2.el);
    p2.show(doc2);
    p2.setTab('props');
    const in0 = p2.el.querySelector<HTMLElement>('input.dlg-input')!;
    in0.focus();
    applyDocProps(doc2, 'stopped');
    p2.onProps();
    const in1 = p2.el.querySelector<HTMLElement>('input.dlg-input')!;
    expect(in1).not.toBe(in0);
    expect(document.activeElement).toBe(in1);
    p2.el.remove();
  });
});

/**
 * 155차(WCAG 3.3.1 오류 알아보기·4.1.3 상태 알림): 밀도 직접 입력 칸에 0·음수·읽지 못한 글을 넣으면 전에는 골라 둔 재질·밀도를 말없이 지웠다
 * (질량·관성 줄이 사라지고 칸은 빈 칸 — 무엇이 틀렸는지 알리는 글·aria-invalid 없음). 이제 걸지 않고 칸을 보이던 값으로 되돌린 뒤 알림 칸에 경고로 까닭을 알린다
 * (분해 거리 칸 43차 꼴 — 알림 종류 warn·5초). 빈 칸은 전처럼 밀도를 지운다(「고르지 않음」과 같은 뜻). 브라우저는 type=number의 읽지 못한 글을 빈 글로 돌리고
 * validity.badInput을 세운다(jsdom은 늘 거짓이라 칸의 validity를 덮어 흉내). 248차: min은 0.01(= step — 전에는 0이라 브라우저 검증이 0을 맞다고 봤다)이라
 * 0은 브라우저 검증도 범위 밑으로 본다(remain248) — 이 시험은 change 처리만 본다(값을 넣고 change)
 */
describe('155차: 밀도 칸에 받지 않는 값', () => {
  const MSG = '밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오(g/cm³).';

  it('0·음수·읽지 못한 글은 밀도를 지우지 않고 칸을 되돌려 경고로 알리고, 바른 값은 걸고 빈 칸은 전처럼 지운다', () => {
    const doc = createDoc('a.stp', 1, { scene: stepToScene(twoParts(), { name: 'a.stp' }), ms: 1 });
    doc.density = 7850;
    const set: (number | null)[] = [];
    const told: unknown[][] = [];
    const base = { measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [] };
    const target: Record<string, unknown> = {
      ...base,
      setDensity: (v: number | null) => {
        set.push(v);
        doc.density = v;
      },
      toast: (...a: unknown[]) => told.push(a),
    };
    const ph = new Proxy(target, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) as unknown as PanelHost;
    const panel = panelOf(ph);
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    const inp = panel.el.querySelector<HTMLInputElement>('input.dlg-input')!;
    expect(inp.value).toBe('7.85');
    const put = (v: string, bad = false) => {
      inp.value = v;
      if (bad) Object.defineProperty(inp, 'validity', { value: { badInput: true }, configurable: true });
      inp.dispatchEvent(new Event('change'));
      if (bad) delete (inp as { validity?: unknown }).validity;
    };
    put('0');
    expect([set, doc.density, inp.value, told]).toEqual([[], 7850, '7.85', [[MSG, 'warn', 5000]]]);
    put('-2');
    expect([set, doc.density, inp.value, told.length]).toEqual([[], 7850, '7.85', 2]);
    // 「abc」·「-」·「1e」처럼 읽지 못한 글: 브라우저가 값을 빈 글로 돌리고 badInput — 빈 칸(지우기)과 가른다
    put('', true);
    expect([set, doc.density, inp.value, told.length]).toEqual([[], 7850, '7.85', 3]);
    put('2.5');
    expect([set, doc.density, told.length]).toEqual([[2500], 2500, 3]);
    put('');
    expect([set, doc.density, told.length]).toEqual([[2500, null], null, 3]);
    panel.el.remove();
  });

  it('알림 글은 네 언어로 옮긴다(같은 사전의 「밀도」·「…지 않았습니다 — …쳐 넣으십시오」 꼴)', () => {
    expect(translate(MSG, 'en')).toBe('The density was not changed — type a number greater than 0 (g/cm³).');
    for (const l of ['ja', 'zh-CN', 'de']) expect(translate(MSG, l)).not.toMatch(/[가-힣]/);
  });
});

/**
 * 167차(WCAG 1.3.1 정보와 관계 — SKP 171차와 같은 꼴, H40 설명 목록): 속성 탭(부품 속성·물리 속성)과 정보 탭의 이름 | 값 두 칸 줄은
 * `div.prop-row > span.k + span.v`라 화면 읽기에 이름과 값이 짝 없는 두 글이었다. 이제 묶음마다 dl 하나 안에 줄(div.prop-row — 클래스 그대로)마다
 * dt.k(이름)·dd.v(값) — 안내 글·재질 고르기·밀도 칸은 dl 밖. 파일 글 칸(fileSpan)도 같은 dt·dd(ftext·translate="no"·말풍선 그대로)
 */
describe('167차: 이름·값 줄은 묶음마다 dl 하나 안의 dt(이름)·dd(값)', () => {
  /** 묶음(section) 안 이름·값 줄의 꼴 */
  const shape = (sec: Element) => {
    const dls = [...sec.children].filter((c) => c.tagName === 'DL');
    const rows = [...sec.querySelectorAll('.prop-row')];
    const cell = (c: Element) => `${c.tagName.toLowerCase()}.${c.classList.contains('k') ? 'k' : c.classList.contains('v') ? 'v' : '?'}`;
    return {
      dls: dls.length,
      inDl: rows.every((r) => r.parentElement === dls[0]),
      onlyRows: dls.every((dl) => [...dl.children].every((c) => c.classList.contains('prop-row'))),
      cells: [...new Set(rows.map((r) => [...r.children].map(cell).join(' ')))],
    };
  };
  const OK = { dls: 1, inDl: true, onlyRows: true, cells: ['dt.k dd.v'] };
  const titled = (root: Element, t: string) => [...root.querySelectorAll<HTMLElement>('section.prop-group')].find((s) => s.querySelector('h2')?.textContent === t)!;

  it('속성 탭: 부품 속성(파일 글 값 포함)·물리 속성(계산 중·정확도 줄 포함), 안내 글·재질 칸은 dl 밖. 정보 탭 묶음마다도. 스타일은 dl·dd 기본 여백을 지운다', () => {
    const def = stepToSceneDeferred(twoParts(), { name: 'a.stp' });
    const job = def.props!;
    const doc = createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
    doc.density = 7850;
    doc.selKey = '0/1';
    const panel = panelOf(host(doc));
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    const part = titled(panel.el, '부품 속성');
    expect(shape(part)).toEqual(OK);
    // 파일 글 값(이름): dd가 곧 파일 글 칸 — 번역하지 않음·말풍선 그대로
    const name = part.querySelector('.prop-row')!;
    expect(name.querySelector('dt')!.textContent).toBe('이름');
    const dd = name.querySelector('dd')!;
    expect([dd.className, dd.getAttribute('translate'), dd.title]).toEqual(['ftext v', 'no', dd.textContent]);
    expect(['cyl', 'box']).toContain(dd.textContent);
    const phys = titled(panel.el, '물리 속성');
    expect(shape(phys)).toEqual(OK);
    // 계산 중 줄·정확도 줄도 같은 dl 안(줄 클래스 그대로 — onProps가 '.prop-row.pending.acc .v'로 찾는다)
    expect(phys.querySelector('dl > .prop-row.pending.acc > dd.v')!.textContent).toBe('곡면 적분 계산 중(입체 0/2)');
    expect(rows(phys)['부피']).toBe('계산 중…');
    expect([...phys.children].map((c) => c.tagName)).toEqual(['H2', 'DL', 'LABEL', 'LABEL', 'P']);
    panel.el.remove();
    // 정보 탭(뷰어 조각): 줄이 있는 묶음마다 dl 하나, 경고 묶음은 dl 없음
    const inline = createDoc('a.stp', 1, { scene: stepToScene(twoParts(), { name: 'a.stp' }), ms: 1 });
    const secs = infoView(inline, new Fmt('mm'));
    const withRows = secs.filter((s) => s.querySelector('.prop-row'));
    expect(withRows.map((s) => s.querySelector('h2')!.textContent)).toEqual(expect.arrayContaining(['문서', '단위', '통계']));
    for (const s of withRows) expect(shape(s), s.querySelector('h2')!.textContent!).toEqual(OK);
    expect(secs.filter((s) => !s.querySelector('.prop-row')).every((s) => !s.querySelector('dl'))).toBe(true);
    const file = withRows[0]!.querySelector('dd')!;
    expect([file.className, file.getAttribute('translate'), file.textContent]).toEqual(['ftext v', 'no', 'a.stp']);
    // 스타일: UA 기본 여백(dl 위아래 1em·dd 앞 40px)을 지워 모양 그대로
    const css = readFileSync(join(__dirname, '../../src/app/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel: string) => new RegExp(`(?:^|\\})\\s*${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    expect(rule('.prop-group dl')).toMatch(/\bmargin: 0;/);
    expect(rule('.prop-row .v')).toMatch(/\bmargin: 0;/);
  });
});

/**
 * 208차(WCAG 3.1.2 — 빠진 번역): 파일에 이름·설명이 없는 STEP 속성(PROPERTY_DEFINITION)은 해석기가 이름 칸에 앱 낱말 「속성」을 넣었고, 속성 줄이 그 이름을
 * 파일 글 칸(kData — fileSpan·translate="no")에 두어 다른 언어 화면에서도 한국어로 남았다. 이제 해석기는 빈 이름을 넘기고(파일 글만 데이터에), 앱이 넣는
 * 자리 이름은 번역층이 옮기는 dt(같은 파일 partinfo.ts의 「회전 · 없음」 꼴) — 값과 이름 있는 속성의 이름은 지금처럼 파일 글
 */
describe('208차: 이름 없는 STEP 속성 줄의 자리 이름 「속성」은 화면 글(다섯 언어)', () => {
  function withProps(): Uint8Array {
    const w = new StepText();
    const mm = w.context('mm');
    const p = w.product('part', [cube(w, 10).solid], mm);
    w.textProperty(p.pd, '', '', 'ACME', mm);
    w.textProperty(p.pd, 'user defined attribute', 'Supplier', 'Globex', mm);
    return w.bytes();
  }
  it.each([
    ['ko', '속성'],
    ['en', 'Properties'],
    ['ja', 'プロパティ'],
    ['zh-CN', '属性'],
    ['de', 'Eigenschaften'],
  ])('%s: 이름 없는 속성 줄 이름은 「%s」(같은 사전의 속성 탭 낱말), 이름 있는 줄 이름과 값은 원문 그대로', async (code, label) => {
    const doc = createDoc('a.stp', 1, { scene: stepToScene(withProps(), { name: 'a.stp' }), ms: 1 });
    // 해석기는 파일에 없는 이름을 지어 넣지 않는다(빈 글)
    expect(doc.products[0]!.props?.items).toEqual([['', 'ACME'], ['Supplier', 'Globex']]);
    doc.selKey = '0';
    const root = document.createElement('div');
    document.body.append(root);
    const panel = panelOf(host(doc));
    root.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    history.replaceState(null, '', `/?lang=${code}`);
    const dispose = await installLocalization(root);
    try {
      const row = (v: string) => [...panel.el.querySelectorAll('.prop-row')].find((r) => r.querySelector('dd')?.textContent === v)!;
      const unnamed = row('ACME').querySelector('dt')!;
      expect([unnamed.className, unnamed.closest('[translate="no"]'), unnamed.textContent]).toEqual(['k', null, label]);
      expect(row('ACME').querySelector('dd')!.getAttribute('translate')).toBe('no');
      const named = row('Globex').querySelector('dt')!;
      expect([named.className, named.getAttribute('translate'), named.textContent]).toEqual(['ftext k', 'no', 'Supplier']);
    } finally {
      dispose();
      root.remove();
      history.replaceState(null, '', '/');
    }
  });
});
