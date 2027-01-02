/**
 * O링 자리의 줄과 칸(629차 — 찾은 뒤에 받는 조각): 좋은 범위를 넣는 칸, 자리마다 한 줄, 누르면 펴지는 단면 그림 · 넣는 것 · 셈한 것. 찾기와 상태는 oringview.ts, 말과 판정은 oringask.ts, 셈은 oring.ts.
 *
 * - 값을 고치면 칸은 그대로 두고 답만 갈아 끼운다
 * - O링이 그려지지 않은 홈은 「O링 자리로 셈하기」를 켜고 크기를 넣어야 셈한다
 * - 넣은 것은 이 브라우저에 파일 이름으로 남고(630차 — oringkeep.ts), 다시 찾거나 열면 같은 자리에 잇는다. 자리가 없어졌거나 치수가 달라졌으면 그렇게 말한다
 */
import { fieldNum } from './display';
import { selectRow } from './dialog';
import type { StepDoc } from './doc';
import { h } from './dom';
import { goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { mmOf, talkOf } from './hoseask';
import { readTol, tolText } from './inspect';
import { depthOf, glandRows, freshGood, freshSet, judge, KIND_NAME, landOf, LIMITS, limitFor, LOST, type ORow, type OSet, type OGood, type Said, PRESS, share, SIZE_NAME, sizeBits, SKIP, type Verdict, whyNot } from './oringask';
import type { GrooveSkip } from './gland';
import { type Side, type Size, SIZES } from './oring';
import { loadRings, type Moved, packRings, placeRings, saveRings, scaleSet } from './oringkeep';
import { sectionPic } from './oringpic';
import { picSvg as svg } from './picsvg';
import type { GlandMore, GlandTable } from './oringview';
import { growList, placeName } from './panelview';
import { CODE_FAULT } from './stacksay';

const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
const known = new WeakMap<GlandTable, ORow[]>();
/** 찾은 것의 줄들(표마다 한 번) */
export function rowsOf(d: StepDoc, t: GlandTable): ORow[] {
  let rows = known.get(t);
  if (!rows) known.set(t, (rows = glandRows(t.result, t.ids, t.parts, (id) => placeName(d, id))));
  return rows;
}
export const setOf = (more: GlandMore, x: ORow): OSet => { let s = more.sets.get(x.key); if (!s) more.sets.set(x.key, (s = freshSet())); return s; };
/** 공차의 글을 지금 화면의 단위로(k는 1 mm가 화면 단위로 얼마인지) */
export function inUnit(more: GlandMore, k: number): void {
  if (more.k && Math.abs(more.k / k - 1) > 1e-9) for (const [key, set] of more.sets) more.sets.set(key, scaleSet(set, k / more.k));
  more.k = k;
}
/** 새로 찾은 표에 남긴 값을 잇는다(표마다 한 번) */
function attach(d: StepDoc, more: GlandMore, t: GlandTable, rows: readonly ORow[]): void {
  if (more.of === t) return;
  const kept = more.kept ?? loadRings(d.name);
  more.again = !more.kept && !!kept;
  Object.assign(more, { of: t, kept, good: kept?.good ?? freshGood(), k: kept?.k ?? 0, ...(kept ? placeRings(kept.seats, rows) : { sets: new Map(), moved: [], rest: [] }) });
}
/** 줄을 부르는 이름(고른 것의 표시 · 저장하는 표) */
const short = (s: FitSide): string => `${sideText(s)}${s.body ? `-${s.body}` : ''}`;
export const rowTitle = (x: ORow): string => `O링 자리 ${short(x.a)} ↔ ${short(x.b)}`;
const shown = { drawn: new WeakMap<StepDoc, number>(), bare: new WeakMap<StepDoc, number>() };

export function glandPane(d: StepDoc, host: Host, more: GlandMore, t: GlandTable): HTMLElement[] {
  const f = host.fmt;
  const mm = mmOf(d);
  const k = f.factor / mm;
  const talk = talkOf(d, f);
  const unit = f.unit ? ` (${f.unit})` : '';
  const rows = rowsOf(d, t);
  attach(d, more, t, rows);
  inUnit(more, k);
  const good: OGood = more.good!;
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const complain = (why: string | null): void => {
    wrong.hidden = !why;
    wrong.textContent = why ?? '';
  };
  const judged = (x: ORow): Verdict | null => judge(x, setOf(more, x), good, talk, (v, p) => f.num(v, p), k);
  const pct = (v: number, way: 1 | -1 | 0): string => share(v, way, (n, p) => f.num(n, p));
  const say = (s: Said): (Node | string)[] => s.flatMap((q, i) => [...(i ? [' '] : []), ...(typeof q === 'string' ? [span(q)] : q.flatMap((w, j) => [...(j ? [' · '] : []), span(w)]))]);
  /** 줄마다 답을 다시 그리는 것 */
  const redo: (() => void)[] = [];
  const left = h('p', { class: 'hint' });
  const keep = (): void => {
    // 아직 이 표에 잇지 못한 값(숨긴 부품의 것)도 함께 남긴다
    more.kept = packRings(rows, more.sets, good, more.rest, k);
    left.textContent = saveRings(d.name, more.kept) ? '넣은 값은 이 브라우저에 파일 이름으로 남습니다.' : '이 브라우저가 저장을 막아 넣은 값을 남기지 못했습니다. 문서를 닫으면 지워집니다.';
  };
  const refresh = (): void => {
    redo.forEach((q) => q());
    keep();
  };
  const check = (label: string, on: boolean, put: (v: boolean) => void): HTMLElement => {
    const box = h('input', { type: 'checkbox', 'data-key': label });
    box.checked = on;
    box.addEventListener('change', () => {
      put(box.checked);
      refresh();
    });
    return h('label', { class: 'check' }, box, span(label));
  };
  /** 수 하나: 길이는 화면 단위로, 몫은 %로 */
  const field = (label: string, kind: 'share' | 'len', get: () => number | null, put: (v: number | null) => void, least = 0): HTMLElement => {
    const by = kind === 'share' ? 100 : k;
    const v = get();
    return limitField(label, kind === 'share' ? ' (%)' : unit, v === null ? '' : fieldNum(Number((v * by).toPrecision(10)), 6), wrong, (x) => {
      if (x !== null && !Number.isFinite(x)) return '수를 넣으십시오.';
      if (x !== null && kind === 'len' && !(x > 0)) return '0보다 큰 수를 넣으십시오.';
      if (x !== null && kind === 'share' && !(x >= least)) return least < 0 ? '−100보다 큰 수를 넣으십시오.' : '0이거나 그보다 큰 수를 넣으십시오.';
      put(x === null ? null : x / by);
      refresh();
      const crossed = ([a, b]: readonly [number | null, number | null]): boolean => a !== null && b !== null && a > b;
      return crossed(good.squeeze) || crossed(good.stretch) ? '범위의 최소가 최대보다 큽니다.' : null;
    });
  };

  // ───────────────────────── 줄 하나 ─────────────────────────

  const inputs = (x: ORow, set: OSet, redraw: () => void): HTMLElement[] => {
    const { g } = x;
    const size = (key: 'id' | 'cs', label: string): HTMLElement => {
      const el = field(label, 'len', () => set[key], (v) => void (set[key] = v));
      const box = el.querySelector('input')!;
      if (g.ring) box.placeholder = f.num(g.ring[key] * k, f.places);
      box.dataset.key = `${x.key} ${key}`;
      return el;
    };
    const tol = (key: Size): HTMLElement => {
      const box = h('input', { type: 'text', class: 'dlg-input', autocomplete: 'off', spellcheck: 'false', placeholder: '±0.05', value: tolText(set.tol[key]), 'data-key': `${x.key} tol ${key}` }) as HTMLInputElement;
      box.addEventListener('change', () => {
        const got = readTol(box.value, 'size');
        const now = key === 'id' || key === 'cs' ? (set[key] ?? g.ring?.[key] ?? 1) : key === 'land' ? landOf(g) : g[key];
        const limit = got && !got.ref ? limitFor(g.kind, key, now, got, k, f.unit) : null;
        if (got === undefined || (got && (!limit || 'fault' in limit))) return complain(got && limit && 'fault' in limit ? CODE_FAULT[limit.fault] : '허용차 둘을 모두 적으십시오. 예: ±0.05, +0.05/0, H7');
        complain(null);
        set.tol[key] = got;
        box.value = tolText(got);
        refresh();
      });
      return h('label', { class: 'fit-field' }, h('span', {}, span(SIZE_NAME[g.kind][key]), unit), box);
    };
    // 축의 홈과 구멍의 홈은 허용차의 쪽이 반대다
    const alike = rows.filter((q) => q !== x && q.g.kind === g.kind);
    const spread = h('button', { type: 'button', class: 'btn small', 'data-key': `${x.key} spread` }, '같은 쪽 홈의 다른 자리에도 이 공차를');
    spread.addEventListener('click', () => {
      for (const q of alike) setOf(more, q).tol = { ...set.tol };
      host.say?.('공차를 같은 쪽 홈의 다른 자리에도 넣었습니다.');
      refresh();
    });
    return [
      ...(g.ring ? [] : [check('O링 자리로 셈하기', set.on, (v) => {
        set.on = v;
        redraw();
      })]),
      ...(g.ring || set.on ? [
        h('div', { class: 'fit-limits', role: 'group', 'aria-label': 'O링의 크기' }, size('id', 'O링의 안지름'), size('cs', 'O링의 굵기'), ...(g.backs.length ? [] : [field('백업 링의 너비의 합', 'len', () => set.backs, (v) => void (set.backs = v))])),
        ...(g.kind === 'face' ? [selectRow('압력이 오는 쪽', Object.entries(PRESS), set.press ?? 'none', (v) => {
          set.press = v === 'none' ? null : (v as Side);
          refresh();
        })] : []),
        hintLine(g.ring ? '비우면 그려진 크기를 눌리지 않은 것으로 씁니다.' : '눌리거나 늘어나지 않은 크기를 넣으십시오.'),
        h('h4', { class: 'fit-kind' }, '공차'),
        h('div', { class: 'fit-limits', role: 'group', 'aria-label': '공차' }, ...SIZES.map(tol)),
        ...(alike.length ? [h('div', { class: 'tree-tools' }, spread)] : []),
      ] : []),
    ];
  };
  const answer = (x: ORow, v: Verdict | null): Element[] => {
    const { g } = x;
    const backs = g.backs.length ? g.backs.map((b) => b.wide) : setOf(more, x).backs ? [setOf(more, x).backs!] : [];
    const pic = svg(sectionPic(g, v?.seen.mid ?? null, backs, setOf(more, x).press ?? null), '홈과 O링의 단면');
    const sizes = h('p', { class: 'hint' }, span('홈의 깊이'), ' ', num(talk.near(depthOf(g))), ' · ', span('홈의 너비'), ' ', num(talk.near(g.width)), ' · ', ...(g.kind === 'face' ? [span('두 평면의 틈'), ' ', num(talk.near(g.mate))] : [span('축과 구멍의 틈'), ' ', num(talk.near(Math.max(0, g.kind === 'shaft' ? g.mate - landOf(g) : landOf(g) - g.mate) / 2))]));
    if (!v) return [pic, sizes, h('p', { class: 'move-say', role: 'status' }, h('b', {}, whyNot(x, setOf(more, x))))];
    const { seen, worst } = v;
    const two = (a: number, b: number): string => `${pct(a, -1)} ~ ${pct(b, 1)}`;
    const line = (name: string, now: string, late: string | null): HTMLElement => h('tr', {}, h('td', {}, span(name)), h('td', { class: 'num' }, now), h('td', { class: 'num' }, late ?? '—'));
    const table = h('div', { class: 'flat-grid' }, h('table', { class: 'grid bend-table', 'aria-label': 'O링의 눌린 몫' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }), h('th', { class: 'num', scope: 'col' }, '적힌 치수'), h('th', { class: 'num', scope: 'col' }, '공차로 가장 나쁜 때'))), h('tbody', {},
      line('눌린 몫', pct(seen.mid.squeeze, 0), worst && two(worst.least.mid.squeeze, worst.most.mid.squeeze)),
      ...(good.slip && g.kind !== 'face' ? [line('한쪽으로 쏠릴 때', two(seen.slip.loose.squeeze, seen.slip.tight.squeeze), worst && two(worst.least.slip.squeeze, worst.most.slip.squeeze))] : []),
      line('늘어난 몫', pct(seen.stretch, 0), worst && two(worst.stretch[0], worst.stretch[1])),
      line('홈을 채운 몫', pct(seen.fill, 1), worst && two(worst.fill[0], worst.fill[1])),
      line('눌리기 전의 굵기', talk.near(seen.mid.thin), worst && `${talk.down(worst.least.mid.thin)} ~ ${talk.up(worst.most.mid.thin)}`),
      line(g.kind === 'face' ? '두 평면의 틈' : '한쪽에 모인 틈', talk.near(seen.gapSide), worst && talk.up(worst.gapSide)))));
    const { floor, width } = v.free;
    const land = v.seat.land;
    const range = (a: string | null, b: string | null): string => (a && b ? `${a} ~ ${b}` : a ? `≥ ${a}` : `≤ ${b!}`);
    const deep = (q: number | null, way: 'up' | 'down'): string | null => (q === null ? null : talk[way](Math.max(0, Math.abs(land - q) / 2)));
    return [
      pic, sizes, table,
      h('p', { class: `move-say${v.state === 'bad' ? ' bad' : ''}`, role: 'status' }, h('b', {}, v.head)),
      ...v.bad.map((q) => h('p', { class: 'hint' }, h('b', { class: 'fit-why' }, ...say(q)))),
      ...v.open.map((q) => hintLine(...say(q))),
      ...v.notes.map((q) => hintLine(...say(q))),
      ...(floor || width !== null ? [h('h4', { class: 'fit-kind' }, '넣은 범위를 지키는 홈'),
        ...(floor === 'none' ? [h('p', { class: 'hint' }, h('b', { class: 'fit-why' }, g.kind === 'face' ? '지금의 공차로는 넣은 범위를 지키는 깊이가 없습니다.' : '지금의 공차로는 넣은 범위를 지키는 바닥의 지름이 없습니다.'))]
          : floor && g.kind === 'face' ? [h('p', { class: 'hint' }, span('홈의 깊이'), ' ', num(range(floor.lo === null ? null : talk.up(floor.lo), floor.hi === null ? null : talk.down(floor.hi))))]
          : floor ? [h('p', { class: 'hint' }, span('홈 바닥의 지름'), ' ', num(range(floor.lo === null ? null : talk.up(floor.lo), floor.hi === null ? null : talk.down(floor.hi))), ' · ', span('깎을 깊이'), ' ', num(g.kind === 'shaft' ? range(deep(floor.hi, 'up'), deep(floor.lo, 'down')) : range(deep(floor.lo, 'up'), deep(floor.hi, 'down'))))] : []),
        ...(width === null ? [] : [h('p', { class: 'hint' }, span('홈의 너비'), ' ', num(`≥ ${talk.up(width)}`))]),
        hintLine(g.kind === 'face' ? (worst ? '넣은 공차의 폭은 그대로 두고 깊이와 너비를 하나씩만 바꿔 본 것입니다.' : '공차를 넣지 않아 적힌 치수로만 본 것입니다. 깊이와 너비를 하나씩만 바꿔 봤습니다.') : worst ? '넣은 공차의 폭은 그대로 두고 바닥의 지름과 너비를 하나씩만 바꿔 본 것입니다.' : '공차를 넣지 않아 적힌 치수로만 본 것입니다. 바닥의 지름과 너비를 하나씩만 바꿔 봤습니다.')] : []),
    ];
  };
  const item = (x: ORow): HTMLElement => {
    const { g } = x;
    const many = x.places.length;
    const plain = (v: number): string => f.num(v * k, f.places);
    const bits = sizeBits(g, plain, (v) => talk.near(v));
    const label = `${rowTitle(x)} · ${sizeBits(g, plain, plain).join(' · ')}`;
    const sum = h('span', {});
    const row = placeRow(d, {
      at: more.at, key: x.key, many, label, off: false,
      title: many > 1 ? '누르면 그 자리의 홈과 O링만 보이고 단면과 셈을 폅니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 자리의 홈과 O링만 보이고 단면과 셈을 폅니다.',
      nodes: [...sideNodes(x.a), ' ↔ ', ...sideNodes(x.b)],
      under: [span(KIND_NAME[g.kind]), ...bits.map(num), ...(x.o ? [h('span', {}, ...sideNodes(x.o))] : []), sum],
      go: (i) => {
        const p = x.places[i]!;
        const all = (seat: number): [string, number[]] => { const id = t.ids[seat]!; return [id, Array.from({ length: d.faces!.tables[d.faces!.tableOf.get(id) ?? -1]?.kinds.length ?? 0 }, (_, q) => q)]; };
        more.open = x.key;
        // 통은 O링을 가린다: 속의 축과 O링 · 백업 링만 보인다
        const inner: [string, number[]] = p.kind === 'bore' ? [t.ids[p.b]!, p.fb] : [t.ids[p.a]!, p.fa];
        goTo(d, host, new Map([inner, ...[...(p.o === null ? [] : [p.o]), ...p.backs.map((b) => b.seat)].map(all)]), label, { at: p.at, dir: p.dir, half: (p.kind === 'face' ? 0.6 * p.lands[0] + p.width : Math.max(3 * p.width, 0.7 * Math.max(p.mate, p.floor))) / mm });
        if (list.isConnected) fill();
      },
    });
    const told = h('div', {});
    const fields = h('div', {});
    const draw = (): void => {
      const v = judged(x);
      row.classList.toggle('fit-off', v?.state === 'bad');
      sum.replaceChildren(...(v ? [span('눌린 몫'), ' ', num(v.worst ? `${pct((good.slip ? v.worst.least.slip : v.worst.least.mid).squeeze, -1)} ~ ${pct((good.slip ? v.worst.most.slip : v.worst.most.mid).squeeze, 1)}` : pct(v.seen.mid.squeeze, 0)), ' · ', h('b', { class: v.state === 'bad' && 'fit-why' }, v.head)] : [span(whyNot(x, setOf(more, x)))]));
      if (more.open === x.key) told.replaceChildren(...answer(x, v));
    };
    redo.push(draw);
    if (more.open === x.key) {
      const put = (): void => {
        fields.replaceChildren(...(g.odd ? [] : inputs(x, setOf(more, x), () => {
          put();
          fields.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
        })));
      };
      put();
      row.append(h('div', { class: 'bend-open' }, fields, told));
    }
    draw();
    return row;
  };
  // ───────────────────────── 지난번에 넣은 것 ─────────────────────────

  const was = ({ row, sizes, ring }: Moved): HTMLElement => h('p', { class: 'hint' }, h('b', { class: 'fit-why' }, rowTitle(row)), ' · ', ...[...sizes.map(([q, a, b]) => [span(SIZE_NAME[row.g.kind][q]), ' ', num(talk.near(a) === talk.near(b) ? `${f.num(a * k, f.places + 3)} → ${f.num(b * k, f.places + 3)}` : `${talk.near(a)} → ${talk.near(b)}`)]), ...(ring ? [[span(ring === 'new' ? '그린 O링이 생겼습니다' : '그린 O링이 없어졌습니다')]] : [])].flatMap((q, i) => [...(i ? [' · '] : []), ...q]));
  const wipe = h('button', { type: 'button', class: 'btn small', 'data-key': 'wipe' }, '넣은 값 지우기');
  wipe.addEventListener('click', () => {
    Object.assign(more, { kept: null, good: freshGood(), sets: new Map(), moved: [], rest: [], again: false });
    saveRings(d.name, null);
    host.say?.('O링 자리에 넣은 값을 지웠습니다.');
    const fresh = glandPane(d, host, more, t);
    const box = list.parentElement;
    box?.replaceChildren(...fresh);
    box?.querySelector<HTMLElement>('[data-key="wipe"]')?.focus({ preventScroll: true });
  });
  const news = [
    ...(more.again ? [hintLine('지난번에 넣은 값입니다. 이번 것과 맞는지 보십시오.')] : []),
    ...(more.moved.length ? [h('p', { class: 'dlg-error', role: 'status' }, `지난번과 달라진 자리 ${fmtCount(more.moved.length)}곳에 값을 이어 넣었습니다. 아직 맞는지 보십시오.`), ...more.moved.map(was)] : []),
    ...(more.rest.length ? [h('p', { class: 'dlg-error', role: 'status' }, `값을 넣었던 자리 ${fmtCount(more.rest.length)}곳이 지금은 없습니다. 형상이 바뀌었거나 부품을 숨긴 채 찾은 것입니다. 값은 남겨 둡니다.`), ...more.rest.slice(0, 20).map((s) => h('p', { class: 'hint' }, fileSpan(s.a[0]), ' ↔ ', fileSpan(s.b[0]), ' · ', span(KIND_NAME[s.kind]), ' · ', num(sizeBits({ kind: s.kind, ...s.sizes, lands: [s.sizes.land, s.sizes.land] }, (v) => f.num(v * k, f.places), (v) => talk.near(v))[0]!)))] : []),
  ];

  const list = h('div', {});
  const fill = (): void => {
    redo.length = 0;
    list.replaceChildren(...(['drawn', 'bare'] as const).flatMap((kind) => {
      const some = rows.filter((x) => !x.o === (kind === 'bare'));
      if (!some.length) return [];
      const title = kind === 'drawn' ? 'O링이 그려진 자리' : 'O링이 없는 홈';
      return [h('h3', { class: 'fit-kind' }, title), ...(kind === 'bare' ? [hintLine('멈춤 링 홈이나 여유 홈일 수도 있습니다. O링 자리면 줄을 눌러 O링의 크기를 넣으십시오.')] : []), ...growList(d, shown[kind], 200, some, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(some.length - n)}줄은 목록에 넣지 않았습니다.`)];
    }));
  };
  fill();
  const { skips, lost } = t.result;
  const passed = (Object.entries(skips) as [GrooveSkip, number][]).filter(([, n]) => n);
  keep();
  return [
    ...news,
    ...(rows.length ? [
      hintLine('좋은 범위는 재료와 쓰임마다 달라 앱이 정하지 않습니다. 넣으면 벗어난 것을 가리고, 비우면 수만 냅니다.'),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '좋은 범위' },
        field('눌린 몫 최소', 'share', () => good.squeeze[0], (v) => void (good.squeeze[0] = v)), field('눌린 몫 최대', 'share', () => good.squeeze[1], (v) => void (good.squeeze[1] = v)),
        field('늘어난 몫 최소', 'share', () => good.stretch[0], (v) => void (good.stretch[0] = v), -99), field('늘어난 몫 최대', 'share', () => good.stretch[1], (v) => void (good.stretch[1] = v), -99),
        field('홈을 채운 몫 최대', 'share', () => good.fill, (v) => void (good.fill = v)), field('축과 구멍의 틈 최대', 'len', () => good.gap, (v) => void (good.gap = v))),
      check('축과 구멍이 한쪽으로 쏠릴 수 있음', good.slip, (v) => void (good.slip = v)),
      wrong, list,
    ] : []),
    ...(lost.length ? (['groove', 'mate'] as const).flatMap((why) => { const some = lost.filter((q) => q.why === why); return some.length ? [h('p', { class: 'hint' }, h('b', {}, `셈하지 못한 O링 ${fmtCount(some.length)}개:`), ' ', span(LOST[why]), ' · ', ...some.slice(0, 8).flatMap((q, i) => [...(i ? [' · '] : []), fileSpan(placeName(d, t.ids[q.seat]!))]), ...(some.length > 8 ? [' …'] : []))] : []; }) : []),
    ...(passed.length ? [hintLine(`자리로 치지 않은 홈 ${fmtCount(passed.reduce((n, [, v]) => n + v, 0))}곳:`, ...passed.flatMap(([why, n], i) => [i ? ' · ' : ' ', span(SKIP[why]), ` ${fmtCount(n)}`]))] : []),
    ...LIMITS.map((s) => hintLine(s)),
    ...(rows.length || more.rest.length ? [left, h('div', { class: 'tree-tools' }, wipe)] : []),
  ];
}
