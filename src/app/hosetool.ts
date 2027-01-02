/** 호스와 케이블의 도구 단추(626차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(hoseview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { HoseHost, HoseView } from './hoseview';
import type { PanelHost } from './panel';

let last: HoseView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function hoseTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as HoseHost;
  if (last && last !== d.hose) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.faces || !d.edges || !d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '두 끝과 지나갈 데를 고르면, 호스나 전선을 몇으로 끊을지와 급하게 굽거나 닿는 데를 셈합니다' }, '호스와 케이블');
  const open = (): void => {
    void import('./hoseview').catch(host.fail?.('호스와 케이블 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.hose ??= new m.HoseView(d, host, () => {
        view.drop();
        view.el.remove();
        d.hose = undefined;
        last = null;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      })) as HoseView;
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
  (d.hose as HoseView | undefined)?.follow(host);
  return (d.hose as HoseView | undefined)?.el ?? null;
}
