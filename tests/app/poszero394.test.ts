// @vitest-environment jsdom
/**
 * 394차(NC 386차 꼴 — 0보다 클 때만 그리는 행·칩인데 서식 함수가 자리 한도로 「0」을 냄):
 * ① 부품 정보 「회전」 행은 회전각이 1e-9 rad를 넘으면 각·축을 그리는데, 각을 설정 소수 자리(기본 3)로 반올림해 0.0005° 밑은
 *    「회전 0° · 축 0, 0, 1」(줄이 있는 까닭과 어긋남 — 셈 잡음 행렬 acos(1 − 2ulp) ≈ 2.1e-8 rad도 여기)로 보였다.
 * ② 간섭 검사 겹친 부피 줄의 「±오차%」 칩은 오차 몫이 0보다 클 때만 붙는데, 자리 수를 6으로 막아 5e-7 % 밑은 「±0%」였다
 *    (축 맞춘 상자 겹침처럼 칸마다 길이가 같아 어림 오차가 부동소수 잡음뿐일 때).
 * 이제 그 값만 첫 유효 자리까지(화면 언어 꼴) — 반올림해 0이 아닌 값은 전과 같은 글.
 */
import { describe, expect, it } from 'vitest';
import { Fmt, DEFAULT_DISPLAY } from '../../src/app/display';
import type { ProductNode } from '../../src/app/doc';
import { createDoc, type StepDoc } from '../../src/app/doc';
import { partRows } from '../../src/app/partinfo';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PV from '../../src/app/panelview';
import { findInterference } from '../../src/app/interference';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

/** z축 둘레 rad만큼 돈 열 우선 4×4 */
const rz = (rad: number): number[] => {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
const node = (m: number[]): ProductNode => ({ name: '부품', children: [], meshIds: [], matrix: m }) as unknown as ProductNode;
const rotRow = (m: number[], f = new Fmt('mm')): string | undefined => partRows([node(m)], f).find((r) => r.k === '회전')?.v;
const deg = Math.PI / 180;

describe('394차: 0보다 클 때만 그리는 회전 행은 「0°」가 아님', () => {
  it('작은 회전 — 첫 유효 자리까지', () => {
    expect(rotRow(rz(1e-6))).toBe('0.00006° · 축 0, 0, 1');
    // 셈 잡음 꼴(cos가 1 − 2ulp): 줄은 있고 글은 0이 아님
    expect(rotRow(rz(2e-8))).toMatch(/^0\.0{5,6}[1-9]° · 축 0, 0, 1$/);
    // 소수 0자리 설정: 0.4°는 「0°」가 아니라 0.4°, 0.6°는 반올림 그대로 1°
    const f0 = new Fmt('mm', { ...DEFAULT_DISPLAY, decimals: 0 });
    expect(rotRow(rz(0.4 * deg), f0)).toBe('0.4° · 축 0, 0, 1');
    expect(rotRow(rz(0.6 * deg), f0)).toBe('1° · 축 0, 0, 1');
  });

  it('보통 회전·회전 없음은 전과 같은 글', () => {
    expect(rotRow(rz(90 * deg))).toBe('90° · 축 0, 0, 1');
    expect(rotRow(rz(30 * deg))).toBe('30° · 축 0, 0, 1');
    expect(rotRow(rz(0))).toBe('없음');
  });

  it('화면 언어 꼴(독일어 소수점 쉼표)', () => {
    expect(rotRow(rz(1e-6), new Fmt('mm', undefined, 'de'))).toBe('0,00006° · 축 0; 0; 1');
  });
});

function host(): PanelHost {
  return new Proxy({ measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [] } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : () => {}),
  }) as unknown as PanelHost;
}

/** 겹친 두 정육면체(쌍 하나) */
function doc(): StepDoc {
  const w = new StepText();
  const mm = w.context('mm');
  const g = [w.ax2([0, 0, 0]), w.ax2([5, 5, 5])];
  const root = w.product('asm', g, mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('a', [cube(w, 10).solid], mm), g[0]!, 'a');
  w.place(root, w.product('b', [cube(w, 10).solid], mm), g[1]!, 'b');
  return createDoc('a.stp', 1, { scene: stepToScene(w.bytes(), { name: 'a.stp' }), ms: 1 });
}

/** 쌍의 겹친 부피·어림 오차를 정해 그린 부피 줄 글 */
function volText(volume: number, volumeErr: number): string | null | undefined {
  const d = doc();
  const result = findInterference(d.scene.meshes);
  expect(result.pairs).toHaveLength(1);
  result.pairs[0]!.volume = volume;
  result.pairs[0]!.volumeErr = volumeErr;
  result.volumes = { done: 1, left: 0, ms: 1 };
  const panel = new Panel(host());
  panel.kit = PV;
  document.body.append(panel.el);
  panel.show(d);
  d.interference = { running: false, done: 0, total: 0, result };
  panel.onInterference();
  const t = panel.el.querySelector('.vol-line .vol-val')?.textContent;
  panel.el.remove();
  return t;
}

describe('394차: 0보다 클 때만 붙는 겹친 부피 오차 칩은 「±0%」가 아님', () => {
  it('아주 작은 오차 몫 — 첫 유효 자리까지', () => {
    // 오차 몫 100 × 1e-12 / 125 = 8e-13 %(부동소수 잡음 꼴)
    expect(volText(125, 1e-12)).toBe('≈ 125 mm³ ±0.0000000000008%');
    // 3e-7 %: 자리 6에서 0
    expect(volText(125, 3.75e-7)).toBe('≈ 125 mm³ ±0.0000003%');
  });

  it('보통 오차·오차 0은 전과 같은 글', () => {
    expect(volText(125, 0.015)).toBe('≈ 125 mm³ ±0.012%');
    expect(volText(125, 0)).toBe('≈ 125 mm³');
  });
});
