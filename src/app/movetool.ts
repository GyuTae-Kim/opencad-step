/** 움직여 보기의 도구 단추(597차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르거나 자세를 담은 보기 링크를 열 때 묶음(moveview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { MoveHost, MoveView } from './moveview';
import type { PanelHost } from './panel';
import type { MoveLink } from './viewlink';

const NO_KIT = '움직여 보기 기능을 받지 못했습니다.';
let last: MoveView | null = null;
/** 다른 문서를 열었으면 셈하던 것을 멈춘다 */
function drop(d: StepDoc): void {
  // 빼는 차례(616차)가 자리를 가져갔으면 그 묶음은 이미 닫혔다
  if (!last || last === d.move) return;
  last.stop();
  last = null;
}
/** 묶음을 만들어 문서에 단다. 받는 사이 그 문서를 떠났으면(live가 거짓) 만들지 않는다 */
async function make(d: StepDoc, host: MoveHost, live: () => boolean, back?: HTMLElement): Promise<MoveView | null> {
  const m = await import('./moveview');
  if (!live()) return null;
  drop(d);
  if (last) return last;
  // 빼는 차례를 보고 있었으면 닫고 자리를 넘겨받는다
  d.move?.close();
  const view = new m.MoveView(d, host, () => {
    view.el.remove();
    d.move = undefined;
    last = null;
    back?.focus({ preventScroll: true });
  });
  return (last = d.move = view);
}
/** 자세를 담은 보기 링크(app.ts applyViewLink): 부품들을 그 축으로 그만큼 움직여 둔다. 받지 못하면 알리고 다시 시도(again)를 둔다. 다 걸었으면 참 */
export async function openMove(d: StepDoc, host: MoveHost, live: () => boolean, link: MoveLink, again: () => unknown): Promise<boolean> {
  const view = await make(d, host, live).catch(host.fail?.(NO_KIT, again));
  view?.open(link);
  return !!view;
}
export function moveTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as MoveHost;
  drop(d);
  if (!d.faces || d.scene.meshes.filter((m) => m.closed).length < 2) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '고른 부품을 축으로 돌리거나 밀어 보고, 처음 걸리는 데를 찾습니다' }, '움직여 보기');
  const open = (): void => {
    void make(d, host, () => tools.isConnected, button).catch(host.fail?.(NO_KIT, open)).then((view) => {
      if (!view) return;
      view.start();
      if (!view.el.isConnected) tools.closest('.prop-group')?.after(view.el);
      // 묶음은 나무 아래라 부품이 많으면 화면 밖이다
      const body = tools.closest('.panel-body');
      if (body) body.scrollTop += view.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    });
  };
  button.addEventListener('click', once(open));
  tools.append(button);
  last?.redraw();
  return last?.el ?? null;
}
