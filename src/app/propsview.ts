/**
 * 패널 속성 탭 본문(222차 — 뷰어 조각 viewerkit.ts에 든다, 첫 화면 JS 밖. panel.ts renderProps·physSection에서 옮김 — 속성 탭은 문서가 있어야 그린다):
 * 고른 부품의 부품 속성 줄(partinfo.ts — 이 모듈만 가져와 함께 뷰어 조각에)과 물리 속성 묶음(physics.ts — 53차부터 뷰어 조각: 부피·겉넓이·질량·무게중심·
 * 관성 모멘트·정확도·외형 크기, 재질 고르기·밀도 직접 입력). 앱은 뷰어를 만들 때(app.ts ensureViewer — 조각을 받은 뒤) 패널에 넣고 그다음에 문서를 보이므로
 * 패널이 이 모듈을 부를 때 조각은 늘 와 있다(받기 실패는 ensureViewer가 알리고 문서를 보이지 않는다).
 * 질량 속성 적분 진행(워커)에 따라 물리 속성 묶음만 고칠지 다시 그릴지의 판정(refresh)도 여기에 — 패널은 돌려받은 새 묶음을 제자리에 갈아 끼운다(초점 돌려주기는 panel.ts swap)
 */
import { h } from './dom';
import { fileSpan, isolateText } from './ftext';
import { fileValue, fullText } from './fulltext';
import type { PanelHost } from './panel';
import { keepTiny, sceneMm } from './display';
import { selectRow } from './dialog';
import { partsButton } from './infoview';
import { FILE_SHOWN_NOTE, fileHidden, fileHiddenNote, outside, OUTSIDE_NOTE, SHOW_FILE_HIDDEN } from './looks';
import { bodyName, bodyTitle, hasBodies, instanceCounts, itemById, meshById, productCountKey, productKeyOf, propsPendingFor, selectedBody, subtreeMeshIds, type ProductNode, type StepDoc } from './doc';
import { fmtCount } from './format';
import { composing } from './keys';
import { densityText, nodePath, partRows, type PropRow } from './partinfo';
export { densityText };
import { compared, comparedPoint, placed } from './validation';
import { sheetView } from './sectionview';
import { accuracyText, inertiaText, MATERIALS, massText, meshNodes, physProps } from './physics';

/** 속성 탭의 물리 속성 묶음(질량 속성 적분 진행에 따라 그것만 고친다 — panel.ts onProps) */
export interface PhysView {
  /** 본문에 붙인 묶음 */
  readonly el: HTMLElement;
  /**
   * 질량 속성 적분 진행이 바뀜(워커): 계산 중이던 고른 것이 그대로 계산 중이면 끝낸 입체 수 글만 고치고 null,
   * 값이 다 왔거나 멈췄으면 다시 그린 새 묶음(패널이 갈아 끼운다 — 재질 고르기 칸 등 나머지는 그대로), 바뀐 것이 없으면 null
   */
  refresh(): PhysView | null;
}

/**
 * 속성 줄(파일 글은 번역하지 않는다 — 59차: 방향 가둠·길이 한도도). 167차: 이름 dt·값 dd — 묶음마다 줄들을 dl 하나에 넣어 화면 읽기가 이름과 값을
 * 짝으로 읽는다(WCAG 1.3.1, H40 — 전에는 span 둘이라 짝 없는 두 글). 줄 칸 div.prop-row·클래스는 그대로(dl 안 div 묶음은 HTML이 허용).
 * 512차: 잘린 이름·값은 「전체 값 보기」(fulltext.ts)
 */
const propRow = (r: PropRow): HTMLElement => {
  const name = r.kData ? isolateText(r.k) : r.k;
  const long = r.kData && fullText(r.k, '이름');
  return h(
    'div',
    { class: 'prop-row' },
    !r.kData ? h('dt', { class: 'k' }, r.k) : long ? h('dt', { class: 'k' }, fileSpan(r.k), long) : fileSpan(r.k, 'k', undefined, 'dt'),
    r.vData ? fileValue(r.v, name, r.full) : h('dd', { class: 'v', title: r.v }, r.v),
  );
};

/** 패널 묶음(panel.ts와 같은 꼴 — 제목 h2, 491차 h3에서 — h1 다음 단계) */
const section = (title: string | (Node | string)[], ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', {}, ...(typeof title === 'string' ? [title] : title)), ...children.filter((c): c is HTMLElement => !!c));

/**
 * 고른 형상 하나(나무 마디 · 여러 개가 아님). 544차: 항목이 하나뿐인 묶음(PMI 하나 · 형상 하나만 든 레이어)도 그 항목 — 전에는 PMI 하나를 골라도 「여러 개를 골랐습니다」였다
 */
const loneId = (d: StepDoc): string | null => (d.items?.ids.length === 1 ? d.items.ids[0]! : selectedBody(d));

/** 속성 탭 본문: 본문에 차례로 붙일 묶음들과 그 안의 물리 속성 묶음(선 형상 몸체 안내면 null) */
export function propsView(d: StepDoc, host: PanelHost): { els: HTMLElement[]; phys: PhysView | null } {
  const els: HTMLElement[] = [];
  // 560차: 켜 둔 단면의 성질을 셈했으면 맨 위에
  const cut = sheetView(d, host);
  if (cut) els.push(cut);
  const pid = loneId(d);
  // 속성을 보일 나무 마디: 나무에서 고른 마디, 아니면 고른 형상 하나가 든 마디
  const key = d.selKey ?? (pid ? productKeyOf(d.products, pid) : null);
  const path = key ? nodePath(d.products, key) : [];
  const node = path[path.length - 1];
  if (!node && !d.items && !pid) els.push(section('속성', h('p', { class: 'hint' }, '부품을 고르면(3D에서 누르거나 모델 트리에서) 그 부품의 속성을 보입니다. Ctrl·⌘·Shift를 누른 채 누르거나 "여러 개 고르기"를 켜면 여러 개를 고릅니다.')));
  else if (!node && !pid) {
    // 545차: 면이 여러 바디에 걸친 의미 PMI 하나(app.ts showPmiFaces) — 전에는 하나를 골라도 「여러 개를 골랐습니다」였다
    const pmi = d.items?.ranges && d.items.label.startsWith('PMI ');
    els.push(section('속성', h('p', { class: 'hint' }, pmi ? '이 PMI가 가리키는 면이 여러 바디에 걸쳐 있습니다 — 물리 속성은 그 바디들의 합입니다.' : '여러 개를 골랐습니다 — 아래 물리 속성은 고른 것의 합입니다.')));
  }
  else if (node) {
    const count = instanceCounts(d.info).get(productCountKey(node.name, node.productId)) ?? 1;
    els.push(section('부품 속성', h('dl', {}, ...partRows(path, host.fmt, count, isolateText).map(propRow))));
  }
  // 몸체 단위로 고른 몸체(나무 마디 대신 그물 하나): 부품 속성은 그 부품, 물리 속성은 그 몸체만. 선 형상 몸체는 물리 속성이 없다
  const all = node ? subtreeMeshIds(node) : null;
  const body = pid && all && all.length > 1 && all.includes(pid) ? meshById(d.scene, pid) : undefined;
  // 512차: 바디 이름은 나무 줄·제목뿐이라(한 줄 칸) 잘리면 볼 자리가 없다 — 여기에 전체
  const own = pid && node ? bodyName(node, itemById(d.scene, pid)?.[0], !node.meshIds.includes(pid)) : '';
  const long = fullText(own, '바디');
  if (long) els.push(section('바디', long));
  let phys: PhysView | null = null;
  if (body) phys = physSection(d, host, [body.id], bodyTitle(d.products, d.scene, body.id, isolateText));
  else if (pid && (node ? node.lineIds?.includes(pid) && hasBodies(node) : itemById(d.scene, pid)?.[1] !== 'mesh'))
    els.push(section('물리 속성', h('p', { class: 'hint' }, '선 형상에는 부피·질량이 없습니다 — 부품 줄을 고르면 부품의 물리 속성을 봅니다.')));
  else phys = physSection(d, host, all ?? d.items?.ids ?? (pid ? [pid] : null), node ? undefined : (d.items?.label ?? (pid ? bodyTitle(d.products, d.scene, pid, isolateText) : undefined)), node && [node]);
  if (phys) els.push(phys.el);
  return { els, phys };
}

/** 물리 속성 묶음: 고른 부품(없으면 모형 전체)의 부피·겉넓이·질량·무게중심·외형 크기와 재질 고르기 */
function physSection(d: StepDoc, host: PanelHost, ids: string[] | null, multi?: string, nodes: readonly ProductNode[] | null = ids ? null : d.products): PhysView {
  const f = host.fmt;
  const owner = meshNodes(d.products);
  const sel = ids ? new Set(ids) : null;
  // 질량 속성(곡면 적분)을 워커가 아직 구하는 중인 입체가 있으면 부피·질량·무게중심·관성은 "계산 중"
  const missing = propsPendingFor(d, sel);
  const waiting = missing && d.props.state === 'running';
  const pp = physProps(d.scene.meshes, sel, {
    faces: d.faces,
    sceneMm: sceneMm(d.scene.units),
    densityOf: (id) => owner.get(id)?.props?.density,
    picked: d.density,
  });
  const u = f.unit ? ` ${f.unit}` : '';
  const rows: HTMLElement[] = [];
  // 이름 dt·값 dd(167차 — 줄들은 묶음의 dl 하나에, propRow와 같은 꼴). 209차: 앱 말풍선(title)이 있는 값 칸은 번역하는 칸(값은 숫자·단위라 번역층이 바꾸지 않는다 —
  // translate=no면 사전에 있는 말풍선도 한국어로 남았다)
  const r = (k: string, v: string, title?: string) => rows.push(h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, k), h('dd', { class: 'v', title: title ?? v, translate: title ? null : 'no' }, v)));
  // 계산 중인 값(번역되는 글이라 값 칸을 번역층에 맡긴다)
  const busy = (k: string) => rows.push(h('div', { class: 'prop-row pending' }, h('dt', { class: 'k' }, k), h('dd', { class: 'v' }, '계산 중…')));
  // 부피·질량·관성: B-rep 곡면 적분이 정확하면 그대로, 아니면 ≈(정확도 줄에 어림 오차)
  const ax = pp.exact ? '' : '≈ ';
  // 265차: 부피·겉넓이·질량·관성 수는 0이 아닌 값이 반올림으로 「0」이 되면 유효 숫자 셋(keepTiny — 아주 작은 모형, 549차: 1보다 작은 값은 늘). 단위 글은 Fmt.vol·area와 같다
  const n = keepTiny((v, dg) => f.num(v, dg), f.locale);
  const vol = (v: number) => `${n(v * f.factor ** 3)}${f.unit ? ` ${f.unit}³` : ''}`;
  const area = (v: number) => `${n(v * f.factor * f.factor)}${f.unit ? ` ${f.unit}²` : ''}`;
  // 549차: 무게중심·외형 크기도 유효 숫자 셋, 외형이 1보다 작은 모형(m 단위 파일의 부품)은 그 크기의 유효 숫자 넷까지 소수 자리를 늘린다 — 전에는 m 파일이면 1 mm 눈금이었다.
  // 외형의 100만분의 1 밑은 적분 찌꺼기라 0. 550차: 그 밖의 자리 수는 측정 · 정보 탭과 같은 Fmt.places
  const b = pp.bounds;
  const size = b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 0;
  const places = size * f.factor > 0 && size * f.factor < 1 ? Math.max(f.places, 3 - Math.floor(Math.log10(size * f.factor))) : f.places;
  const len = (v: number) => n(Math.abs(v) < size * 1e-6 ? 0 : v * f.factor, places);
  if (pp.closed) {
    if (waiting) busy('부피');
    else r('부피', `${ax}${vol(pp.volume)}`);
  }
  // 554차: 그린 형상이 없으면(다른 파일에 있음 · 숨김) 0이 아니라 줄을 두지 않는다
  if (pp.closed + pp.open) r('겉넓이', `${pp.areaExact ? '' : '≈ '}${area(pp.area)}`);
  if (pp.mass !== null) {
    if (waiting) busy('질량');
    else r('질량', `${ax}${massText(pp.mass, n)}`);
  }
  if (pp.centroid) {
    if (waiting) busy('무게중심');
    else r('무게중심', `${pp.centroid.map(len).join(f.sep)}${u}`);
  }
  // 관성 모멘트(무게중심 기준, 질량을 알 때만): 주 관성 모멘트 셋과 장면 축 대각 성분
  const it = waiting ? null : pp.inertia;
  if (waiting && pp.inertia) busy('주 관성 모멘트');
  if (it) {
    const t = (v: number) => inertiaText(v, n);
    r('주 관성 모멘트', `${ax}${it.principal.map(t).join(' · ')}`, `I1 · I2 · I3 (무게중심 기준, 작은 것부터)`);
    r('관성 Ixx · Iyy · Izz', `${ax}${it.tensor.slice(0, 3).map(t).join(' · ')}`);
  }
  // 정확도(번역되는 글이라 값 칸을 번역층에 맡긴다). 계산 중이면 끝낸 입체 수
  // 350차(진행 표시 ④): 정확도 줄에 마지막으로 넣은 원문(번역층이 옮긴 글과 견주지 않게) — refresh가 수가 그대로면 다시 쓰지 않는다
  let said = '';
  if (pp.closed) {
    const acc = waiting
      ? { text: `곡면 적분 계산 중(입체 ${fmtCount(d.props.done)}/${fmtCount(d.props.total)})`, title: '문서를 연 뒤 닫힌 입체의 부피·모멘트를 B-rep 곡면과 모서리 곡선에서 따로 적분하고 있습니다.' }
      : accuracyText(pp, (v, dg) => f.num(v, dg));
    said = acc.text;
    rows.push(h('div', { class: `prop-row${waiting ? ' pending acc' : ''}` }, h('dt', { class: 'k' }, '정확도'), h('dd', { class: 'v', title: acc.title }, acc.text)));
  }
  if (b) r('외형 크기', `≈ ${[0, 1, 2].map((k) => len(b.max[k]! - b.min[k]!)).join(' × ')}${u}`);
  r('닫힌 입체 · 열린 메시', `${fmtCount(pp.closed)} · ${fmtCount(pp.open)}`);
  const notes: (HTMLElement | null)[] = [];
  // 550차: 파일이 숨긴 형상이 고른 마디(없으면 모형) 아래에 있으면 그것부터 — 전에는 숨긴 부품을 골라도 「닫힌 입체가 없어 …(열린 면·얇은 판)」이라 까닭이 틀렸다
  // 551차: 그것도 그려 보이는 단추(다시 해석)와, 그린 문서면 물리 속성 · 간섭 검사 · 내보내기에 든다는 말과 되돌리는 단추(그린 것이 그것뿐이면 단추 없음)
  const some = nodes && fileHidden(nodes);
  const gone = d.hiddenShown ? null : some;
  if (some !== null) {
    notes.push(h('p', { class: 'hint' }, fileHiddenNote(d, nodes!) ?? FILE_SHOWN_NOTE));
    if (d.hiddenShown !== 'all') {
      const b = h('button', { type: 'button', class: 'btn small' }, d.hiddenShown ? '다시 숨기기' : SHOW_FILE_HIDDEN);
      b.addEventListener('click', () => host.showFileHidden(!d.hiddenShown));
      notes.push(h('div', { class: 'tree-tools' }, b));
    }
  }
  // 555차: 파일이 적은 형상 검증 값(그 제품 전체의 것 — 마디 하나를 고르거나 뿌리가 하나인 모형)을 셈한 값과 견준다. 그리지 않은 형상이 있으면 셈한 값이 전체가 아니라 견주지 않는다
  const only = nodes?.length === 1 ? nodes[0]! : null;
  const check = only?.props?.check;
  const mm = sceneMm(d.scene.units);
  if (check && Number.isFinite(mm)) {
    const k = 1000 / mm;
    const why = gone !== null ? '파일이 숨긴 형상이 빠져 견주지 않음' : outside(nodes!) ? '형상이 다른 파일에 있어 견주지 않음' : null;
    const num = (v: number, dg: number) => f.num(v, dg);
    const line = (name: string, v: string, verdict: string) =>
      rows.push(h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, name), h('dd', { class: 'v' }, h('span', { translate: 'no' }, v), h('br'), h('span', { class: 'hint' }, why ?? verdict))));
    const solid = !pp.closed ? '닫힌 입체가 없어 견주지 않음' : waiting ? '계산 중…' : null;
    if (check.volume) line('파일이 적은 부피', vol(check.volume * k ** 3), solid ?? compared(check.volume * k ** 3, pp.volume, pp.volumeBound, num));
    if (check.area)
      line('파일이 적은 겉넓이', area(check.area * k * k), !(pp.closed + pp.open) ? '그린 면이 없어 견주지 않음' : pp.closed && pp.open ? '닫힌 입체와 열린 면이 섞여 견주지 않음' : compared(check.area * k * k, pp.area, pp.areaExact ? 0 : null, num));
    if (check.center) {
      const c = placed(check.center.map((v) => v * k), only!.matrix);
      const gap = pp.middle ? Math.hypot(...c.map((v, i) => v - pp.middle![i]!)) : 0;
      line('파일이 적은 무게중심', `${c.map(len).join(f.sep)}${u}`, solid ?? comparedPoint(gap, size, pp.exact, `${len(gap)}${u}`));
    }
    notes.push(h('p', { class: 'hint' }, '「파일이 적은」 값은 이 파일을 만든 프로그램이 함께 적은 검증 값입니다. 차가 0.01%(무게중심은 외형 크기의 0.01%)와 셈한 값의 어림 오차 안이면 같음으로 봅니다.'));
  }
  // 554차: 형상이 다른 파일에 있는 부품이 고른 마디(없으면 모형) 아래에 있으면 — 전에는 그 부품을 골라도 「닫힌 입체가 없어 …(열린 면·얇은 판)」이었다
  const away = !!nodes && outside(nodes);
  if (away) notes.push(h('p', { class: 'hint' }, OUTSIDE_NOTE), partsButton(() => host.pickParts()));
  if (!pp.closed && !((gone || away) && !pp.open)) notes.push(h('p', { class: 'hint' }, '닫힌 입체가 없어 부피·질량·무게중심을 구하지 못했습니다(열린 면·얇은 판).'));
  else if (pp.closed && pp.open) notes.push(h('p', { class: 'hint' }, '열린 메시(닫히지 않은 면)는 부피·질량에서 뺐습니다.'));
  if (pp.closed && pp.mass === null) notes.push(h('p', { class: 'hint' }, '파일에 밀도가 없습니다 — 아래에서 재질을 고르면 질량과 관성 모멘트를 보입니다.'));
  else if (pp.noDensity) notes.push(h('p', { class: 'hint' }, '밀도를 모르는 입체가 있어 질량에서 뺐습니다 — 재질을 고르면 함께 더합니다.'));
  if (pp.timedOut) notes.push(h('p', { class: 'hint' }, '파일이 커서 시간 한도를 넘은 입체는 곡면 적분 대신 화면용 삼각형으로 구했습니다.'));
  // 466차: 적분이 깨져(워커 소식 failed) 끝나 고른 것에 값을 받지 못한 입체가 있으면 그 까닭(시간 한도 글 꼴 — 전에는 정확도 줄의 근삿값뿐)
  if (missing && d.props.failed) notes.push(h('p', { class: 'hint' }, '곡면 적분이 중간에 멈춰 남은 입체는 화면용 삼각형으로 구했습니다(메모리가 모자랄 수 있습니다).'));
  // 267차: 워커가 멈춰(메모리 등) 그만뒀으면 그 까닭(이미 있는 해석 워커 멈춤 글 — 전에는 다른 파일을 열지 않았는데도 「다른 파일을 여느라」). 적분하지 못한 값은 정확도 줄이 근삿값으로 알린다
  if (missing && d.props.state === 'stopped')
    notes.push(h('p', { class: 'hint' }, d.props.broken ? '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)' : '다른 파일을 여느라 곡면 적분을 멈췄습니다 — 적분하지 못한 입체는 화면용 삼각형으로 잰 근삿값입니다. 이 파일을 다시 열면 다시 구합니다.'));
  // 재질 고르기(파일에 밀도가 없는 부품에 쓴다)
  const opts: [string, string][] = [['', '고르지 않음'], ...MATERIALS.map(([name, rho]): [string, string] => [String(rho), `${name} · ${f.num(rho / 1000, 2)} g/cm³`])];
  const cur = d.density === null ? '' : MATERIALS.some(([, rho]) => rho === d.density) ? String(d.density) : 'custom';
  // 305차: 직접 넣은 밀도 항목은 부품 속성 밀도 글(densityText — 표시 설정 소수 자리, 둘째 자리 밑으로 내리지 않음)과 같은 꼴. 전에는 셋째 자리 고정이라
  // 소수 여섯째 자리 설정에서 같은 7.851234 g/cm³가 이 항목에만 「7.851」로 보였다(목록 재질은 값이 모두 둘째 자리 안이라 반올림 없음 — 그대로)
  if (cur === 'custom') opts.push(['custom', densityText(d.density!, f)]);
  const pick = selectRow('재질(밀도가 없는 부품)', opts, cur, (v) => {
    if (v !== 'custom') host.setDensity(v ? Number(v) : null);
  });
  // 밀도 직접 넣기(g/cm³). 248차(WCAG 3.3.2): min은 받는 값 가운데 간격 위의 가장 작은 값(= step — 간격 바탕이 min이라 격자 그대로) — 0은 받지 않는데
  // 전에는 min 0이라 돌림 단추가 0까지 내려가고 브라우저·화면 읽기(돌림 칸 최솟값)도 0을 받는 값으로 봤다
  // 496차(HTML max · WCAG 3.3.1·3.3.3 — 결정(12-11 — 원칙: 물리적으로 뜻 있는 넉넉한 끝)): max 100 g/cm³(가장 무거운 원소 오스뮴 22.59의 네 배 넘게) —
  // 전에는 끝이 없어 99999999999 g/cm³ 같은 수를 말없이 받았다
  const inp = h('input', { type: 'number', class: 'dlg-input', min: '0.01', max: '100', step: '0.01', inputmode: 'decimal', 'aria-label': '밀도 직접 입력(g/cm³)', placeholder: 'g/cm³' }) as HTMLInputElement;
  // 292차(숫자 칸 경계값): 받은 밀도를 유효 열다섯 자리로 다시 보인다 — 여섯 자리라 99999999999 g/cm³가 「100000000000」으로 보여 칸 글과 쓰는 값이 달랐다
  // (× 1000 ÷ 1000 찌꺼기는 열다섯 자리에서도 숨는다 — 2.5·10·7.85는 같은 글)
  const shown = d.density === null ? '' : String(Number((d.density / 1000).toPrecision(15)));
  inp.value = shown;
  // 빈 칸은 밀도 지우기. 155차: 0·음수·읽지 못한 글(브라우저가 빈 글로 돌리고 badInput)은 전처럼 골라 둔 밀도를 말없이 지우지 않고 칸을 되돌려 알림 칸에 까닭(분해 거리 칸 꼴)
  /** 받지 않는 까닭(0 = 받음 · 1 = 0 이하·읽지 못함 · 2 = 받는 끝 밖) — 떠날 때의 change·Enter 두 길이 같은 판정 */
  const refused = (): 0 | 1 | 2 => {
    const s = inp.value.replace(',', '.');
    const g = Number(s);
    // 269차: kg/m³로 바꾼 값도 유한해야 — 1e306 g/cm³ 이상(MAX_VALUE 꼴)은 × 1000에서 Infinity로 넘쳐 무한 밀도(질량·관성 「—」, 칸은 빈 채)를 받았다
    if (inp.validity.badInput || (s && !(g > 0 && Number.isFinite(g * 1000)))) return 1;
    return g > 100 ? 2 : 0;
  };
  /** keep(501차 — Enter): 거절한 친 글을 칸에 남긴다. 아니면(떠날 때의 change) 전처럼 앞 밀도 글로 되돌리고, 받는 글은 건다 */
  const apply = (keep: boolean): void => {
    const why = refused();
    if (why === 1) {
      if (!keep) inp.value = shown;
      host.toast?.('밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오(g/cm³).', 'warn', 5000);
    } else if (why === 2) {
      // 496차: 받는 끝(max) 밖 — 앞 밀도를 지키고 끝을 알린다
      if (!keep) inp.value = shown;
      host.toast?.('밀도를 바꾸지 않았습니다 — 100 g/cm³ 이하인 수를 쳐 넣으십시오.', 'warn', 5000);
    } else if (!keep) {
      const s = inp.value.replace(',', '.');
      host.setDensity(s ? Number(s) * 1000 : null);
    }
  };
  inp.addEventListener('change', () => apply(false));
  // 501차(NN/g 「Preserve the user's input」 — 318차 결정 거리): Enter로 거절한 친 글은 칸에 남겨 고쳐 다시 Enter하게 한다(단면 칸 318차 꼴 — 전에는 Enter의
  // change가 친 글을 지웠다). 받는 글의 Enter는 막지 않아 전처럼 change가 걸고, 떠날 때의 change는 전처럼 되돌린다(292차 (라)). 입력기 조합 중 Enter·누르고 있는 되풀이는 알리지 않는다
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || composing(e) || !refused()) return;
    e.preventDefault();
    if (!e.repeat) apply(true);
  });
  const custom = h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, '밀도 직접 입력(g/cm³)'), inp);
  const el = section(
    // 몸체 이름·묶음 이름표 안의 파일 글은 FSI…PDI로 갇혀(ftext.ts) 번역층이 그대로 둔다 — 화면 글("몸체 2"·"부품 3개")만 옮긴다
    multi ? [h('span', {}, '물리 속성'), ' · ', h('span', { 'data-i18n-ui': '' }, multi)] : ids ? '물리 속성' : '모형 전체 물리 속성',
    h('dl', {}, ...rows),
    ...notes,
    pick,
    custom,
    h(
      'p',
      { class: 'hint' },
      '부피·질량·무게중심·관성 모멘트는 B-rep 곡면과 모서리 곡선을 적분해 구합니다. 평면·원기둥·원뿔·구·원환과 회전·밀기·B-스플라인 곡면으로 된 입체는 정확합니다. 모서리 곡선이 곡면에서 조금 떨어져 있거나, 가중치가 있는 B-스플라인 곡면이나 적분하지 않는 곡면(오프셋 곡면 등)이 섞이면 그만큼 어림 오차를 ±로 보입니다. 외형 크기는 화면용 삼각형으로 잰 값(≈)입니다. 겉넓이는 B-rep 면 넓이의 합이며 근삿값이 섞이면 ≈를 붙입니다.',
    ),
  );
  return {
    el,
    refresh: () => {
      const still = propsPendingFor(d, sel) && d.props.state === 'running';
      if (still && waiting) {
        const v = el.querySelector('.prop-row.pending.acc .v');
        // 350차(④): 큰 입체 하나를 여러 조각 동안 적분하면 끝낸 입체 수가 그대로인 알림이 잇달아 온다(앱은 250 ms마다) — 수가 바뀔 때만
        const t = `곡면 적분 계산 중(입체 ${fmtCount(d.props.done)}/${fmtCount(d.props.total)})`;
        if (v && t !== said) v.textContent = said = t;
        return null;
      }
      // 계산 중이 끝났거나(값이 왔거나 멈춤) 새로 계산 중이 되었을 때만 다시 그린다
      return still || waiting ? physSection(d, host, ids, multi, nodes) : null;
    },
  };
}
