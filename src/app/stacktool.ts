/** 공차 쌓기의 도구 단추(599차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(stackview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 고른 면과 넣은 공차가 그대로다. 닫으면 3D의 화살표도 거둔다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { PanelHost } from './panel';
import type { StackHost } from './stackview';

/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function stackTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as StackHost;
  if (!d.faces || !d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '틈을 이루는 면들을 차례로 골라, 공차가 가장 나쁘게 쌓였을 때의 틈을 셈합니다' }, '공차 쌓기');
  const open = (): void => {
    void import('./stackview').catch(host.fail?.('공차 쌓기 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.stack ??= new m.StackView(d, host, () => {
        d.stack?.el.remove();
        d.stack = undefined;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      }));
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
  d.stack?.redraw();
  return d.stack?.el ?? null;
}
