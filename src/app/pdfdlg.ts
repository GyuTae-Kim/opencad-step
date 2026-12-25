/**
 * 투영도 PDF 대화 상자 본문(565차 — 내보내기 조각): 그림(세 그림 · 지금 보는 방향 · 단면도) · 용지 · 축척과 넣을 것. 고르는 대로 받은 선택(앱이 이 창 동안 기억한다)에 바로 적고,
 * 저장을 누르면 대화 상자를 닫고 save — 셈은 투영도 워커(projectrun.ts → projectpdf.ts)
 */
import { closeDialog, selectRow } from './dialog';
import { h, icon } from './dom';
import { safeFileName } from './filename';
import { nameInk } from './nameink';
import { PAPERS, SCALES, scaleText, type SheetAsk } from './paper';
import type { ProjectHow } from './projectdxf';

/** 그릴 그림: 투영도의 것과, 지금 보는 방향을 분해 보기로 떨어뜨린 자리 그대로(580차), 조립 차례를 한 쪽에 한 단계씩(584차 — PDF만) */
export type DrawHow = ProjectHow | 'apart' | 'steps';
/** 투영도에 넣을 것(DXF 메뉴와 함께 쓴다)과 PDF의 그림 · 용지 · 축척 */
export interface DrawOptions {
  notes: boolean;
  holes: boolean;
  /** 부품 번호와 부품표(579차) */
  parts: boolean;
  how: DrawHow;
  paper: string;
  scale: number;
}

/** apart는 분해 보기로 떨어뜨린 부품이 있는지, many는 보이는 부품이 둘 이상인지. cuts: 도면에 넣을 단면의 목록(cutlist.ts). 켜 둔 단면 하나만 그리는 단면도와 분해도 · 조립 차례에는 넣지 않으므로 숨긴다 */
export function pdfDialogBody(o: DrawOptions, sliced: boolean, apart: boolean, cuts: HTMLElement, save: (how: DrawHow) => void, many = false, list: () => void = () => undefined, edited = false): HTMLElement[] {
  // 단면도를 골라 둔 뒤 단면을 껐으면 고를 수 없다
  if (o.how === 'section' && !sliced) o.how = 'third';
  if ((o.how === 'apart' && !apart) || (o.how === 'steps' && !many)) o.how = 'view';
  const put = (label: string, key: 'notes' | 'holes' | 'parts', hint?: string): HTMLElement =>
    selectRow(
      label,
      [
        ['on', '넣기'],
        ['off', '넣지 않기'],
      ],
      o[key] ? 'on' : 'off',
      (x) => (o[key] = x === 'on'),
      hint,
    );
  const btn = h('button', { type: 'button', class: 'btn primary' }, icon('image', 16), h('span', {}, '저장'));
  btn.addEventListener('click', () => {
    closeDialog();
    save(o.how);
  });
  /** 분해도에 넣지 않는 것을 고르는 줄들 */
  const rows = [put('중심선·전체 치수', 'notes'), put('구멍 표·꼬리표', 'holes', '정면으로 보이는 구멍에 제품 탭과 같은 꼬리표(A1, A2)를 붙이고 위치·지름·깊이를 표에 적습니다. 도면의 글은 영어입니다.')];
  const numbers = put('부품 번호·부품표', 'parts', '부품 종류마다 번호 하나를 가장 넓게 보이는 그림에 지시선으로 가리키고, 번호·이름·개수를 표에 적습니다. 번호는 부품표 CSV와 같습니다. 그린 부품이 하나뿐이면 넣지 않습니다.');
  const about = h('p', { class: 'dlg-hint' }, edited ? '지금 보는 방향에서 고친 차례대로 한 쪽에 한 단계씩 그립니다. 앞에서 놓은 부품은 가는 선으로 제자리에, 이번에 끼울 부품은 굵은 선으로 떨어뜨려 그리고 번호·이름·개수와 적은 말을 넣습니다. 마지막 쪽은 다 끼운 그림과 부품표입니다.' : '지금 보는 방향에서 한 쪽에 한 단계씩 그립니다. 앞에서 놓은 부품은 가는 선으로 제자리에, 이번에 끼울 부품은 굵은 선으로 떨어뜨려 그리고 번호·이름·개수를 적습니다. 마지막 쪽은 다 끼운 그림과 부품표입니다. 파일에는 조립 차례가 없어 형상에서 셈한 한 가지 차례입니다.');
  // 587차: 셈한 차례를 사람이 고친다
  const turn = h('button', { type: 'button', class: 'btn small' }, '차례 고치기…');
  turn.addEventListener('click', () => {
    closeDialog();
    list();
  });
  const hand = h('div', {}, turn);
  const fit = (): void => {
    const loose = o.how === 'apart' || o.how === 'steps';
    cuts.hidden = o.how === 'section' || loose;
    for (const x of rows) x.hidden = loose;
    // 조립 차례에는 번호를 늘 넣는다
    numbers.hidden = o.how === 'steps';
    about.hidden = hand.hidden = o.how !== 'steps';
  };
  fit();
  return [
    selectRow(
      '그림',
      [
        ['third', '앞·위·오른쪽 — 제3각법'],
        ['first', '앞·위·오른쪽 — 제1각법'],
        ['view', '지금 보는 방향'],
        ...(apart ? [['apart', '지금 보는 방향 — 분해한 자리로'] as [string, string]] : []),
        ...(many ? [['steps', '조립 차례대로 한 단계씩'] as [string, string]] : []),
        ...(sliced ? [['section', '켜 둔 단면의 단면도'] as [string, string]] : []),
      ],
      o.how,
      (x) => {
        o.how = x as DrawHow;
        fit();
      },
    ),
    about,
    hand,
    cuts,
    ...sheetRows(o),
    ...rows,
    numbers,
    h('div', { class: 'dlg-actions' }, btn),
  ];
}

/** 용지와 축척을 고르는 두 줄(588차 — 판금 전개도와 함께 쓴다) */
export const sheetRows = (o: Pick<DrawOptions, 'paper' | 'scale'>): HTMLElement[] => [
  selectRow('용지', [['', '자동'], ...PAPERS.map(({ key, name, w, h: t }): [string, string] => [key, `${name} ${w > t ? '가로' : '세로'}`])], o.paper, (x) => (o.paper = x), '자동은 A4나 A3를 씁니다. 축척을 직접 고르면 그 축척으로 들어가는 가장 작은 A 계열 용지를 씁니다.'),
  selectRow('축척', [['0', '자동(용지에 들어가는 가장 큰 축척)'], ...SCALES.map((s): [string, string] => [String(s), scaleText(s)])], String(o.scale), (x) => (o.scale = Number(x)), '인쇄 창에서 배율을 100%(실제 크기)로 두어야 축척대로 나옵니다. 용지 왼쪽 아래의 50 mm 눈금을 자로 재어 확인하십시오.'),
];

/** 워커에 넘길 용지 · 축척과 표제란의 파일 이름 · 오늘 날짜 */
export function sheetAsk(o: Pick<DrawOptions, 'paper' | 'scale'>, name: string, now = new Date()): SheetAsk {
  return { paper: o.paper, scale: o.scale, ...nameInk(safeFileName(name, '')), date: [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((v) => String(v).padStart(2, '0')).join('-') };
}
