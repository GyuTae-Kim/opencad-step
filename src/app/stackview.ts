/**
 * 공차 쌓기(599차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 틈을 이루는 한 면에서 시작해 부품을 하나씩 건너며 면을 차례로 고르면 치수의 사슬이 되고, 치수마다 넣은 공차로
 * 틈이 가장 작을 때와 클 때, 무엇이 가장 크게 흔드는지를 보인다. 셈은 stack.ts가 한다.
 *
 * - 공칭은 형상에서 재고, 공차는 사용자가 넣은 것 · 파일에 적힌 것(PMI) · 검사표에 넣어 둔 일반 공차의 차례로 쓴다. 없으면 비워 두고 그 수를 말한다
 * - 앱이 정하지 않는 것: 어느 면을 지날지, 공차의 값, 제곱합을 써도 되는지
 * - 600차: 사슬은 3D에 번호와 화살표로 보인다. 이름을 붙이면 이 브라우저에 남아(stackkeep.ts) 같은 파일이나 고친 파일에서 다시 연다. 잰 값은 검사표에서 가져올 수 있고(stackgot.ts), 저장은 그때 받는 조각(stackpaper.ts)이 한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { V3 } from '../math';
import { kindRows } from './bom';
import { meshById, type StepDoc } from './doc';
import { h, once } from './dom';
import type { SetHost } from './drawset';
import { faceKindLabel, type FacePick } from './faces';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { uiTranslate } from './i18n';
import { cmp, type Dec, dec, type General, minus, plus, readCell, readGeneral, readTol, show, type Sheet, tolText } from './inspect';
import { PLACES, tolOf, UNIT } from './inspectfind';
import { generalText, keptSheets } from './inspectstore';
import type { FindHost } from './findgroup';
import type { PanelHost } from './panel';
import { errorText, failReason } from './protocol';
import { growList, pairKeys, placeName } from './panelview';
import { screenLanguage } from './display';
import { seatsOf } from './seats';
import { ownPoint } from './setjob';
import { type Chain, chainOf, type Fault, type Link, type Set1, shown, type Stack, stackOf, tellLink, type Told, type Way, wayOf } from './stack';
import { type Body1, corners, type Next, nextFaces, readFace, type Seen } from './stackface';
import { type End, seatOf, valueAt } from './stackgot';
import { dropStack, findFaces, keepStack, keptFace, type KeptStack, keptStacks } from './stackkeep';
import type { StackSource } from './stackpaper';
import { middle } from './stackpic';
import { fromText, longText, type Report, reportOf, sizeTol } from './stacksay';

export type StackHost = PanelHost & Partial<Pick<FindHost, 'fail' | 'saveDxf'>> & Partial<Pick<SetHost, 'surfacesOf'>>;

const FAULTS: Readonly<Record<Fault, string>> = {
  few: '면을 둘 이상 더하면 셈합니다.',
  way: '틈을 재는 방향을 고르십시오. 평면이 없는 사슬은 방향을 스스로 정하지 못합니다.',
  skew: '틈의 방향에 수직인 평면이나, 축이 그 방향에 수직인 원기둥만 지날 수 있습니다. 맞지 않는 면:',
  round: '두 원기둥이 구멍과 축의 짝이 아닙니다. 사이에 끼운 부품의 면을 빠뜨렸을 수 있습니다. 맞지 않는 면:',
  bore: '평면과 구멍은 서로 닿지 않습니다. 사이에 끼운 부품의 면을 빠뜨렸을 수 있습니다. 맞지 않는 면:',
  back: '앞 면과 마주 보지 않는 면입니다. 건너편 부품에서 맞닿은 면을 고르십시오. 맞지 않는 면:',
};
const ZERO: Dec = { n: 0n, s: 0 };
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class StackView {
  readonly el = h('section', { class: 'prop-group stk' });
  private picks: Seen[] = [];
  private way: Way = 'auto';
  private readonly sets = new Map<string, Set1>();
  private need: { min: Dec | null; max: Dec | null } = { min: null, max: null };
  private soft = false;
  private chain: Chain | null = null;
  /** 지금의 답(저장할 때와 3D의 글) */
  private told: { told: Told[]; stack: Stack; report: Report } | null = null;
  private tags = true;
  /** 붙인 이름과, 열거나 가져온 뒤에 할 말 */
  private name1 = '';
  private news: string[] = [];
  /** 검사표의 몇째 시료를 가져올지와 시료의 이름들 */
  private sample = 0;
  private samples: string[] = [];
  private general: General[] = [];
  /** 치수마다 셈이 바뀌면 고쳐 적을 줄 */
  private lines: ((t: Told, s: Stack) => void)[] = [];
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly out = h('div', {});
  private readonly parts = new Map<object | string, string>();
  private seats: ReturnType<typeof seatsOf> | null = null;
  private readonly grown = new WeakMap<object, number>();
  readonly unit: string;
  readonly places: number;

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

  // ───────────────────────── 3D의 화살표 ─────────────────────────

  get tagged(): boolean {
    return this.tags && this.picks.length > 0;
  }
  /** 고른 면의 번호와 치수마다의 화살표, 그리고 틈(뷰어 조각의 holeMarks가 함께 건다). 움직이거나 벌려 둔 부품은 옮겨 그린 자리에 */
  marks(v: Viewer3d): Annotation3d[] {
    if (!this.tagged) return [];
    const { picks, chain: c } = this;
    const on = (p: V3): boolean => !!v.project(p)?.onScreen;
    const put = (p: V3, id: string): V3 => {
      const M = v.itemLook(id)?.matrix;
      return M ? ([0, 1, 2].map((k) => M[k]! * p[0] + M[k + 4]! * p[1] + M[k + 8]! * p[2] + M[k + 12]!) as V3) : p;
    };
    /** 번호를 붙일 점: 평면은 그 면 위, 둥근 면은 축 위에서 그 면의 가운데 */
    const spots = picks.map((p): V3 => {
      const b = this.body(p.mesh);
      const m = b ? middle(corners(b, p.face)) : p.use.at;
      if (p.use.kind === 'plane') return m;
      const { at, dir } = p.use;
      const s = dir ? dot([m[0] - at[0], m[1] - at[1], m[2] - at[2]], dir) : 0;
      return dir ? [at[0] + dir[0] * s, at[1] + dir[1] * s, at[2] + dir[2] * s] : at;
    });
    const seen = (i: number): boolean => this.host.isVisible(picks[i]!.mesh);
    const out: Annotation3d[] = [];
    picks.forEach((p, i) => {
      const a = put(spots[i]!, p.mesh);
      // 지름은 그 면의 번호 곁에
      const k = c?.links.findIndex((l) => l.what === 'diameter' && l.faces[0] === i) ?? -1;
      if (seen(i) && on(a)) out.push({ kind: 'point', a, label: `${i + 1}${k < 0 ? '' : ` Ø${this.size(k)}`}` });
    });
    if (!c || !this.told) return out;
    const w = c.way;
    const line = (i: number, j: number, long: number, label: string, m: string, n: string): void => {
      const from = spots[i]!;
      const [a, b] = [put(from, m), put([from[0] + w[0] * long, from[1] + w[1] * long, from[2] + w[2] * long], n)];
      if (seen(i) && seen(j) && (on(a) || on(b))) out.push({ kind: 'distance', a, b, label });
    };
    c.links.forEach((l, k) => {
      const [i, j] = l.faces;
      if (l.what === 'length') line(i!, j!, dot(picks[j!]!.use.at, w) - dot(picks[i!]!.use.at, w), `${i! + 1} → ${j! + 1}  ${this.size(k)}`, picks[i!]!.mesh, picks[i!]!.mesh);
    });
    const last = picks.length - 1;
    // 틈은 끝 면에서 첫 면 쪽으로
    if (Math.abs(c.measured) > 0) line(last, 0, dot(picks[0]!.use.at, w) - dot(picks[last]!.use.at, w), `${uiTranslate('틈', screenLanguage())} ${this.told.report.lines[0]!.text}`, picks[last]!.mesh, picks[0]!.mesh);
    return out;
  }
  /** 치수의 공칭과 공차의 글 */
  private size(k: number): string {
    const s = this.setOf(this.chain!.links[k]!);
    const tol = tolText(s.own === undefined ? s.tol : s.own);
    return `${shown(this.told?.told[k]?.nominal ?? this.chain!.links[k]!.nominal, this.places)}${sizeTol(tol)}`;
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
    this.news = [];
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
    const report = reportOf(c, told, sets, s, { unit: this.unit, places: this.places, way: this.way, soft: this.soft, need: this.need });
    this.told = { told, stack: s, report };
    this.lines.forEach((put, i) => put(told[i]!, s));
    this.result(c, s, report);
    this.host.drawMarks();
    const first = report.lines[0]!;
    if (tell) this.host.say?.([first.text, ...first.bad, ...first.fine].join(' · '));
  }

  // ───────────────────────── 그리기 ─────────────────────────

  private long(v: Dec): string {
    return longText(v, this);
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
    this.told = null;
    this.lines = [];
    const rows = picks.map((p, i) => {
      const f = p.use;
      const what = f.kind === 'plane' ? faceKindLabel('plane') : f.inner ? '구멍' : faceKindLabel(p.round!);
      return h('div', { role: 'listitem' }, h('div', { class: 'prop-row' }, this.jump(`사슬의 면 ${i + 1}`, [p], h('b', { class: 'num insp-no' }, String(i + 1)), ' ', h('span', {}, this.name(i))), h('span', { class: 'chip dim-chip' }, h('span', {}, what), ` #${p.stepId}`)));
    });
    const drop = this.button('마지막 면 빼기', () => { this.picks.pop(); this.news = []; this.draw(); });
    const clear = this.button('모두 지우기', () => { this.picks = []; this.news = []; this.draw(); });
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
      ...(this.news.length ? [h('p', { class: 'hint insp-news', role: 'status' }, ...this.news.flatMap((t, i) => [...(i ? [' · '] : []), h('span', {}, t)]))] : []),
      ...(rows.length ? [h('div', { role: 'list', 'aria-label': '지나는 면' }, ...rows)] : [this.shelf()]),
      h('div', { class: 'tree-tools' }, this.button('고른 면 더하기', () => this.add(), '3D에서 고른 면을 사슬의 끝에 잇습니다'), drop, clear),
      ...(picks.length ? [h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, h('span', {}, '틈을 재는 방향'), way))] : []),
      this.wrong,
      ...this.offers(),
    ];
    if ('fault' in got) kids.push(h('p', { class: 'hint', role: 'status' }, h('span', {}, FAULTS[got.fault]), ...(got.face === undefined ? [] : [' ', h('b', { class: 'num' }, String(got.face + 1)), ' ', h('span', {}, this.name(got.face))])));
    else {
      kids.push(h('h3', { class: 'fit-kind' }, '치수와 공차'), this.taker(), h('div', { role: 'list', 'aria-label': '치수와 공차' }, ...got.links.map((l) => this.row(l))));
      const need = (label: string, key: 'min' | 'max'): HTMLElement =>
        this.field(label, this.need[key] ? show(this.need[key]!) : '', (v) => {
          const n = one(v, this.unit);
          if (n === undefined) return '요구하는 틈은 수로 넣으십시오. 비우면 가리지 않습니다.';
          const next = { ...this.need, [key]: n };
          if (next.min && next.max && cmp(next.min, next.max) > 0) return '틈의 최소가 최대보다 큽니다.';
          this.need = next;
          return null;
        });
      kids.push(h('h3', { class: 'fit-kind' }, '틈'), h('div', { class: 'fit-limits', role: 'group', 'aria-label': '요구하는 틈' }, need('요구하는 틈 최소', 'min'), need('요구하는 틈 최대', 'max')), this.check(this.soft, '제곱합으로 셈한 범위도 보기', (on) => (this.soft = on)), this.out, this.files(), this.shelf());
    }
    const close = this.button('닫기', () => this.gone(), '공차 쌓기를 닫습니다. 기억하지 않은 면과 공차는 지워집니다.');
    this.el.replaceChildren(...kids, h('div', { class: 'tree-tools' }, close));
    if (this.chain) this.count();
    else this.host.drawMarks();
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
      const bits = [fromText(t, s), ...(x.spread[i]!.n ? [`틈을 ${this.long(x.spread[i]!)} 흔듦`] : []), ...(l.what === 'diameter' ? [moved && !l.share.n ? '떠 있는 끼움의 지름' : '지름의 반만큼 듦'] : []), ...(l.slant && s.straight ? [`비스듬한 ${this.host.fmt.num(l.slant.angle, 2)}°의 몫만큼 듦`] : [])];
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

  private result(c: Chain, s: Stack, { lines, notes, shares }: Report): void {
    const kids: HTMLElement[] = [h('p', { class: 'move-say' }, h('span', {}, '공칭'), ' ', h('b', { class: 'num' }, this.long(s.nominal)))];
    for (const { label, text, bad, fine, hint } of lines) {
      kids.push(h('p', { class: `move-say${bad.length ? ' bad' : ''}` }, h('span', {}, label), ' ', h('b', { class: 'num' }, text), ...[...bad, ...fine].flatMap((b) => [' · ', h('span', {}, b)])));
      if (hint) kids.push(hintLine(hint));
    }
    for (const n of notes) kids.push(n.faces ? hintLine(h('b', { class: 'num' }, n.faces), ' ', h('span', {}, n.text)) : hintLine(n.text));
    const named = (x: Report['shares'][number]): (Node | string)[] => (x.link === undefined ? [h('b', { class: 'num' }, c.loose[x.loose!]!.faces.map((i) => i + 1).join(' ↔ ')), ' ', h('span', {}, '끼움이 떠 있는 만큼')] : this.title(c.links[x.link]!).nodes);
    if (shares.length) kids.push(h('h3', { class: 'fit-kind' }, '틈을 크게 흔드는 차례'), h('div', { role: 'list', 'aria-label': '틈을 크게 흔드는 차례' }, ...shares.map((x) => h('div', { role: 'listitem', class: 'prop-row' }, h('span', {}, ...named(x)), h('span', { class: 'num' }, `${this.long(x.w)} · ${this.host.fmt.num(x.part * 100, 1)}%`)))));
    this.out.replaceChildren(...kids);
  }

  // ───────────────────────── 저장 ─────────────────────────

  private files(): HTMLElement {
    const tags = h('input', { type: 'checkbox' }) as HTMLInputElement;
    tags.checked = this.tags;
    tags.addEventListener('change', () => {
      this.tags = tags.checked;
      this.host.drawMarks();
    });
    const out = (text: string, what: 'pdf' | 'xlsx' | 'csv'): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'btn small' }, text) as HTMLButtonElement;
      b.addEventListener('click', once(() => this.save(what)));
      return b;
    };
    return h('div', {}, h('label', { class: 'check' }, tags, h('span', {}, '3D에 화살표 보이기')), h('div', { class: 'tree-tools' }, out('그림과 표 PDF로 저장', 'pdf'), out('엑셀로 저장', 'xlsx'), out('CSV로 저장', 'csv')));
  }
  private save(what: 'pdf' | 'xlsx' | 'csv'): void {
    const { d, host, chain, told: t } = this;
    if (!chain || !t) return;
    const need = [this.need.min && `≥ ${this.long(this.need.min)}`, this.need.max && `≤ ${this.long(this.need.max)}`].filter(Boolean).join(' · ');
    // 셈하는 사이 고친 것이 섞이지 않게 지금의 것을 떠 둔다
    const s: StackSource = {
      d, name: this.name1, picks: [...this.picks], parts: this.picks.map((_, i) => this.name(i)), bodies: d.scene.meshes.flatMap((m) => this.body(m.id) ?? []), chain,
      told: t.told, sets: chain.links.map((l) => ({ ...this.setOf(l) })), stack: t.stack, report: t.report, unit: this.unit, places: this.places, need,
    };
    void import('./stackpaper').catch(host.fail?.('공차 쌓기 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.stack !== this) return;
      try {
        const file = what === 'csv' ? m.stackCsv(s) : what === 'xlsx' ? await m.stackXlsx(s) : m.stackPdf(s, (await host.surfacesOf?.(d)) ?? null);
        if (d.stack === this) await host.saveDxf?.(file);
      } catch (e) {
        if (d.stack === this) host.toast?.([`공차 쌓기를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }
  // ───────────────────────── 기억하기 ─────────────────────────

  /** 이름을 붙여 남기는 칸과, 이 파일(이나 같은 부품이 든 다른 판)에 남긴 사슬들 */
  private shelf(): HTMLElement {
    const { d } = this;
    const have = new Set(d.scene.meshes.map((m) => placeName(d, m.id)));
    const list = keptStacks().filter((k) => k.file === d.name || k.faces.every((f) => have.has(f.name)));
    const kids: HTMLElement[] = [];
    if (this.chain) {
      const x = h('input', { type: 'text', class: 'dlg-input', value: this.name1, autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
      const keep = this.button('기억하기', () => {
        const name = x.value.trim();
        if (!name) {
          this.wrong.textContent = '사슬의 이름을 적은 뒤 누르십시오.';
          this.wrong.hidden = false;
          return x.closest('.fit-limits')?.after(this.wrong);
        }
        this.keep(name);
      }, '면과 공차를 이 이름으로 남깁니다. 같은 이름이 있으면 바꿔 적습니다.');
      kids.push(h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, h('span', {}, '사슬 이름'), x), keep));
    }
    if (list.length)
      kids.push(...growList(d, this.grown, 20, list, h('div', { role: 'list', 'aria-label': '기억한 사슬' }), (k) => {
        const open = this.button('열기', () => this.recall(k));
        open.setAttribute('aria-label', `${k.name} 열기`);
        const drop = this.button('지우기', () => {
          if (!drop.dataset.sure) {
            drop.dataset.sure = '1';
            drop.textContent = '정말 지우기';
            return;
          }
          dropStack(k.key);
          this.draw();
        });
        drop.addEventListener('blur', () => {
          delete drop.dataset.sure;
          drop.textContent = '지우기';
        });
        return h('div', { role: 'listitem', class: 'prop-row' }, h('span', {}, fileSpan(k.name), ...(k.file === d.name ? [] : [' · ', h('span', { class: 'hint' }, fileSpan(k.file))])), h('span', { class: 'tree-tools' }, open, drop));
      }, (n) => `그 밖 ${fmtCount(list.length - n)}줄은 목록에 넣지 않았습니다.`));
    if (!kids.length) return h('div', {});
    return h('div', {}, h('h3', { class: 'fit-kind' }, '기억한 사슬'), ...kids, hintLine('이 브라우저에만 남습니다. 같은 파일이나 이름이 같은 부품이 든 고친 파일에서 다시 엽니다.'));
  }
  private keep(name: string): void {
    const { d, chain } = this;
    const sets = chain!.links.flatMap((l): KeptStack['sets'] => {
      const { own, got, straight } = this.setOf(l);
      return own === undefined && !got && straight === undefined ? [] : [{ what: l.what, faces: l.faces, ...(own === undefined ? {} : { own }), ...(got ? { got: show(got) } : {}), ...(straight === undefined ? {} : { straight }) }];
    });
    const ok = keepStack({ name, file: d.name, way: this.way, soft: this.soft, need: [this.need.min ? show(this.need.min) : '', this.need.max ? show(this.need.max) : ''], faces: this.picks.map((p) => keptFace(p, placeName(d, p.mesh))), sets });
    this.name1 = name;
    this.news = [ok ? '사슬을 이 브라우저에 기억했습니다.' : '이 브라우저에 사슬을 남기지 못했습니다. 닫기 전에 엑셀이나 CSV로 저장하십시오.'];
    this.draw();
  }
  private recall(k: KeptStack): void {
    const { d } = this;
    const near = 20 * 10 ** -this.places;
    const { faces, lost, moved } = findFaces(k.faces, d.scene.meshes.flatMap((m) => this.body(m.id) ?? []), d.faces!.kinds, (id) => placeName(d, id), near);
    if (lost.length) {
      this.news = [`이 파일에 없는 면이 있어 열지 않았습니다: ${lost.map((i) => i + 1).join(', ')}`];
      return this.draw();
    }
    this.picks = faces as Seen[];
    [this.way, this.soft, this.name1] = [k.way, k.soft, k.name];
    this.need = { min: dec(k.need[0]), max: dec(k.need[1]) };
    this.sets.clear();
    const c = chainOf(this.picks.map((p) => p.use), this.way, this.places);
    // 다른 판에서 잰 값은 그 판의 것이다
    const same = k.file === d.name && !moved.length;
    if (!('fault' in c))
      for (const l of c.links) {
        const x = k.sets.find((q) => q.what === l.what && q.faces.join() === l.faces.join());
        if (x) this.sets.set(l.key, { ...this.fromFile(l), ...(x.own === undefined ? {} : { own: x.own }), ...(x.got && same ? { got: dec(x.got)! } : {}), ...(x.straight === undefined ? {} : { straight: x.straight }) });
      }
    this.news = ['기억한 사슬을 열었습니다.', ...(moved.length ? [`기억할 때와 자리가 다른 면: ${moved.map((i) => i + 1).join(', ')}`] : []), ...(!same && k.sets.some((x) => x.got) ? ['다른 판에서 잰 값은 넣지 않았습니다.'] : [])];
    this.draw();
  }

  // ───────────────────────── 검사표의 잰 값 ─────────────────────────

  private taker(): HTMLElement {
    const go = this.button('검사표의 잰 값 넣기', () => this.takeGot(), '이 부품들의 검사표에 적은 잰 값을 같은 치수에 넣습니다');
    if (this.samples.length < 2) return h('div', { class: 'tree-tools' }, go);
    const pick = h('select', { class: 'dlg-select' }, ...this.samples.map((n, i) => h('option', { value: String(i) }, `#${i + 1}${n ? ` ${n}` : ''}`))) as HTMLSelectElement;
    pick.value = String(this.sample);
    pick.addEventListener('change', () => {
      this.sample = Number(pick.value);
      this.takeGot();
    });
    return h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, h('span', {}, '시료'), pick), go);
  }
  /** 검사표에서 같은 치수를 잰 줄을 찾아 넣는다. 찾지 못한 치수는 그대로 두고 말한다 */
  private takeGot(): void {
    const { d, chain, picks } = this;
    const rows = kindRows(d);
    const kept = keptSheets();
    const cache = new Map<string, { sheet: Sheet | null; go: (p: V3) => V3; ids: string[] }>();
    const partOf = (mesh: string): { sheet: Sheet | null; go: (p: V3) => V3; ids: string[] } => {
      const had = cache.get(mesh);
      if (had) return had;
      const row = rows.find((r) => r.places.some((p) => p.ids.includes(mesh)));
      const place = row?.places.find((p) => p.ids.includes(mesh));
      // 같은 이름의 표가 여럿이면 이 파일에서 적은 것, 그다음 나중에 적은 것
      const best = row && kept.filter((k) => (row.name && k.name === row.name) || (row.id && k.id === row.id)).sort((a, b) => Number(b.file === d.name) - Number(a.file === d.name) || b.at - a.at)[0];
      const out = { sheet: best?.sheet ?? null, go: ownPoint(place?.matrix), ids: place?.ids ?? [mesh] };
      cache.set(mesh, out);
      return out;
    };
    const near = 20 * 10 ** -this.places;
    let put = 0;
    const lost: string[] = [];
    let any = false;
    for (const l of chain!.links) {
      const first = picks[l.faces[0]!]!;
      const part = partOf(first.mesh);
      if (!part.sheet) {
        lost.push(l.faces.map((i) => i + 1).join(' → '));
        continue;
      }
      any = true;
      if (part.sheet.samples.length > this.samples.length) this.samples = part.sheet.samples;
      const zero = part.go([0, 0, 0]);
      const turn = (v: V3): V3 => { const q = part.go(v); return [q[0] - zero[0], q[1] - zero[1], q[2] - zero[2]]; };
      const ends = l.faces.map((i): End => { const { use: f, stepId, file } = picks[i]!; return { step: stepId, ...(file ? { file } : {}), kind: f.kind, at: part.go(f.at), ...(f.dir ? { dir: turn(f.dir) } : {}), ...(f.r === undefined ? {} : { r: f.r }), ...(f.inner === undefined ? {} : { inner: f.inner }) }; });
      const span = (dir: V3): [number, number] => {
        const r: [number, number] = [Infinity, -Infinity];
        for (const id of part.ids) {
          const b = this.body(id);
          for (let f = 0; b && f + 1 < b.table.triStart.length; f++) for (const p of corners(b, f)) { const v = dot(part.go(p), dir); r[0] = Math.min(r[0], v); r[1] = Math.max(r[1], v); }
        }
        return r;
      };
      let got: Dec | null = null;
      for (const x of part.sheet.rows) {
        const seat = seatOf(x, l, ends, span, near);
        if (seat >= 0 && (got = valueAt(x, seat, this.sample))) break;
      }
      if (!got) lost.push(l.faces.map((i) => i + 1).join(' → '));
      else {
        this.setOf(l).got = got;
        put++;
      }
    }
    this.news = any ? [`검사표에서 잰 값 ${fmtCount(put)}개를 넣었습니다.`, ...(lost.length ? [`검사표에 잰 값이 없는 치수: ${lost.join(', ')}`] : [])] : ['이 부품들의 검사표가 이 브라우저에 없습니다. 검사표에서 번호를 매기고 잰 값을 적은 뒤 다시 누르십시오.'];
    this.draw();
    this.host.say?.(this.news.join(' · '));
  }
}

/** 칸의 글 → 수 하나. 비었으면 null, 읽지 못하면 undefined */
function one(text: string, unit: string): Dec | null | undefined {
  const l = readCell(text, { nominal: null, unit });
  if (!l.length) return null;
  return l.length === 1 && 'd' in l[0]! ? plus(l[0].d, ZERO) : undefined;
}
