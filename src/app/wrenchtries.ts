/**
 * 여러 공구를 한 번에 견주기(613차 — 조일 공구의 칸 wrenchview.ts 안): 넣은 치수, 직접 읽은 규격 · 제품표의 치수, 이름을 붙여 남긴 제 공구를 볼트마다 대어 보고, 공구마다 어느 볼트에 되는지를 한 줄로 보인다.
 * 치수를 고치거나 다시 셈하면 앞의 답은 지운다. 갈래의 표는 wrenchkinds.ts, 셈은 wrench.ts의 tryTools(같은 워커)
 */
import type { Fmt } from './display';
import { h } from './dom';
import type { FastTable } from './fastview';
import { hintLine } from './findgroup';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import { boltTags, sayText, talkOf } from './wrenchask';
import { type Kind, keepOwn, kindsOf, OWN_DIMS, ownTools } from './wrenchkinds';
import type { InSize, OutSize, Tools, Trial, TrySay, WrenchAsk } from './wrench';

const span = (s: string): HTMLElement => h('span', {}, s);

/** 칸이 묻는 것: 지금의 공구와 물음, 화면의 단위, 이 공구의 치수를 넣기 */
export interface TriesHost {
  tools(): Tools;
  readonly mm: number;
  readonly t: FastTable;
  fmt(): Fmt;
  ask(): WrenchAsk | null;
  use(k: Kind): void;
  /** 워커에 묻고, 멈추는 함수를 돌려준다 */
  send(trials: readonly Trial[], got: (says: TrySay[][]) => void, fail: (why: string) => void): () => void;
}
/** 공구 하나의 답: 되는 끝 · 잡을 수만 있는 끝 · 안 되는 끝과 그 까닭 */
export interface Tally {
  yes: string[];
  hold: string[];
  no: { why: string; tags: string[] }[];
}
/** 끝마다의 답을 공구마다로 모은다. 두 끝을 다 보는 볼트는 어느 끝인지도 적는다. 까닭은 글이 같은 것끼리 */
export function tallies(says: readonly (readonly TrySay[])[], count: number, tags: readonly string[], ends: readonly number[], say: (x: TrySay) => string): Tally[] {
  const out = Array.from({ length: count }, (): Tally => ({ yes: [], hold: [], no: [] }));
  says.forEach((l, j) => {
    for (const x of l) {
      const tag = ends[j]! > 1 ? `${tags[j]!}${x.end ? '′' : ''}` : tags[j]!;
      const one = out[x.trial]!;
      if (x.say.ok) one.yes.push(tag);
      else if (x.say.hold) one.hold.push(tag);
      else {
        const why = say(x);
        const had = one.no.find((n) => n.why === why);
        if (had) had.tags.push(tag);
        else one.no.push({ why, tags: [tag] });
      }
    }
  });
  return out;
}
const few = (l: readonly string[]): string => (l.length > 12 ? `${l.slice(0, 12).join(', ')} …` : l.join(', '));

export class Tries {
  readonly el = h('details', { class: 'wrench-tries' }, h('summary', {}, span('여러 공구를 한 번에 견주기')));
  private readonly body = h('div', {});
  private own = ownTools();
  private stop: (() => void) | null = null;
  private got: Tally[] | null = null;
  private error = '';
  constructor(private readonly on: TriesHost) {
    this.el.append(this.body);
    this.el.addEventListener('toggle', () => {
      if (!this.body.firstChild) this.draw();
    });
  }
  /** 치수를 고쳤거나 다시 셈했다: 앞의 답은 이제 틀리다 */
  clear(): void {
    this.halt();
    this.got = null;
    this.error = '';
    this.draw();
  }
  halt(): void {
    this.stop?.();
    this.stop = null;
  }
  /** 누른 단추가 다시 그려져 없어졌다: 대어 보는 단추로 */
  private back(): void {
    this.body.querySelector<HTMLElement>('.wrench-go button')?.focus({ preventScroll: true });
  }
  private kinds(): Kind[] {
    return kindsOf(this.on.tools(), this.own).flatMap((g) => g.list);
  }
  private run(): void {
    const ask = this.on.ask();
    if (!ask) return;
    this.halt();
    this.got = null;
    this.error = '';
    const list = this.kinds();
    const trials = list.map(({ tool, key, dims }): Trial => ({ tool, key, dims }));
    const done = (): void => {
      this.stop = null;
      this.draw();
      this.back();
    };
    const end = this.on.send(
      trials,
      (says) => {
        const k = talkOf(this.on.fmt(), this.on.mm);
        this.got = tallies(says, list.length, boltTags(this.on.t), ask.joints.map((j) => j.ends.length), ({ say }) => sayText({ ...say, fix: [] }, k));
        done();
      },
      (why) => {
        this.error = why;
        done();
      },
    );
    if (!this.error) this.stop = end;
    this.draw();
  }

  private draw(): void {
    // 접힌 동안에는 비워 두고, 펼칠 때 짓는다
    if (!this.el.open) return this.body.replaceChildren();
    const f = this.on.fmt();
    const len = (v: number): string => f.len(v / this.on.mm);
    const groups = kindsOf(this.on.tools(), this.own);
    let no = 0;
    const row = (k: Kind, i: number): HTMLElement => {
      const x = this.on.tools()[k.tool === 'key' ? 'in' : 'out'][k.key]! as OutSize & InSize;
      const v = { ...x, ...k.dims };
      const size = k.tool === 'socket' ? [`Ø${len(v.wide)}`, len(v.long)] : k.tool === 'spanner' ? [len(v.arm), len(v.thick)] : [len(v.long), len(v.short)];
      const t = this.got?.[i];
      const all = t ? t.yes.length + t.hold.length + t.no.reduce((n, q) => n + q.tags.length, 0) : 0;
      const use = h('button', { type: 'button', class: 'btn small' }, '이 치수로 넣기');
      use.addEventListener('click', () => {
        this.on.use(k);
        this.back();
      });
      const gone = h('button', { type: 'button', class: 'btn small' }, '지우기');
      gone.addEventListener('click', () => {
        this.own = this.own.filter((_, q) => q !== k.own);
        keepOwn(this.own);
        this.clear();
        this.back();
      });
      return h('div', { role: 'listitem', class: t && !t.yes.length && 'fit-off' },
        h('div', { class: 'prop-row' }, h('span', {}, h('b', {}, k.own === undefined ? span(k.name) : fileSpan(k.name)), ' ', h('span', { class: 'num hint' }, size.join(' × '))), t ? h('span', { class: 'chip dim-chip' }, `됨 ${fmtCount(t.yes.length)} / ${fmtCount(all)}`) : ''),
        ...(t
          ? [
              ...(t.yes.length && t.yes.length < all ? [h('div', { class: 'vol-line' }, span('들어가고 돎:'), ' ', h('span', { class: 'num' }, few(t.yes)))] : []),
              ...(t.hold.length ? [h('div', { class: 'vol-line' }, span('잡을 수만 있음:'), ' ', h('span', { class: 'num' }, few(t.hold)))] : []),
              ...t.no.slice(0, 4).map((q) => h('div', { class: 'vol-line wrench-why' }, h('b', { class: 'num' }, few(q.tags)), ' — ', span(q.why))),
              ...(t.no.length > 4 ? [h('div', { class: 'vol-line' }, `그 밖 ${fmtCount(t.no.length - 4)}개는 목록에 넣지 않았습니다.`)] : []),
            ]
          : []),
        ...(k.now ? [] : [h('div', { class: 'tree-tools' }, use, ...(k.own === undefined ? [] : [gone]))]),
      );
    };
    const go = h('button', { type: 'button', class: 'btn small' }, this.stop ? '멈추기' : '한 번에 대어 보기');
    go.addEventListener('click', () => {
      if (!this.stop) return this.run();
      this.halt();
      this.draw();
      this.back();
    });
    const two = this.on.t.joints.length && this.got && this.on.ask()?.joints.some((j) => j.ends.length > 1);
    this.body.replaceChildren(
      hintLine('넣은 치수, 직접 읽은 규격과 제품표의 치수, 남겨 둔 제 공구를 볼트마다 대어 봅니다. 모두 놓인 채로 보고, 여유 · 자루 · 연장대는 넣은 값입니다.'),
      h('div', { class: 'tree-tools wrench-go' }, go, ...(this.stop ? [' ', h('span', { class: 'hint', role: 'status' }, '대어 보는 중…')] : [])),
      ...(this.error ? [h('p', { class: 'dlg-error', role: 'alert' }, this.error)] : []),
      ...(two ? [hintLine('번호 뒤의 ′는 너트 쪽(스터드는 반대쪽 너트)입니다. 한쪽을 돌리는 동안 다른 쪽도 잡을 수 있어야 합니다.')] : []),
      ...groups.flatMap(({ side, key, list, read }) => [
        h('p', { class: 'hint' }, side === 'out' ? `맞변 ${len(Number(key))}의 소켓과 스패너` : `맞변 ${len(Number(key))}의 육각 렌치`),
        h('div', { class: 'wrench-kinds', role: 'list', 'aria-label': side === 'out' ? `맞변 ${len(Number(key))}의 소켓과 스패너` : `맞변 ${len(Number(key))}의 육각 렌치` }, ...list.map((k) => row(k, no++))),
        ...(read ? [] : [hintLine('이 맞변은 규격과 제품표의 치수를 읽지 못해 넣은 값과 제 공구만 견줍니다.')]),
      ]),
      ...(groups.length ? [this.adder(groups)] : []),
      ...(groups.some((g) => g.side === 'out' && g.read)
        ? [
            hintLine('소켓의 바깥지름과 길이는 McMaster-Carr의 DIN 3124 제품표(2026-12-28에 읽음)에서 옮기고, 1/64″까지 반올림된 값이라 바깥지름에 0.2 mm를 더했습니다. 속 깊이는 표에 없어 넣은 값입니다.'),
            hintLine('스패너의 길이와 가장 큰 두께는 2018년판 ISO 10102를 옮긴 표(amesweb.info, 2026-12-28에 읽음)의 것입니다. 입의 바깥 폭은 표에 없어 넣은 값이니 가진 것을 재어 넣으십시오.'),
          ]
        : []),
    );
  }
  /** 지금 넣은 치수를 이름을 붙여 남긴다 */
  private adder(groups: ReturnType<typeof kindsOf>): HTMLElement {
    const f = this.on.fmt();
    const name = h('input', { type: 'text', class: 'dlg-input', maxlength: '60', autocomplete: 'off' });
    const pick = h('select', { class: 'dlg-select' });
    groups.forEach(({ side, key }, i) => {
      const at = f.len(Number(key) / this.on.mm);
      for (const [tool, label] of side === 'in' ? ([['key', `맞변 ${at}의 육각 렌치`]] as const) : ([['socket', `맞변 ${at}의 소켓`], ['spanner', `맞변 ${at}의 스패너`]] as const)) pick.append(h('option', { value: `${i}:${tool}` }, label));
    });
    const wrong = h('p', { class: 'dlg-error', role: 'alert', hidden: true });
    const put = h('button', { type: 'button', class: 'btn small' }, '제 공구로 남기기');
    put.addEventListener('click', () => {
      const text = name.value.trim();
      wrong.hidden = !!text;
      if (!text) {
        wrong.textContent = '공구의 이름을 넣으십시오.';
        name.focus({ preventScroll: true });
        return;
      }
      const [i, tool] = pick.value.split(':') as [string, Trial['tool']];
      const { key } = groups[Number(i)]!;
      const x = this.on.tools()[tool === 'key' ? 'in' : 'out'][key]! as OutSize & InSize;
      this.own = [...this.own, { tool, key, name: text, dims: Object.fromEntries(OWN_DIMS[tool].map((k) => [k, x[k]])) }];
      keepOwn(this.own);
      this.clear();
      this.back();
    });
    return h('div', { class: 'wrench-own' }, h('p', { class: 'hint' }, '재어 넣은 치수를 이름을 붙여 이 브라우저에 남깁니다.'), h('div', { class: 'fit-limits' }, h('label', { class: 'fit-field' }, span('제 공구의 이름'), name), h('label', { class: 'fit-field' }, span('어느 공구'), pick)), wrong, h('div', { class: 'tree-tools' }, put));
  }
}
