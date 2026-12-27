/** 들어 올릴 때의 도구 단추(610차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(liftview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { LiftHost, LiftView } from './liftview';
import type { PanelHost } from './panel';

let last: LiftView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function liftTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as LiftHost;
  if (last && last !== d.lift) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.faces || !d.edges || !d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '걸 자리와 줄을 정하면, 매달았을 때 얼마나 기울고 줄마다 얼마를 받는지 셈합니다' }, '들어 올릴 때');
  const open = (): void => {
    void import('./liftview').catch(host.fail?.('들어 올릴 때의 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.lift ??= new m.LiftView(d, host, () => {
        view.drop();
        view.el.remove();
        d.lift = undefined;
        last = null;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      })) as LiftView;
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
  (d.lift as LiftView | undefined)?.follow(host);
  return (d.lift as LiftView | undefined)?.el ?? null;
}
