/** 액이 고이는 데의 도구 단추(612차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(drainview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { DrainHost, DrainView } from './drainview';
import type { PanelHost } from './panel';

let last: DrainView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function drainTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as DrainHost;
  if (last && last !== d.drain) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.faces || !d.edges || !d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '담갔다 꺼낼 때 액이나 공기가 남는 자리와 양을 셈합니다. 도금 · 도장 · 세척 앞에 봅니다' }, '액이 고이는 데');
  const open = (): void => {
    void import('./drainview').catch(host.fail?.('액이 고이는 데를 보는 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.drain ??= new m.DrainView(d, host, () => {
        view.drop();
        view.el.remove();
        d.drain = undefined;
        last = null;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      })) as DrainView;
      last = view;
      if (!view.el.isConnected) tools.closest('.prop-group')?.after(view.el);
      view.start();
      // 묶음은 나무 아래라 부품이 많으면 화면 밖이다
      const body = tools.closest('.panel-body');
      if (body) body.scrollTop += view.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    });
  };
  button.addEventListener('click', once(open));
  tools.append(button);
  now = button;
  (d.drain as DrainView | undefined)?.follow(host);
  return (d.drain as DrainView | undefined)?.el ?? null;
}
