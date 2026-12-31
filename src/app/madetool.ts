/** 전에 만든 부품 찾기의 도구 단추(617차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(madeview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { MadeHost, MadeView } from './madeview';
import type { PanelHost } from './panel';

let last: MadeView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function madeTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as MadeHost;
  if (last && last !== d.made) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '고른 STEP 파일들에서 이 부품과 같은 것 · 거울 짝 · 조금 다른 것을 찾고 무엇이 다른지 말합니다' }, '전에 만든 부품 찾기');
  const open = (): void => {
    void import('./madeview').catch(host.fail?.('전에 만든 부품을 찾는 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      const view = (d.made ??= new m.MadeView(d, host, () => {
        view.drop();
        view.el.remove();
        d.made = undefined;
        last = null;
        host.drawMarks();
        now?.focus({ preventScroll: true });
      })) as MadeView;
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
  (d.made as MadeView | undefined)?.follow(host);
  return (d.made as MadeView | undefined)?.el ?? null;
}
