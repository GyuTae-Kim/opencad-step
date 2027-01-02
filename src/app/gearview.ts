/**
 * 기어의 이(630차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 평기어의 이와, 맞물린 두 기어를 검사 워커(gearmesh.ts)가 찾는다. 줄과 칸은 찾은 뒤에 받는 조각(gearpane.ts)이 그리고, 저장은 그때 받는 조각(gearpaper.ts)이 한다.
 * 여기에는 묻는 것과 상태만 둔다: 쓰지 않는 사람에게 셈과 말이 실리지 않게
 */
import type { PartAsk } from './bom';
import { h } from './dom';
import { findGroup, hintLine } from './findgroup';
import { fitAsk } from './fittable';
import { fmtCount } from './format';
import type { GearRequest, GearResult } from './gearmesh';
import type { Pick1 } from './gearask';
import { mmOf } from './millview';
import type * as Pane from './gearpane';

export interface GearFound {
  result: GearResult;
  ids: string[];
  parts: Pick<PartAsk, 'list'>;
  shown: number;
  unread: number;
}
export interface GearMore {
  /** 기초 피치(모듈 × cos 압력각, mm)마다 고른 짝. 다시 찾아도 이어 쓴다 */
  picks: { mb: number; pick: Pick1 }[];
  /** 펼친 줄의 열쇠와, 줄마다 지금 보는 자리 */
  open: string | null;
  at: Map<string, number>;
}
let pane: typeof Pane | null = null;

export const gearView = findGroup<GearFound, GearMore, GearResult>({
  title: '기어의 이',
  alone: true,
  about: '평기어의 잇수와 기초원을 읽고, 맞물린 두 기어의 틈과 물림률과 이가 끼는지를 셈합니다',
  finding: '기어의 이를 찾는 중…',
  failed: '기어의 이를 찾지 못했습니다:',
  missing: '기어의 이 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 기어의 이를 보입니다.',
  worker: 'opencad-step-gears',
  answer: 'gears',
  ask: (d, shown) => {
    const { ask, ...rest } = fitAsk(d, shown);
    return { ask: { ...ask, type: 'gears', mm: mmOf(d) } satisfies Omit<GearRequest, 'id'>, ...rest };
  },
  table: (_, result, { ids, skipped }, parts) => ({ result, ids, parts, shown: ids.length + skipped, unread: skipped + result.unread }),
  more: (was) => ({ picks: was?.picks ?? [], open: null, at: new Map() }),
  reset: () => {},
  body: (d, host, { more }, t, fresh, open) => {
    const { gears, pairs } = t.result;
    const say = gears.length ? `읽은 기어 ${fmtCount(gears.length)}개` : '읽을 수 있는 평기어를 찾지 못했습니다.';
    const kids: HTMLElement[] = [hintLine(h('span', {}, say), ...(gears.length > 1 ? [' · ', h('span', {}, `맞물린 기어 ${fmtCount(pairs.filter((m) => m.no !== 'apart').length)}쌍`)] : [])), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`)];
    if (fresh) host.say?.(say);
    const box = h('div', { class: 'lift' });
    kids.push(box);
    if (pane) box.append(...pane.gearPane(d, host, more, t));
    else {
      box.append(hintLine('불러오는 중…'));
      const load = (): void => void import('./gearpane').catch(host.fail?.('기어의 이 기능을 받지 못했습니다.', load)).then((m) => {
        if (!m) return;
        pane = m;
        if (open() && box.isConnected) box.replaceChildren(...m.gearPane(d, host, more, t));
      });
      load();
    }
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    const save = (what: 'pdf' | 'xlsx' | 'csv') => (): void => {
      const again = host.fail?.('기어의 이 저장 기능을 받지 못했습니다.', save(what));
      void import('./gearpaper').catch(again).then(async (m) => {
        if (m && open()) await host.saveDxf?.(await m.gearFile(what, d, t, more, host.fmt));
      });
    };
    return { kids, tools: gears.length || t.result.odd.length ? [['기어의 이 PDF로 저장', save('pdf')], ['기어의 이 엑셀로 저장', save('xlsx')], ['기어의 이 CSV로 저장', save('csv')]] : [] };
  },
});
