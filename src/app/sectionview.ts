/**
 * 「단면 성질」 묶음(560차 — 뷰어 조각 viewerkit.ts에 든다): 속성 탭 맨 위에 켜 둔 단면의 넓이 · 도심 · 단면 2차 모멘트를 보이고, 도심과 축을 3D 단면 위에 그린다.
 *
 * 셈(sectionprops.ts — 내보내기 조각)은 누를 때 한 번이다. 단면을 옮기거나 뒤집거나 보이는 부품이 바뀌거나 분해하면 앞의 값과 축을 지우고 다시 셈할 단추만 남긴다 —
 * 지금 단면의 값이 아닌 수를 보이지 않는다. 단면을 끄면 묶음도 없앤다. 표시 단위 · 언어가 바뀌면 같은 값으로 다시 그린다
 */
import type { Annotation3d, Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { selectRow } from './dialog';
import { h, once } from './dom';
import { type Fmt, screenLanguage } from './display';
import { hasBodies, meshById, sceneNow, type StepDoc } from './doc';
import { fmtCount } from './format';
import { fileSpan } from './ftext';
import type { PanelHost } from './panel';
import { meshNodes } from './physics';
import type { SectionShape, SectionSheet } from './sectionprops';
import { seatCount } from './seats';

type V3 = [number, number, number];
interface State {
  /** 셈한 값. 낡아서 지웠으면 null */
  sheet: SectionSheet | null;
  /** 셈할 때의 평면과 보이던 그물 */
  normal: readonly number[];
  offset: number;
  /** 셈할 때의 자세(597차 — 움직여 본 부품) */
  scene: object;
  ids: readonly string[];
  /** 보이는 값의 그물, 합계는 null. 다시 셈해도 같은 부품을 이어 보인다 */
  pick: string | null;
  /** 자른 부품의 이름(모델 트리와 같은 이름, 바디가 여럿이면 몇 번째) */
  names: { name: string; body?: number }[];
}
/** 문서마다 셈한 단면(문서를 놓으면 함께 놓인다) */
const states = new WeakMap<StepDoc, State>();
/** 지금 그린 묶음 */
let drawn: { d: StepDoc; host: PanelHost; el: HTMLElement } | null = null;

const shownIds = (d: StepDoc, v: Pick<Viewer3d, 'isVisible'>): string[] => d.scene.meshes.filter((m) => v.isVisible(m.id)).map((m) => m.id);

/** 셈한 값을 문서에 둔다 */
export function openSheet(d: StepDoc, sheet: SectionSheet, v: Viewer3d): void {
  const { normal, offset } = v.section!;
  const was = states.get(d)?.pick;
  const { bodies, sum } = sheet;
  const pick = bodies.find((b) => b.id === was)?.id ?? (sum ? null : (bodies.find((b) => b.shape) ?? bodies[0]!).id);
  const node = meshNodes(d.products);
  const nth = new Map<string, number>();
  for (const n of new Set(node.values())) if (hasBodies(n)) n.meshIds.forEach((id, i) => nth.set(id, i + 1));
  const names = bodies.map(({ id }) => {
    const name = meshById(d.scene, id)!.name ?? id;
    return { name, ...(nth.has(id) && name === node.get(id)!.name ? { body: nth.get(id)! } : {}) };
  });
  states.set(d, { sheet, normal, offset, scene: sceneNow(d), ids: shownIds(d, v), pick, names });
}

/** 단면 · 보이기 · 분해가 바뀌었으면 낡은 값을 지운다. 지웠으면 true(앱이 3D 표시를 다시 그린다) */
export function staleSheet(d: StepDoc, v: Viewer3d): boolean {
  const st = states.get(d);
  if (!st) return false;
  const now = v.section;
  if (!now) states.delete(d);
  else {
    if (!st.sheet) return false;
    const same = now.offset === st.offset && now.normal.every((x, k) => x === st.normal[k]) && !(d.explode > 0) && st.scene === sceneNow(d);
    if (same) {
      const ids = shownIds(d, v);
      if (ids.length === st.ids.length && ids.every((id, i) => id === st.ids[i])) return false;
    }
    st.sheet = null;
  }
  refresh(d);
  return true;
}

/** 보이는 값의 모양 */
const picked = (st: State | undefined): SectionShape | null => (st?.sheet ? (st.pick === null ? st.sheet.sum : st.sheet.bodies.find((b) => b.id === st.pick)!.shape) : null);

/** 주축의 색: 두 축(측정 색)과 갈리는 흐린 색 — 두 테마 바탕 모두 3:1을 넘는다(entpick.ts PARTS_COLOR와 같은 값) */
const PRINCIPAL = '#76808f';

/** 3D 단면 위의 도심과 두 축(x · y), 주축이 두 축과 다르면 주축(1 · 2)도 */
export function sheetMarks(d: StepDoc): Annotation3d[] {
  const st = states.get(d);
  const s = picked(st);
  if (!s) return [];
  const { X, Y } = st!.sheet!.frame;
  const [l, b, r, t] = s.reach;
  const over = Math.max(l + r, b + t) * 0.12;
  const at = (x: number, y: number): V3 => [0, 1, 2].map((k) => s.point[k]! + X[k]! * x + Y[k]! * y) as V3;
  const out: Annotation3d[] = [];
  const axis = (from: V3, to: V3, label: string, color?: string): void => {
    const c = color ? { color } : {};
    out.push({ kind: 'distance', a: from, b: to, label: '', ...c }, { kind: 'point', a: to, label, ...c });
  };
  // 주축이 두 축과 겹치면(0° · 90°) 같은 선을 두 번 긋지 않는다
  if (s.angle !== null && Math.abs(Math.sin((s.angle * Math.PI) / 90)) > 1e-6) {
    const a = (s.angle * Math.PI) / 180;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    // 외곽 상자를 벗어날 때까지
    const go = (x: number, y: number): number => Math.min(x ? (x > 0 ? r : l) / Math.abs(x) : Infinity, y ? (y > 0 ? t : b) / Math.abs(y) : Infinity) + over;
    for (const [x, y, name] of [[c, n, '1'], [-n, c, '2']] as const) axis(at(-x * go(-x, -y), -y * go(-x, -y)), at(x * go(x, y), y * go(x, y)), name, PRINCIPAL);
  }
  axis(at(-l - over, 0), at(r + over, 0), 'x');
  axis(at(0, -b - over), at(0, t + over), 'y');
  out.push({ kind: 'point', a: at(0, 0), label: '' });
  return out;
}

/** 축이 향하는 쪽: 모형 축과 나란하면 X · −Y 꼴, 아니면 방향 */
function facing(v: V3, f: Fmt): string {
  const k = v.findIndex((x) => Math.abs(x) > 1 - 1e-9);
  return k < 0 ? `(${f.dir(v)})` : `${v[k]! < 0 ? '−' : ''}${'XYZ'[k]}`;
}

/** 값 줄들: [이름, 기호(아래 글자), 값 글, 값(표시 단위), 단위]. every면 없는 값의 줄도(CSV의 칸) */
type Line = [name: string, sign: readonly [string, string?] | null, text: string, value: number | string, unit: string];
function lines(s: SectionShape, frame: SectionSheet['frame'], f: Fmt, every = false): Line[] {
  const u = f.unit;
  const pow = (v: number, n: 1 | 2 | 3 | 4): [string, number, string] => {
    const unit = u && `${u}${['', '²', '³', '⁴'][n - 1]}`;
    return [n === 1 ? f.len(v) : `${f.tiny(v, n)}${unit && ` ${unit}`}`, v * f.factor ** n, unit];
  };
  const pt = (p: readonly number[]): [string, string, string] => [p.map((v) => f.lenNum(v)).join(f.sep), p.map((v) => Number((v * f.factor).toPrecision(12))).join(' '), u];
  const [l, b, r, t] = s.reach;
  return [
    ['넓이', ['A'], ...pow(s.area, 2)],
    ['바깥 둘레', null, ...pow(s.outer, 1)],
    ...(every || s.inner > 0 ? [['구멍 둘레', null, ...pow(s.inner, 1)] satisfies Line] : []),
    ['도심(모형 좌표)', null, ...pt(s.point)],
    ['도심(단면 왼쪽 아래에서)', null, ...pt(s.at)],
    ['단면의 축', null, `x = ${facing(frame.X, f)} · y = ${facing(frame.Y, f)}`, `x = ${facing(frame.X, f)} · y = ${facing(frame.Y, f)}`, ''],
    ['단면 2차 모멘트', ['I', 'x'], ...pow(s.ix, 4)],
    ['단면 2차 모멘트', ['I', 'y'], ...pow(s.iy, 4)],
    ['단면 상승 모멘트', ['I', 'xy'], ...pow(s.ixy, 4)],
    ['주 단면 2차 모멘트', ['I', '1'], ...pow(s.i1, 4)],
    ['주 단면 2차 모멘트', ['I', '2'], ...pow(s.i2, 4)],
    ['주축 1의 각', ['θ'], s.angle === null ? '모든 방향' : f.deg(s.angle), s.angle === null ? '모든 방향' : Number(s.angle.toPrecision(9)), s.angle === null ? '' : '°'],
    ['극관성 모멘트', ['I', 'p'], ...pow(s.ix + s.iy, 4)],
    ['회전 반지름(x축)', null, ...pow(Math.sqrt(s.ix / s.area), 1)],
    ['회전 반지름(y축)', null, ...pow(Math.sqrt(s.iy / s.area), 1)],
    ['단면 계수(x축)', null, ...pow(s.ix / Math.max(b, t), 3)],
    ['단면 계수(y축)', null, ...pow(s.iy / Math.max(l, r), 3)],
    ['소성 단면 계수(x축)', null, ...pow(s.zx, 3)],
    ['소성 단면 계수(y축)', null, ...pow(s.zy, 3)],
    // 식이 분명한 단면에만 — CSV는 칸을 비워 둔다
    ...(s.j !== null ? [['비틀림 상수', null, ...pow(s.j, 4)] satisfies Line] : every ? [['비틀림 상수', null, '', '', u && `${u}⁴`] satisfies Line] : []),
  ];
}
const plain = (sign: Line[1]): string => (sign ? ` ${sign.join('')}` : '');
const sign = (x: Line[1]): (Node | string)[] => (x ? [' ', x[0], ...(x[1] ? [h('sub', {}, x[1])] : [])] : []);

/** 단면 성질 CSV 줄(머리 줄 포함): 부품마다 한 줄, 여럿이면 끝에 합계. label은 화면 언어로 옮기는 함수 */
export function sheetRows(d: StepDoc, f: Fmt, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const { sheet, normal, offset, names } = states.get(d)!;
  const { bodies, sum, frame } = sheet!;
  const some = sum ?? bodies.find((b) => b.shape)!.shape!;
  const all = (s: SectionShape): Line[] => lines(s, frame, f, true);
  const row = (name: string, s: SectionShape | null, note: string[]): (string | number)[] => [
    name,
    ...(s ? all(s).map((x) => (typeof x[3] === 'string' && x[3] === '모든 방향' ? label(x[3]) : x[3])) : all(some).map(() => '')),
    normal.map((v) => Number(v.toPrecision(9)) + 0).join(' '),
    Number((offset * f.factor).toPrecision(12)),
    note.map(label).join('; '),
  ];
  return [
    [label('이름'), ...all(some).map((x) => `${label(x[0])}${plain(x[1])}${x[4] || x[0] === '주축 1의 각' ? ` (${x[4] || '°'})` : ''}`), label('잘라 내는 쪽'), `${label('단면 위치')}${f.unit ? ` (${f.unit})` : ''}`, label('비고')],
    ...bodies.map((b, i) => row(`${names[i]!.name}${names[i]!.body ? ` · ${label(`바디 ${names[i]!.body}`)}` : ''}`, b.shape, [...(b.shape ? [] : ['윤곽이 닫히지 않음']), ...(b.shape && b.rough ? ['근삿값'] : []), ...(b.shape && b.loose ? ['닫힌 입체가 아님'] : [])])),
    ...(sum ? [row(label('합계'), sum, bodies.some((b) => b.shape && b.rough) ? ['근삿값'] : [])] : []),
  ];
}

/** 그린 묶음을 제자리에서 갈아 끼운다(그 안에 있던 초점은 같은 차례의 칸으로) */
function refresh(d: StepDoc): void {
  const at = drawn;
  if (at?.d !== d || !at.el.isConnected) return;
  const stops = (x: HTMLElement): HTMLElement[] => [...x.querySelectorAll<HTMLElement>('button, select')];
  const held = stops(at.el).indexOf(document.activeElement as HTMLElement);
  const el = sheetView(d, at.host);
  if (!el) {
    at.el.remove();
    drawn = null;
    return;
  }
  at.el.replaceWith(el);
  if (held >= 0) (stops(el)[held] ?? stops(el)[0])?.focus({ preventScroll: true });
}

/** 속성 탭 맨 위에 붙일 묶음(셈하지 않았으면 null) */
export function sheetView(d: StepDoc, host: PanelHost): HTMLElement | null {
  const st = states.get(d);
  drawn = null;
  if (!st) return null;
  const f = host.fmt;
  const kids: HTMLElement[] = [];
  const hint = (...x: (Node | string)[]): void => {
    kids.push(h('p', { class: 'hint' }, ...x));
  };
  const tools = h('div', { class: 'tree-tools' });
  const button = (text: string, act: () => void): void => {
    const b = h('button', { type: 'button', class: 'btn small' }, text);
    b.addEventListener('click', once(act));
    tools.append(b);
  };
  const { sheet, names } = st;
  if (!sheet) {
    hint('단면이나 부품의 보이기·자리가 바뀌어 앞의 값을 지웠습니다.');
    button('다시 셈하기', () => void host.sectionProps());
  } else {
    const { bodies, sum, frame } = sheet;
    const s = picked(st);
    const total = st.pick === null;
    const of = bodies.filter((b) => (total ? b.shape : b.id === st.pick));
    const rough = s ? of.reduce((n, b) => n + b.rough, 0) : 0;
    /** 몸체가 아니라 부품의 수(580차 — 상태 막대 · 부품표와 같게) */
    const pieces = (l: typeof bodies): number => seatCount(d.products, l.map((b) => b.id));
    const open = pieces(bodies.filter((b) => !b.shape));
    if (bodies.length > 1) {
      // 부품이 많아도 한 줄 — 값이 바로 밑에 보인다. 부품 이름은 파일 글이라 줄마다 옮기지 않고 앱 낱말만 옮겨 섞는다
      const tr = (ko: string): string => translate(ko, screenLanguage());
      const name = (i: number): string => [names[i]!.name, names[i]!.body && tr(`바디 ${names[i]!.body}`)].filter(Boolean).join(' · ');
      const size = (v: SectionShape | null, about: boolean): string => (v ? `${about ? '≈ ' : ''}${f.area(v.area)}` : tr('윤곽이 닫히지 않음'));
      const row = selectRow(
        '부품',
        [
          ...(sum ? [['', `${tr(`부품 ${fmtCount(pieces(bodies.filter((b) => b.shape)))}개의 합계`)} · ${size(sum, bodies.some((b) => b.shape && b.rough))}`] as [string, string]] : []),
          ...bodies.map((b, i): [string, string] => [b.id, `${name(i)} · ${size(b.shape, b.rough > 0)}`]),
        ],
        st.pick ?? '',
        (v) => {
          st.pick = v || null;
          refresh(d);
          host.drawMarks();
        },
      );
      row.classList.add('cut-pick');
      for (const o of row.querySelectorAll('option')) o.translate = false;
      kids.push(row);
    } else kids.push(h('p', { class: 'cut-of' }, h('b', {}, fileSpan(names[0]!.name), ...(names[0]!.body ? [' · ', h('span', {}, `바디 ${names[0]!.body}`)] : []))));
    if (s) {
      kids.push(
        h(
          'dl',
          { class: 'cut-props' },
          ...lines(s, frame, f).map(([name, mark, text, , unit]) =>
            h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, h('span', {}, name), ...sign(mark)), h('dd', { class: 'v', title: text, translate: unit || name === '단면의 축' ? 'no' : null }, `${rough && unit && unit !== '°' ? '≈ ' : ''}${text}`)),
          ),
        ),
      );
      if (rough) hint(`곡선 ${fmtCount(rough)}개는 원이나 타원이 아니어서 맞춘 선으로 셈한 어림값입니다(곡선과의 차이 ${f.tiny(of.reduce((n, b) => Math.max(n, b.sag), 0), 1)}${f.unit && ` ${f.unit}`} 이하).`);
      if (of.some((b) => b.loose)) hint('닫힌 입체가 아닌 부품은 윤곽 안을 채운 것으로 셈했습니다.');
      if (total) hint('합계는 모양만 더한 값입니다. 재질의 차이는 넣지 않았고 겹친 부품은 두 번 셉니다.');
      if (total && open) hint(`윤곽이 닫히지 않은 부품 ${fmtCount(open)}개는 합계에서 뺐습니다.`);
      hint('보이는 부품만 셈합니다. x축은 단면에서 오른쪽, y축은 위쪽이고 둘 다 도심을 지납니다(3D 보기에 그린 축, 단면 윤곽 DXF와 같은 방향).');
      hint('상승 모멘트는 ∫xy dA이고 주축의 각은 x축에서 반시계 방향입니다. 단면 계수는 도심에서 가장 먼 점까지로 나눈 값이고, 소성 단면 계수는 넓이를 반으로 나누는 축에서 잰 1차 모멘트의 합입니다.');
      hint('비틀림 상수는 식이 있는 단면(원 · 동심 고리 · 타원 · 네모 · 정삼각형)에만 적습니다. 그 밖의 단면에서 극관성 모멘트는 비틀림 상수가 아닙니다.');
    } else hint('이 부품은 윤곽이 닫히지 않아 셈하지 않았습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.');
    if (bodies.some((b) => b.shape)) {
      if (s) button('값 복사', () => void host.copySheet((label) => lines(s, frame, f).map((x) => [`${label(x[0])}${plain(x[1])}`, x[3] === '모든 방향' ? label(x[3]) : x[3], x[4]].join('\t')).join('\n')));
      button('단면 성질 CSV로 저장', () => void host.saveHoles((label) => sheetRows(d, f, label), 'section'));
    }
  }
  button('결과 지우기', () => {
    states.delete(d);
    refresh(d);
    host.drawMarks();
  });
  const el = h('section', { class: 'prop-group' }, h('h2', {}, '단면 성질'), ...kids, tools);
  drawn = { d, host, el };
  return el;
}

/** 묶음의 첫 줄이 패널 본문 맨 위에 오게 굴리고, 셈한 것을 화면 읽기에 알린다 */
export function showSheet(d: StepDoc): void {
  const at = drawn;
  if (at?.d !== d) return;
  const body = at.el.closest('.panel-body');
  if (body) body.scrollTop += at.el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  const s = picked(states.get(d));
  if (s) at.host.say?.(`단면 성질을 셈했습니다: 넓이 ${at.host.fmt.area(s.area)}`);
}
