/** 두께와 구배의 도구 단추(596차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(moldview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { MoldHost, MoldView } from './moldview';
import type { PanelHost } from './panel';

let last: MoldView | null = null;
export function moldTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as MoldHost;
  if (last && last !== d.mold) {
    // 다른 문서를 열었다: 재던 것을 멈춘다(칠한 그물은 장면과 함께 사라졌다)
    last.stop();
    last = null;
  }
  if (!d.faces || !d.scene.meshes.some((m) => m.closed)) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '고른 부품의 얇은 데와 두꺼운 데, 금형에서 빠지지 않는 면을 찾아 3D에 칠합니다' }, '두께와 구배');
  const open = (): void => {
    if (d.mold) {
      d.mold.start();
      return show(tools);
    }
    void import('./moldview').catch(host.fail?.('두께와 구배 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || d.mold || !tools.isConnected) return;
      last = d.mold = new m.MoldView(d, host, () => {
        d.mold?.el.remove();
        d.mold = undefined;
        last = null;
        button.focus({ preventScroll: true });
      });
      d.mold.start();
      tools.closest('.prop-group')?.after(d.mold.el);
      show(tools);
    });
  };
  /** 묶음은 나무 아래라 부품이 많으면 화면 밖이다 */
  const show = (from: HTMLElement): void => {
    const body = from.closest('.panel-body');
    if (body && d.mold) body.scrollTop += d.mold.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  };
  button.addEventListener('click', once(open));
  tools.append(button);
  d.mold?.redraw();
  return d.mold?.el ?? null;
}
