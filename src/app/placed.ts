/**
 * 608차: 조립 자리를 다 놓지 못한 문서의 말(뷰어 조각 viewerkit.ts에 든다). 자리의 한도(scene.ts StepOptions.placements — 앱은 10만, 메모리가 적은 기기는 5만에서 먼저 멈춘다. client.ts placeLimit)에
 * 닿았거나 조립이 32단보다 깊으면, 부품표 · 간섭 검사 · 견적 · 도면이 놓은 것만 센다. 3D 위의 띠가 모두 몇 자리 가운데 몇 자리인지와 「모두 놓기」를 두고, 수를 내는 패널 · 대화 상자 ·
 * 저장하는 파일에도 저마다 빠진 부품이 있다고 적는다. 띠는 거둘 수 있으므로 정보 탭에도 단추를 둔다
 */
import { translate } from '../../site/i18n-core.mjs';
import type { StepMeta } from '../scene';
import { screenLanguage } from './display';
import type { StepDoc } from './doc';
import { h, hearLate, icon } from './dom';
import { fmtCount } from './format';

/** 앱이 한도를 낮춰 열었으면 most(「모두 놓기」로 다시 연 문서는 없다) */
type Doc = Pick<StepDoc, 'scene' | 'most'>;
/** 놓지 못한 자리가 있는지: 자리의 한도나 깊이의 한도(해석기의 경고) */
export const partial = (d: Pick<StepDoc, 'scene'>): boolean => !!d.scene.warnings?.some((w) => /^조립 (자리가|깊이가) /.test(w));
export const PARTIAL = '다 놓지 못한 조립이라 빠진 부품이 있습니다. 개수와 합은 놓은 것만 셉니다.';
/** 대화 상자 · 저장 알림에 적는 말. 다 놓았으면 null */
export const partialNote = (d: Pick<StepDoc, 'scene'>): string | null => (partial(d) ? PARTIAL : null);
/** 저장하는 파일의 이름에 붙이는 말: 파일만 받은 사람도 알게 */
export const partialTail = (d: Pick<StepDoc, 'scene'>): string => (partial(d) ? '-partial' : '');
/** 도면과 표의 표제란에 적는 파일 이름: 종이만 보는 사람도 알게 */
export const paperName = (d: Pick<StepDoc, 'scene' | 'name'>): string => (partial(d) ? `${d.name} (${translate('빠진 부품 있음', screenLanguage())})` : d.name);

const cutOf = (d: Doc) => (d.scene.meta as unknown as StepMeta | undefined)?.cut;
/** 모두 몇 자리 가운데 몇 자리인지. 자리의 한도에 닿지 않았으면 null */
export function placedText(d: Doc): string | null {
  const c = cutOf(d);
  if (!c) return null;
  return c.more ? `조립 자리가 ${fmtCount(c.total)}개를 넘어 앞의 ${fmtCount(c.placed)}개만 놓았습니다.` : `조립 자리 ${fmtCount(c.total)}개 가운데 앞의 ${fmtCount(c.placed)}개만 놓았습니다.`;
}
const ALL = '모두 놓기';
const ABOUT = '같은 파일을 다시 읽어 나머지도 놓습니다. 큰 조립은 메모리를 많이 쓰고 화면이 느려질 수 있습니다.';

/** 3D 위의 띠(at의 뒤). 앞 문서의 것은 거둔다. leave는 띠를 거두며 초점을 옮길 곳(누른 단추가 없어지면 초점이 문서로 빠진다) */
export function placedBar(at: HTMLElement, d: Doc, run: () => unknown, leave: () => unknown): void {
  at.parentElement!.querySelector('.placed-bar')?.remove();
  const text = placedText(d);
  if (!text) return;
  const say = h('span', { class: 'placed-text', role: 'status', 'data-i18n-ui': '' });
  const off = h('button', { type: 'button', class: 'icon-btn', title: '닫기', 'aria-label': '닫기' }, icon('close', 16));
  const all = d.most ? h('button', { type: 'button', class: 'mb-btn', title: ABOUT }, ALL) : null;
  all?.addEventListener('click', () => run());
  const bar = h('div', { class: 'iso-bar placed-bar' }, say, all, off);
  off.addEventListener('click', () => {
    bar.remove();
    leave();
  });
  at.after(bar);
  const line = h('span', {}, h('span', {}, text), ...(d.most ? [] : [' ', h('span', {}, '앱이 한 번에 놓을 수 있는 한도입니다.')]));
  hearLate([line]);
  say.append(line);
}
/** 패널의 첫 줄: 탭마다 빠진 부품이 있다는 말, 정보 탭에는 모두 몇 자리인지와 단추 */
export function placedLine(d: Doc, tab: string, run: () => unknown): HTMLElement | null {
  if (!partial(d)) return null;
  const text = tab === 'info' ? placedText(d) : PARTIAL;
  if (!text) return null;
  const all = tab === 'info' && d.most ? h('button', { type: 'button', class: 'btn small', title: ABOUT }, ALL) : null;
  all?.addEventListener('click', () => run());
  return h('div', { class: 'placed-line' }, h('p', { class: 'hint' }, text), all && h('div', { class: 'tree-tools' }, all));
}
