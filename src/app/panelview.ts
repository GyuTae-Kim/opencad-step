/**
 * 패널 본문 가운데 문서가 있어야 그리는 몫(223차 — 뷰어 조각 viewerkit.ts에 든다, 첫 화면 JS 밖. panel.ts에서 옮김):
 * 레이어 탭 본문(layersView — renderLayers), 제품 탭의 간섭 검사 묶음(interferenceView — interferenceSection), 아래 띠 줄(footView — renderFoot와
 * 고른 면·모서리·개체 측정 줄). 앱은 뷰어를 만들 때(app.ts ensureViewer — 조각을 받은 뒤) 나무 조각과 함께 패널에 넣고(`panel.kit`) 그다음에 문서를 보이므로
 * 패널이 이 모듈을 부를 때 조각은 늘 와 있다(받기 실패는 ensureViewer가 알리고 문서를 보이지 않는다 — 「받는 중」 길이 없다, 222차 속성 탭 꼴).
 * 코드는 panel.ts의 것을 글자 그대로 옮겼다(`this.host` → host). 고른 것이 바뀔 때 쌍 버튼 강조만 고치는 길(onSelection)은 패널에 남아 같은 markPair를 쓴다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { h, icon, once } from './dom';
import { clipText, FILE_TEXT_MAX, fileSpan, isolateText } from './ftext';
import { fullText } from './fulltext';
import type { Fmt } from './display';
import { bodyTitle, hasBodies, meshById, multiLabel, productAt, productKeyOf, type FaceIndex, type ItemSelection, type PickUnit, type ProductNode, type StepDoc } from './doc';
import { isFullCircle, type EdgePick } from './edges';
import { facesText } from './facepick';
import { faceKindLabel, type FacePick } from './faces';
import { idText } from './entityid';
import { fmtCount } from './format';
import type { Host } from './findgroup';
import type { FitFaces, InterferenceMesh, InterferencePair } from './interference';
import { coneFacts, edgeSummary, edgeTitle, entityHint, faceSummary, lineValue, panelMeasureHint } from './measure';
import { leftOut, MANY_LAYERS } from './looks';
import { markPair, type PanelHost } from './panel';
import { pmiTypeLabel } from './pmiview';
import { seatCount } from './seats';
import { snapPair } from './snap';
import { nodeLabel } from './tree';
import { NO_LAYER } from './visibility';
import { warningNodes } from './warnparts';

/** 패널 묶음(panel.ts와 같은 꼴 — 제목 h2, 491차 h3에서 — h1 다음 단계) */
const section = (title: string | (Node | string)[], ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', {}, ...(typeof title === 'string' ? [title] : title)), ...children.filter((c): c is HTMLElement => !!c));

/**
 * 표 줄의 보이기 확인 칸을 라벨로 감싼다: 손가락 기기에서 라벨이 44×44 누르는 자리가 된다(styles.css `.cb-hit`).
 * 이름은 옆의 이름 단추(강조)가 따로 누르므로 라벨에 넣지 않고, 칸의 이름은 칸의 aria-label 그대로
 */
const cbHit = (cb: HTMLInputElement): HTMLElement => h('label', { class: 'cb-hit' }, cb);

/**
 * 511차(사용자 원칙 2026-11-02 「크기로 자르지 말 것」 — SKP 505차 속성 열쇠·재질과 같은 꼴): 긴 목록은 step줄씩 그리고, 남으면 목록 밑에 안내(hint — 지금 그린 줄 수)와
 * 「N줄 더 보기」(모델 트리와 같은 글·꼴 — panel.ts)로 끝까지 잇는다. 전에는 간섭 쌍 200·정보 탭 경고 300 밖은 안내 글뿐이라 볼 길이 없었다.
 * 늘린 줄 수는 문서마다 shown에 남겨 다시 그려도(탭 오가기·겹친 부피 끝·표시 단위) 그대로다. 단추에 초점이 있었으면 새로 보인 첫 줄로(단추는 이은 줄 아래로 밀린다).
 * 349차(WCAG 1.3.1·4.1.2 — NC 338 꼴): step을 넘는 목록이면 항목마다 전체 수·자리 — 화면 읽기가 「200개 목록」이 아니라 「N개 가운데 M번째」로 읽는다
 */
export function growList<T, K extends object = StepDoc>(d: K, shown: WeakMap<K, number>, step: number, all: readonly T[], list: HTMLElement, row: (x: T) => HTMLElement, hint: (n: number) => string): HTMLElement[] {
  const add = (to: number): HTMLElement | undefined => {
    const from = list.childElementCount;
    for (const [i, x] of all.slice(from, to).entries()) {
      const el = row(x);
      if (all.length > step) {
        el.setAttribute('aria-setsize', String(all.length));
        el.setAttribute('aria-posinset', String(from + i + 1));
      }
      list.append(el);
    }
    return list.children[from] as HTMLElement | undefined;
  };
  add(Math.max(step, shown.get(d) ?? 0));
  const more = (): HTMLElement | null => {
    const n = list.childElementCount;
    if (n >= all.length) return null;
    const b = h('button', { type: 'button', class: 'btn small' }, `${fmtCount(Math.min(step, all.length - n))}줄 더 보기`);
    const el = h('div', { class: 'tree-more' }, h('p', { class: 'hint' }, hint(n)), b);
    b.addEventListener('click', () => {
      const had = document.activeElement === b;
      shown.set(d, n + step);
      const first = add(n + step);
      const next = more();
      if (next) el.replaceWith(next);
      else el.remove();
      if (!had || !first) return;
      const to = first.querySelector<HTMLElement>('button') ?? first;
      if (to === first) to.tabIndex = -1;
      to.focus({ preventScroll: true });
    });
    return el;
  };
  const tail = more();
  return tail ? [list, tail] : [list];
}

/** 512차: 한 줄 칸의 파일 글 [가리킬 글(#번호·짧은 이름), 무엇(이름·값 …), 글, 551차: 칸에 다 들지 않을 글자 수(없으면 FILE_TEXT_MAX)] */
export type LongText = readonly [ref: string, field: string, text: string | undefined, max?: number];

/**
 * 512차: PMI 표(26px 가상 목록 줄)·레이어 이름 단추·저장된 보기 단추는 한 줄 말줄임이라 「전체 값 보기」를 둘 자리가 없다 — 그 글 가운데 잘린 것만 목록 바로 밑에
 * 「#번호 값」 줄로 모아 단추(fulltext.ts)를 둔다. 잘린 것이 없으면(보통) 아무것도 그리지 않는다. 100줄씩 잇는다(growList).
 * 551차: 칸에 다 들지 않을 글자 수(max)를 준 글은 그보다 길면 온 글을 그대로 둔다(1,000자를 넘어야 단추)
 */
export function longTexts(d: StepDoc, shown: WeakMap<StepDoc, number>, items: readonly LongText[]): HTMLElement[] {
  const long = items.filter((x) => x[2] && x[2].length > (x[3] ?? FILE_TEXT_MAX));
  const row = ([ref, field, text]: LongText): HTMLElement => h('div', { class: 'prop-row', role: 'listitem' }, h('span', { class: 'k' }, ref, ' ', h('span', {}, field)), h('span', { class: 'v' }, fullText(text!, ref) ?? fileSpan(text!)));
  return long.length ? growList(d, shown, 100, long, h('div', { role: 'list' }), row, (n) => `처음 ${fmtCount(n)}개만 보입니다.`) : [];
}

/** 512차: 문서마다 「더 보기」로 늘린 긴 레이어 글 줄 수 */
const longLayers = new WeakMap<StepDoc, number>();

/**
 * 검사 워커(check.worker.ts)에 보낼 그물(앱 입구 runInterference에서 옮김 — 546차). 546차: 닫힌 입체는 면 표도 함께 — 워커가 구멍·축을 나눈 현 때문에
 * 생긴 교차를 가른다(interference.ts onlyFacets). 같은 부품을 여러 자리에 놓았으면 면 표 하나를 함께 가리켜 복제도 한 번이다
 */
export function checkMeshes(meshes: readonly Mesh3d[], faces: FaceIndex | null): InterferenceMesh[] {
  const fits = new Map<number, FitFaces>();
  const fit = (id: string): FitFaces | undefined => {
    const i = faces?.tableOf.get(id);
    const t = i === undefined ? undefined : faces!.tables[i];
    if (!t) return undefined;
    let f = fits.get(i!);
    if (!f) fits.set(i!, (f = { triStart: t.triStart, kinds: t.kinds, params: t.params, names: faces!.kinds }));
    return f;
  };
  return meshes.map((m) => {
    const f = m.closed ? fit(m.id) : undefined;
    return { id: m.id, positions: m.positions, ...(m.indices ? { indices: m.indices } : {}), ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}), ...(m.closed ? { closed: true } : {}), ...(f ? { faces: f } : {}) };
  });
}

/**
 * 549차: 그물 id → 간섭 쌍 줄에 쓸 이름. 한 이름이 그물 하나뿐이면 그 이름 그대로, 여럿이면(같은 부품을 여러 자리에 놓음) 모델 트리 줄이 보이는 것 — 자리 이름, 이름 없는 바디의
 * 차례 — 을 붙이고, 그래도 같으면(두 번 놓은 하위 조립 안의 같은 자리) 갈릴 때까지 윗마디를 앞에 붙인다. 파일에 가를 이름이 없으면 트리에서 위부터 센 차례 (1) · (2).
 * 전에는 부품 이름뿐이라 같은 부품을 여러 자리에 놓은 조립에서 쌍 줄이 모두 같은 글이었다
 */
function partPlaces(d: StepDoc): Map<string, string> {
  const known = places.get(d.products);
  if (known) return known;
  const out = new Map<string, string>();
  interface Row {
    id: string;
    name: string;
    /** 바디 차례까지 */
    body: string;
    /** 자리 이름까지 */
    own: string;
    /** 윗마디 이름들(위부터) */
    up: readonly string[];
  }
  const rows: Row[] = [];
  const walk = (nodes: readonly ProductNode[], up: readonly string[]): void => {
    for (const n of nodes) {
      const l = nodeLabel(n);
      const place = l.instance ? ` · ${isolateText(l.instance)}` : '';
      n.meshIds.forEach((id, i) => {
        const raw = meshById(d.scene, id)?.name ?? id;
        const name = isolateText(raw);
        const nth = raw === n.name && hasBodies(n) ? ` · 바디 ${i + 1}` : '';
        rows.push({ id, name, body: name + nth, own: name + place + nth, up });
      });
      if (n.children.length) walk(n.children, [...up, (n.name || n.productId ? isolateText(l.name) : l.name) + place]);
    }
  };
  walk(d.products, []);
  /** k번째 글: 0 부품 이름, 1 바디 차례까지, 2 자리 이름까지, 3부터 가까운 윗마디를 하나씩 앞에 */
  const text = (r: Row, k: number): string => (k < 2 ? (k ? r.body : r.name) : [...r.up.slice(Math.max(0, r.up.length - k + 2)), r.own].join(' › '));
  /** 글이 같은 그물들을 k번째 글부터 갈릴 때까지 가른다(갈리지 않는 글은 건너뛴다). short는 마지막으로 갈린 글 */
  const split = (all: readonly Row[], k: number, short: number): void => {
    if (all.length === 1) {
      out.set(all[0]!.id, text(all[0]!, short));
      return;
    }
    const by = new Map<string, Row[]>();
    for (const r of all) {
      const t = text(r, k);
      const same = by.get(t);
      if (same) same.push(r);
      else by.set(t, [r]);
    }
    if (by.size > 1) for (const same of by.values()) split(same, k + 1, k);
    else if (all.some((r) => r.up.length > k - 2)) split(all, k + 1, short);
    else all.forEach((r, i) => out.set(r.id, `${text(r, Math.max(2, short))} (${i + 1})`));
  };
  split(rows, 0, 0);
  places.set(d.products, out);
  return out;
}
const places = new WeakMap<readonly ProductNode[], Map<string, string>>();
/** partPlaces가 섞은 앱 글(「바디 2」 · 이름 없는 마디) — 있으면 번역층이 옮길 칸, 없으면 파일 글뿐 */
const PLACE_WORDS = /\u2069 · 바디 \d|› \(이름 없음\)|^\(이름 없음\)|↔ \(이름 없음\)/;

/** 간섭 한 쌍의 이름표(고른 묶음 이름과 같다): "A ↔ B" — 안에 든 쌍은 앞이 안쪽 부품. 이름은 파일 글이라 방향을 가둔다(ftext.ts) */
export function interferenceLabel(d: StepDoc, p: Pick<InterferencePair, 'a' | 'b'>): string {
  return `${placeName(d, p.a)} ↔ ${placeName(d, p.b)}`;
}
/** 그물 하나의 이름: 같은 부품이 여럿이면 자리까지(591차: 끼움 표 CSV도 이 이름이다) */
export const placeName = (d: StepDoc, id: string): string => partPlaces(d).get(id) ?? isolateText(meshById(d.scene, id)?.name ?? id);

/** 511차: 문서마다 「더 보기」로 늘린 간섭 쌍 줄 수(새 검사를 시작하면 처음으로) */
const pairsShown = new WeakMap<StepDoc, number>();

/**
 * 제품 탭의 간섭 검사 묶음(panel.ts — 탭을 그릴 때와 진행·결과가 바뀔 때 갈아 끼운다).
 * fresh: 워커 알림으로 묶음을 갈아 끼울 때(onInterference). 그때 새로 붙는 오류 줄은 role=alert로 화면 읽기 프로그램이 읽게 한다(143차 — 전에는 role·aria-live 없는 새 줄이라
 * 「검사 중…」 뒤 아무것도 듣지 못했다. 쌍 수는 앱 알림 상자가 알린다). 탭을 다시 그릴 때(나무 펼치기·거르기·보이기)는 같은 오류를 다시 읽히지 않게 role 없이.
 * 패널이 닫혀 있으면 거짓(156차 — 오류는 알림 상자가 알리고, 다시 열 때 숨었던 줄이 한 번 더 읽히지 않게)
 * old: 앞서 그린 묶음 — 319차(WCAG 2.2.2·4.1.3): 검사 중 진행 수만 바뀌면(같은 결과 — 워커가 100 ms마다 알림) 그 글만 고쳐 old를 돌려준다(질량 속성 「계산 중」
 * propsview refresh 꼴). 전에는 진행마다 갈아 끼워 Tab으로 간 「멈추기」 초점이 새 단추로 옮겨지고(panel.ts swap — 139차) 화면 낭독기가 검사 내내 「멈추기 단추」를 초당 열 번까지 다시 읽었다
 */
export function interferenceView(d: StepDoc, host: PanelHost, fresh = false, old?: HTMLElement | null): HTMLElement {
  const st = d.interference!;
  const count = st.total ? ` ${fmtCount(st.done)} / ${fmtCount(st.total)}` : '';
  const was = old && shownChecks.get(old);
  if (was && st.running && was[0].result === st.result) {
    // 진행 수 줄의 끝 칸(수)을 그 자리째 간다 — 쥔 글 마디를 고치지 않는다(276차: 브라우저 번역이 그 칸을 감싸 바꿔 넣었어도 새 수가 보이게)
    was[1].lastChild?.replaceWith(count);
    was[0] = st;
    return old!;
  }
  const kids: HTMLElement[] = [];
  const clear = h('button', { type: 'button', class: 'btn small' }, st.running ? '멈추기' : '결과 지우기');
  // 294차: 두 번 누름의 둘째는 버린다(once) — 겹친 부피를 구하는 중 「멈추기」를 누르면 묶음을 다시 그려 같은 자리가 「결과 지우기」라 둘째 누름이 찾은 쌍을 지웠다
  clear.addEventListener('click', once(() => host.clearInterference()));
  /** 진행 수 줄(검사 중일 때만 — 319차 shownChecks) */
  let line: HTMLElement | undefined;
  if (st.running && !st.result) kids.push((line = h('p', { class: 'hint' }, h('span', {}, '검사 중…'), count)));
  // 336차(WCAG 3.1.2): 까닭이 날 오류 글(검사 워커·브라우저의 영어 예외 문구)이면 lang="en" 마디로(warnparts.ts — 알림 상자 조각과 같은 길)
  else if (st.error) kids.push(h('p', { class: 'hint', role: fresh && 'alert' }, h('span', {}, '검사하지 못했습니다:'), ' ', ...warningNodes(st.error, true)));
  if (!st.result) pairsShown.delete(d);
  else {
    const r = st.result;
    const f = host.fmt;
    const inside = r.pairs.filter((p) => p.inside).length;
    kids.push(
      h('p', { class: 'hint' }, h('span', {}, '범위가 겹친 쌍'), ` ${fmtCount(r.tested)} · `, h('span', {}, '간섭'), ` ${fmtCount(r.pairs.length)}`, ...(inside ? [' · ', h('span', {}, `안에 듦 ${fmtCount(inside)}`)] : []), ` · ${fmtCount(r.ms)} ms`),
    );
    // 쌍을 찾은 뒤 워커가 겹친 부피를 구하는 동안(쌍 목록은 먼저 보인다)
    if (st.running) kids.push((line = h('p', { class: 'hint' }, h('span', {}, '겹친 부피 계산 중…'), count)));
    // 151차: 쌍 줄을 목록(role=list·listitem)으로 — 화면 읽기 프로그램이 쌍 수·차례를 읽는다(SKP 156차 꼴, ul·li가 아니라 스타일시트가 들지 않음).
    // 겹친 부피 줄이 없는 쌍은 이름 줄이 곧 항목, 있으면 두 줄을 한 항목 칸에 담는다(묶음은 블록이고 두 줄 선택자는 클래스뿐이라 모양 그대로)
    const item = (p: InterferencePair): HTMLElement => {
      const label = interferenceLabel(d, p);
      const b = h('button', { type: 'button', class: 'link-btn', 'data-pair': label, 'data-ids': `${p.a} ${p.b}`, title: p.inside ? '누르면 안쪽 부품을 강조하고 그것으로 맞춰 봅니다' : '누르면 교차하는 삼각형을 강조하고 두 부품으로 맞춰 봅니다' }, h('span', PLACE_WORDS.test(label) ? { 'data-i18n-ui': '' } : { translate: 'no' }, label));
      markPair(b, d.items);
      b.addEventListener('click', () => host.showInterference(p));
      // 안에 든 쌍: 겉면이 만나지 않아 교차 삼각형 수 대신 "안에 듦"(앞이 안쪽 부품)
      const chip = p.inside ? h('span', { class: 'chip dim-chip', title: '앞 부품이 뒤 부품 안에 통째로 들었습니다(겉면은 만나지 않음)' }, '안에 듦') : p.snug ? h('span', { class: 'chip dim-chip', title: '자유 곡면을 삼각형으로 나눈 오차 안에서만 겹쳤습니다' }, '꼭 맞음?') : h('span', { class: 'chip dim-chip', title: '교차하는 삼각형 쌍 수' }, fmtCount(p.count));
      const row = h('div', { class: `prop-row${p.volume === undefined ? '' : ' has-vol'}`, role: p.volume === undefined && 'listitem' }, b, chip);
      // 겹친 부피(두 그물이 닫힌 입체일 때 — 광선 표본 어림): 이름 아래 줄에, 어림 오차는 부피에 견준 몫을 유효 숫자 두 자리쯤으로(전체 값은 title)
      if (p.volume === undefined) return row;
      const rel = p.volume && p.volumeErr ? (100 * p.volumeErr) / p.volume : 0;
      // 394차(NC 386차 꼴): 자리 한도 6으로 「±0%」이던 5e-7 % 밑 몫(칸마다 길이가 같아 오차가 부동소수 잡음뿐인 겹침)은 첫 유효 자리까지
      const text = `≈ ${f.vol(p.volume)}${rel > 0 ? ` ±${f.posNum(rel, Math.min(6, Math.max(1, 1 - Math.floor(Math.log10(rel)))))}%` : ''}`;
      return h('div', { role: 'listitem' }, row, h('div', { class: 'vol-line', title: `겹친 부피 ≈ ${f.vol(p.volume)} ± ${f.vol(p.volumeErr ?? 0)}` }, h('span', {}, '겹친 부피'), ' ', h('span', { class: 'vol-val' }, text)));
    };
    // 140차: 다 그리지 않았으면 목록 밑에 남은 쌍 수(머리 줄의 「간섭」은 온 수), 511차부터 「N줄 더 보기」로 끝까지
    const LIMIT = 200;
    const list = h('div', { role: 'list' });
    list.addEventListener('keydown', pairKeys);
    // 603차 검토: 저장 단추는 목록 앞에 — 묶음을 갈아 끼울 때 초점은 뒤에서 센 차례로 돌려주므로(panel.ts swap), 셈이 끝나며 뒤에 생기는 단추는 보던 쌍의 초점을 한 줄 밀었다
    if (r.pairs.length && !st.running) kids.push(h('div', { class: 'tree-tools' }, clashSaver(d, host as Host)));
    if (r.pairs.length) kids.push(...growList(d, pairsShown, LIMIT, r.pairs, list, item, (n) => `그 밖 ${fmtCount(r.pairs.length - n)}쌍은 목록에 넣지 않았습니다.`));
    if (inside) kids.push(h('p', { class: 'hint' }, '안에 든 부품은 바깥 부품에 가려 보이지 않을 수 있습니다 — X-ray 그리기나 나머지 흐리게로 보십시오.'));
    if (r.pairs.some((p) => p.snug))
      kids.push(h('p', { class: 'hint' }, '「꼭 맞음?」은 자유 곡면(회전·밀기·B-스플라인)을 삼각형으로 나눈 오차 안에서만 겹친 쌍입니다. 꼭 맞은 끼움인지 그만큼 얕은 간섭인지 가르지 못합니다.'));
    // 549차: 값을 실은 쌍이 있을 때만(셈한 쌍 수로 보면 모두 얕아 하나도 적지 않은 목록에도 나왔다)
    if (r.pairs.some((p) => p.volume !== undefined))
      kids.push(h('p', { class: 'hint' }, '겹친 부피(≈)는 화면 메시를 광선으로 훑은 어림값입니다. ±는 광선 어림의 오차이고, 곡면을 삼각형으로 나눈 오차는 들지 않습니다.'));
    if (r.volumes?.thin) kids.push(h('p', { class: 'hint' }, '겹침이 곡면을 삼각형으로 나눈 오차에 묻힐 만큼 얕은 쌍은 겹친 부피를 적지 않았습니다.'));
    if (r.volumes?.left) kids.push(h('p', { class: 'hint' }, `시간 한도로 ${fmtCount(r.volumes.left)}쌍은 겹친 부피를 구하지 못했습니다.`));
    if (st.stopped) kids.push(h('p', { class: 'hint' }, '겹친 부피 계산을 멈췄습니다.'));
    // 551차: 검사한 것은 그린 부품뿐이다
    for (const t of leftOut(d)) kids.push(h('p', { class: 'hint' }, t));
    if (!r.pairs.length) kids.push(h('p', { class: 'hint' }, '간섭을 찾지 못했습니다. 맞닿은 면·모서리는 간섭으로 치지 않습니다(닫히지 않은 면 모형은 안에 들었는지 보지 않습니다).'));
  }
  const el = section('간섭 검사', ...kids, h('div', { class: 'tree-tools' }, clear));
  if (line) shownChecks.set(el, [st, line]);
  return el;
}

/** 603차: 찾은 쌍을 모두 CSV로(저장하는 조각은 누를 때 받는다) */
function clashSaver(d: StepDoc, host: Host): HTMLElement {
  const b = h('button', { type: 'button', class: 'btn small', title: '간섭한 두 부품과 겹친 부피를 쌍마다 한 줄씩 저장합니다' }, 'CSV로 저장');
  const save = (): void => {
    const again = host.fail?.('CSV 저장 기능을 받지 못했습니다.', save);
    void import('./hitcsv').catch(again).then((m) => {
      const pairs = d.interference?.result?.pairs;
      // 받는 사이 다른 문서를 열었으면 그 문서의 이름으로 저장하게 된다
      if (m && pairs && (host as { doc?: StepDoc | null }).doc === d) void host.saveDxf?.(m.clashCsv(d, pairs, host.fmt));
    });
  };
  b.addEventListener('click', once(save));
  return b;
}

/** 548차: 간섭 쌍 목록(557차: 구멍 표도)의 ↑↓·Home·End는 앞뒤·처음·끝 쌍으로 초점만 옮긴다(모델 트리 줄과 같은 글쇠 — 전에는 패널이 굴렀다). 고르기는 Enter·Space, Tab 차례는 그대로 */
export const pairKeys = (e: KeyboardEvent): void => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-pair]')];
  const i = all.indexOf(e.target as HTMLElement);
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
  if (i < 0 || to === undefined) return;
  e.preventDefault();
  all[to]?.focus();
};

/** 319차: 검사 중에 그린 간섭 묶음마다 그때 상태와 진행 수 줄(interferenceView old — 묶음을 놓으면 함께 놓인다) */
const shownChecks = new WeakMap<HTMLElement, [NonNullable<StepDoc['interference']>, HTMLElement]>();

/** 레이어 탭 본문(패널이 본문에 붙인다) */
export function layersView(d: StepDoc, host: PanelHost): HTMLElement {
  const v = d.vis;
  const tools = h('div', { class: 'tree-tools' });
  const mk = (label: string, title: string, run: () => void) => {
    const b = h('button', { type: 'button', class: 'btn small', title }, label);
    b.addEventListener('click', run);
    tools.append(b);
  };
  mk('모두 켜기', '레이어를 모두 켭니다', () => host.setAllLayersVisible(true));
  mk('모두 끄기', '레이어를 모두 끕니다', () => host.setAllLayersVisible(false));
  const inLayer = new Set<string>();
  for (const l of d.layers) for (const id of l.itemIds) inLayer.add(id);
  const loose: string[] = [];
  for (const m of d.scene.meshes) if (!inLayer.has(m.id)) loose.push(m.id);
  for (const l of d.scene.lines) if (!inLayer.has(l.id)) loose.push(l.id);
  for (const p of d.scene.points ?? []) if (!inLayer.has(p.id)) loose.push(p.id);
  const tbody = h('tbody');
  // 파일 레이어의 이름·설명은 파일 글(번역하지 않음·방향 가둠·길이 한도 — ftext.ts). "(레이어 없음)"·그 설명은 화면 글
  const addRow = (idx: number, name: string, title: string, ids: string[], fileHidden: boolean, data = true) => {
    const on = v.layerOn(idx);
    const nm = data ? isolateText(name) : name;
    const cb = h('input', { type: 'checkbox', 'aria-label': `${nm} 레이어 보이기` });
    cb.checked = on;
    cb.addEventListener('change', () => host.setLayerVisible(idx, cb.checked));
    const label = `레이어 ${nm}`;
    const selected = d.items?.label === label;
    const tip = data ? isolateText(title) : title;
    // 182차(WCAG 4.1.2): 누르면 강조·다시 누르면 푸는 토글이라 강조(.sel)를 aria-pressed로도(전에는 화면 읽기에 강조가 드러나지 않았다 — PMI 이름 단추와 같은 꼴)
    const nameBtn = h('button', { type: 'button', class: `link-btn${selected ? ' sel' : ''}`, 'aria-pressed': String(selected), title: `${tip}${tip ? ' · ' : ''}누르면 이 레이어의 형상을 강조합니다(두 번 누르면 맞춰 보기)` }, data ? fileSpan(name) : h('span', {}, name));
    nameBtn.addEventListener('click', (ev) => {
      if (ev.detail === 2) host.selectItems(ids, label, true);
      else if (ev.detail <= 1) host.selectItems(selected ? null : ids, label);
    });
    tbody.append(
      h(
        'tr',
        { class: on ? '' : 'off' },
        h('td', {}, h('span', { class: 'check' }, cbHit(cb), nameBtn, fileHidden ? h('span', { class: 'chip dim-chip', title: '파일이 숨긴 레이어(INVISIBILITY)' }, '숨김') : null)),
        h('td', { class: 'num' }, fmtCount(ids.length)),
      ),
    );
  };
  d.layers.forEach((l, i) => addRow(i, l.name, l.description, l.itemIds, !l.visible));
  if (loose.length) addRow(NO_LAYER, '(레이어 없음)', '어느 레이어에도 들지 않은 형상', loose, false, false);
  return section(
    `레이어 ${fmtCount(d.layers.length)}개`,
    tools,
    // 390차: 이름 단추의 누르기 풀이(강조·두 번 누르면 맞춰 보기)는 말풍선뿐이라 손가락 기기에서 볼 길이 없었다 — PMI 표(133차 pmiview.ts tapHint)와 같은 꼴·같은 글로
    // 손가락 기기에서만 보이는 안내 줄을 표 위에 한 줄(줄이 많으면 표 밑은 끝까지 굴려야 보인다). 새 원문 0
    h('p', { class: 'hint coarse-only' }, '누르면 강조(두 번 누르면 맞춰 보기)'),
    // 317차(WCAG 1.3.1): 표 이름은 지금 탭 단추 「레이어 N」(panel.ts 탭 id — 새 글 0, 전에는 이름 없는 표)
    h('table', { class: 'grid', 'aria-labelledby': 'tab-layers' }, h('thead', {}, h('tr', {}, h('th', {}, '레이어'), h('th', { class: 'num' }, '항목'))), tbody),
    ...longTexts(d, longLayers, d.layers.flatMap((l): LongText[] => [[isolateText(clipText(l.name, 40)), '이름', l.name], [isolateText(clipText(l.name, 40)), '설명', l.description]])),
    h('p', { class: 'hint' }, 'PRESENTATION_LAYER_ASSIGNMENT로 묶은 형상입니다. 파일이 숨긴 레이어는 처음에 꺼져 있습니다.'),
    d.layers.reduce((n, l) => n + l.itemIds.length, 0) > inLayer.size ? h('p', { class: 'hint' }, MANY_LAYERS) : null,
  );
}

/**
 * 588차: 고른 묶음의 이름표 뒤에 적는 수. 전에는 형상을 세어, 볼트마다 바디가 둘인 볼트 넷이 「8개」였다. 부품은 부품으로, 부품의 일부 바디만 고른 것은 바디로 센다(multiLabel).
 * 이름표가 이미 그 수이거나(「부품 4개」) 두 이름을 다 적은 간섭 쌍이면 ''. 면을 칠한 묶음(구멍 표의 줄 · 의미 PMI)은 그 면이 놓인 부품의 수
 */
function howMany(d: StepDoc, { ids, label, ranges }: ItemSelection): string {
  if (ranges) return ids.length === 2 && interferenceLabel(d, { a: ids[0]!, b: ids[1]! }) === label ? '' : `부품 ${fmtCount(seatCount(d.products, ids))}개`;
  const say = (unit: PickUnit): string => multiLabel(d.products, ids, unit, d.vis.pmiIds);
  return label === say('part') || label === say('body') ? '' : say('part');
}

/** 아래 띠 줄(고른 것·측정 결과 — 패널이 띠에 붙이고, 줄이 없으면 띠를 숨긴다) */
export function footView(d: StepDoc, host: PanelHost): HTMLElement[] {
  const lines: HTMLElement[] = [];
  const fm = host.fmt;
  const u = fm.unit;
  const p = d.pick;
  const fitBtn = (): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: 'btn small foot-fit', title: '고른 것으로 맞춰 보기' });
    b.append(icon('focus', 14), h('span', {}, '고른 부품 보기'));
    b.addEventListener('click', () => host.fitSelection());
    return b;
  };
  const node = d.selKey ? productAt(d.products, d.selKey) : null;
  // 539차: 머리는 고른 길이 아니라 고른 것의 종류(제품 · PMI · 바디) — 3D에서 누른 것 · 나무 · PMI 탭 · 받은 보기 링크가 같은 줄이고, 누른 자리(점 · 법선 · 면)만 3D 길에 더 붙는다.
  // 전에는 3D 길이 「고른 것」(PMI는 「고른 PMI 폭 20 · 곡선 주석」), 나무 · 링크가 「고른 제품」 · 「고른 바디」, PMI 탭 · 링크가 「고른 것 PMI 폭 20 · 1개」였다.
  // 묶음 이름표가 「PMI 」로 시작하는 항목 하나(PMI 탭 · 링크 · 여러 개 고르기로 하나)만 그 PMI로 본다 — PMI 하나만 든 레이어는 레이어
  const one = p?.id ?? d.body ?? (d.items?.ids.length === 1 && d.items.label.startsWith('PMI ') ? d.items.ids[0] : undefined);
  const pm = d.pmi.presentations.find((x) => x.id === one);
  if (node) lines.push(h('div', { class: 'foot-sel' }, h('span', {}, h('b', {}, '고른 제품 '), ...nodeNames(node)), fitBtn()));
  else if (pm) {
    // 이름은 파일 글(ftext.ts), 종류는 화면 글(이름 없는 PMI는 종류만 — 전에는 3D 길이 종류를 두 번 적었다)
    const kind = h('span', {}, pmiTypeLabel(pm.type));
    lines.push(h('div', { class: 'foot-sel' }, h('span', {}, h('b', {}, '고른 PMI '), ...(pm.name ? [fileSpan(pm.name), h('span', { class: 'dim' }, ' · ', kind)] : [kind])), fitBtn()));
  } else if (d.items) {
    // 묶음 이름표의 파일 글(레이어·PMI·간섭 쌍 이름)은 FSI…PDI로 갇혀 번역층이 틀 그대로 끼운다(ftext.ts) — 길이 한도는 이름표를 만들 때
    // 211차: 이름표는 앱 글 칸(i18n.ts uiTranslate — 「PMI {0}」 틀이 의미 PMI 종류도 옮김)
    const many = howMany(d, d.items);
    lines.push(h('div', { class: 'foot-sel' }, h('span', {}, h('b', {}, '고른 것 '), h('span', { 'data-i18n-ui': '' }, d.items.label), ...(many ? [h('span', { class: 'dim' }, ' · ', h('span', { 'data-i18n-ui': '' }, many))] : [])), fitBtn()));
  } else if (one) {
    // 나무에 없는 형상(제품에 이어지지 않음)은 바디라 하지 않는다
    lines.push(h('div', { class: 'foot-sel' }, h('span', {}, h('b', {}, productKeyOf(d.products, one) ? '고른 바디 ' : '고른 것 '), h('span', {}, bodyTitle(d.products, d.scene, one, isolateText))), fitBtn()));
  }
  if (p) {
    // 점·법선 조각을 따로 번역되게 나눈다
    const at = `${p.section ? '단면(자른 면) 위 점' : p.kind === 'edge' ? '모서리 위 점' : '점'} ${fm.pt(p.point)} ${u}`.trim();
    lines.push(h('div', { class: 'dim' }, h('span', {}, at), ...(p.normal ? [' · ', h('span', {}, `법선 ${fm.dir(p.normal)}`)] : [])));
    if (d.faceSel.length > 1) lines.push(...facesLines(d, fm));
    else if (d.face) lines.push(...faceLines(d.face, fm));
    else if (d.edge) lines.push(...edgeLines(d.edge, fm));
  }
  if (host.measuring && host.measureKind === 'entities') lines.push(...entityLines(d, fm, host.touch));
  else if (d.measure) {
    const m = d.measure;
    lines.push(h('div', {}, h('b', {}, '거리 '), fm.len(m.distance), h('span', { class: 'dim' }, ` · dx ${fm.lenNum(m.dx)} · dy ${fm.lenNum(m.dy)} · dz ${fm.lenNum(m.dz)}`)));
    const sp = snapPair(m);
    if (sp) lines.push(h('div', { class: 'dim' }, h('span', {}, sp[0]), ' → ', h('span', {}, sp[1])));
  } else if (host.measuring) lines.push(h('div', { class: 'dim' }, panelMeasureHint(host.touch)));
  return lines;
}

/** 나무 마디 이름(파일 글)과 다르면 " · 자리 이름"(파일 글) 조각. 이름·제품 번호가 모두 없으면 "(이름 없음)"은 화면 글 */
function nodeNames(n: ProductNode): HTMLElement[] {
  const l = nodeLabel(n);
  const name = n.name || n.productId ? fileSpan(l.name) : h('span', {}, l.name);
  return l.instance ? [name, h('span', { class: 'dim' }, ' · ', fileSpan(l.instance))] : [name];
}

/** 개체 측정 줄: 누른 개체(A·B — 이름과 주요 치수)와 결과(이름표 값), 아직이면 안내 */
function entityLines(d: StepDoc, f: Fmt, touch: boolean): HTMLElement[] {
  const { picks, result } = d.ent;
  const out: HTMLElement[] = [];
  picks.forEach((p, i) => {
    const main = p.face ? faceSummary(p.face, f).main : p.edge && p.what === 'edge' ? edgeSummary(p.edge, f).main : null;
    out.push(h('div', { class: 'foot-face' }, h('b', {}, i ? 'B ' : 'A '), h('span', {}, p.title), main ? h('span', { class: 'dim' }, ` ${main}`) : null));
  });
  if (result) for (const l of result.lines) out.push(h('div', {}, h('b', {}, l.label), ` ${lineValue(l, f)}`));
  else out.push(h('div', { class: 'dim' }, entityHint(picks.length, touch)));
  return out;
}

/** 고른 모서리 정보 줄: 종류·STEP 번호, 길이(곡선 적분)·지름·반지름·중심·축·호 각, 두 끝점 */
function edgeLines(ep: EdgePick, f: Fmt): HTMLElement[] {
  const out: HTMLElement[] = [h('div', { class: 'foot-face' }, h('b', {}, '고른 모서리 '), edgeTitle(ep), h('span', { class: 'dim' }, ` · ${idText(ep)} · 선분 ${fmtCount(ep.segCount)}`))];
  const geo: string[] = [`길이 ${f.len(ep.length)}`];
  if (ep.radius !== undefined) {
    if (ep.kind === 'circle') geo.push(`반지름 ${f.len(ep.radius)}`, `지름 ${f.len(ep.radius * 2)}`);
    else geo.push(`긴 반지름 ${f.len(ep.radius)}`);
  }
  if (ep.minorRadius !== undefined) geo.push(`짧은 반지름 ${f.len(ep.minorRadius)}`);
  if (ep.kind === 'circle' && !isFullCircle(ep) && ep.sweepDeg !== undefined) geo.push(`호 각 ${f.deg(ep.sweepDeg)}`);
  if (ep.center) geo.push(`중심 ${f.pt(ep.center)}`);
  if (ep.axis) geo.push(`축 ${f.dir(ep.axis)}`);
  out.push(h('div', { class: 'dim' }, ...geo.flatMap((g, i) => (i ? [' · ', h('span', {}, g)] : [h('span', {}, g)]))));
  if (!isFullCircle(ep)) out.push(h('div', { class: 'dim' }, h('span', {}, `시작 ${f.pt(ep.ends[0])}`), ' · ', h('span', {}, `끝 ${f.pt(ep.ends[1])}`)));
  return out;
}

/** 고른 면들 정보 줄(558차 — 여러 면 고르기): 면 수와 종류, 두 면 사이 값, 넓이 합 */
function facesLines(d: StepDoc, f: Fmt): HTMLElement[] {
  const t = facesText(d, f);
  const row = (facts: readonly [string, string][]): (Node | string)[] => facts.flatMap(([k, v], i) => [...(i ? [' · '] : []), h('span', {}, k), ` ${v}`]);
  return [h('div', { class: 'foot-face' }, h('b', {}, t.head)), ...(t.pair ? [h('div', {}, h('b', {}, t.pair[0]), ` ${t.pair[1]}`)] : []), h('div', { class: 'dim' }, ...row(t.facts))];
}

/** 고른 면 정보 줄 */
function faceLines(fp: FacePick, f: Fmt): HTMLElement[] {
  const out: HTMLElement[] = [h('div', { class: 'foot-face' }, h('b', {}, '고른 면 '), faceKindLabel(fp.kind), h('span', { class: 'dim' }, ` · ${idText(fp)} · 삼각형 ${fmtCount(fp.triangles)}`))];
  const geo: string[] = [];
  // 558차: 원뿔의 반지름은 파일이 고른 기준 자리의 값이라 뜻이 없다 — 양 끝 지름을 보인다
  if (fp.radius !== undefined && fp.kind !== 'cone') geo.push(`${fp.kind === 'torus' ? '큰 반지름' : '반지름'} ${f.len(fp.radius)}`);
  if (fp.minorRadius !== undefined) geo.push(`작은 반지름 ${f.len(fp.minorRadius)}`);
  if (fp.halfAngleDeg !== undefined) geo.push(`반각 ${f.deg(fp.halfAngleDeg)}`);
  if (fp.radius !== undefined && (fp.kind === 'cylinder' || fp.kind === 'sphere')) geo.push(`지름 ${f.len(fp.radius * 2)}`);
  if (fp.normal) geo.push(`법선 ${f.dir(fp.normal)}`);
  if (fp.axis) geo.push(`축 ${f.dir(fp.axis)}`);
  if (fp.origin && fp.kind !== 'plane') geo.push(`${fp.kind === 'sphere' || fp.kind === 'torus' ? '중심' : '축 위 점'} ${f.pt(fp.origin)}`);
  // 조각마다 따로 번역되게(반지름 …·지름 …·축 …) 글 마디를 나눈다
  if (geo.length) out.push(h('div', { class: 'dim' }, ...geo.flatMap((g, i) => (i ? [' · ', h('span', {}, g)] : [h('span', {}, g)]))));
  if (fp.kind === 'cone') out.push(h('div', { class: 'dim' }, ...coneFacts(fp, f).flatMap(([k, v], i) => [...(i ? [' · '] : []), h('span', {}, k), ` ${v}`])));
  const approx = fp.exact ? '' : '≈ ';
  out.push(h('div', { class: 'dim', title: fp.exact ? null : '화면용 삼각형으로 잰 근삿값입니다(B-스플라인 등).' }, `넓이 ${approx}${f.area(fp.area)} · 둘레 ${approx}${f.len(fp.perimeter)}`));
  return out;
}
