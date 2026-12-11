// @vitest-environment jsdom
/**
 * 501차(리드 결정 12-11 — 500차가 넘긴 315차 화면 이동 단추 + 497차 「남음」 열한째·열두째):
 * ① 끌기로만 되는 일 전수 셈(.runtime 표 — 3D 돌리기·확대·패널 크기·단면 손잡이·분해 손질·정밀 조준은 한 번 누름 길이 있음)에서 남은 하나:
 *    3D 임의 화면 이동은 끌기(코어 panCamera)뿐이었다. 근거 WCAG 2.2 Understanding 2.5.7(500차가 읽은 것 — 인용만: 「All functionality that uses a dragging
 *    movement for operation can be achieved by a single pointer without dragging」 · 예 「the map has up/down/left/right buttons to move the view」).
 *    「표준 뷰」 메뉴 「확대」·「축소」 다음에 「모형을 왼쪽으로」·「오른쪽으로」·「위로」·「아래로」(모형이 화면에서 그쪽으로 — 끌기와 같은 방향, 화면 높이의 1/5씩).
 *    계산은 나눠 받는 조각(viewhelp.ts panView — 코어 cameraBasis, 굴림 포함), 첫 화면(toolbar.ts·app.ts)은 항목과 부름만.
 * ②ⓐ 316차 곡면 품질 확인 단추: WCAG 3.2.2 Understanding(「automatically met if changes in content are not also changes of context」 · G13 예고) —
 *    다시 삼각화는 내용 바뀜이고 칸 설명이 예고(316차) → 풀림 — 같음(가드는 context316, 여기서는 셈 0).
 * ②ⓑ 318차 밀도 칸 Enter: NN/g 「Preserve the user's input」 — Enter로 거절한 친 글을 지우던 것을 단면 칸(318차) 꼴로 칸에 남김(떠나면 되돌림 — 292차 (라) 그대로).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CameraState } from 'opencad-viewer3d';
import { computeFrame, projectToScreen } from 'opencad-viewer3d/camera';
import { catalogs } from '../../site/i18n.mjs';
import { Fmt } from '../../src/app/display';
import { createDoc, type StepDoc } from '../../src/app/doc';
import { closeMenu } from '../../src/app/menu';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PHYS from '../../src/app/propsview';
import { Toolbar, type ToolbarHost } from '../../src/app/toolbar';
import * as VIEW from '../../src/app/viewhelp';
import { stepToSceneDeferred } from '../../src/scene';
import { cube, StepText } from '../stepText';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

afterEach(() => {
  closeMenu();
  document.body.innerHTML = '';
});

// ───────────────────────── ① 화면 이동 계산(viewhelp panView) ─────────────────────────

/** [이름, 방위각, 앙각, 굴림(라디안), 투영, dx, dy(화면 높이의 몇 배 — 모형이 오른쪽·위로 +)] */
const PAN: [string, number, number, number, 'perspective' | 'orthographic', number, number][] = [
  ['원근 · 정면 · 왼쪽', 0, 0, 0, 'perspective', -0.2, 0],
  ['원근 · 비스듬 · 오른쪽', 0.7, 0.4, 0, 'perspective', 0.2, 0],
  ['원근 · 비스듬 · 위', 0.7, 0.4, 0, 'perspective', 0, 0.2],
  ['평행 · 비스듬 · 아래', -1.1, -0.3, 0, 'orthographic', 0, -0.2],
  ['평행 · 굴림 0.5 · 오른쪽', 0.3, 0.2, 0.5, 'orthographic', 0.2, 0],
  ['원근 · 굴림 -0.8 · 위', 2, 0.9, -0.8, 'perspective', 0, 0.2],
];
const W = 800;
const H = 600;

describe('501차 ① 화면 이동 계산 — 모형이 화면에서 그쪽으로 화면 높이의 dx·dy배(보는 방향·거리·굴림 그대로)', () => {
  it.each(PAN)('%s', (_n, yaw, pitch, roll, projection, dx, dy) => {
    const cam: CameraState = { target: [10, -5, 3], distance: 50, yaw, pitch, roll, projection, fovY: 0.8 };
    const sphere = { center: [10, -5, 3], radius: 20 };
    const next = VIEW.panView(cam, dx, dy);
    const at = projectToScreen(computeFrame(next, W, H, sphere), cam.target)!;
    expect(at[0]).toBeCloseTo(W / 2 + dx * H, 6);
    expect(at[1]).toBeCloseTo(H / 2 - dy * H, 6);
    expect([next.distance, next.yaw, next.pitch, next.roll, next.fovY, next.projection]).toEqual([50, yaw, pitch, roll, 0.8, projection]);
    // 받은 카메라는 그대로(새 대상점)
    expect(cam.target).toEqual([10, -5, 3]);
  });
});

// ───────────────────────── ① 표준 뷰 메뉴 항목(도구 막대) ─────────────────────────

/** [메뉴 글, 호스트 panBy dx, dy] */
const PAN_ITEMS: [string, number, number][] = [
  ['모형을 왼쪽으로', -0.2, 0],
  ['모형을 오른쪽으로', 0.2, 0],
  ['모형을 위로', 0, 0.2],
  ['모형을 아래로', 0, -0.2],
];

function host(): ToolbarHost & { calls: string[] } {
  const calls: string[] = [];
  const call = (name: string) => () => {
    calls.push(name);
  };
  return {
    calls,
    hasDoc: true,
    hasSelection: false,
    projection: 'perspective',
    renderMode: 'shadedEdges',
    gridOn: true,
    cubeOn: false,
    axesOn: true,
    measuring: false,
    panelOpen: false,
    pickUnit: 'part',
    multiPick: false,
    sectionAxis: null,
    sectionOn: false,
    hiddenEdges: false,
    profiles: false,
    partColors: false,
    ambientOcclusion: false,
    explodeOpen: false,
    fit: call('fit'),
    goHome: call('home'),
    setHome: call('setHome'),
    fitSelection: call('fitSelection'),
    setView: call('setView'),
    zoomBy: (f) => calls.push(`zoom ${f}`),
    panBy: (dx, dy) => calls.push(`pan ${dx} ${dy}`),
    setProjection: (p) => calls.push(`proj ${p}`),
    setRenderMode: (m) => calls.push(`mode ${m}`),
    toggleHiddenEdges: call('hiddenEdges'),
    toggleProfiles: call('profiles'),
    togglePartColors: call('partColors'),
    toggleAmbientOcclusion: call('ao'),
    toggleExplode: call('explode'),
    toggleGrid: call('grid'),
    toggleCube: call('cube'),
    toggleAxes: call('axes'),
    toggleMeasure: call('measure'),
    setPickUnit: (u) => calls.push(`unit ${u}`),
    toggleMultiPick: call('multi'),
    setSectionAxis: call('section'),
    savePng: call('png'),
    exportItems: () => [],
    togglePanel: call('panel'),
  };
}

/** 「표준 뷰」 메뉴를 열어 항목 글 차례를 돌려준다 */
function openViews(tb: Toolbar): HTMLButtonElement[] {
  [...tb.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.querySelector('.btn-label')?.textContent === '표준 뷰')!.click();
  return [...document.querySelectorAll<HTMLButtonElement>('.menu-item')];
}
const labelOf = (b: HTMLButtonElement): string => b.querySelector('.menu-label')!.textContent ?? '';

describe('501차 ① 「표준 뷰」 메뉴 — 끌지 않는 한 번 누름 화면 이동 넷', () => {
  it('차례: 홈 뷰 → 확대 → 축소 → 모형을 왼쪽으로·오른쪽으로·위로·아래로 → 표준 뷰 목록(휴대폰에서 굴리지 않고 닿는 위쪽)', () => {
    const tb = new Toolbar(host());
    document.body.append(tb.el);
    const labels = openViews(tb).map(labelOf);
    expect(labels.slice(0, 7)).toEqual(['홈 뷰', '확대', '축소', ...PAN_ITEMS.map(([l]) => l)]);
  });

  it.each(PAN_ITEMS)('「%s」 누름 → 호스트 panBy(%d, %d) 한 번', (label, dx, dy) => {
    const h = host();
    const tb = new Toolbar(h);
    document.body.append(tb.el);
    openViews(tb)
      .find((b) => labelOf(b) === label)!
      .click();
    expect(h.calls).toEqual([`pan ${dx} ${dy}`]);
  });

  it('앱 길(소스 글): 호스트 선택 함수 panBy?, 앱 panBy는 나눠 받는 조각 panView로 코어 setCamera, 조각이 panView를 내보냄', () => {
    expect([
      /\n {2}panBy\?\(dx: number, dy: number\): void;/.test(read('src/app/toolbar.ts')),
      /\n {2}panBy\(dx: number, dy: number\): void \{\n {4}const v = this\.viewer;\n {4}if \(v && this\.ent\) v\.setCamera\(this\.ent\.panView\(v\.getCamera\(\), dx, dy\)\);\n {2}\}/.test(read('src/app/app.ts')),
      /^export \{[^}]*\bpanView\b[^}]*\} from '\.\/viewhelp';$/m.test(read('src/app/viewerkit.ts')),
    ]).toEqual([true, true, true]);
  });

  it('새 원문 넷이 네 사전에 있고 한글 없이 서로 다른 값', () => {
    const bad: string[] = [];
    for (const lang of LANGS) {
      const cat = (catalogs as Record<string, Record<string, string>>)[lang]!;
      const vals = PAN_ITEMS.map(([k]) => cat[k]);
      for (const [i, v] of vals.entries()) if (!v || /[가-힣]/.test(v)) bad.push(`${lang} ${PAN_ITEMS[i]![0]}: ${v ?? '없음'}`);
      if (new Set(vals).size !== vals.length) bad.push(`${lang}: 같은 값 ${vals.join(' · ')}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── ②ⓑ 밀도 칸 Enter ─────────────────────────

const DENSITY_POS = '밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오(g/cm³).';
const DENSITY_MAX = '밀도를 바꾸지 않았습니다 — 100 g/cm³ 이하인 수를 쳐 넣으십시오.';

/** 상자 하나(닫힌 입체 — 밀도가 없어 재질 고르기·밀도 칸이 보임 — 496차 꼴) */
function boxDoc(): StepDoc {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([0, 0, 0]), 'b');
  const def = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const job = def.props!;
  return createDoc('a.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
}
/** 속성 탭의 밀도 칸(모듈 바로)과 알림 */
function densityField(): { doc: StepDoc; inp: HTMLInputElement; toasts: string[] } {
  const doc = boxDoc();
  const toasts: string[] = [];
  const t: Record<string, unknown> = {
    measuring: false,
    measureKind: 'points',
    touch: false,
    fmt: new Fmt('mm'),
    isVisible: () => true,
    groups: () => [],
    setDensity: (v: number | null) => (doc.density = v),
    toast: (m: string) => void toasts.push(m),
  };
  const host = new Proxy(t, { get: (o, k) => (k in o ? o[k as string] : () => {}) }) as unknown as PanelHost;
  const panel = Object.assign(new Panel(host), { phys: PHYS });
  document.body.append(panel.el);
  panel.show(doc);
  panel.setTab('props');
  return { doc, inp: panel.el.querySelector<HTMLInputElement>('input.dlg-input')!, toasts };
}
const enter = (inp: HTMLInputElement, s: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  inp.value = s;
  const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
  inp.dispatchEvent(ev);
  return ev;
};
const change = (inp: HTMLInputElement, s: string): void => {
  inp.value = s;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
};

/** [이름, 친 글, 경고] — 받지 않는 글 */
const DENSITY_BAD: [string, string, string][] = [
  ['0', '0', DENSITY_POS],
  ['음수', '-2', DENSITY_POS],
  ['101', '101', DENSITY_MAX],
  ['292차 큰 수', '99999999999', DENSITY_MAX],
];

describe('501차 ②ⓑ 밀도 칸 — Enter로 거절한 친 글은 칸에 남김(단면 칸 318차 꼴), 떠나면 전처럼 되돌림', () => {
  it.each(DENSITY_BAD)('Enter — %s 「%s」: 밀도 그대로·친 글 남김·경고 하나·Enter 막음', (_n, typed, warn) => {
    const f = densityField();
    const ev = enter(f.inp, typed);
    expect([f.doc.density, f.inp.value, f.toasts, ev.defaultPrevented]).toEqual([null, typed, [warn], true]);
  });

  it.each(DENSITY_BAD)('떠남(change) — %s 「%s」: 칸 되돌림·경고 하나(292차 (라) 그대로)', (_n, typed, warn) => {
    const f = densityField();
    change(f.inp, typed);
    expect([f.doc.density, f.inp.value, f.toasts]).toEqual([null, '', [warn]]);
  });

  it('누르고 있는 Enter 되풀이는 경고를 다시 내지 않음(분해 거리 칸 270차 꼴)', () => {
    const f = densityField();
    enter(f.inp, '0');
    enter(f.inp, '0', { repeat: true });
    expect([f.inp.value, f.toasts]).toEqual(['0', [DENSITY_POS]]);
  });

  it('받는 글의 Enter는 막지 않음(브라우저 change 길 그대로 — 밀도는 change에서)', () => {
    const f = densityField();
    const ev = enter(f.inp, '7.85');
    expect([ev.defaultPrevented, f.doc.density, f.toasts]).toEqual([false, null, []]);
    change(f.inp, '7.85');
    expect([f.doc.density, f.toasts]).toEqual([7850, []]);
  });

  it('입력기 조합 중 Enter는 걸지 않음(263차 꼴)', () => {
    const f = densityField();
    const ev = enter(f.inp, '0', { isComposing: true });
    expect([ev.defaultPrevented, f.inp.value, f.toasts]).toEqual([false, '0', []]);
  });
});
