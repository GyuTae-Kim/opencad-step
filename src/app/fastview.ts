/**
 * 체결 부품 표(593차 — 뷰어 조각 viewerkit.ts에 든다): 제품 탭의 묶음. 누른 때 보이던 부품에서 볼트 · 너트 · 와셔를 검사 워커(fasten.ts)가 찾고, 살 목록과 볼트마다 조인 것(fasttable.ts)을 보인다.
 * 틀은 끼움 표와 같고(findgroup.ts), CSV와 PDF는 저장할 때 받는 조각(fastpaper.ts)이 만든다.
 *
 * - 줄을 누르면 그 자리로 가서 그 볼트와 그것이 지나는 부품들만 보인다. 같은 줄을 다시 누르면 다음 자리로 간다
 * - 살펴볼 것은 두 값을 적은 사실이고, 물린 길이와 나온 길이의 한계는 사용자가 넣은 것만 쓴다
 */
import { type Fmt, fieldNum, sceneMm } from './display';
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import type { FastenResult } from './fasten';
import { boltFaults, type BuyRow, buyRows, fastenAsk, fastened, type Fastened, type FastFault, type FastLimits, type Item, type JointRow, jointRows } from './fasttable';
import { CLASH_KIND, DOUBT, FAULT, flagText, itemBits, itemName, specText } from './fastwords';
import { findGroup, goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import { fmtCount } from './format';
import { growList } from './panelview';
import type { LenTable } from './boltlenask';
import type { WrenchTable } from './wrenchask';

export interface FastTable extends Fastened {
  ids: string[];
  buy: BuyRow[];
  bolts: JointRow[];
  doubts: BuyRow[];
  shown: number;
  unread: number;
}
/** 누를 때 받는 칸: 조일 공구(609차 — wrenchview.ts)와 볼트 종류 줄이기(618차 — boltlenview.ts) */
interface Pane<T> {
  el: HTMLElement;
  table: T | null;
  follow(host: Host): Pane<T>;
  drop(): void;
}
interface More {
  wrench: Pane<WrenchTable> | null;
  lens: Pane<LenTable> | null;
  /** 그 칸들을 끼울 자리(지금 그린 묶음의 것) */
  place: HTMLElement;
  limits: FastLimits;
  only: boolean;
  at: Map<BuyRow | JointRow, number>;
}
/** 표를 찾을 때 보이던 그물: 공구를 막는 것으로 본다(면의 표가 없는 것까지) */
const around = new WeakMap<StepDoc, string[]>();
/** 문서마다 「더 보기」로 늘린 줄 수 */
const shown = { buy: new WeakMap<StepDoc, number>(), bolts: new WeakMap<StepDoc, number>(), doubts: new WeakMap<StepDoc, number>() };

/** 그 자리로 간다: 볼트(또는 그 너트 · 와셔)와 지나는 부품들만 보인다 */
function go(d: StepDoc, host: Host, t: FastTable, x: Item, label: string): void {
  const all = (seat: number): [string, number[]] => {
    const id = t.ids[seat]!;
    return [id, Array.from(d.faces!.tables[d.faces!.tableOf.get(id)!]!.kinds, (_, f) => f)];
  };
  const j = t.joints.find((q) => q.bolt === x || q.passes.some((p) => p.seat === x.seat));
  const faces = new Map<string, readonly number[]>([all(x.seat)]);
  for (const p of j?.passes ?? []) if (p.seat !== x.seat) faces.set(...(p.faces.length ? ([t.ids[p.seat]!, [...(faces.get(t.ids[p.seat]!) ?? []), ...p.faces]] as const) : all(p.seat)));
  if (j && j.bolt !== x) faces.set(...all(j.bolt.seat));
  const f = j?.bolt.found ?? x.found;
  // 읽은 꼴이 없으면(이름만) 그 바디에 맞춘다
  if (f) goTo(d, host, faces, label, { at: f.o.map((c, k) => c + (f.a[k]! * f.hi) / 2), dir: f.a, half: Math.max(1.2 * f.wide, 1.6 * f.d, 0.75 * f.hi) });
  else host.showFaces(faces, label);
}

const boltLabel = (x: JointRow, t: FastTable, f: Fmt): string => {
  const n = (v: number | null): string => (v === null ? '—' : f.lenNum(v));
  return `조인 볼트 ${sideText(x.first.bolt.side)} → ${x.first.parts.map((s) => sideText(t.sideOf(s))).join(', ') || '—'} · 조이는 두께 ${n(x.first.grip)} · 물린 길이 ${n(x.first.held)}`;
};

/** 제품 탭을 그릴 때(panel.ts): 나무 도구 줄에 「체결 부품 표」 단추를 더하고, 찾은 것이 있으면 묶음을 돌려준다 */
export const fastView = findGroup<FastTable, More, FastenResult>({
  title: '체결 부품 표',
  about: '보이는 부품에서 볼트 · 너트 · 와셔를 찾아 규격마다의 개수와, 볼트마다 조이는 두께 · 물린 길이를 표로 보입니다',
  finding: '체결 부품을 찾는 중…',
  failed: '체결 부품을 찾지 못했습니다:',
  missing: '체결 부품 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
  waiting: '부피를 구하는 중입니다 — 끝나면 체결 부품 표를 보입니다.',
  worker: 'opencad-step-fasteners',
  answer: 'fasteners',
  ask: (d, visible) => {
    around.set(d, d.scene.meshes.flatMap((m) => (visible(m.id) ? [m.id] : [])));
    return fastenAsk(d, visible);
  },
  table: (d, result, { ids, skipped }, parts) => {
    const got = fastened(result, ids, parts, (x) => meshById(d.scene, x)?.name ?? x, sceneMm(d.scene.units));
    return { ...got, ids, buy: buyRows(got.items.filter((x) => x.kind)), bolts: jointRows(got.joints, got.sideOf), doubts: buyRows(got.items.filter((x) => !x.kind)), shown: ids.length + skipped, unread: skipped + result.unread };
  },
  more: (was) => ({ wrench: null, lens: null, place: h('div'), limits: was?.limits ?? { held: null, least: null, most: null }, only: false, at: new Map() }),
  reset: (d) => Object.values(shown).forEach((m) => m.delete(d)),
  gone: (d, host) => {
    if (!d.wrench && !d.lens) return;
    for (const x of [d.wrench, d.lens]) (x as unknown as Pane<unknown> | undefined)?.drop();
    d.wrench = d.lens = undefined;
    host?.drawMarks();
  },
  body: (d, host, { more }, t, fresh, open) => {
    const f = host.fmt;
    const kids: HTMLElement[] = [];
    const tools: [string, () => void][] = [];
    const count = (...kinds: Item['kind'][]): number => t.items.filter((x) => kinds.includes(x.kind)).length;
    const total = t.items.length - count(null);
    const main = [count('bolt', 'set', 'stud'), count('nut'), count('washer')] as const;
    const say = total ? `볼트와 나사 ${fmtCount(main[0])}개 · 너트 ${fmtCount(main[1])}개 · 와셔 ${fmtCount(main[2])}개 · 핀과 리벳 ${fmtCount(total - main[0] - main[1] - main[2])}개` : '체결 부품을 찾지 못했습니다.';
    kids.push(hintLine(say), hintLine(`누른 때 보이던 바디 ${fmtCount(t.shown)}개에서 찾았습니다.`));
    if (fresh) host.say?.(say);
    if (t.items.length) kids.push(...body(d, host, more, t));
    more.place = h('div', {}, more.lens?.follow(host).el, more.wrench?.follow(host).el);
    kids.push(more.place);
    if (t.unread) kids.push(hintLine(`닫힌 입체가 아니거나 삼각형 면뿐인 바디 ${fmtCount(t.unread)}개는 보지 못했습니다.`));
    if (total) {
      kids.push(hintLine('종류와 규격은 형상에서 읽은 것이고, 이름에 적힌 것과 다르면 둘 다 적습니다. 볼트에 끼워 있지 않고 이름도 와셔가 아닌 고리는 세지 않습니다.'));
      if (t.bolts.length) kids.push(hintLine('조이는 두께는 머리 밑에서 첫 너트나 나사 구멍의 입구까지이고, 접시머리는 머리 위에서 잽니다. 조이는 두께와 물린 길이, 나온 길이를 더하면 볼트의 길이입니다.'));
      const save = (what: 'buy' | 'bolts' | 'pdf') => (): void => {
        const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', save(what));
        void import('./fastpaper')
          .catch(again)
          .then((m) => {
            if (m && open()) void host.saveDxf?.(what === 'pdf' ? m.fastPdf(d, t, more.limits, f, more.wrench?.table, more.lens?.table) : m.fastCsvFile(d, t, more.limits, f, what, more.lens?.table));
          });
      };
      tools.push(['살 목록 CSV로 저장', save('buy')]);
      if (t.bolts.length) tools.push(['볼트마다 CSV로 저장', save('bolts')]);
      tools.push(['체결 부품 표 PDF로 저장', save('pdf')]);
      const see = (el: HTMLElement): void => {
        const box = el.closest('.panel-body');
        if (box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      };
      const reach = (): void => {
        if (more.wrench) return see(more.wrench.el);
        const again = host.fail?.('조일 공구 기능을 받지 못했습니다.', reach);
        void import('./wrenchview')
          .catch(again)
          .then((m) => {
            if (!m || !open() || more.wrench) return;
            const pane = new m.WrenchPane(d, host, t, around.get(d) ?? t.ids, sceneMm(d.scene.units) || 1);
            more.wrench = pane;
            d.wrench = pane;
            more.place.append(pane.el);
            see(pane.el);
          });
      };
      const fewer = (): void => {
        if (more.lens) return see(more.lens.el);
        const again = host.fail?.('볼트 종류 줄이기 기능을 받지 못했습니다.', fewer);
        void import('./boltlenview')
          .catch(again)
          .then((m) => {
            if (!m || !open() || more.lens) return;
            const pane = new m.BoltLenPane(d, host, t, around.get(d) ?? t.ids, sceneMm(d.scene.units) || 1, more.limits, () => more.wrench?.table?.ask.tools);
            more.lens = pane;
            d.lens = pane;
            more.place.prepend(pane.el);
            see(pane.el);
          });
      };
      if (t.joints.length) tools.unshift(['공구가 들어가는지 보기', reach], ['볼트 종류 줄이기', fewer]);
    }
    return { kids, tools };
  },
});

const span = (s: string): HTMLElement => h('span', {}, s);
const why = (s: string): HTMLElement => h('b', { class: 'fit-why' }, s);

/** 한계 칸들과 세 목록. 한계를 바꾸면 칸은 그대로 두고 볼트의 줄만 다시 그린다 */
function body(d: StepDoc, host: Host, st: More, t: FastTable): HTMLElement[] {
  const f = host.fmt;
  const heading = (s: string): HTMLElement => h('h3', { class: 'fit-kind' }, s);
  const rest = (all: number) => (n: number): string => `그 밖 ${fmtCount(all - n)}줄은 목록에 넣지 않았습니다.`;
  const listOf = (title: string): HTMLElement => h('div', { role: 'list', 'aria-label': title });
  const tip = (many: number): string => (many > 1 ? '누르면 그 자리로 가서 그 부품과 이어진 것만 보입니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 자리로 가서 그 부품과 이어진 것만 보입니다.');

  const buyRow = (x: BuyRow): HTMLElement => {
    const { first } = x;
    const name = first.kind ? itemName(first, f) : '';
    // 이름과 길이가 다른 볼트는 규격이 같아도 다른 줄이다: 고른 줄만 강조되게 번호까지
    const label = first.kind ? `${name}${x.nos.length ? ` · #${x.nos.join(', ')}` : ''}` : `모르는 부품 ${sideText(first.side)}`;
    return placeRow(d, {
      at: st.at, key: x, many: x.items.length, label, title: tip(x.items.length), off: first.clash.length > 0,
      nodes: first.kind ? [span(name)] : sideNodes(first.side),
      under: [
        ...(first.kind ? [span(x.nos.length ? `번호 ${x.nos.join(', ')}` : '번호 없음'), ...itemBits(first, f).map(span)] : [span(DOUBT[first.doubt!]), ...(first.found ? [span(specText(first, f))] : [])]),
        ...first.clash.map((c) => why(c.what === 'kind' ? CLASH_KIND[c.name as keyof typeof CLASH_KIND] : c.what === 'd' ? `이름에는 ${c.name}` : `이름의 길이 ${f.len(c.name as number)}`)),
      ],
      go: (i) => go(d, host, t, x.items[i]!, label),
    });
  };
  const boltRow = (x: JointRow, off: FastFault[]): HTMLElement => {
    const j = x.first;
    const label = boltLabel(x, t, f);
    const nuts = j.into.filter((q) => q.how === 'nut');
    const names = j.parts.flatMap((s, i) => [...(i ? [' + '] : []), ...sideNodes(t.sideOf(s))]);
    const into = j.into.length ? [span(nuts.length ? `물린 너트 ${nuts.map((q) => sideText(t.sideOf(q.seat))).join(', ')}` : `나사 구멍 ${j.into.map((q) => sideText(t.sideOf(q.seat))).join(', ')}`)] : [];
    return placeRow(d, {
      at: st.at, key: x, many: x.list.length, label, title: tip(x.list.length), off: off.length + j.flags.length > 0,
      nodes: [...sideNodes(j.bolt.side), ...(names.length ? [' → ', ...names] : [])],
      under: [
        span(itemName(j.bolt, f)),
        ...(j.grip === null ? [] : [span(`조이는 두께 ${f.len(j.grip)}`)]),
        ...into,
        ...(j.held === null ? [] : [span(`물린 길이 ${f.len(j.held)}`)]),
        ...(j.out === null || !nuts.length ? [] : [span(`나온 길이 ${f.len(j.out)}`)]),
        ...(j.room === null || j.room < 0 ? [] : [span(`구멍 바닥까지 ${f.len(j.room)}`)]),
        ...(j.washers.flat().length ? [span(`와셔 ${fmtCount(j.washers[0].length)} + ${fmtCount(j.washers[1].length)}`)] : []),
        ...j.flags.map((q) => why(flagText(q, f))),
        ...off.map((q) => why(FAULT[q])),
      ],
      go: (i) => go(d, host, t, x.list[i]!.bolt, label),
    });
  };

  const out: HTMLElement[] = [];
  if (t.buy.length) out.push(heading('살 목록'), ...growList(d, shown.buy, 200, t.buy, listOf('살 목록'), buyRow, rest(t.buy.length)));
  if (t.bolts.length) {
    const list = h('div', {});
    const found = h('p', { class: 'hint', role: 'status' });
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const only = h('input', { type: 'checkbox' });
    only.checked = st.only;
    let told = '';
    const fill = (): void => {
      const off = new Map(t.bolts.map((x) => [x, boltFaults(x.first, st.limits)]));
      const some = t.bolts.filter((x) => off.get(x)!.length + x.first.flags.length);
      const many = some.reduce((n, x) => n + x.list.length, 0);
      const text = many ? `살펴볼 볼트 ${fmtCount(many)}개` : '살펴볼 볼트가 없습니다.';
      if (told !== text) found.replaceChildren(span((told = text)));
      const rows = st.only ? some : t.bolts;
      list.replaceChildren(...growList(d, shown.bolts, 200, rows, listOf('볼트마다'), (x) => boltRow(x, off.get(x)!), rest(rows.length)));
    };
    const field = (label: string, key: keyof FastLimits): HTMLElement => {
      const k = key === 'held' ? 1 : f.factor;
      const tail = key === 'held' ? '' : f.unit ? ` (${f.unit})` : '';
      return limitField(label, tail, st.limits[key] === null ? '' : fieldNum(st.limits[key]! * k, Math.max(6, f.places)), wrong, (v) => {
        if (v !== null && !(v >= 0)) return '한계는 0이거나 그보다 큰 수입니다. 비우면 가리지 않습니다.';
        st.limits = { ...st.limits, [key]: v === null ? null : v / k };
        fill();
        const { least, most } = st.limits;
        return least !== null && most !== null && least > most ? '나온 길이의 최소가 최대보다 큽니다.' : null;
      });
    };
    only.addEventListener('change', () => {
      st.only = only.checked;
      fill();
    });
    fill();
    out.push(
      heading('볼트마다'),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '한계' }, field('나사 구멍에 물린 길이 최소(지름의 배)', 'held'), field('너트 밖으로 나온 길이 최소', 'least'), field('너트 밖으로 나온 길이 최대', 'most')),
      wrong,
      found,
      h('label', { class: 'check' }, only, span('살펴볼 것만 보기')),
      list,
    );
  }
  if (t.doubts.length) out.push(heading('체결 부품인지 모름'), ...growList(d, shown.doubts, 200, t.doubts, listOf('체결 부품인지 모름'), buyRow, rest(t.doubts.length)));
  return out;
}
