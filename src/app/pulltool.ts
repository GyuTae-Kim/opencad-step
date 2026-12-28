/** 이 부품을 빼려면의 도구 단추(616차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(pullview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { PanelHost } from './panel';
import type { PullHost, PullView } from './pullview';

let last: PullView | null = null;
/** 지금 그려진 단추: 연 뒤에 탭을 다시 그렸으면 처음 누른 단추는 화면에 없다 */
let now: HTMLElement | null = null;
export function pullTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as PullHost;
  if (last && last !== d.pull) {
    // 다른 문서를 열었다
    last.drop();
    last = null;
  }
  if (!d.faces || !d.edges || d.scene.meshes.length < 2) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '고른 부품 하나를 꺼내려면 무엇을 먼저 풀고 빼야 하는지, 걸음마다의 방향 · 공구 · 무게와 떨어질 것을 봅니다' }, '이 부품을 빼려면');
  const open = (): void => {
    void import('./pullview').catch(host.fail?.('빼는 차례를 셈하는 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      let view = d.pull as PullView | undefined;
      if (!view) {
        // 자세를 두는 자리는 하나다: 움직여 보던 것을 닫는다
        d.move?.close();
        const made = new m.PullView(d, host, () => {
          made.drop();
          made.el.remove();
          d.pull = d.move = undefined;
          last = null;
          host.drawMarks();
          now?.focus({ preventScroll: true });
        });
        view = d.pull = d.move = made;
      }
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
  (d.pull as PullView | undefined)?.follow(host);
  return (d.pull as PullView | undefined)?.el ?? null;
}
