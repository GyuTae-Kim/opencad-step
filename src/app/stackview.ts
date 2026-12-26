/**
 * 공차 쌓기(599차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 틈을 이루는 한 면에서 시작해 부품을 하나씩 건너며 면을 차례로 고르면 치수의 사슬이 되고, 치수마다 넣은 공차로
 * 틈이 가장 작을 때와 클 때, 무엇이 가장 크게 흔드는지를 보인다. 셈은 stack.ts가 한다.
 *
 * - 공칭은 형상에서 재고, 공차는 사용자가 넣은 것 · 파일에 적힌 것(PMI) · 검사표에 넣어 둔 일반 공차의 차례로 쓴다. 없으면 비워 두고 그 수를 말한다
 * - 앱이 정하지 않는 것: 어느 면을 지날지, 공차의 값, 제곱합을 써도 되는지
 */
import { meshById, type StepDoc } from './doc';
import { h } from './dom';
import { faceKindLabel, type FacePick } from './faces';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { cmp, type Dec, dec, type General, minus, plus, readCell, readGeneral, readTol, show, tolText } from './inspect';
import { PLACES, tolOf, UNIT } from './inspectfind';
import { generalText } from './inspectstore';
import type { PanelHost } from './panel';
import { growList, pairKeys, placeName } from './panelview';
import { seatsOf } from './seats';
import { type Chain, chainOf, type Fault, gotOf, lack, type Link, type Set1, shown, type Stack, stackOf, tellLink, type Told, type Way, wayOf } from './stack';
import { type Body1, type Next, nextFaces, readFace, type Seen } from './stackface';

export type StackHost = PanelHost & { fail?(msg: string, retry: () => unknown): (e: unknown) => undefined };

const FAULTS: Readonly<Record<Fault, string>> = {
  few: '면을 둘 이상 더하면 셈합니다.',
  way: '틈을 재는 방향을 고르십시오. 평면이 없는 사슬은 방향을 스스로 정하지 못합니다.',
  skew: '틈의 방향에 수직인 평면이나, 축이 그 방향에 수직인 원기둥만 지날 수 있습니다. 맞지 않는 면:',
  round: '두 원기둥이 구멍과 축의 짝이 아닙니다. 사이에 끼운 부품의 면을 빠뜨렸을 수 있습니다. 맞지 않는 면:',
  bore: '평면과 구멍은 서로 닿지 않습니다. 사이에 끼운 부품의 면을 빠뜨렸을 수 있습니다. 맞지 않는 면:',
  back: '앞 면과 마주 보지 않는 면입니다. 건너편 부품에서 맞닿은 면을 고르십시오. 맞지 않는 면:',
};
const FROM: Readonly<Record<NonNullable<Told['from']> | 'ref' | 'none', string>> = { file: '파일에 적힌 공차', own: '넣은 공차', general: '일반 공차', half: '한쪽 한계뿐이라 흔들리지 않는 것으로 셈함', ref: '참고 치수라 흔들리지 않는 것으로 셈함', none: '공차가 없어 흔들리지 않는 것으로 셈함' };
const ZERO: Dec = { n: 0n, s: 0 };


export class StackView {
  readonly el = h('section', { class: 'prop-group stk' });
  private picks: Seen[] = [];
  private way: Way = 'auto';
  private readonly sets = new Map<string, Set1>();
  private need: { min: Dec | null; max: Dec | null } = { min: null, max: null };
  private soft = false;
  private chain: Chain | null = null;
  private general: General[] = [];
  /** 치수마다 셈이 바뀌면 고쳐 적을 줄 */
  private lines: ((t: Told, s: Stack) => void)[] = [];
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly out = h('div', {});
  private readonly parts = new Map<object | string, string>();
  private seats: ReturnType<typeof seatsOf> | null = null;
  private readonly grown = new WeakMap<object, number>();
  private readonly unit: string;
  private readonly places: number;

  constructor(private readonly d: StepDoc, private readonly host: StackHost, private readonly gone: () => void) {
    this.unit = UNIT[d.scene.units] ?? '';
    this.places = PLACES[d.scene.units] ?? 6;
    this.el.addEventListener('keydown', pairKeys);
  }

  /** 단추를 누를 때마다: 넣어 둔 것은 그대로 두고 일반 공차만 다시 읽는다(검사표에서 고쳤을 수 있다) */
  start(): void {
    this.general = readGeneral(generalText()).list;
    this.draw();
  }
  /** 제품 탭을 다시 그릴 때 */
  redraw(): void {
    if (!this.el.contains(document.activeElement)) this.draw();
  }

  // ───────────────────────── 면 ─────────────────────────

  /** 바디 하나와 그 부품. 면 표가 없으면 null */
  private body(id: string): Body1 | null {
    const { d } = this;
    const [mesh, table] = [meshById(d.scene, id), d.faces!.tables[d.faces!.tableOf.get(id) ?? -1]];
    if (!mesh || !table) return null;
    const node = (this.seats ??= seatsOf(d.products)).get(id) ?? id;
    if (!this.parts.has(node)) this.parts.set(node, String(this.parts.size));
    return { mesh, table, part: this.parts.get(node)! };
  }
  /** 고른 면을 파일의 자리에서 다시 읽는다(움직이거나 벌려 둔 부품도 제자리의 값으로) */
  private read(p: Pick<FacePick, 'meshId' | 'face' | 'file'>): Seen | null {
    const b = this.body(p.meshId);
    const x = b && readFace(b, p.face, this.d.faces!.kinds);
    return x && { ...x, ...(p.file ? { file: p.file } : {}) };
  }
  private add(): void {
    const { d } = this;
    const list = d.faceSel.length ? d.faceSel.map((x) => x.face) : d.face ? [d.face] : [];
    if (!list.length) return this.complain('3D에서 면을 고른 뒤 누르십시오. 여러 면을 차례로 골라 한꺼번에 더할 수도 있습니다.');
    const got = list.map((x) => this.read(x));
    if (got.includes(null)) return this.complain('평면 · 원기둥 · 구만 사슬에 넣을 수 있습니다.');
    const last = this.picks[this.picks.length - 1];
    const fresh = (got as Seen[]).filter((x, i) => i > 0 || x.use.id !== last?.use.id);
    if (!fresh.length) return this.complain('바로 앞에 더한 면입니다. 다음 면을 고르십시오.');
    this.push(fresh);
  }
  private push(list: readonly Seen[]): void {
    this.picks.push(...list);
    this.draw();
    this.host.say?.(`면 ${fmtCount(this.picks.length)}개`);
  }
  /** 사슬의 끝에서 맞닿은 면을 따라 갈 수 있는 데. 가려진 면을 고르려고 숨긴 부품도 본다 */
  private next(): Next[] {
    const { d, picks } = this;
    const way = wayOf(picks.map((p) => p.use), this.way);
    if (!way) return [];
    // 면을 고를 때마다 탭이 다시 그려진다: 사슬이 그대로면 다시 찾지 않는다
    const key = `${this.way} ${picks.map((p) => p.use.id).join()}`;
    if (this.known?.key !== key) this.known = { key, list: nextFaces(d.scene.meshes.flatMap((m) => this.body(m.id) ?? []), picks, way, d.faces!.kinds, 20 * 10 ** -this.places, this.way === 'out') };
    return this.known.list;
  }
  private known: { key: string; list: Next[] } | null = null;
  private complain(why: string): void {
    this.wrong.textContent = why;
    this.wrong.hidden = false;
  }
  private name(i: number): string {
    return placeName(this.d, this.picks[i]!.mesh);
  }

  // ───────────────────────── 셈 ─────────────────────────

  /** 그 치수에 붙은 파일의 공차: 두 면(지름은 한 면)을 가리키고 공칭이 형상과 맞는 것만 */
  private fromFile(l: Link): Pick<Set1, 'tol' | 'nominal'> {
    const { d } = this;
    const ids = l.faces.map((i) => this.picks[i]!);
    for (const x of d.pmi.semantic) {
      const s = x.spec;
      if (x.kind !== 'dimension' || !s?.nominal || s.unit !== this.unit || !ids.every((f) => x.faces?.includes(f.stepId) && x.file === f.file)) continue;
      const n = dec(s.nominal);
      if (!n) continue;
      const near = (v: Dec): boolean => Math.abs(Number(show(v)) - Number(show(n))) <= Math.max(0.5 * 10 ** -n.s, 10 ** -this.places) * 1.0001;
      if (l.what === 'length' ? near(l.nominal) || (l.slant && near(l.slant.straight)) : l.what === 'diameter' && near(l.nominal)) return { tol: tolOf(x), nominal: n };
    }
    return {};
  }
  private setOf(l: Link): Set1 {
    let s = this.sets.get(l.key);
    if (!s) {
      const file = this.fromFile(l);
      // 파일의 치수가 곧은 거리에 붙었으면 그렇게 잰다
      const straight = !!l.slant && !!file.nominal && Math.abs(Number(show(minus(file.nominal, l.slant.straight)))) < Math.abs(Number(show(minus(file.nominal, l.slant.along))));
      this.sets.set(l.key, (s = { ...file, ...(straight ? { straight } : {}) }));
    }
    return s;
  }
  /** 다시 셈한다. tell이면 사람이 값을 바꾼 것이라 새 범위를 읽어 준다 */
  private count(tell = false): void {
    const c = this.chain!;
    const sets = c.links.map((l) => this.setOf(l));
    const told = c.links.map((l, i) => tellLink(l, sets[i], this.unit, this.general));
    const s = stackOf(c, told);
    this.lines.forEach((put, i) => put(told[i]!, s));
    const say = this.result(c, told, s, gotOf(told, sets));
    if (tell) this.host.say?.(say);
  }

  // ───────────────────────── 그리기 ─────────────────────────

  private long(v: Dec): string {
    return `${shown(v, this.places + 1)}${this.unit ? ` ${this.unit}` : ''}`;
  }
  private button(text: string, act: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, text) as HTMLButtonElement;
    b.addEventListener('click', act);
    return b;
  }
  /** 글 칸. set은 틀린 까닭을 돌려주고, 틀린 글은 칸에 그대로 둔다 */
  private field(label: string, value: string, set: (v: string) => string | null, hint = '', full = ''): HTMLElement {
    const x = h('input', { type: 'text', class: 'dlg-input', value, autocomplete: 'off', spellcheck: 'false', ...(hint ? { placeholder: hint } : {}), ...(full ? { 'aria-label': full } : {}) }) as HTMLInputElement;
    x.addEventListener('change', () => {
      const why = set(x.value);
      this.wrong.hidden = !why;
      if (why) {
        // 까닭은 그 칸 밑에
        this.wrong.textContent = why;
        x.closest('.insp-in, .fit-limits')?.after(this.wrong);
      }
      x.toggleAttribute('aria-invalid', !!why);
      if (!why) this.count(true);
    });
    return h('label', { class: 'fit-field' }, h('span', {}, label), x);
  }
  private check(on: boolean, text: string, set: (on: boolean) => void): HTMLElement {
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => {
      set(box.checked);
      this.count(true);
    });
    return h('label', { class: 'check' }, box, h('span', {}, text));
  }
  /** 그 면들로 간다 */
  private go(list: readonly Seen[], label: string): void {
    const by = new Map<string, number[]>();
    for (const { mesh, face } of list) by.set(mesh, [...(by.get(mesh) ?? []), face]);
    this.host.showFaces(by, label);
  }
  private jump(label: string, faces: readonly Seen[], ...nodes: (Node | string)[]): HTMLElement {
    const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, title: '누르면 그 면들을 강조합니다.' }, ...nodes);
    b.addEventListener('click', () => this.go(faces, label));
    return b;
  }
  private draw(): void {
    const { picks } = this;
    this.wrong.hidden = true;
    const got = chainOf(picks.map((p) => p.use), this.way, this.places);
    this.chain = 'fault' in got ? null : got;
    this.lines = [];
    const rows = picks.map((p, i) => {
      const f = p.use;
      const what = f.kind === 'plane' ? faceKindLabel('plane') : f.inner ? '구멍' : faceKindLabel(p.round!);
      return h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, this.jump(`사슬의 면 ${i + 1}`, [p], h('b', { class: 'num insp-no' }, String(i + 1)), ' ', h('span', {}, this.name(i))), h('span', { class: 'chip dim-chip' }, h('span', {}, what), ` #${p.stepId}`)));
    });
    const drop = this.button('마지막 면 빼기', () => { this.picks.pop(); this.draw(); });
    const clear = this.button('모두 지우기', () => { this.picks = []; this.draw(); });
    drop.disabled = clear.disabled = !picks.length;
    const way = h('select', { class: 'dlg-select' }, ...([['auto', '평면에 수직'], ['out', '평면에 수직 · 바깥 길이'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']] as const).map(([v, text]) => h('option', { value: v }, text))) as HTMLSelectElement;
    way.value = this.way;
    way.addEventListener('change', () => {
      this.way = way.value as Way;
      this.draw();
      this.el.querySelector('select')?.focus({ preventScroll: true });
    });
    const kids: HTMLElement[] = [
      h('h2', {}, '공차 쌓기'),
      hintLine('틈을 이루는 한 면에서 시작해, 그 부품의 맞닿은 면, 다음 부품의 맞닿은 면 … 틈의 건너편 면까지 차례로 고르고 더하십시오. 가려진 면은 앞의 부품을 숨기고 고르십시오.'),
      ...(rows.length ? [h('div', { role: 'list', 'aria-label': '지나는 면' }, ...rows)] : []),
      h('div', { class: 'tree-tools' }, this.button('고른 면 더하기', () => this.add(), '3D에서 고른 면을 사슬의 끝에 잇습니다'), drop, clear),
      ...(picks.length ? [h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, h('span', {}, '틈을 재는 방향'), way))] : []),
      this.wrong,
      ...this.offers(),
    ];
    if ('fault' in got) kids.push(h('p', { class: 'hint', role: 'status' }, h('span', {}, FAULTS[got.fault]), ...(got.face === undefined ? [] : [' ', h('b', { class: 'num' }, String(got.face + 1)), ' ', h('span', {}, this.name(got.face))])));
    else {
      kids.push(h('h3', { class: 'fit-kind' }, '치수와 공차'), h('div', { role: 'list', 'aria-label': '치수와 공차' }, ...got.links.map((l) => this.row(l))));
      const need = (label: string, key: 'min' | 'max'): HTMLElement =>
        this.field(label, this.need[key] ? show(this.need[key]!) : '', (v) => {
          const n = one(v, this.unit);
          if (n === undefined) return '요구하는 틈은 수로 넣으십시오. 비우면 가리지 않습니다.';
          const next = { ...this.need, [key]: n };
          if (next.min && next.max && cmp(next.min, next.max) > 0) return '틈의 최소가 최대보다 큽니다.';
          this.need = next;
          return null;
        });
      kids.push(h('h3', { class: 'fit-kind' }, '틈'), h('div', { class: 'fit-limits', role: 'group', 'aria-label': '요구하는 틈' }, need('요구하는 틈 최소', 'min'), need('요구하는 틈 최대', 'max')), this.check(this.soft, '제곱합으로 셈한 범위도 보기', (on) => (this.soft = on)), this.out);
    }
    const close = this.button('닫기', () => this.gone(), '공차 쌓기를 닫습니다. 고른 면과 넣은 공차는 지워집니다.');
    this.el.replaceChildren(...kids, h('div', { class: 'tree-tools' }, close));
    if (this.chain) this.count();
  }
  /** 이어질 수 있는 면들의 줄: 이름을 누르면 그 면들을 강조하고, 더하기를 누르면 사슬에 잇는다 */
  private offers(): HTMLElement[] {
    const list = this.picks.length ? this.next() : [];
    if (!list.length) return [];
    const { d } = this;
    const row = (x: Next): HTMLElement => {
      const name = (q: Seen): (Node | string)[] => [h('span', {}, placeName(d, q.mesh)), ` #${q.stepId}`];
      const plus = this.button('사슬에 더하기', () => this.push(x.faces), '이 면을 사슬의 끝에 잇습니다');
      return h('div', { role: 'listitem', class: 'prop-row' }, this.jump(`이어지는 면 ${x.faces.map((q) => `#${q.stepId}`).join(' → ')}`, x.faces, ...x.faces.flatMap((q, i) => (i ? [' → ', ...name(q)] : name(q))), ...(x.end ? [' · ', h('span', {}, '틈의 건너편')] : [])), plus);
    };
    return [h('h3', { class: 'fit-kind' }, '이어지는 면'), hintLine('마지막 면의 부품에서 다른 부품과 맞닿은 면입니다. 두 부품 사이에 숨은 면은 여기서 더하십시오.'), ...growList(list, this.grown, 20, list, h('div', { role: 'list', 'aria-label': '이어지는 면' }), row, (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`)];
  }
  /** 치수 하나: 어느 면 사이인지 · 공칭 · 공차와 잰 값의 칸 · 틈을 흔드는 만큼 */
  private row(l: Link): HTMLElement {
    const s = this.setOf(l);
    const label = this.title(l);
    const chip = h('span', { class: 'chip dim-chip num' });
    const under = h('div', { class: 'vol-line' });
    const i = this.lines.length;
    this.lines.push((t, x) => {
      const sign = l.what === 'length' ? (l.share.n < 0n ? '−' : '+') : l.what === 'diameter' ? 'Ø' : '';
      chip.textContent = `${sign}${shown(t.nominal, this.places)}`;
      const moved = this.chain!.loose.some((j) => j.hole === i || j.pin === i);
      const bits = [FROM[t.from ?? ((s.own === undefined ? s.tol : s.own)?.ref ? 'ref' : 'none')]!, ...(x.spread[i]!.n ? [`틈을 ${this.long(x.spread[i]!)} 흔듦`] : []), ...(l.what === 'diameter' ? [moved && !l.share.n ? '떠 있는 끼움의 지름' : '지름의 반만큼 듦'] : []), ...(l.slant && s.straight ? [`비스듬한 ${this.host.fmt.num(l.slant.angle, 2)}°의 몫만큼 듦`] : [])];
      under.replaceChildren(...bits.flatMap((b, k) => (k ? [' · ', h('span', {}, b)] : [h('span', {}, b)])));
    });
    const tol = this.field('공차', tolText(s.own === undefined ? s.tol : s.own), (v) => {
      const t = readTol(v, 'size');
      if (t === undefined) return '공차를 읽지 못했습니다. ±0.1 · +0.1/-0.05 · 24.9 ~ 25.1처럼 적으십시오.';
      if (t === null && !s.tol) delete s.own;
      else s.own = t;
      return null;
    }, '±0.1', `치수 ${label.short} 공차`);
    const got = this.field('잰 값', s.got ? show(s.got) : '', (v) => {
      const n = one(v, this.unit);
      if (n === undefined) return `잰 값을 읽지 못했습니다: ${v.trim()}`;
      if (n) s.got = n;
      else delete s.got;
      return null;
    }, '', `치수 ${label.short} 잰 값`);
    const how = l.slant && this.check(!!s.straight, `두 축을 곧게 잰 ${this.long(l.slant.straight)}에 붙은 공차`, (on) => (s.straight = on));
    return h('div', { role: 'listitem' }, h('div', { class: 'prop-row has-vol' }, this.jump(label.long, l.faces.map((i) => this.picks[i]!), ...label.nodes), chip), h('div', { class: 'insp-in' }, tol, got), ...(how ? [how] : []), under);
  }
  /** 치수의 이름: 부품과 면의 차례 */
  private title(l: Link): { short: string; long: string; nodes: (Node | string)[] } {
    const no = l.faces.map((i) => i + 1).join(' → ');
    const what = l.what === 'length' ? '' : l.what === 'coaxial' ? '두 축의 어긋남' : this.picks[l.faces[0]!]!.use.inner ? '구멍 지름' : '바깥 지름';
    const name = this.name(l.faces[0]!);
    return { short: no, long: `사슬의 치수 ${no}`, nodes: [h('b', { class: 'num' }, no), ' ', h('span', {}, name), ...(what ? [' ', h('span', {}, what)] : [])] };
  }

  private result(c: Chain, told: readonly Told[], s: Stack, got: Told[] | null): string {
    const kids: HTMLElement[] = [];
    const span = (lo: Dec, hi: Dec): string => (cmp(lo, hi) ? `${this.long(lo)} ~ ${this.long(hi)}` : this.long(lo));
    const num = (v: number): Dec => dec(v.toFixed(this.places + 1))!;
    /** 범위 한 줄과, 요구에 모자란 것 */
    const line = (label: string, lo: Dec, hi: Dec): string => {
      const { low, high } = lack({ lo, hi }, this.need);
      const bad = [...(low ? [`가장 작을 때 요구보다 ${this.long(low)} 작습니다`] : []), ...(high ? [`가장 클 때 요구보다 ${this.long(high)} 큽니다`] : []), ...(!low && !high && lo.n < 0n ? [`가장 작을 때 ${this.long({ n: -lo.n, s: lo.s })} 겹칩니다`] : [])];
      const fine = !bad.length && (this.need.min || this.need.max) ? ['요구하는 틈을 지킵니다'] : [];
      const text = span(lo, hi);
      kids.push(h('p', { class: `move-say${bad.length ? ' bad' : ''}` }, h('span', {}, label), ' ', h('b', { class: 'num' }, text), ...[...bad, ...fine].flatMap((b) => [' · ', h('span', {}, b)])));
      return [text, ...bad, ...fine].join(' · ');
    };
    kids.push(h('p', { class: 'move-say' }, h('span', {}, '공칭'), ' ', h('b', { class: 'num' }, this.long(s.nominal))));
    const say = line('가장 나쁠 때', s.worst.lo, s.worst.hi);
    if (this.soft) {
      line('제곱합', num(s.rss.lo), num(s.rss.hi));
      kids.push(hintLine('제곱합은 치수들이 서로 상관없이, 저마다 한계의 가운데에 가장 많이 몰려 나온다고 볼 때의 범위입니다. 치수마다 한계가 ±3σ이면 1000개 가운데 997개쯤이 이 안에 듭니다. 떠 있는 끼움은 끝까지 밀린 것으로 봅니다.'));
    }
    if (got) {
      const m = stackOf(c, got);
      line('잰 값으로', m.worst.lo, m.worst.hi);
      const rest = c.links.length - c.links.filter((l) => this.setOf(l).got).length;
      if (rest) kids.push(hintLine(`재지 않은 치수 ${fmtCount(rest)}개는 공차의 범위로 셈했습니다.`));
    }
    // ── 말해야 할 것 ──
    if (this.way === 'auto' && s.nominal.n < 0n) kids.push(hintLine('끝 면이 첫 면의 뒤쪽에 있습니다. 등진 두 면 사이의 길이를 재려면 방향에서 「바깥 길이」를 고르십시오.'));
    const open = told.filter((t) => t.from === null || t.from === 'half').length;
    if (open) kids.push(hintLine(`공차가 없는 치수 ${fmtCount(open)}개는 흔들리지 않는 것으로 셈했습니다. 실제 틈은 이 범위보다 더 흔들립니다.`));
    if (c.loose.length) kids.push(hintLine(`구멍에 끼운 ${fmtCount(c.loose.length)}곳은 두 지름의 차의 반만큼 어느 쪽으로든 밀릴 수 있는 것으로 셈했습니다.`));
    for (const a of c.apart) kids.push(hintLine(h('b', { class: 'num' }, a.faces.map((i) => i + 1).join(' ↔ ')), ' ', h('span', {}, a.off > 0 ? `형상에서는 ${this.long(num(a.off))} 떨어져 있습니다. 맞닿은 것으로 셈했습니다.` : `형상에서는 ${this.long(num(-a.off))} 겹쳐 있습니다. 맞닿은 것으로 셈했습니다.`)));
    for (const a of c.loose) if (Math.abs(a.off) > 2 * 10 ** -this.places) kids.push(hintLine(h('b', { class: 'num' }, a.faces.map((i) => i + 1).join(' ↔ ')), ' ', h('span', {}, `형상에서는 축이 구멍의 가운데에서 ${this.long(num(Math.abs(a.off)))} 벗어나 있습니다. 가운데 있는 것으로 셈했습니다.`)));
    const straight = num(c.measured);
    if (Math.abs(Number(show(minus(s.nominal, straight)))) > (told.length + 1) * 10 ** -this.places) kids.push(hintLine(`형상에서 바로 잰 틈은 ${this.long(straight)}입니다.`));
    // ── 몫 ──
    const all = minus(s.worst.hi, s.worst.lo);
    const items = [
      ...c.links.map((l, i) => ({ w: s.spread[i]!, nodes: this.title(l).nodes })),
      ...c.loose.map((x, j) => ({ w: s.floats[j]!, nodes: [h('b', { class: 'num' }, x.faces.map((i) => i + 1).join(' ↔ ')), ' ', h('span', {}, '끼움이 떠 있는 만큼')] as (Node | string)[] })),
    ].filter((x) => x.w.n !== 0n).sort((a, b) => cmp(b.w, a.w));
    if (items.length && all.n > 0n) {
      const total = Number(show(all));
      kids.push(h('h3', { class: 'fit-kind' }, '틈을 크게 흔드는 차례'), h('div', { role: 'list', 'aria-label': '틈을 크게 흔드는 차례' }, ...items.map((x) => h('div', { role: 'listitem', class: 'prop-row' }, h('span', {}, ...x.nodes), h('span', { class: 'num' }, `${this.long(x.w)} · ${this.host.fmt.num((Number(show(x.w)) / total) * 100, 1)}%`)))));
    }
    this.out.replaceChildren(...kids);
    return say;
  }
}

/** 칸의 글 → 수 하나. 비었으면 null, 읽지 못하면 undefined */
function one(text: string, unit: string): Dec | null | undefined {
  const l = readCell(text, { nominal: null, unit });
  if (!l.length) return null;
  return l.length === 1 && 'd' in l[0]! ? plus(l[0].d, ZERO) : undefined;
}
