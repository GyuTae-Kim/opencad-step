/** 상자에 담기의 도구 단추(614차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(packview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { PackHost, PackView } from './packview';
import type { PanelHost } from './panel';

let last: PackView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function packTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as PackHost;
  if (last && last !== d.pack) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '보낼 부품이 상자 몇 개에 들고 하나가 몇 kg인지, 맞춰 짤 상자의 판 치수와 팔레트에 놓는 법을 셈합니다' }, '상자에 담기');
  const open = (): void => {
    void import('./packview').catch(host.fail?.('상자에 담기 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.pack ??= new m.PackView(d, host, () => {
        view.drop();
        view.el.remove();
        d.pack = undefined;
        last = null;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      })) as PackView;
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
  (d.pack as PackView | undefined)?.follow(host);
  return (d.pack as PackView | undefined)?.el ?? null;
}
