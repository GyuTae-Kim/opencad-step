// @vitest-environment jsdom
/**
 * 508차: 패널 크기 손잡이(role=separator)의 Home 뜻 — 가드(결정 12-11).
 * APG Window Splitter는 「Home (Optional): Moves splitter to the position that gives the primary pane its smallest allowed size.」인데
 * 이 앱 손잡이의 Home은 처음(기본) 크기로 되돌린다. 키보드로 처음 크기에 닿는 길이 Home 하나라(Enter·Space·End·Page 키는 받지 않음 —
 * 포인터는 두 번 누르기) Home을 가장 작은 크기로 바꾸면 키보드 사용자가 처음 크기로 돌아갈 길을 잃는다(WCAG 2.1.1 키보드).
 * 가장 작은 크기는 줄이는 화살표(넓은 화면 →, 좁은 화면 ↓) 되풀이로 이미 닿는다. 이 시험은 그 전제(키보드 길 Home 하나 · 화살표로 가장 작게)를 지킨다.
 */
import { describe, expect, it } from 'vitest';
import { PANEL_MIN, PanelResizer, SHEET_MIN } from '../../src/app/resize';

const KEY_W = 'opencad-step.panelWidth';
const KEY_H = 'opencad-step.sheetHeight';

/** 손잡이와 패널(그려진 크기 = 손잡이가 정한 값, 없으면 기본 320px 폭·300px 높이), 작업 영역 1024×700 — dragalt 틀과 같은 꼴 */
function setup(narrow: boolean) {
  document.body.replaceChildren();
  const root = document.createElement('div');
  const workspace = document.createElement('main');
  const panel = document.createElement('aside');
  workspace.append(panel);
  root.append(workspace);
  document.body.append(root);
  const px = (k: string, d: number) => parseFloat(root.style.getPropertyValue(k).replace(/^min\(/, '')) || d;
  panel.getBoundingClientRect = () => ({ width: px('--panel-w', 320), height: px('--sheet-h', 300) }) as DOMRect;
  workspace.getBoundingClientRect = () => ({ width: 1024, height: 700 }) as DOMRect;
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const mq = { matches: narrow, addEventListener: () => {} } as unknown as MediaQueryList;
  const r = new PanelResizer(root, panel, workspace, mq, store);
  panel.prepend(r.el);
  const key = (k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    r.el.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const val = () => root.style.getPropertyValue(narrow ? '--sheet-h' : '--panel-w');
  const size = () => px(narrow ? '--sheet-h' : '--panel-w', narrow ? 300 : 320);
  return { el: r.el, m, key, val, size, storeKey: narrow ? KEY_H : KEY_W, grow: narrow ? 'ArrowUp' : 'ArrowLeft', shrink: narrow ? 'ArrowDown' : 'ArrowRight' };
}

/** [화면, 누른 키, 처음 크기로 되돌리나] — 키보드로 처음 크기에 닿는 키는 Home 하나 */
const KEYS: [string, string, boolean][] = [
  ['넓은 화면', 'Home', true],
  ['넓은 화면', 'Enter', false],
  ['넓은 화면', ' ', false],
  ['넓은 화면', 'End', false],
  ['넓은 화면', 'PageUp', false],
  ['넓은 화면', 'PageDown', false],
  ['좁은 화면', 'Home', true],
  ['좁은 화면', 'Enter', false],
  ['좁은 화면', ' ', false],
  ['좁은 화면', 'End', false],
];

describe('508차: 크기 손잡이 Home = 처음 크기(키보드로 처음 크기에 닿는 길 하나) — 결정 12-11', () => {
  it.each(KEYS)('%s: 화살표로 키운 뒤 「%s」 → 처음 크기로 %s', (screen, k, resets) => {
    const s = setup(screen === '좁은 화면');
    s.key(s.grow);
    const grown = s.val();
    expect(grown).not.toBe('');
    expect(s.m.has(s.storeKey)).toBe(true);
    const prevented = s.key(k);
    if (resets) {
      expect(s.val()).toBe('');
      expect(s.m.has(s.storeKey)).toBe(false);
      expect(prevented).toBe(true);
    } else {
      expect(s.val()).toBe(grown);
      expect(s.m.has(s.storeKey)).toBe(true);
      expect(prevented).toBe(false);
    }
  });

  it.each([['넓은 화면'], ['좁은 화면']])('%s: 가장 작은 크기는 줄이는 화살표 되풀이로 닿는다(Home 없이)', (screen) => {
    const narrow = screen === '좁은 화면';
    const s = setup(narrow);
    for (let i = 0; i < 20; i++) s.key(s.shrink);
    expect(s.size()).toBe(narrow ? SHEET_MIN : PANEL_MIN);
    expect(s.el.getAttribute('aria-valuenow')).toBe('0');
  });

  it('포인터 길(대조): 두 번 누르기(dblclick)도 처음 크기 — 키보드 길은 Home', () => {
    const s = setup(false);
    s.key(s.grow);
    expect(s.val()).not.toBe('');
    s.el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(s.val()).toBe('');
    expect(s.m.has(s.storeKey)).toBe(false);
  });
});
