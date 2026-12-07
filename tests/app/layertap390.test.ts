// @vitest-environment jsdom
/**
 * 390차: 레이어 탭 이름 단추의 누르기 풀이(누르면 강조·두 번 누르면 맞춰 보기)는 말풍선(title)뿐이라 손가락 기기(휴대폰·태블릿)에서 볼 길이 없었다
 * (README 남은 일 「말풍선에만 남은 풀이」 — 첫 화면 조각이라 넘겼지만 레이어 본문은 223차부터 뷰어 조각 panelview.ts). PMI 탭(133차)과 같은 꼴로
 * 손가락 기기에서만 보이는 안내 줄(`p.hint.coarse-only` — styles.css가 마우스 기기에서 감춤)을 표 위에 한 줄 둔다. 글은 133차 표현 PMI 안내와 같은 글(새 원문 0 — 사전 넷에 있음)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createDoc, type StepDoc } from '../../src/app/doc';
import type { ParseResult } from '../../src/app/protocol';
import { Panel, type PanelHost } from '../../src/app/panel';
import { Fmt } from '../../src/app/display';
import { groupGrid, treeView } from '../../src/app/treeview';
import { pmiView } from '../../src/app/pmiview';
import * as PV from '../../src/app/panelview';
import { translate } from '../../site/i18n.mjs';

const TAP = '누르면 강조(두 번 누르면 맞춰 보기)';

function setup(layers: { name: string; meshIds: string[] }[]): { panel: Panel; d: StepDoc; calls: string[] } {
  const calls: string[] = [];
  let d!: StepDoc;
  let panel!: Panel;
  const host = new Proxy(
    {
      measuring: false,
      measureKind: 'points',
      touch: false,
      multiPick: false,
      fmt: new Fmt('mm'),
      isVisible: () => true,
      groups: () => [],
      selectItems: (ids: readonly string[] | null, label: string, fit?: boolean) => {
        calls.push(`select ${ids ? ids.join(',') : 'null'}${fit ? ' fit' : ''}`);
        d.items = ids ? { ids: [...ids], label } : null;
        panel.onSelection();
      },
    } as Record<string, unknown>,
    { get: (t, k) => (k in t ? t[k as string] : () => {}) },
  ) as unknown as PanelHost;
  const meta = { products: [], layers };
  d = createDoc('l.stp', 1, { scene: { meshes: [], lines: [], meta }, ms: 1 } as unknown as ParseResult);
  panel = new Panel(host);
  panel.kit = { treeView, groupGrid, pmiView, ...PV };
  document.body.append(panel.el);
  panel.show(d);
  panel.setOpen(true);
  panel.setTab('layers');
  return { panel, d, calls };
}

const layerSection = (panel: Panel): HTMLElement => panel.el.querySelector<HTMLElement>('table.grid[aria-labelledby="tab-layers"]')!.closest('section')!;
const tips = (sec: HTMLElement): HTMLElement[] => [...sec.querySelectorAll<HTMLElement>(':scope > p.hint.coarse-only')];

describe('390차 레이어 탭 손가락 기기 안내 줄', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('표 위에 안내 줄 하나(133차 PMI 안내와 같은 글) — 이름 단추 말풍선의 누르기 풀이와 같은 뜻', () => {
    const { panel } = setup([
      { name: 'L1', meshIds: ['m1'] },
      { name: 'L2', meshIds: ['m2'] },
    ]);
    const sec = layerSection(panel);
    const t = tips(sec);
    expect(t.map((p) => p.textContent)).toEqual([TAP]);
    // 표 위(표 밑 안내는 줄이 많으면 끝까지 굴려야 보인다 — 133차와 같은 자리)
    expect(!!(t[0]!.compareDocumentPosition(sec.querySelector('table.grid')!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    // 이름 단추 말풍선 끝의 두 번 누르기 풀이와 같은 괄호
    const title = sec.querySelector<HTMLButtonElement>('tbody .link-btn')!.getAttribute('title')!;
    expect(title.endsWith('(두 번 누르면 맞춰 보기)')).toBe(true);
    expect(t[0]!.textContent!.endsWith('(두 번 누르면 맞춰 보기)')).toBe(true);
  });

  it('줄마다가 아니라 표마다 한 줄, 모든 기기 안내(표 밑)는 그대로', () => {
    const { panel } = setup(Array.from({ length: 5 }, (_, i) => ({ name: `L${i + 1}`, meshIds: [`m${i + 1}`] })));
    const sec = layerSection(panel);
    expect(sec.querySelectorAll('tbody .link-btn').length).toBe(5);
    expect(panel.el.querySelectorAll('.coarse-only').length).toBe(1);
    expect([...sec.querySelectorAll(':scope > p.hint:not(.coarse-only)')].map((p) => p.textContent)).toEqual([
      'PRESENTATION_LAYER_ASSIGNMENT로 묶은 형상입니다. 파일이 숨긴 레이어는 처음에 꺼져 있습니다.',
    ]);
  });

  it('네 언어 사전에 있다(번역층이 옮김 — 한국어가 남지 않음, 새 원문 0)', () => {
    const { panel } = setup([{ name: 'L1', meshIds: ['m1'] }]);
    const [p] = tips(layerSection(panel));
    for (const code of ['en', 'ja', 'zh-CN', 'de']) expect(translate(p!.textContent!, code), code).not.toMatch(/[가-힣]/);
    expect(translate(p!.textContent!, 'en')).toBe('Tap to highlight (double-tap to zoom to it)');
  });

  it('안내 줄을 다시 그린 뒤에도(고르기로 표를 다시 그림) 하나 — 이름 단추 누르기는 그대로 강조', () => {
    const { panel, calls } = setup([
      { name: 'L1', meshIds: ['m1'] },
      { name: 'L2', meshIds: ['m2'] },
    ]);
    panel.el.querySelector<HTMLButtonElement>('tbody .link-btn')!.click();
    expect(calls).toEqual(['select m1']);
    expect(tips(layerSection(panel)).map((p) => p.textContent)).toEqual([TAP]);
    expect(panel.el.querySelectorAll('.coarse-only').length).toBe(1);
  });
});
