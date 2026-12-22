/**
 * PMI 탭 본문(54차 — 뷰어 조각 viewerkit.ts에 든다, 첫 화면 JS 밖): 표현 PMI 표(보이기 상자·이름 단추·평면), 의미 PMI 표(종류·이름·값), 저장된 보기 단추.
 * 두 표는 제품 나무·부품별 보이기 표(49차)처럼 화면에 보이는 줄만 만드는 가상 목록(treeview.ts VList, ARIA table — aria-rowcount·aria-rowindex)이다.
 * 53차까지는 패널이 줄을 모두 만들고(표마다 처음 1,000줄까지) 고르기·보이기가 바뀔 때마다 본문을 통째로 다시 그렸다 — 합성 PMI 2,120개
 * (표현 1,500·의미 620)에서 탭 그리기 57~75 ms, 주 스레드를 4배 느리게 하면 228 ms(가장 길게 351 ms), 이름 누르기 193 ms·상자 바꾸기 177 ms·
 * PMI 탭을 연 채 3D에서 고르기 200 ms(헤드리스 Chrome, load average 16~22). 이제 모든 줄을 보이는 만큼만 만들고(1,000줄 끊음 없음),
 * 고르기·보이기가 바뀌면 만든 줄의 표시만 고친다(patch — 초점·스크롤도 그대로)
 */
import { h, icon } from './dom';
import type { StepDoc } from './doc';
import { idText } from './entityid';
import { fmtCount } from './format';
import { clipText, fileSpan, isolateText } from './ftext';
import type { PanelHost } from './panel';
import { longTexts, type LongText } from './panelview';
import { VList } from './treeview';

// 226차: 표현·의미 PMI 종류 이름 표와 이름 함수는 panel.ts(첫 화면 JS)에서 글자 그대로 옮겼다 — 이 모듈(PMI 표)·아래 띠(panelview.ts)와 앱의 고른 PMI 이름표(pickLabel — 538차부터 상태 막대도)·
// PMI 표 CSV(app.ts — 뷰어 조각에서 this.ent!)가 쓴다. 모두 문서가 있어야 부르고 문서는 뷰어(= 이 조각)를 만든 뒤에만 있다(app.ts showDoc)

const PMI_TYPE: Record<string, string> = {
  ANNOTATION_CURVE_OCCURRENCE: '곡선 주석',
  ANNOTATION_OCCURRENCE: '주석',
  ANNOTATION_FILL_AREA_OCCURRENCE: '채운 영역 주석',
  DRAUGHTING_ANNOTATION_OCCURRENCE: '제도 주석',
  TESSELLATED_ANNOTATION_OCCURRENCE: '삼각형 주석',
  ANNOTATION_PLACEHOLDER_OCCURRENCE: '자리 주석',
  ANNOTATION_SYMBOL_OCCURRENCE: '기호 주석',
  ANNOTATION_TEXT_OCCURRENCE: '글 주석',
  ANNOTATION_POINT_OCCURRENCE: '점 주석',
};

const SEMANTIC_TYPE: Record<string, string> = {
  DIMENSIONAL_SIZE: '크기 치수',
  DIMENSIONAL_LOCATION: '위치 치수',
  ANGULAR_SIZE: '각도 크기',
  ANGULAR_LOCATION: '각도 위치',
  DIMENSIONAL_SIZE_WITH_PATH: '경로 크기 치수',
  DIMENSIONAL_LOCATION_WITH_PATH: '경로 위치 치수',
  DIRECTED_DIMENSIONAL_LOCATION: '방향 위치 치수',
  FLATNESS_TOLERANCE: '평면도 ⏥',
  STRAIGHTNESS_TOLERANCE: '진직도 ⏤',
  ROUNDNESS_TOLERANCE: '진원도 ○',
  CYLINDRICITY_TOLERANCE: '원통도 ⌭',
  LINE_PROFILE_TOLERANCE: '선의 윤곽도 ⌒',
  SURFACE_PROFILE_TOLERANCE: '면의 윤곽도 ⌓',
  ANGULARITY_TOLERANCE: '경사도 ∠',
  PARALLELISM_TOLERANCE: '평행도 ∥',
  PERPENDICULARITY_TOLERANCE: '직각도 ⟂',
  POSITION_TOLERANCE: '위치도 ⌖',
  CONCENTRICITY_TOLERANCE: '동심도 ◎',
  COAXIALITY_TOLERANCE: '동축도 ◎',
  SYMMETRY_TOLERANCE: '대칭도 ⌯',
  CIRCULAR_RUNOUT_TOLERANCE: '원주 흔들림 ↗',
  TOTAL_RUNOUT_TOLERANCE: '온 흔들림 ⌰',
  GEOMETRIC_TOLERANCE: '기하 공차',
  DATUM: '데이텀',
  COMMON_DATUM: '공통 데이텀',
};

/** 의미 PMI 개체 이름 → 한국어 */
export function semanticLabel(type: string): string {
  return SEMANTIC_TYPE[type] ?? type;
}

/** 표현 PMI 개체 이름 → 한국어 */
export function pmiTypeLabel(type: string): string {
  return PMI_TYPE[type] ?? type;
}

/** PMI 탭 본문: 패널이 본문에 붙이고, 목록은 자리가 정해진 뒤 update, 고르기·보이기가 바뀌면 patch */
export interface PmiView {
  el: HTMLElement;
  lists: VList[];
  patch(): void;
}

/** 패널이 부르는 앱 쪽 기능 가운데 PMI 탭이 쓰는 것 */
export type PmiHost = Pick<PanelHost, 'setPmiVisible' | 'selectItems' | 'showPmiFaces' | 'applySavedView'>;

/** 512차: 문서마다 「더 보기」로 늘린 긴 글 줄 수(표현·의미 PMI·저장된 보기) */
const longShown = [0, 1, 2].map(() => new WeakMap<StepDoc, number>());

const section = (id: string, title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', { id }, title), ...children.filter((c): c is HTMLElement => !!c));

/**
 * 551차: 의미 PMI 값이 한 줄(1280 폭 패널의 값 칸 146px · 844 폭 138px — 약 20자)에 들지 않는 표는 모든 줄을 두 줄 높이로 두고 값 · 이름을 접는다
 * (가상 목록은 줄 높이가 모두 같다). 두 줄에도 들지 않을 수 있는 값은 표 밑에 온 글을 둔다 — 전에는 말풍선뿐이라, 면이 없어 누를 수 없는 줄의
 * 「⌀0.1 mm Ⓜ Ⓟ25 mm | A-B|CⓂ」는 손가락 기기에서 끝까지 볼 길이 없었다
 */
const ONE_LINE = 19;
const TWO_LINES = 32;

/** 의미 PMI 이름 단추(면에 이어진 줄)의 누르기 풀이 — 말풍선과 손가락 기기 안내 줄이 같은 글(같은 사전 항목) */
const SEM_TAP = '누르면 이 PMI가 가리키는 면을 강조하고 맞춰 봅니다';

/**
 * 133차: 이름 단추의 누르기 풀이는 말풍선(title)뿐이라 손가락 기기(휴대폰·태블릿)에서는 볼 길이 없었다 — 표현 PMI는 이름을 눌러도 옆 상자(보이기)가 아니라
 * 고르기·강조(다시 누르면 풀기, 두 번 누르면 맞춰 보기)이고, 의미 PMI는 누르면 카메라가 그 면으로 옮겨진다. 같은 글을 손가락 기기에서만 보이는 안내 줄
 * (styles.css `.coarse-only` — 마우스 기기에서 감춤, NC 127차와 같은 꼴)로 표마다 한 줄 둔다. 표는 가상 목록이라 표 밑 안내는 끝까지 굴려야 보여 표 위에 둔다
 */
const tapHint = (text: string): HTMLElement => h('p', { class: 'hint coarse-only' }, text);

/**
 * 182차(WCAG 4.1.2): 이름 단추는 누르면 강조·다시 누르면 푸는 토글이라 강조(.sel)를 aria-pressed로도 둔다 — 전에는 클래스뿐이라 화면 읽기에 강조가 드러나지 않았다.
 * 의미 PMI 줄의 .sel은 role=table 안 줄이라 aria-selected가 뜻이 없어(grid·treegrid만) 그 줄 이름 단추가 나른다. 줄을 만들 때·patch 때 같은 자리에서 함께 바뀐다
 */
const markName = (b: Element | null, on: boolean): void => {
  b?.classList.toggle('sel', on);
  b?.setAttribute('aria-pressed', String(on));
};

/** 표 한 벌(머리 줄 + 가상 목록 줄): 줄 만들기와 만든 줄 표시 고치기 */
function grid(labelledBy: string, heads: string[], count: number, scroller: HTMLElement, make: (i: number) => HTMLElement, mark: (row: HTMLElement, i: number) => void): { el: HTMLElement; list: VList; patch(): void } {
  const body = h('div', { role: 'rowgroup' });
  const el = h(
    'div',
    { class: `vgrid pmi-grid cols-${heads.length}`, role: 'table', 'aria-labelledby': labelledBy, 'aria-rowcount': String(count + 1) },
    h('div', { class: 'vgrid-row vgrid-head', role: 'row', 'aria-rowindex': '1' }, ...heads.map((t) => h('span', { role: 'columnheader' }, t))),
    body,
  );
  const list = new VList(
    body,
    scroller,
    count,
    (i) => {
      const row = make(i);
      row.setAttribute('aria-rowindex', String(i + 2));
      mark(row, i);
      return row;
    },
    26,
  );
  return { el, list, patch: () => list.shown.forEach((row, i) => mark(row, i)) };
}

export function pmiView(d: StepDoc, host: PmiHost, scroller: HTMLElement): PmiView {
  const v = d.vis;
  const el = h('div', { class: 'pmi-view' });
  const lists: VList[] = [];
  const patches: (() => void)[] = [];

  const pres = d.pmi.presentations;
  if (pres.length) {
    /*
     * 134차: 「표현 PMI 모두 보이기」 상자는 줄마다 숨긴 PMI가 있으면 섞임(indeterminate — aria-checked="mixed")이고, 켜면 줄 숨김까지 모두 풀어 모두 보인다.
     * 133차까지는 모두 끄기(pmiOff)만 바꿔 줄 숨김이 남았다 — 저장된 보기가 그 보기 밖 PMI를 줄마다 숨기면 상자는 켜진 채였고, 끄고 켜도 그 보기의 PMI만 남아
     * 안내(「PMI 모두 보이기로 되돌립니다」, #13부터)대로 되돌릴 길이 없었다(줄 상자를 하나씩). 앱 setPmiVisible(null)이 모든 PMI 보이기를 다시 따지므로
     * 줄 숨김은 여기서 Visibility.setPmi로 푼다(첫 화면 app.ts를 늘리지 않게)
     */
    // 168차: 이름은 감싼 이름표의 보이는 글 「표현 PMI 보이기」(aria-label 「표현 PMI 모두 보이기」가 그 글을 앞서 이름이 보이는 글을 품지 않았다 — WCAG 2.5.3)
    const all = h('input', { type: 'checkbox' });
    all.addEventListener('change', () => {
      if (all.checked) for (const id of v.pmiIds) v.setPmi(id, true);
      host.setPmiVisible(null, all.checked);
    });
    /** 이름 단추 하나만 고른 것(누르면 고르기 풀기) */
    const picked = (id: string) => d.items?.ids.length === 1 && d.items.ids[0] === id;
    const g = grid(
      'pmi-pres-title',
      ['주석', '평면·종류'],
      pres.length,
      scroller,
      (i) => {
        const p = pres[i]!;
        // 59차: 이름·평면·모형 이름은 파일 글(번역하지 않음·방향 가둠·길이 한도 — ftext.ts), 종류는 화면 글
        const label = p.name ? isolateText(p.name) : pmiTypeLabel(p.type);
        // 231차(WCAG 2.4.6·4.1.2): 상자 이름은 이름 있는 줄처럼 같은 줄 이름 버튼의 보이는 글을 품는다(168차 규칙) — 이름 없는 줄도 종류 이름(전에는 STEP 형식 이름
        // 「ANNOTATION_CURVE_OCCURRENCE 보이기」가 다섯 언어 모두에 남았다). 앱 글 칸이라 틀 「{0} 보이기」가 잡은 종류도 옮기고, 갇힌 파일 이름은 그대로
        const cb = h('input', { type: 'checkbox', 'aria-label': `${label} 보이기`, 'data-i18n-ui': '' });
        cb.addEventListener('change', () => host.setPmiVisible(p.id, cb.checked));
        // 211차: 앱 글 칸(i18n.ts uiTranslate) — 말풍선 틀이 잡은 종류도 옮긴다(갇힌 모형 이름은 그대로)
        const nameBtn = h('button', { type: 'button', class: 'link-btn', title: `${pmiTypeLabel(p.type)} · ${idText(p)}${p.model ? ` · ${isolateText(p.model)}` : ''} · 누르면 강조(두 번 누르면 맞춰 보기)`, 'data-i18n-ui': '' }, p.name ? fileSpan(p.name) : label);
        nameBtn.addEventListener('click', (ev) => {
          if (ev.detail === 2) host.selectItems([p.id], `PMI ${label}`, true);
          else if (ev.detail <= 1) host.selectItems(picked(p.id) ? null : [p.id], `PMI ${label}`);
        });
        const plane = p.plane ? fileSpan(p.plane, 'dim small', p.plane) : h('span', { class: 'dim small' }, pmiTypeLabel(p.type));
        plane.setAttribute('role', 'cell');
        return h('div', { class: 'vgrid-row', role: 'row' }, h('span', { class: 'check', role: 'cell' }, h('label', { class: 'cb-hit' }, cb), nameBtn), plane);
      },
      (row, i) => {
        const p = pres[i]!;
        const on = v.on(p.id);
        row.classList.toggle('off', !on || v.pmiOff);
        const cb = row.querySelector<HTMLInputElement>('input[type=checkbox]')!;
        cb.checked = on;
        cb.disabled = v.pmiOff;
        markName(row.querySelector('.link-btn'), picked(p.id));
      },
    );
    lists.push(g.list);
    patches.push(() => {
      // 섞임이면 checked를 꺼 두어 누르기(Space)가 켜기 — 모두 보이기가 된다
      // 512차: 켜진 것이 하나도 없으면(모두 줄마다 끔·격리 밖) 섞임이 아니라 꺼짐
      const n = v.pmiOff ? 0 : pres.filter((p) => v.on(p.id)).length;
      const mixed = n > 0 && n < pres.length;
      all.checked = n === pres.length;
      all.indeterminate = mixed;
      g.patch();
    });
    el.append(section('pmi-pres-title', `표현 PMI ${fmtCount(pres.length)}개`, h('label', { class: 'check all-check' }, all, h('span', {}, '표현 PMI 보이기')), tapHint('누르면 강조(두 번 누르면 맞춰 보기)'), g.el, ...longTexts(d, longShown[0]!, pres.flatMap((p): LongText[] => [[`#${p.stepId}`, '이름', p.name], [`#${p.stepId}`, '평면', p.plane], [`#${p.stepId}`, '제도 모형', p.model]]))));
  }

  const sem = d.pmi.semantic;
  if (sem.length) {
    const labelOf = (i: number) => `PMI ${sem[i]!.name ? isolateText(sem[i]!.name) : semanticLabel(sem[i]!.type)}`;
    const g = grid(
      'pmi-sem-title',
      ['종류', '이름', '값'],
      sem.length,
      scroller,
      (i) => {
        const x = sem[i]!;
        const label = labelOf(i);
        let nameCell: HTMLElement;
        // 면에 이어진 PMI는 이름을 누르면 그 면을 강조하고 맞춰 본다
        if (x.faces?.length) {
          // 313차(WCAG 4.1.2·2.4.6): 이름 없는 줄의 단추 글은 「—」뿐이라(기호만 — 여럿이면 같은 이름) 같은 줄 종류·값 칸을 이름으로(보이는 칸 — 종류는 번역층이 옮김)
          const b = h('button', { type: 'button', class: 'link-btn', title: SEM_TAP, 'aria-labelledby': x.name ? null : `pmi-sem-${i} pmi-sem-${i}-v` }, fileSpan(x.name || '—'));
          // 137차: 두 번 누르기의 둘째 누름(detail 2)은 풀지 않고, 첫 누름이 풀었으면 다시 강조·맞춤 — 두 번 누르기는 표현 PMI 줄처럼 늘 강조된 채 끝난다
          // (전에는 첫 누름이 강조·맞춤, 둘째 누름이 곧 풀었다). 한 번 누르기(Enter·Space는 0)는 다시 누르면 풂, 셋째부터는 받지 않음
          b.addEventListener('click', (ev) => {
            const on = d.items?.label === label;
            if (ev.detail === 2) {
              if (!on) host.showPmiFaces(x.faces!, label);
            } else if (ev.detail <= 1) {
              if (on) host.selectItems(null, label);
              else host.showPmiFaces(x.faces!, label);
            }
          });
          nameCell = h('span', { class: 'sem-name', role: 'cell' }, b, h('span', { class: 'chip dim-chip', title: '이어진 면 수' }, fmtCount(x.faces.length)));
        } else (nameCell = fileSpan(x.name || '—', '', x.name || undefined)).setAttribute('role', 'cell');
        const value = fileSpan(x.value || '—', 'mono', x.value);
        value.setAttribute('role', 'cell');
        // 313차: 종류·값 칸 id(이름 없는 줄 이름 단추의 aria-labelledby — 한 표에서 줄 차례마다 하나)
        value.id = `pmi-sem-${i}-v`;
        return h('div', { class: 'vgrid-row', role: 'row' }, h('span', { role: 'cell', title: `${x.type} · ${idText(x)}`, id: `pmi-sem-${i}` }, semanticLabel(x.type)), nameCell, value);
      },
      (row, i) => {
        const on = d.items?.label === labelOf(i);
        row.classList.toggle('sel', on);
        markName(row.querySelector('.link-btn'), on);
      },
    );
    g.el.classList.toggle('two', sem.some((x) => x.value.length > ONE_LINE));
    g.el.classList.toggle('tap', sem.some((x) => x.faces?.length));
    lists.push(g.list);
    patches.push(g.patch);
    el.append(
      section(
        'pmi-sem-title',
        `의미 PMI ${fmtCount(sem.length)}개`,
        sem.some((x) => x.faces?.length) ? tapHint(SEM_TAP) : null,
        g.el,
        ...longTexts(d, longShown[1]!, sem.flatMap((x): LongText[] => [[idText(x), '이름', x.name], [`${idText(x)}${x.name ? ` ${isolateText(clipText(x.name, 40))}` : ''}`, '값', x.value, TWO_LINES]])),
        h('p', { class: 'hint' }, '치수(값·± 공차), 기하 공차(크기 | 데이텀), 데이텀을 STEP 의미 PMI에서 읽었습니다.'),
      ),
    );
  }

  const views = d.pmi.views;
  if (views.length) {
    const list = h('div', { class: 'view-list' });
    for (const sv of views) {
      // 273차: 이름은 말줄임 칸(styles.css .view-btn .ftext) — 이름 칸 말풍선에 전체 이름(버튼 말풍선은 투영·PMI 수 그대로)
      const b = h('button', { type: 'button', class: 'btn small view-btn', title: `${sv.projection === 'perspective' ? '원근' : '평행'} · ${sv.pmiIds?.length ? `PMI ${fmtCount(sv.pmiIds.length)}개` : 'PMI 없음'}` }, icon('views', 14), fileSpan(sv.name || `#${sv.id}`, '', sv.name || undefined));
      b.addEventListener('click', () => host.applySavedView(sv));
      list.append(b);
    }
    el.append(section('pmi-view-title', `저장된 보기 ${fmtCount(views.length)}개`, list, ...longTexts(d, longShown[2]!, views.map((v): LongText => [`#${v.id}`, '이름', v.name])), h('p', { class: 'hint' }, '누르면 그 보기의 카메라로 옮기고 그 보기에 든 표현 PMI만 보입니다(PMI 모두 보이기로 되돌립니다).')));
  }
  if (!pres.length && !sem.length && !views.length) el.append(h('p', { class: 'empty' }, '이 파일에는 PMI가 없습니다.'));
  const patch = () => patches.forEach((p) => p());
  patch();
  return { el, lists, patch };
}
