/**
 * 기어의 이의 줄과 칸(630차 — 찾은 뒤에 받는 조각): 기초 피치마다 모듈과 압력각의 짝을 고르는 칸, 맞물린 짝마다 · 기어마다 한 줄, 누르면 펴지는 그림과 셈한 것. 찾기와 상태는 gearview.ts, 말과 판정은 gearask.ts, 셈은 gearmesh.ts.
 * 짝을 고르면 칸은 그대로 두고 답만 갈아 끼운다
 */
import { selectRow } from './dialog';
import { fieldNum } from './display';
import type { StepDoc } from './doc';
import { h } from './dom';
import { goTo, hintLine, type Host, limitField, placeRow } from './findgroup';
import { sideNodes, sideText } from './fitsview';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { angleText, type Base, type Duo, duoOf, duos, gapText, GEAR_LIMITS, type GearRow, type GearTable1, gearTable, judgeMesh, LOW, type MeshRow, type Pick1, sizesAt, WHY } from './gearask';
import type { Gear } from './gearmesh';
import { gearPic, meshPic } from './gearpic';
import type { GearFound, GearMore } from './gearview';
import { mmOf, talkOf } from './hoseask';
import type { Said } from './oringask';
import { growList, placeName } from './panelview';
import { picSvg } from './picsvg';

const span = (s: string): HTMLElement => h('span', {}, s);
const num = (s: string): HTMLElement => h('span', { class: 'num' }, s);
const known = new WeakMap<GearFound, GearTable1>();
/** 찾은 것의 줄들(표마다 한 번) */
export function tableOf(d: StepDoc, t: GearFound): GearTable1 {
  let got = known.get(t);
  if (!got) known.set(t, (got = gearTable(t.result, t.ids, t.parts, (id) => placeName(d, id))));
  return got;
}
/** 이 기초 피치에서 고른 짝 */
export const pickOf = (more: GearMore, b: Base): Pick1 | null => more.picks.find((x) => Math.abs(x.mb - b.mb) <= (b.by + 1e-4) * b.mb)?.pick ?? null;
export const duoFor = (more: GearMore, b: Base): Duo | null => { const p = pickOf(more, b); return p && duoOf(b.mb, p); };
/** 기어를 부르는 이름: 바디가 여럿이면 몇째인지까지 */
const short = (s: FitSide): string => `${sideText(s)}${s.body ? `-${s.body}` : ''}`;
export const rowTitle = (x: GearRow): string => `기어 ${short(x.side)}`;
export const meshTitle = (x: MeshRow): string => `맞물림 ${short(x.a)} ↔ ${short(x.b)}`;
/** 온 바퀴의 잇수: 부채꼴이 온 바퀴를 나누어떨어지지 않으면 소수 */
const teethNum = (num: (v: number, places: number) => string) => (v: number): string => (Number.isInteger(v) ? fmtCount(v) : num(v, 2));
/** 잇수: 빠진 이가 있으면 있는 수까지 */
export const countText = (g: Gear, num: (v: number, places: number) => string): string => { const n = teethNum(num); return g.have.length === g.n ? `잇수 ${n(g.n)}` : `온 바퀴의 잇수 ${n(g.n)}, 있는 이 ${n(g.have.length)}`; };
export const oddText = (teeth: number, num: (v: number, places: number) => string): string => `잇수 ${teethNum(num)(teeth)}`;
/** 떨어지는 값: 모듈 2 · 지름 피치 12.7 · 원주 피치 5 */
export const evenText = (e: NonNullable<Duo['even']>, n: (v: number, places: number) => string): string => (e.what === 'm' ? `모듈 ${n(e.v, 2)}` : e.what === 'dp' ? `지름 피치(DP) ${n(e.v, 2)}` : `원주 피치 ${n(e.v, 2)} mm`);
const shown = { rows: new WeakMap<StepDoc, number>(), meshes: new WeakMap<StepDoc, number>(), odd: new WeakMap<StepDoc, number>() };

export function gearPane(d: StepDoc, host: Host, more: GearMore, t: GearFound): HTMLElement[] {
  const f = host.fmt;
  const mm = mmOf(d);
  const talk = talkOf(d, f);
  const { rows, meshes, odd, bases } = tableOf(d, t);
  const plain = (v: number, p: number): string => f.num(v, p);
  const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  const say = (s: Said): (Node | string)[] => s.flatMap((q, i) => [...(i ? [' '] : []), ...(typeof q === 'string' ? [span(q)] : q.flatMap((w, j) => [...(j ? [' · '] : []), span(w)]))]);
  const redo: (() => void)[] = [];
  const line = (name: string, ...v: string[]): HTMLElement => h('tr', {}, h('td', {}, span(name)), ...v.map((x) => h('td', { class: 'num' }, x)));
  const grid = (label: string, body: HTMLElement[], head?: HTMLElement): HTMLElement => h('div', { class: 'flat-grid' }, h('table', { class: 'grid bend-table', 'aria-label': label }, head ? h('thead', {}, head) : null, h('tbody', {}, ...body)));
  /** 이의 면을 칠하고 그 부품만 보인다 */
  const look = (l: Gear[], label: string): void => {
    const faces = new Map<string, number[]>();
    for (const g of l) faces.set(t.ids[g.seat]!, [...(faces.get(t.ids[g.seat]!) ?? []), ...g.faces]);
    const [p, q] = l;
    // 둘이면 물리는 데를, 하나면 온 기어를
    let [at, half] = [p!.c as readonly number[], 1.15 * p!.ra];
    if (q) {
      const w = q.c.map((v, k) => v - p!.c[k]!);
      const all = Math.hypot(...(w as [number, number, number])) || 1;
      at = p!.c.map((v, k) => v + (w[k]! * p!.ra) / all);
      half = Math.max(3.5 * (p!.ra - p!.rf), 0.35 * Math.min(p!.ra, q.ra));
    }
    goTo(d, host, faces, label, { at: at.map((v) => v / mm), dir: p!.a, half: half / mm });
  };

  // ───────────────────────── 모듈과 압력각 ─────────────────────────

  const baseBox = (b: Base): HTMLElement => {
    const list = duos(b.mb, b.by);
    const name = `base ${b.mb.toFixed(4)}`;
    const box = h('div', { role: 'group', 'aria-label': '모듈과 압력각' });
    const put = (pick: Pick1 | null): void => {
      more.picks = more.picks.filter((x) => Math.abs(x.mb - b.mb) > (b.by + 1e-4) * b.mb);
      if (pick) more.picks.push({ mb: b.mb, pick });
      redo.forEach((q) => q());
    };
    const draw = (focus?: string): void => {
      const pick = pickOf(more, b);
      const now = pick && duoOf(b.mb, pick);
      const held = now && list.findIndex((x) => Math.abs(now.angle - x.angle) < 1e-3);
      const say = (x: Duo): string => `${f.num(x.angle, 2)}° · 모듈 ${f.num(x.m, 4)}${x.even && x.even.what !== 'm' ? ` · ${evenText(x.even, plain)}` : ''}`;
      const choose = selectRow('모듈과 압력각', [['none', '고르지 않음'], ...list.map((x, i): [string, string] => [String(i), say(x)]), ...(now && held! < 0 ? [['own', say(now)] as [string, string]] : [])], !now ? 'none' : held! < 0 ? 'own' : String(held), (v) => {
        if (v !== 'own') put(v === 'none' ? null : { by: 'angle', v: list[Number(v)]!.angle });
        draw('pick');
      });
      choose.querySelector('select')!.dataset.key = `${name} pick`;
      const field = (label: string, tail: string, by: Pick1['by']): HTMLElement => limitField(label, tail, now ? fieldNum(by === 'angle' ? now.angle : now.m, 5) : '', wrong, (v) => {
        if (v === null) {
          put(null);
          draw(by);
          return null;
        }
        if (!Number.isFinite(v)) return '수를 넣으십시오.';
        const got = duoOf(b.mb, { by, v });
        if (!got || got.angle > 60) return by === 'angle' ? '압력각은 0°에서 60° 사이입니다.' : `모듈은 ${f.num(b.mb, 3)}보다 작을 수 없습니다.`;
        put({ by, v });
        draw(by);
        return null;
      });
      const [angle, module] = [field('압력각', ' (°)', 'angle'), field('모듈', ' (mm)', 'module')];
      angle.querySelector('input')!.dataset.key = `${name} angle`;
      module.querySelector('input')!.dataset.key = `${name} module`;
      box.replaceChildren(
        h('p', { class: 'hint' }, span('기초 피치'), ' ', num(talk.near(Math.PI * b.mb)), ' · ', span('모듈 × cos(압력각)'), ' ', num(f.num(b.mb, 4)), ' · ', ...b.rows.flatMap((x, i) => [...(i ? [' · '] : []), ...sideNodes(x.side)])),
        ...(list.length ? [] : [hintLine('수가 떨어지는 짝이 없습니다. 도면의 압력각이나 모듈을 넣으십시오.')]),
        choose,
        h('div', { class: 'fit-limits', role: 'group', 'aria-label': '직접 넣기' }, angle, module),
      );
      if (focus) [...box.querySelectorAll<HTMLElement>('[data-key]')].find((e) => e.dataset.key === `${name} ${focus}`)?.focus({ preventScroll: true });
    };
    draw();
    return box;
  };

  // ───────────────────────── 기어 하나 ─────────────────────────

  const gearBody = (x: GearRow): HTMLElement[] => {
    const { g } = x;
    const b = bases[x.base]!;
    const duo = duoFor(more, b);
    const at = duo && sizesAt(g, duo);
    const dia = (r: number): string => `Ø${talk.near(2 * r)}`;
    return [
      picSvg(gearPic(g, at && at.d), '기어의 이 그림') as unknown as HTMLElement,
      hintLine(duo ? '점선은 기초원, 실선은 고른 모듈의 피치원입니다.' : '점선은 기초원입니다. 모듈과 압력각을 고르면 피치원을 그립니다.'),
      grid('기어의 치수', [
        line('이끝원의 지름', dia(g.ra)), line('이뿌리원의 지름', dia(g.rf)), line('이의 너비', talk.near(g.wide)), line('기초원의 지름', dia(g.rb)),
        line('인벌류트에서 벗어난 만큼', talk.up(g.off)), line('인벌류트인 데', `${dia(g.rs)} ~ ${dia(g.re)}`),
        ...(at && duo ? [line('피치원의 지름', `Ø${talk.near(at.d)}`), line('피치원에서 이의 두께', talk.near(at.thick)), ...(Number.isFinite(at.x) ? [line('전위 계수', f.num(at.x, 3))] : []), line('이끝의 높이 ÷ 모듈', f.num(at.add, 3)), line('이뿌리의 깊이 ÷ 모듈', f.num(at.ded, 3))] : []),
      ]),
      ...(at ? [hintLine('전위 계수는 이의 두께에서 낸 것이라, 틈을 주려고 이를 얇게 그린 몫도 들어 있습니다.')] : [hintLine('모듈과 압력각을 고르면 피치원과 전위 계수를 냅니다. 이끝원으로 모듈을 어림하지 않습니다.')]),
    ];
  };
  const gearItem = (x: GearRow): HTMLElement => {
    const { g } = x;
    const many = x.places.length;
    const label = `${rowTitle(x)} · ${f.num(g.n, 2)} · Ø${f.num(talk.nearNum(2 * g.ra), f.places)}`;
    const sum = h('span', {});
    const row = placeRow(d, {
      at: more.at, key: x.key, many, label, off: false,
      title: many > 1 ? '누르면 그 기어만 보이고 그림과 치수를 폅니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 그 기어만 보이고 그림과 치수를 폅니다.',
      nodes: sideNodes(x.side),
      under: [span(countText(g, plain)), num(`Ø${talk.near(2 * g.ra)}`), sum],
      go: (i) => {
        more.open = x.key;
        look([x.places[i]!], label);
        if (gearList.isConnected) fill();
      },
    });
    const told = h('div', { class: 'bend-open' });
    const draw = (): void => {
      const duo = duoFor(more, bases[x.base]!);
      sum.replaceChildren(duo ? span(`모듈 ${f.num(duo.m, 3)}`) : span(`기초원 Ø${talk.near(2 * g.rb)}`));
      if (more.open === x.key) told.replaceChildren(...gearBody(x));
    };
    redo.push(draw);
    if (more.open === x.key) row.append(told);
    draw();
    return row;
  };

  // ───────────────────────── 맞물림 하나 ─────────────────────────

  const meshBody = (x: MeshRow): HTMLElement[] => {
    const { p, q } = x;
    const m = x.places[more.at.get(x.key) ?? 0] ?? x.m;
    const v = judgeMesh({ p, q, m }, talk, plain);
    const duo = p === q || rowBase(p) === rowBase(q) ? duoFor(more, bases[rowBase(p)]!) : null;
    const signed = (n: number): string => gapText(n, talk);
    const pose = m.pose?.both && m.pose.both.map((w) => signed((w * q.rb) / Math.cos(m.alpha))).join(' · ');
    return [
      picSvg(meshPic(p, q, m), '두 기어가 물리는 데') as unknown as HTMLElement,
      hintLine(m.no ? '점선은 기초원입니다.' : '점선은 기초원, 실선은 물림선과 실제로 맞물리는 피치원입니다. 둘째 기어는 틈의 가운데에 놓아 그렸습니다.'),
      h('p', { class: `move-say${v.state === 'bad' ? ' bad' : ''}`, role: 'status' }, h('b', {}, v.head)),
      ...v.bad.map((s) => h('p', { class: 'hint' }, h('b', { class: 'fit-why' }, ...say(s)))),
      ...v.notes.map((s) => hintLine(...say(s))),
      grid('맞물림', [
        line('축 사이 거리', talk.near(m.a)), line('함께 물리는 너비', talk.near(m.wide)),
        ...(m.no ? [] : [
          line('이 사이의 틈(원둘레)', signed(m.slack)), line('이 사이의 틈(옆면에 수직)', signed(m.normal)),
          ...(m.least === null ? [] : [line('한 이만큼 돌려 본 가장 작은 틈', signed(m.least))]),
          ...(pose ? [line('지금 자세에서 양쪽의 틈', pose)] : []),
          ...(m.bind === null ? [] : [line('틈이 0이 되는 축 사이', talk.up(m.bind))]),
          line('실제로 맞물리는 압력각', angleText(m.alpha, plain)), line('물림률', f.num(Math.floor(m.ratio * 100) / 100, 2)),
        ]),
        line('첫 기어의 이끝과 둘째의 이뿌리 사이', signed(m.tips[0])), line('둘째 기어의 이끝과 첫째의 이뿌리 사이', signed(m.tips[1])),
        ...(duo ? [line('고른 모듈에서 전위가 없을 때의 축 사이', talk.near((duo.m * (p.n + q.n)) / 2))] : []),
      ]),
    ];
  };
  const rowBase = (g: Gear): number => rows.find((r) => r.places.includes(g))?.base ?? 0;
  const meshItem = (x: MeshRow): HTMLElement => {
    const many = x.places.length;
    const label = `${meshTitle(x)} · ${f.num(talk.nearNum(x.m.a), f.places)}`;
    const v = judgeMesh(x, talk, plain);
    const row = placeRow(d, {
      at: more.at, key: x.key, many, label, off: v.state === 'bad',
      title: many > 1 ? '누르면 두 기어만 보이고 그림과 셈을 폅니다. 다시 누르면 다음 자리로 갑니다.' : '누르면 두 기어만 보이고 그림과 셈을 폅니다.',
      nodes: [...sideNodes(x.a), ' ↔ ', ...sideNodes(x.b)],
      under: [num(`${f.num(x.p.n, 2)} : ${f.num(x.q.n, 2)}`), h('span', {}, span('축 사이 거리'), ' ', num(talk.near(x.m.a))), ...(x.m.no ? [] : [h('span', {}, span('틈'), ' ', num(gapText(x.m.slack, talk)))]), h('b', { class: v.state === 'bad' && 'fit-why' }, v.head)],
      go: (i) => {
        more.open = x.key;
        const m = x.places[i]!;
        look([t.result.gears[m.p]!, t.result.gears[m.q]!], label);
        if (gearList.isConnected) fill();
      },
    });
    if (more.open === x.key) {
      const told = h('div', { class: 'bend-open' });
      const draw = (): void => told.replaceChildren(...meshBody(x));
      redo.push(draw);
      draw();
      row.append(told);
    }
    return row;
  };

  const gearList = h('div', {});
  const fill = (): void => {
    redo.length = 0;
    const part = <X>(title: string, key: keyof typeof shown, all: readonly X[], item: (x: X) => HTMLElement): HTMLElement[] => (all.length ? [h('h3', { class: 'fit-kind' }, title), ...growList(d, shown[key], 200, all, h('div', { role: 'list', 'aria-label': title }), item, (n) => `그 밖 ${fmtCount(all.length - n)}줄은 목록에 넣지 않았습니다.`)] : []);
    const [read, low] = [odd.filter((x) => x.x.why !== 'low'), odd.filter((x) => x.x.why === 'low')];
    gearList.replaceChildren(
      ...part('맞물린 기어', 'meshes', meshes, meshItem),
      ...part('읽은 기어', 'rows', rows, gearItem),
      ...part('읽지 못한 기어', 'odd', read, (x) => h('div', { role: 'listitem' }, h('div', { class: 'prop-row has-vol' }, h('span', {}, ...sideNodes(x.side)), h('span', { class: 'chip dim-chip' }, `×${fmtCount(x.places.length)}`)), h('div', { class: 'vol-line' }, span(oddText(x.x.n, plain)), ' · ', span(WHY[x.x.why as keyof typeof WHY]), ...(x.x.off ? [' · ', span(`가장 가까운 인벌류트에서 ${talk.near(x.x.off)} 벗어남`)] : [])))),
      ...(low.length ? [h('p', { class: 'hint' }, span(LOW), ` ${fmtCount(low.length)} · `, ...low.slice(0, 8).flatMap((x, i) => [...(i ? [' · '] : []), ...sideNodes(x.side)]), ...(low.length > 8 ? [' …'] : []))] : []),
    );
  };
  fill();
  return [
    ...(bases.length ? [
      h('h3', { class: 'fit-kind' }, '모듈과 압력각'),
      hintLine('한 기초 피치에 맞는 모듈과 압력각의 짝은 여럿이고 옆면이 모두 같아, 모형만으로는 정할 수 없습니다. 도면이나 제품표와 맞는 것을 고르십시오. 수가 떨어지는 짝을 먼저 보입니다.'),
      ...bases.map(baseBox), wrong,
    ] : []),
    gearList,
    ...(t.result.skew ? [hintLine(`가까이 있지만 축이 나란하지 않아 보지 않은 짝 ${fmtCount(t.result.skew)}쌍`)] : []),
    ...GEAR_LIMITS.map((s) => hintLine(s)),
  ];
}
