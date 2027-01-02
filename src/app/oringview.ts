/**
 * O링 자리(629차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 축과 구멍에 판 네모난 홈과 그 맞은편, 그려진 O링을 검사 워커(gland.ts)가 찾는다. 줄과 칸은 찾은 뒤에 받는 조각(oringpane.ts)이 그리고, 저장은 그때 받는 조각(oringpaper.ts)이 한다.
 * 여기에는 묻는 것과 상태만 둔다: 쓰지 않는 사람에게 셈과 말이 실리지 않게
 */
import type { PartAsk } from './bom';
import { h } from './dom';
import { findGroup, hintLine } from './findgroup';
import { fitAsk } from './fittable';
import { fmtCount } from './format';
import type { GlandRequest, GlandResult } from './gland';
import { mmOf } from './millview';
import type * as Pane from './oringpane';
import type { OGood, OSet } from './oringask';
import type { KeptRings, KeptSeat, Moved } from './oringkeep';

export interface GlandTable {
  result: GlandResult;
  ids: string[];
  parts: Pick<PartAsk, 'list'>;
  shown: number;
  unread: number;
}
export interface GlandMore {
  /** 넣은 것(다시 찾아도 이어 쓴다). 조각이 처음 채운다 */
  good: OGood | null;
  sets: Map<string, OSet>;
  /** 남길 꼴로 묶은 것(630차). 값을 이은 표와, 그때 달라졌거나(moved) 잇지 못한(rest) 것, 공차의 글이 적힌 단위 */
  kept: KeptRings | null;
  of: GlandTable | null;
  moved: Moved[];
  rest: KeptSeat[];
  k: number;
  /** 지난번에 남긴 것에서 이었다 */
  again: boolean;
  /** 펼친 줄의 열쇠와, 줄마다 지금 보는 자리 */
  open: string | null;
  at: Map<string, number>;
}
let pane: typeof Pane | null = null;

export const oringView = findGroup<GlandTable, GlandMore, GlandResult>({
  title: 'O링 자리',
  about: '축과 구멍, 평면에 판 홈에서 O링이 얼마나 눌리고 늘어나고 차는지, 공차로 가장 나쁜 때까지 셈합니다',
  finding: 'O링 자리를 찾는 중…',
  failed: 'O링 자리를 찾지 못했습니다:',
  missing: 'O링 자리 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 O링 자리를 보입니다.',
  worker: 'opencad-step-glands',
  answer: 'glands',
  ask: (d, shown) => {
    const { ask, ...rest } = fitAsk(d, shown);
    return { ask: { ...ask, type: 'glands', mm: mmOf(d) } satisfies Omit<GlandRequest, 'id'>, ...rest };
  },
  table: (_, result, { ids, skipped }, parts) => ({ result, ids, parts, shown: ids.length + skipped, unread: skipped + result.unread }),
  more: (was) => ({ good: null, sets: new Map(), kept: was?.kept ?? null, of: null, moved: [], rest: [], k: 0, again: false, open: null, at: new Map() }),
  reset: () => {},
  body: (d, host, { more }, t, fresh, open) => {
    const f = host.fmt;
    const own = t.result.list.filter((g) => g.o !== null).length;
    const rest = t.result.list.length - own;
    const say = own ? `O링이 그려진 자리 ${fmtCount(own)}곳` : 'O링이 그려진 자리를 찾지 못했습니다.';
    const kids: HTMLElement[] = [hintLine(h('span', {}, say), ...(rest ? [' · ', h('span', {}, `O링이 없는 홈 ${fmtCount(rest)}곳`)] : [])), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`)];
    if (fresh) host.say?.(say);
    // 두 칸씩: 긴 독일어 이름이 칸 밖으로 나가지 않게
    const box = h('div', { class: 'lift' });
    kids.push(box);
    if (pane) box.append(...pane.glandPane(d, host, more, t));
    else {
      box.append(hintLine('불러오는 중…'));
      const load = (): void => void import('./oringpane').catch(host.fail?.('O링 자리 기능을 받지 못했습니다.', load)).then((m) => {
        if (!m) return;
        pane = m;
        if (open() && box.isConnected) box.replaceChildren(...m.glandPane(d, host, more, t));
      });
      load();
    }
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    const save = (what: 'pdf' | 'xlsx' | 'csv') => (): void => {
      const again = host.fail?.('O링 자리 저장 기능을 받지 못했습니다.', save(what));
      void import('./oringpaper').catch(again).then(async (m) => {
        if (m && open()) await host.saveDxf?.(await m.glandFile(what, d, t, more, f));
      });
    };
    return { kids, tools: t.result.list.length ? [['O링 자리 PDF로 저장', save('pdf')], ['O링 자리 엑셀로 저장', save('xlsx')], ['O링 자리 CSV로 저장', save('csv')]] : [] };
  },
});
