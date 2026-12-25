/**
 * 끼움 표(591차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 축과 구멍, 맞댄 구멍끼리의 짝을 검사 워커(fits.ts)가 찾고, 부품표의 번호로 묶은 줄(fittable.ts)을 보인다.
 * CSV와 PDF는 저장할 때 받는 조각(fitspaper.ts)이 만든다.
 *
 * - 줄을 누르면 그 자리로 가서 두 부품만 보이고, 같은 줄을 다시 누르면 그 줄의 다음 자리로 간다
 * - 한계는 사용자가 넣은 것만 쓴다. 넣지 않으면 아무것도 가리지 않는다
 */
import { type Fmt, fieldNum } from './display';
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import { type FindHost, findGroup, goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import type { FitResult } from './fits';
import { bites, FAULT, faults, fitAsk, type FitLimits, type FitRow, fitRows, type FitSide, leans } from './fittable';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import { growList } from './panelview';

export type FitsHost = FindHost;

/** 찾은 것 */
export interface FitTable {
  rows: FitRow[];
  /** 자리 번호 → 그물 */
  ids: string[];
  shown: number;
  /** 읽지 못한 바디와, 구멍 지름의 반보다 가늘어 뺀 자리 */
  unread: number;
  loose: number;
}
/** 사용자가 넣은 한계와 고른 것 */
interface More {
  limits: FitLimits;
  only: boolean;
  /** 줄마다 지금 보는 자리 */
  at: Map<FitRow, number>;
}
/** 문서마다 「더 보기」로 늘린 줄 수: 축과 구멍 · 맞댄 구멍 */
const shown = { pin: new WeakMap<StepDoc, number>(), holes: new WeakMap<StepDoc, number>() };

export const sideText = (s: FitSide): string => (s.no === null ? isolateText(s.name) : String(s.no));
/** 고른 것의 이름(아래 띠 · 「이것만 보기」 띠) */
export const fitLabel = (x: FitRow, f: Fmt): string => `${x.kind === 'pin' ? '끼움' : '맞댄 구멍'} ${sideText(x.a)}${x.a.body ? `-${x.a.body}` : ''} ↔ ${sideText(x.b)}${x.b.body ? `-${x.b.body}` : ''} · Ø${f.lenNum(x.da)} / Ø${f.lenNum(x.db)} · 어긋남 ${f.lenNum(x.off)}`;

export const sideNodes = (s: FitSide): (Node | string)[] => [...(s.no === null ? [] : [h('b', { class: 'num' }, String(s.no)), ' ']), s.name ? fileSpan(s.name) : h('span', {}, '(이름 없음)'), ...(s.body ? [' ', h('span', {}, `바디 ${fmtCount(s.body)}`)] : [])];

/** 줄 밑의 치수 조각들 */
export function fitBits(x: FitRow, f: Fmt): string[] {
  const n = (v: number): string => f.len(v);
  const zero = (v: number): boolean => f.lenNum(v) === '0';
  return [
    `Ø${f.lenNum(x.da)} / Ø${n(x.db)}`,
    ...(x.gap === null ? [] : [x.gap < 0 && !zero(x.gap) ? `지름이 겹침 ${n(-x.gap)}` : `틈 ${n(Math.max(0, x.gap))}`]),
    `어긋남 ${n(x.off)}`,
    ...(leans(x) ? [`기울기 ${f.num(x.tilt, 3)}°`] : []),
    ...(x.pass === null || zero(x.off) ? [] : [`곧게 지나는 지름 ${n(x.pass)}`]),
    ...(bites(x) ? ['어긋나서 벽과 겹침'] : []),
    ...(x.slot & 1 ? ['앞 구멍은 장공의 폭'] : []),
    ...(x.slot & 2 ? [x.kind === 'pin' ? '구멍은 장공의 폭' : '뒤 구멍은 장공의 폭'] : []),
    ...(x.half ? ['반쪽 벽'] : []),
  ];
}

/** 그 자리로 간다: 두 부품만 보이고, 닿은 면을 강조하고, 구멍이 비스듬히 보이게 다가간다 */
function go(d: StepDoc, host: Host, t: FitTable, x: FitRow, i: number): void {
  const p = x.places[i]!;
  goTo(d, host, new Map([[t.ids[p.a]!, p.fa], [t.ids[p.b]!, p.fb]]), fitLabel(x, host.fmt), { at: p.at, dir: p.dir, half: Math.max(2.5 * Math.max(p.da, p.db), 1.2 * Math.abs(p.len)) / Math.SQRT2 });
}

/** 제품 탭을 그릴 때(panel.ts): 나무 도구 줄에 「끼움 표」 단추를 더하고, 찾은 것이 있으면 묶음을 돌려준다 */
export const fitsView = findGroup<FitTable, More, FitResult>({
  title: '끼움 표',
  about: '보이는 부품에서 구멍에 끼운 축과 맞댄 구멍을 찾아 지름의 틈과 두 축이 어긋난 만큼을 표로 보입니다',
  finding: '끼움을 찾는 중…',
  failed: '끼움을 찾지 못했습니다:',
  missing: '끼움 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 끼움 표를 보입니다.',
  worker: 'opencad-step-fits',
  answer: 'fits',
  ask: fitAsk,
  table: (d, result, { ids, skipped }, parts) => ({ rows: fitRows(result, ids, parts, (x) => meshById(d.scene, x)?.name ?? x), ids, shown: ids.length + skipped, unread: skipped + result.unread, loose: result.loose }),
  more: (was) => ({ limits: was?.limits ?? { min: null, max: null, off: null }, only: false, at: new Map() }),
  reset: (d) => Object.values(shown).forEach((m) => m.delete(d)),
  body: (d, host, { more }, t, fresh, open) => {
    const f = host.fmt;
    const kids: HTMLElement[] = [];
    const tools: [string, () => void][] = [];
    const count = (kind: FitRow['kind']): number => t.rows.reduce((n, x) => n + (x.kind === kind ? x.places.length : 0), 0);
    const say = t.rows.length ? `축과 구멍 ${fmtCount(count('pin'))}곳 · 맞댄 구멍 ${fmtCount(count('holes'))}곳` : '한 축에 놓인 축과 구멍을 찾지 못했습니다.';
    kids.push(hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    if (t.rows.length) kids.push(...body(d, host, more, t));
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    if (t.loose) kids.push(hintLine(`구멍 지름의 반보다 가는 축 ${fmtCount(t.loose)}곳은 끼운 것으로 보지 않았습니다.`));
    if (t.rows.length) {
      kids.push(hintLine('틈은 구멍 지름에서 축 지름을 뺀 값, 어긋남은 두 축 사이의 거리입니다. 알맞은지는 앱이 정하지 않으니 한계를 넣어 가리십시오.'));
      if (t.rows.some((x) => x.gap !== null && x.gap < -x.da * 1e-7)) kids.push(hintLine('지름이 겹친 것은 억지로 끼우는 자리일 수도, 나사를 골지름과 바깥지름으로 그린 것일 수도 있습니다. 앱은 둘을 가르지 못합니다.'));
      const save = (what: 'csv' | 'pdf') => (): void => {
        const again = host.fail?.('끼움 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./fitspaper')
          .catch(again)
          .then((m) => {
            if (m && open()) void host.saveDxf?.(what === 'csv' ? m.fitCsvFile(d, t, more.limits, f) : m.fitPdf(d, t, more.limits, f));
          });
      };
      tools.push(['끼움 표 CSV로 저장', save('csv')], ['끼움 표 PDF로 저장', save('pdf')]);
    }
    return { kids, tools };
  },
});

/** 한계 칸들과 줄들. 한계를 바꾸면 칸은 그대로 두고 줄만 다시 그린다 */
function body(d: StepDoc, host: Host, st: More, t: FitTable): HTMLElement[] {
  const f = host.fmt;
  const list = h('div', {});
  const found = h('p', { class: 'hint', role: 'status' });
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const only = h('input', { type: 'checkbox' });
  only.checked = st.only;
  const onlyRow = h('label', { class: 'check' }, only, h('span', {}, '한계를 벗어난 것만 보기'));
  const item = (x: FitRow): HTMLElement => {
    const off = faults(x, st.limits);
    const many = x.places.length;
    return placeRow(d, {
      at: st.at, key: x, many, label: fitLabel(x, f), off: off.length > 0,
      title: many > 1 ? '누르면 그 자리로 가서 두 부품만 보입니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 자리로 가서 두 부품만 보입니다.',
      nodes: [...sideNodes(x.a), x.kind === 'pin' ? ' → ' : ' ↔ ', ...sideNodes(x.b)],
      under: [...fitBits(x, f).map((s) => h('span', {}, s)), ...off.map((q) => h('b', { class: 'fit-why' }, FAULT[q]))],
      go: (i) => go(d, host, t, x, i),
    });
  };
  /** 마지막으로 알린 글(같으면 다시 읽히지 않게) */
  let told = '';
  const fill = (): void => {
    const l = st.limits;
    const set = l.min !== null || l.max !== null || l.off !== null;
    const out = t.rows.filter((x) => faults(x, l).length);
    found.hidden = !set;
    const text = out.length ? `한계를 벗어난 자리 ${fmtCount(out.reduce((n, x) => n + x.places.length, 0))}곳` : '넣은 한계를 벗어난 자리가 없습니다.';
    if (set && told !== text) found.replaceChildren(h('span', {}, (told = text)));
    onlyRow.hidden = !set;
    const rows = set && st.only ? out : t.rows;
    list.replaceChildren(
      ...(['pin', 'holes'] as const).flatMap((kind) => {
        const some = rows.filter((x) => x.kind === kind);
        if (!some.length) return [];
        const title = kind === 'pin' ? '축과 구멍' : '맞댄 구멍';
        return [h('h3', { class: 'fit-kind' }, title), ...growList(d, shown[kind], 200, some, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
      }),
    );
  };
  const field = (label: string, key: keyof FitLimits): HTMLElement =>
    limitField(label, f.unit ? ` (${f.unit})` : '', st.limits[key] === null ? '' : fieldNum(st.limits[key]! * f.factor, Math.max(6, f.places)), wrong, (v) => {
      if (v !== null && !(key === 'off' ? v >= 0 : Number.isFinite(v))) return key === 'off' ? '어긋남의 한계는 0이거나 그보다 큰 수입니다.' : '한계는 수로 넣으십시오. 비우면 가리지 않습니다.';
      st.limits = { ...st.limits, [key]: v === null ? null : v / f.factor };
      fill();
      const { min, max } = st.limits;
      return min !== null && max !== null && min > max ? '틈의 최소가 최대보다 큽니다.' : null;
    });
  only.addEventListener('change', () => {
    st.only = only.checked;
    fill();
  });
  fill();
  return [h('div', { class: 'fit-limits', role: 'group', 'aria-label': '한계' }, field('틈 최소', 'min'), field('틈 최대', 'max'), field('어긋남 최대', 'off')), wrong, found, onlyRow, list];
}
