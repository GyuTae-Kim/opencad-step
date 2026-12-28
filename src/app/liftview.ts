/**
 * 들어 올릴 때(610차 — 도구 단추를 처음 누를 때 받는 조각): 제품 탭의 묶음 하나. 보이는 부품들의 무게와 무게중심에서, 고른 걸 자리와 줄로 매달았을 때 얼마나 기울고 줄마다 얼마를 받는지 보인다. 셈은 lift.ts,
 * 말은 liftask.ts, 저장은 그때 받는 조각(liftpaper.ts)이다.
 *
 * - 드는 것은 누른 때 보이던 부품이다(조립 도중의 것은 나머지를 숨기고 「지금 보이는 부품으로」). 그 뒤 다른 것을 숨겨도 그대로다
 * - 무게를 모르는 부품이 있으면 답하지 않고 무엇을 모르는지 늘어놓는다
 * - 3D에는 매달린 자세를 겹친다: 물건의 모서리 선을 기운 만큼 돌려 그리고, 거기에 줄과 훅과 무게중심을 단다. 파일의 부품은 제자리다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import { work } from './askwork';
import { kindRows } from './bom';
import { selectRow } from './dialog';
import { fieldNum, screenLanguage } from './display';
import { propsPendingFor, spread, type StepDoc } from './doc';
import { h } from './dom';
import { type FindHost, hintLine, type Host, limitField } from './findgroup';
import { fileSpan } from './ftext';
import { fmtCount } from './format';
import type { HoleRequest, HoleResponse, HoleResult } from './holes';
import { holeShape } from './holetable';
import { uiTranslate } from './i18n';
import { add, cross, dot, len, sub, unit, type V3 } from './lift';
import { type Answer, answerOf, BEAM_HIGH, careText, deg1, type Eye, eyesOf, eyeText, FAULT, type Fault, type Found, keepLift, KEEPS, keptLift, type LiftKeep, LIFT_LIMITS, type LiftMarks, type Load, loadOf, mmOf, PLAY_TEXT, searchSets, Solids, startUse, talkOf, tiltText, UPS, upText, type Use, USE_NAME, WAY, type Way } from './liftask';
import { MATERIALS } from './physics';
import { PARTIAL, partial } from './placed';
import { growList, pairKeys, placeName } from './panelview';
import { errorText, failReason } from './protocol';
import { cameraBack, cameraLooking } from './viewhelp';
import { warningNodes } from './warnparts';

export type LiftHost = Host & Partial<Pick<FindHost, 'saveDxf' | 'fail' | 'measured'>>;
const span = (s: string): HTMLElement => h('span', {}, s);
const join = (l: readonly string[]): (Node | string)[] => l.flatMap((s, i) => (i ? [' · ', span(s)] : [span(s)]));
const IDS = { ghost: 'lift-ghost', sling: 'lift-sling', bad: 'lift-bad' } as const;
const GHOST: Rgba = [0.85, 0.45, 0.05, 1];
const SLING: Rgba = [0.12, 0.42, 0.75, 1];
const BAD: Rgba = [0.86, 0.2, 0.18, 1];

export class LiftView implements LiftMarks {
  readonly el = h('section', { class: 'prop-group lift' });
  private readonly mm: number;
  private readonly typed = new Map<number, number>();
  private readonly found = new Map<Float32Array, HoleResult | null>();
  private readonly grown = new WeakMap<object, number>();
  private shown = new Set<string>();
  private load: Load | null = null;
  private solids: Solids | null = null;
  private use: Use | null = null;
  /** 이 브라우저에 남긴 값과, 그 가운데 지난번의 것(이번에 넣지 않은 것) */
  private keep: LiftKeep = {};
  private past = new Set<string>();
  private picks: Eye[] = [];
  private each: number[] = [];
  private sets: Found | null = null;
  private answer: Answer | Fault = 'few';
  private stop: (() => void) | null = null;
  private hunting = '';
  /** 구멍을 다 찾으면 할 일 */
  private then: (() => void) | null = null;
  private ghost = true;
  private drawn = '';
  private readonly wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
  private readonly reminded = h('p', { class: 'hint lift-past', hidden: true });
  private readonly told = h('div', {});
  private readonly list = h('div', {});

  constructor(private readonly d: StepDoc, private host: LiftHost, private readonly gone: () => void) {
    this.mm = mmOf(d);
    this.el.addEventListener('keydown', pairKeys);
  }
  /** 제품 탭을 다시 그렸다 */
  follow(host: LiftHost): void {
    this.host = host;
  }
  /** 단추를 누를 때마다. 넣어 둔 것이 있으면 그대로 둔다 */
  start(): void {
    if (this.load) return this.draw();
    this.gather();
  }
  drop(): void {
    this.stop?.();
    this.stop = null;
    this.erase();
  }

  // ───────────────────────── 드는 것 ─────────────────────────

  /** 지금 보이는 부품들로 */
  private gather(): void {
    const { d, host } = this;
    this.shown = new Set(d.scene.meshes.filter((m) => host.isVisible(m.id)).map((m) => m.id));
    this.solids = null;
    this.sets = null;
    // 숨긴 부품에 건 자리는 뺀다
    this.picks = this.picks.filter((p, i) => this.shown.has(p.mesh) || (this.each.splice(i, 1), false));
    if (propsPendingFor(d, this.shown) && host.measured) {
      this.el.replaceChildren(h('h2', {}, '들어 올릴 때'), h('p', { class: 'hint', role: 'status' }, '부피를 구하는 중입니다 — 끝나면 무게중심을 셈합니다.'));
      void host.measured(d, '부피를 구하는 중입니다 — 끝나면 무게중심을 셈합니다.').then((same) => same && d.lift === this && this.weigh());
    } else this.weigh();
    this.holes();
  }
  private weigh(): void {
    const { d } = this;
    this.load = loadOf(d, kindRows(d), (id) => this.shown.has(id), this.typed);
    if (!this.use) {
      this.keep = keptLift();
      this.past = new Set(Object.keys(this.keep));
      this.use = { ...startUse(this.load.box), ...this.keep };
    }
    this.draw();
  }
  /** 넣은 값을 남긴다. 처음 값과 같은 것은 남기지 않는다 */
  private put<K extends keyof LiftKeep>(key: K, v: Use[K]): void {
    const u = this.use!;
    u[key] = v;
    if (startUse(this.load!.box)[key] === v) delete this.keep[key];
    else this.keep = { ...this.keep, [key]: v };
    this.past.delete(key);
    keepLift(this.keep);
    this.remind();
  }
  /** 지난번의 값은 이번에 쓸 걸이와 줄의 것이 아닐 수 있다: 화면에 있는 칸의 이름을 적는다 */
  private remind(): void {
    const { way } = this.use!;
    const old = KEEPS.filter((k) => this.past.has(k) && (k === 'long' ? way === 'one' || way === 'each' : k !== 'high' || way === 'level' || way === 'beam'));
    this.reminded.hidden = !old.length;
    this.reminded.replaceChildren(...(old.length ? [span('지난번에 넣은 값입니다. 이번에 쓸 걸이와 줄의 것인지 보십시오:'), ' ', ...join(old.map((k) => (k === 'high' && way === 'beam' ? BEAM_HIGH : USE_NAME[k])))] : []));
  }
  private reset(): void {
    this.keep = {};
    this.past.clear();
    keepLift(this.keep);
    this.use = { ...startUse(this.load!.box), up: this.use!.up };
    this.sets = null;
    this.draw();
    this.el.querySelector<HTMLElement>('.fit-limits input')?.focus({ preventScroll: true });
  }
  private get talk(): ReturnType<typeof talkOf> {
    return talkOf(this.d, this.host.fmt);
  }

  /** 보이는 부품의 구멍을 찾아 둔다: 고른 면이 구멍이면 입의 가운데와 축을 쓰고, 나사 구멍에서 찾기에도 쓴다 */
  private holes(): void {
    const { d } = this;
    this.stop?.();
    this.stop = null;
    const shapes: HoleRequest['shapes'] = [];
    const order: Float32Array[] = [];
    for (const [positions, m] of new Map(d.scene.meshes.filter((x) => this.shown.has(x.id)).map((x) => [x.positions, x]))) {
      if (this.found.has(positions)) continue;
      const s = m.closed ? holeShape(m, d.faces, d.edges) : null;
      if (!s) this.found.set(positions, null);
      else {
        shapes.push(s);
        order.push(positions);
      }
    }
    if (!shapes.length) return;
    this.hunting = ` 0 / ${fmtCount(shapes.length)}`;
    this.stop = work<HoleResponse>(
      () => new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-lift' }),
      (id) => ({ id, type: 'holes', shapes }) satisfies HoleRequest,
      (m, end) => {
        if (m.type === 'progress') {
          this.hunting = ` ${fmtCount(m.done)} / ${fmtCount(m.total)}`;
          const at = this.list.querySelector('.lift-hunt');
          if (at) at.textContent = this.hunting;
        } else if (m.type === 'holes') {
          end();
          order.forEach((p, i) => this.found.set(p, m.holes[i]!));
          this.over();
        }
      },
      (why) => {
        this.complain(`구멍을 찾지 못했습니다: ${why}`);
        this.over();
      },
      '들어 올릴 때의 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.',
    );
  }
  private over(): void {
    this.stop = null;
    this.hunting = '';
    const { then } = this;
    this.then = null;
    this.sites();
    then?.();
  }
  private complain(why: string): void {
    this.wrong.hidden = !why;
    this.wrong.replaceChildren(...(why ? warningNodes(why, true) : []));
  }

  // ───────────────────────── 걸 자리 ─────────────────────────

  private eyes(): ReturnType<typeof eyesOf> {
    return eyesOf(this.d, this.found, (id) => this.shown.has(id));
  }
  /** 고른 면들을 걸 자리로: 구멍의 벽이면 위를 보는 입의 가운데, 평면이면 누른 점 */
  private add(): void {
    const { d, mm } = this;
    this.complain('');
    if (spread(d)) return this.complain('벌리거나 움직여 둔 부품을 제자리로 돌린 뒤 고르십시오. 걸 자리는 파일의 자리에서 잽니다.');
    if (!d.faceSel.length) return this.complain('3D에서 구멍의 벽이나 평평한 면을 고른 뒤 누르십시오. 여러 곳을 골라 한꺼번에 더할 수도 있습니다.');
    if (this.stop) {
      // 구멍인지는 다 찾아야 안다
      this.then = () => this.add();
      return this.sites();
    }
    if (d.faceSel.some((x) => !this.shown.has(x.face.meshId))) return this.complain('드는 부품이 아닌 데를 골랐습니다. 부품을 다시 보였으면 「지금 보이는 부품으로」를 누르십시오.');
    const eyes = this.eyes();
    const up = this.use!.up;
    const got = d.faceSel.map(({ face, pick }): Eye => {
      const own = eyes.filter((e) => e.mesh === face.meshId && e.faces.includes(face.face)).sort((a, b) => dot(b.axis!, up) - dot(a.axis!, up))[0];
      return own ? { mesh: own.mesh, at: own.at, axis: own.axis, ...(own.hole ? { hole: own.hole } : {}) } : { mesh: face.meshId, at: pick.point.map((v) => v * mm) as V3, axis: face.kind === 'plane' && face.normal ? unit(face.normal) : null };
    });
    this.join(got);
  }
  private join(list: readonly Eye[]): void {
    const fresh = list.filter((e, i) => ![...this.picks, ...list.slice(0, i)].some((q) => len(sub(q.at, e.at)) < 1e-3));
    if (!fresh.length) return this.complain('이미 더한 자리입니다.');
    if (this.picks.length + fresh.length > 4) return this.complain(FAULT.many);
    this.picks.push(...fresh);
    this.sites();
    this.count();
    this.host.say?.(`걸 자리 ${fmtCount(this.picks.length)}개`);
  }
  private hunt(): void {
    this.complain('');
    if (this.stop) {
      this.then = () => this.hunt();
      return this.sites();
    }
    const { load } = this;
    if (!load || load.kg === null || !load.g) return this.complain(FAULT.weight);
    this.solids ??= new Solids(this.d, this.shown);
    this.sets = searchSets(this.eyes(), load as Load & { kg: number; g: V3 }, this.use!, this.solids);
    this.sites();
  }

  // ───────────────────────── 화면 ─────────────────────────

  private button(label: string, run: () => void, title?: string): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'btn small', ...(title ? { title } : {}) }, label) as HTMLButtonElement;
    b.addEventListener('click', run);
    return b;
  }
  /** 길이(mm)를 화면 단위로 넣는 칸. 0도 되는 것과 비워도 되는 것이 있다 */
  private field(label: string, kind: 'len' | 'zero' | 'kg' | 'deg' | 'times', get: () => number | null, put: (v: number | null) => void, empty = false): HTMLElement {
    const f = this.host.fmt;
    const k = kind === 'len' || kind === 'zero' ? f.factor / this.mm : 1;
    const v = get();
    const tail = kind === 'kg' ? ' (kg)' : kind === 'deg' ? ' (°)' : kind === 'times' ? '' : f.unit ? ` (${f.unit})` : '';
    return limitField(label, tail, v === null ? '' : fieldNum(Number((v * k).toPrecision(10)), 6), this.wrong, (x) => {
      if (x === null ? !empty : !(kind === 'zero' ? x >= 0 : x > 0)) return kind === 'zero' ? '0이거나 그보다 큰 수를 넣으십시오.' : '0보다 큰 수를 넣으십시오.';
      if (kind === 'times' && x! < 1) return '힘에 곱할 수는 1이거나 그보다 큽니다.';
      put(x === null ? null : x / k);
      return null;
    });
  }
  private draw(): void {
    const { load, use: u, host, d } = this;
    if (!load || !u) return;
    const f = host.fmt;
    const { kg } = this.talk;
    const lost = load.kinds.filter((k) => k.kg === null);
    const head: HTMLElement[] = [
      h('p', { class: 'move-say' }, h('span', {}, `드는 부품 ${fmtCount(load.pieces)}개`), ' · ', load.kg === null ? span('무게를 모름') : h('span', {}, span('무게'), ' ', h('b', { class: 'num' }, `${load.kinds.some((k) => k.rough) ? '≈ ' : ''}${kg(load.kg)}`))),
      ...(load.g ? [h('p', { class: 'hint' }, span('무게중심'), ' ', h('span', { class: 'num' }, load.g.map((v) => f.lenNum(v / this.mm)).join(', ') + (f.unit ? ` ${f.unit}` : '')))] : []),
      ...(partial(d) ? [h('p', { class: 'dlg-error' }, PARTIAL)] : []),
      ...(load.skins ? [hintLine(`부피가 없는 면 바디 ${fmtCount(load.skins)}개는 무게에 넣지 않았습니다.`)] : []),
      ...(load.kinds.some((k) => k.open && k.kg !== null) ? [hintLine('부피가 없는 부품은 겉넓이의 가운데를 무게중심으로 봤습니다.')] : []),
    ];
    const weight = (k: Load['kinds'][number]): HTMLElement => {
      const x = this.field('하나의 무게', 'kg', () => (k.from === 'typed' ? k.kg : null), (v) => {
        if (v === null) this.typed.delete(k.no);
        else this.typed.set(k.no, v);
        this.weigh();
      }, true);
      x.querySelector('input')!.setAttribute('aria-label', `하나의 무게 (kg): ${k.no}. ${k.name || '—'}`);
      return h('div', { role: 'listitem', class: k.kg === null && 'fit-off' }, h('div', { class: 'prop-row' }, h('span', {}, h('b', { class: 'num' }, String(k.no)), ' ', fileSpan(k.name || '—')), h('span', { class: 'chip dim-chip' }, `×${fmtCount(k.count)}`)), h('div', { class: 'lift-kind' }, x, h('span', { class: 'hint' }, k.kg === null ? (k.open ? '부피가 없어 무게를 모름' : '밀도를 몰라 무게를 모름') : k.from === 'typed' ? '넣은 무게' : k.from === 'picked' ? `고른 재질로 ${kg(k.kg)}` : `파일의 밀도로 ${kg(k.kg)}`)));
    };
    const kinds = [...lost, ...load.kinds.filter((k) => k.kg !== null)];
    const rows = growList(d, this.grown, 30, kinds, h('div', { role: 'list', 'aria-label': '드는 부품의 무게' }), weight, (n) => `그 밖 ${fmtCount(kinds.length - n)}줄은 목록에 넣지 않았습니다.`);
    const pick = lost.some((k) => !k.open) || load.kinds.some((k) => k.from === 'picked')
      ? selectRow('밀도가 없는 부품의 재질', [['', '고르지 않음'], ...MATERIALS.map(([name, rho]): [string, string] => [String(rho), name]), ...(d.density !== null && !MATERIALS.some(([, r]) => r === d.density) ? [[String(d.density), `${f.num(d.density / 1000, 3)} g/cm³`] as [string, string]] : [])], d.density === null ? '' : String(d.density), (v) => {
        host.setDensity(v ? Number(v) : null);
        this.weigh();
      })
      : null;
    const weights = h('details', { open: lost.length > 0 }, h('summary', {}, span('부품마다의 무게')), ...(pick ? [pick] : []), ...rows);
    const way = selectRow('매다는 법', Object.entries(WAY), u.way, (v) => {
      this.put('way', v as Way);
      this.draw();
    });
    const side = selectRow('위로 드는 쪽', UPS.map((v, i): [string, string] => [String(i), upText(v, f)]), String(UPS.findIndex((v) => dot(v, u.up) > 0.999)), (v) => {
      u.up = UPS[Number(v)]!;
      this.sets = null;
      this.sites();
      this.count();
    });
    const num = (label: string, kind: Parameters<LiftView['field']>[1], key: (typeof KEEPS)[number], empty = false): HTMLElement =>
      this.field(label, kind, () => u[key], (v) => {
        this.put(key, v as never);
        if (key === 'long' || key === 'high' || key === 'rise') this.sets = null;
        this.sites();
        this.count();
      }, empty);
    this.el.replaceChildren(
      h('h2', {}, '들어 올릴 때'),
      ...head,
      h('div', { class: 'tree-tools' }, this.button('지금 보이는 부품으로', () => this.gather(), '숨긴 부품을 빼고 다시 셈합니다. 부품을 다 달기 전에 들 때 씁니다')),
      weights,
      h('h3', { class: 'fit-kind' }, '매다는 법'),
      side, way,
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '줄과 걸이' }, ...(u.way === 'one' || u.way === 'each' ? [num(USE_NAME.long, 'len', 'long')] : [num(u.way === 'beam' ? BEAM_HIGH : USE_NAME.high, 'len', 'high')]), num(USE_NAME.rise, 'zero', 'rise'), num(USE_NAME.thick, 'zero', 'thick')),
      h('h3', { class: 'fit-kind' }, '걸 자리'),
      this.list,
      h('h3', { class: 'fit-kind' }, '한계'),
      h('div', { class: 'fit-limits', role: 'group', 'aria-label': '한계' }, num(USE_NAME.eye, 'kg', 'eye', true), num(USE_NAME.sling, 'kg', 'sling', true), num(USE_NAME.tilt, 'deg', 'tilt', true), num(USE_NAME.shake, 'times', 'shake')),
      hintLine('비워 두면 그 한도와 견주지 않습니다. 버티는 값은 걸이와 줄에 적힌 것을 넣으십시오.'),
      hintLine('넣은 걸이와 줄의 값은 이 브라우저에 남아 다음에도 씁니다.'),
      this.reminded,
      h('div', { class: 'tree-tools' }, this.button('걸이와 줄을 처음 값으로', () => this.reset(), '이 브라우저에 남긴 값을 지우고 앱이 정한 처음 값으로 되돌립니다')),
      this.wrong,
      this.told,
      ...LIFT_LIMITS.map((s) => hintLine(s)),
      h('div', { class: 'tree-tools' }, this.button('닫기', () => this.gone(), '들어 올릴 때를 닫습니다. 고른 걸 자리와 넣은 무게는 지워집니다.')),
    );
    this.remind();
    this.sites();
    this.count();
  }
  /** 걸 자리의 줄들과 찾은 짝들 */
  private sites(): void {
    const { use: u, talk } = this;
    if (!u) return;
    const { len: say } = talk;
    const f = this.host.fmt;
    const held = this.list.contains(document.activeElement);
    const kids: HTMLElement[] = [];
    if (this.picks.length)
      kids.push(h('div', { role: 'list', 'aria-label': '걸 자리' }, ...this.picks.map((e, i) => {
        const cut = this.button('빼기', () => {
          this.picks.splice(i, 1);
          this.each.splice(i, 1);
          this.sites();
          this.count();
        });
        cut.setAttribute('aria-label', `걸 자리 ${fmtCount(i + 1)} 빼기`);
        const own = u.way === 'each' ? this.field('줄의 길이', 'len', () => this.each[i] ?? u.long, (v) => {
          this.each[i] = v!;
          this.count();
        }) : null;
        own?.querySelector('input')!.setAttribute('aria-label', `줄 ${fmtCount(i + 1)}의 길이`);
        return h('div', { role: 'listitem' }, h('div', { class: 'prop-row has-vol' }, h('span', {}, h('b', { class: 'num' }, String(i + 1)), ' ', ...join(eyeText(e, talk))), cut), h('div', { class: 'vol-line' }, fileSpan(placeName(this.d, e.mesh)), ' · ', h('span', { class: 'num' }, e.at.map((v) => f.lenNum(v / this.mm)).join(', '))), ...(own ? [own] : []));
      })));
    const add = this.button('고른 데를 걸 자리로', () => this.add(), '3D에서 고른 구멍의 벽이나 평평한 면을 걸 자리로 더합니다');
    const hunt = this.button('나사 구멍에서 찾기', () => this.hunt(), '위를 보는 빈 나사 구멍 가운데 덜 기우는 둘과 넷을 찾습니다');
    kids.push(h('div', { class: 'tree-tools' }, add, hunt));
    if (this.stop) kids.push(h('p', { class: 'hint', role: 'status' }, span(this.then ? '구멍을 찾는 중입니다. 끝나면 이어서 합니다.' : '구멍을 찾는 중…'), h('span', { class: 'lift-hunt num' }, this.hunting)));
    const { sets } = this;
    if (sets) {
      const none = sets.sets.every((x) => !x.list.length && !x.flips);
      kids.push(hintLine(none ? (sets.holes.length ? '걸 수 있는 짝이 없습니다. 무게중심이 구멍들 밖에 있거나 줄이 짧습니다.' : '위를 보는 빈 나사 구멍이 없습니다.') : `위를 보는 빈 나사 구멍 ${fmtCount(sets.holes.length)}개에서 덜 기우는 차례입니다. 나사인지는 지름으로 어림한 것이니 도면에서 확인하십시오.`), ...(sets.filled ? [hintLine(`볼트가 끼워졌거나 위가 덮인 구멍 ${fmtCount(sets.filled)}개는 뺐습니다.`)] : []));
      for (const { count, list, flips } of sets.sets) {
        const name = count === 2 ? '구멍 둘' : '구멍 넷';
        if (flips) kids.push(hintLine(h('b', {}, name), ' · ', span('어느 구멍들에 걸어도 넘어갑니다. 무게중심이 걸 자리보다 높거나 구멍들 밖에 있습니다.')));
        if (!list.length) continue;
        kids.push(h('p', { class: 'hint' }, h('b', {}, name), ...(sets.cut.includes(count) ? [' · ', span('구멍이 많아 굵고 넓게 놓인 것만 대어 봤습니다')] : [])), h('div', { role: 'list', 'aria-label': name }, ...list.map((x) => {
          const eyes = x.at.map((i) => sets.holes[i]!);
          const b = h('button', { type: 'button', class: 'link-btn', title: '이 구멍들을 걸 자리로 씁니다' }, ...join([...new Set(eyes.map((e) => e.hole!.sizes.join(' / ')))]), ' · ', span(tiltText(x.hang, f)));
          b.addEventListener('click', () => {
            this.picks = [...eyes];
            this.each = [];
            this.sites();
            this.count();
            this.list.querySelector<HTMLElement>('.tree-tools button')?.focus({ preventScroll: true });
          });
          const most = x.hang.pulls.reduce((m, p) => Math.max(m, p.most), 0) / 9.80665;
          return h('div', { role: 'listitem' }, h('div', { class: 'prop-row has-vol' }, b), h('div', { class: 'vol-line' }, h('span', {}, `한 줄에 많아야 ${talk.kg(most * u.shake)}`), ' · ', h('span', {}, `구멍 사이 ${say(eyes.reduce((m, e, i) => eyes.slice(i + 1).reduce((k, q) => Math.max(k, len(sub(q.at, e.at))), m), 0))}`), ...(x.hit ? [' · ', h('span', { class: 'fit-why' }, '줄이 부품에 닿음')] : [])));
        })));
      }
    }
    this.list.replaceChildren(...kids);
    if (held && !this.list.contains(document.activeElement)) add.focus({ preventScroll: true });
  }

  // ───────────────────────── 답 ─────────────────────────

  private count(): void {
    const { load, use: u, talk, d } = this;
    if (!load || !u) return;
    if (this.picks.length && load.g) this.solids ??= new Solids(d, this.shown);
    const x = (this.answer = answerOf(this.picks, load, u, this.each, this.solids));
    const f = this.host.fmt;
    if (typeof x === 'string') {
      this.told.replaceChildren(h('p', { class: x === 'few' ? 'hint' : 'dlg-error', role: 'status' }, FAULT[x]));
      this.erase();
      this.host.drawMarks();
      return;
    }
    const bad = x.over.tilt || x.hang.loose || x.hang.tilt > Math.PI / 2;
    const care = careText(x, u, talk, (id) => placeName(d, id));
    const rows = x.lines.map((l, i) =>
      h('div', { role: 'listitem', class: (x.over.eye && l.most > u.eye!) || (x.over.sling && l.most > u.sling!) ? 'fit-off' : '' }, h('div', { class: 'prop-row' }, h('span', {}, h('b', { class: 'num' }, `${i + 1}`), ' ', ...(l.slack ? [span('늘어짐')] : [span('많아야'), ' ', h('b', { class: 'num' }, talk.kg(l.most))])), h('span', { class: 'num' }, talk.len(l.long))),
        ...(l.slack ? [] : [h('div', { class: 'vol-line' }, h('span', {}, `수평에서 ${deg1(f, l.slope)}`), ...(l.pull === null ? [] : [' · ', h('span', {}, `걸이의 축 방향 ${talk.kg(l.pull)}`), ' · ', h('span', {}, `옆 방향 ${talk.kg(l.side!)}`), ' · ', h('span', {}, `축에서 ${deg1(f, l.lean!)}`)]))])));
    const ghost = h('input', { type: 'checkbox' }) as HTMLInputElement;
    ghost.checked = this.ghost;
    ghost.addEventListener('change', () => {
      this.ghost = ghost.checked;
      this.host.drawMarks();
    });
    this.told.replaceChildren(
      h('h3', { class: 'fit-kind' }, '매달았을 때'),
      h('p', { class: `move-say${bad ? ' bad' : ''}`, role: 'status' }, h('b', {}, tiltText(x.hang, f))),
      ...care.map((l) => h('p', { class: 'dlg-error lift-care' }, ...l.flatMap((s, k) => (k ? [' ', h('b', {}, s)] : [span(s)])))),
      ...(u.eye === null && u.sling === null ? [hintLine('버티는 값을 넣지 않아 걸이와 줄이 견디는지는 말하지 않습니다.')] : []),
      h('div', { role: 'list', 'aria-label': '줄마다의 힘' }, ...rows),
      ...(x.lines.length > 2 ? [hintLine(PLAY_TEXT)] : []),
      ...(u.shake !== 1 ? [hintLine(`힘은 흔들림을 보아 ${f.num(u.shake, 2)}배 한 것입니다.`)] : []),
      h('label', { class: 'check' }, ghost, span('매달린 자세를 3D에 겹쳐 보기')),
      h('div', { class: 'tree-tools' }, this.button('훅까지 보기', () => this.look()), this.button('그림과 표 PDF로 저장', () => this.save('pdf')), this.button('CSV로 저장', () => this.save('csv'))),
    );
    this.host.drawMarks();
  }
  private save(what: 'pdf' | 'csv'): void {
    const { d, host, answer: a, load, use: u, picks } = this;
    if (typeof a === 'string' || !load || !u) return;
    // 종이의 그림에는 늘 줄과 훅이 있어야 한다
    this.ghost = true;
    host.drawMarks();
    const go = this.seat(a);
    const spots = this.tops(a).map((q, i) => go(add(q, sub(a.points[i]!, q), 0.4)));
    const source = { d, load, use: { ...u }, eyes: [...picks], answer: a, spots, name: (id: string): string => placeName(d, id) };
    void import('./liftpaper').catch(host.fail?.('들어 올릴 때의 저장 기능을 받지 못했습니다.', () => this.save(what))).then(async (m) => {
      if (!m || d.lift !== this) return;
      try {
        await host.saveDxf?.(what === 'csv' ? m.liftCsv(source, host.fmt) : m.liftPdf(source, host.fmt, host.viewer ?? null));
      } catch (e) {
        if (d.lift === this) host.toast?.([`들어 올릴 때를 저장하지 못했습니다: ${failReason(errorText(e))}`], 'error', 8000);
      }
    });
  }

  // ───────────────────────── 3D ─────────────────────────

  get tagged(): boolean {
    return typeof this.answer !== 'string';
  }
  get hung(): V3 | null {
    return typeof this.answer === 'string' ? null : unit(this.answer.hang.up);
  }
  /** 물건의 좌표(mm) → 매달린 자세(장면 단위): 무게중심을 붙들고 위쪽이 연직이 되게 돌린다(파일의 부품 곁에 겹치게) */
  private seat(a: Answer): (p: V3) => V3 {
    const { up } = this.use!;
    const o = this.load!.g!;
    const axis = cross(a.hang.up, unit(up));
    const [s, c] = [len(axis), dot(a.hang.up, unit(up))];
    const e = s > 1e-9 ? unit(axis) : unit(cross(a.hang.up, Math.abs(a.hang.up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    return (p) => {
      const w = sub(p, o);
      const q = add(add([w[0] * c, w[1] * c, w[2] * c], cross(e, w), s), e, dot(e, w) * (1 - c));
      return add(o, q).map((v) => v / this.mm) as V3;
    };
  }
  /** 줄의 위쪽 끝: 훅이나 들보 */
  private tops(a: Answer): V3[] {
    return a.points.map((p, i) => a.hang.hook ?? add(p, a.hang.up, this.beamAt(a, i)));
  }
  private beamAt(a: Answer, i: number): number {
    const top = a.points.reduce((m, p, k) => Math.min(m, dot(p, a.hang.up) + a.rig.long[k]!), Infinity);
    return top - dot(a.points[i]!, a.hang.up);
  }
  private erase(): void {
    if (this.drawn) for (const id of Object.values(IDS)) this.host.viewer?.removeMesh?.(id);
    this.drawn = '';
  }
  marks(v: Viewer3d): Annotation3d[] {
    const { answer: a, d } = this;
    const live = typeof a !== 'string' && this.ghost && !spread(d) && this.picks.every((p) => this.host.isVisible(p.mesh));
    const key = live ? JSON.stringify([a.hang.up, a.hang.hook, a.points, a.rig, this.shown.size, a.lines.map((l) => !!l.hit)]) : '';
    if (key !== this.drawn) {
      this.erase();
      if (live) this.paint(v, a);
      this.drawn = key;
    }
    if (!live) return [];
    const go = this.seat(a);
    const out: Annotation3d[] = [];
    const put = (p: V3, label: string): void => void (v.project(go(p))?.onScreen && out.push({ kind: 'point', a: go(p), label }));
    a.points.forEach((p, i) => put(p, String(i + 1)));
    put(this.load!.g!, uiTranslate('무게중심', screenLanguage()));
    if (a.hang.hook) put(a.hang.hook, uiTranslate('훅', screenLanguage()));
    return out;
  }
  private paint(v: Viewer3d, a: Answer): void {
    const go = this.seat(a);
    const { d, load } = this;
    const size = len(sub(load!.box![1], load!.box![0])) || 1;
    const put = (id: string, positions: number[], edges: Float32Array, color: Rgba, opacity: number): void => {
      v.setMesh?.({ id, positions: Float32Array.from(positions), edges, color: [...color], triangleEdges: false, fit: false });
      v.setItemLooks?.([[id, { opacity, pickable: false, edgeColor: [...color] }]]);
    };
    // ── 물건의 모서리 선 ──
    const list = d.scene.meshes.filter((m) => this.shown.has(m.id) && m.edges);
    const lines = new Float32Array(list.reduce((n, m) => n + m.edges!.length, 0));
    let k = 0;
    for (const m of list) {
      const { edges: E, matrix: M, origin: o } = m;
      for (let i = 0; i < E!.length; i += 3) {
        const q = [E![i]! + (o?.[0] ?? 0), E![i + 1]! + (o?.[1] ?? 0), E![i + 2]! + (o?.[2] ?? 0)];
        const w = (M ? [0, 1, 2].map((c) => M[c]! * q[0]! + M[c + 4]! * q[1]! + M[c + 8]! * q[2]! + M[c + 12]!) : q).map((c) => c * this.mm) as V3;
        lines.set(go(w), k);
        k += 3;
      }
    }
    if (a.hang.tilt > 1e-3 && lines.length) put(IDS.ghost, [], lines, GHOST, 1);
    // ── 줄 · 훅 · 무게중심의 연직선 ──
    const r = size * 0.004;
    const tops = this.tops(a);
    const [fine, hit]: [number[], number[]] = [[], []];
    a.points.forEach((p, i) => tube(a.lines[i]!.hit ? hit : fine, go(p), go(tops[i]!), r / this.mm));
    if (!a.hang.hook) tops.forEach((p, i) => i && tube(fine, go(tops[i - 1]!), go(p), (1.8 * r) / this.mm));
    if (!a.hang.hook && tops.length > 2) tube(fine, go(tops[tops.length - 1]!), go(tops[0]!), (1.8 * r) / this.mm);
    if (a.hang.hook) ball(fine, go(a.hang.hook), (3 * r) / this.mm);
    ball(fine, go(load!.g!), (3 * r) / this.mm);
    const plumb = a.hang.hook ? Float32Array.from([...go(a.hang.hook), ...go(load!.g!)]) : new Float32Array(0);
    put(IDS.sling, fine, plumb, SLING, 1);
    if (hit.length) put(IDS.bad, hit, new Float32Array(0), BAD, 1);
  }
  /** 물건과 훅이 다 보이게 */
  private look(): void {
    const { host, answer: a, load } = this;
    const v = host.viewer;
    if (!v || typeof a === 'string') return;
    this.ghost = true;
    host.drawMarks();
    const go = this.seat(a);
    const [lo, hi] = load!.box!;
    const at = [...Array.from({ length: 8 }, (_, i): V3 => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]), ...this.tops(a)].map(go);
    const box = { min: [0, 1, 2].map((k) => at.reduce((m, p) => Math.min(m, p[k]!), Infinity)) as V3, max: [0, 1, 2].map((k) => at.reduce((m, p) => Math.max(m, p[k]!), -Infinity)) as V3 };
    const cam = v.getCamera();
    void v.flyTo(cameraLooking(cam, cameraBack(cam), box, v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
  }
}

/** a에서 b까지의 여덟 모 기둥 */
function tube(out: number[], a: V3, b: V3, r: number): void {
  const w = unit(sub(b, a));
  const x = unit(cross(w, Math.abs(w[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(w, x);
  const at = (p: V3, i: number): V3 => add(add(p, x, r * Math.cos((i * Math.PI) / 4)), y, r * Math.sin((i * Math.PI) / 4));
  for (let i = 0; i < 8; i++) {
    const [p, q, s, t] = [at(a, i), at(a, i + 1), at(b, i + 1), at(b, i)];
    out.push(...p, ...q, ...s, ...p, ...s, ...t);
  }
}
/** 점 둘레의 여덟 면 덩이 */
function ball(out: number[], c: V3, r: number): void {
  for (let i = 0; i < 8; i++) {
    const p = [0, 1, 2].map((k): V3 => [0, 1, 2].map((q) => c[q]! + (q === k ? (i & (1 << k) ? -r : r) : 0)) as V3);
    const turned = ((i & 1) + ((i >> 1) & 1) + (i >> 2)) % 2;
    out.push(...p[0]!, ...(turned ? p[2]! : p[1]!), ...(turned ? p[1]! : p[2]!));
  }
}
