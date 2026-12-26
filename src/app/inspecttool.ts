/** 검사표의 도구 단추(598차 — 뷰어 조각 viewerkit.ts): 나무 도구 줄에 단추만 두고, 누르면 묶음(inspectview.ts)을 받아 연다. 연 묶음은 하나뿐이고 제품 탭을 다시 그려도 그대로 다시 끼운다 */
import type { StepDoc } from './doc';
import { h, once } from './dom';
import type { InspectHost, InspectView } from './inspectview';
import type { PanelHost } from './panel';

let last: InspectView | null = null;
export function inspectTool(d: StepDoc, panel: PanelHost, tools: HTMLElement): HTMLElement | null {
  const host = panel as InspectHost;
  if (last && last !== d.inspect) {
    // 다른 문서를 열었다
    last.stop();
    last = null;
  }
  if (!d.scene.meshes.length) return null;
  const button = h('button', { type: 'button', class: 'btn small', title: '도면의 치수마다 번호를 매기고, 잰 값을 적어 합격인지 가리고, 번호를 붙인 도면과 표로 저장합니다' }, '검사표');
  const open = (): void => {
    void import('./inspectview').catch(host.fail?.('검사표 기능을 받지 못했습니다.', open)).then((m) => {
      // 받는 사이 다른 문서를 열었거나 그 탭을 떠났다
      if (!m || !tools.isConnected) return;
      last = d.inspect ??= new m.InspectView(d, host, () => {
        d.inspect?.el.remove();
        d.inspect = undefined;
        last = null;
        host.drawMarks();
        button.focus({ preventScroll: true });
      });
      d.inspect.start();
      if (!d.inspect.el.isConnected) tools.closest('.prop-group')?.after(d.inspect.el);
      // 묶음은 나무 아래라 부품이 많으면 화면 밖이다
      const body = tools.closest('.panel-body');
      if (body) body.scrollTop += d.inspect.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    });
  };
  button.addEventListener('click', once(open));
  tools.append(button);
  return d.inspect?.el ?? null;
}
