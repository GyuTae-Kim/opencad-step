/**
 * 분해 막대의 방식·방향 고르기와 단계 표시, 장면마다 분해 계획(첫 화면 JS 밖 — 분해 계산 explode.ts와 함께 문서를 열 때 받는다).
 * 앱은 막대 껍데기(밀대·정도·닫기)만 처음부터 갖고, 이 조각을 받으면 방식 단추·방향 단추와 단계 글을 막대에 끼운다.
 * 방향 단추는 한 라디오 묶음 안에 장면 축(사방·X·Y·Z)과 화면 방향(가로·세로·가로세로 — 보는 방향에 수직인 축) 두 칸으로 나눠
 * 휴대폰 폭에서는 화면 칸이 다음 줄로 내려간다.
 * 손질 칸(35차): "옮기기"(켜면 부품을 바로 끌어 분해 자리를 손질 — 손가락은 켜지 않아도 길게 눌러 끈다), 손질이 있으면 "되돌리기"(한 단계)·"모두 되돌리기".
 * 38차: 되돌린 것이 있으면 "다시 하기"(Ctrl/⌘+Shift+Z·Ctrl+Y), 옮기기 옆 "…"(손질 파일) 메뉴에 손질 내보내기(JSON)·불러오기.
 * 되돌리기·다시 하기 칸과 모두 되돌리기 칸은 따로 묶어 좁은 막대에서는 차례로 다음 줄로 내려간다.
 * 43차: 막 끈 뒤와 끄는 동안 쳐 넣기 시작하면 거리 칸("거리 [ ] mm" — 그 끌기로 옮긴 거리, 쳐 넣고 Enter·칸을 떠나면 그 거리로 맞춘다)을 손질 칸 끝에 둔다
 * (좁은 막대에서는 다음 줄로 — 손가락 기기는 이 칸을 눌러 쳐 넣는다). 45차: 끌지 않고 고른 것을 옮기려고 열면(Enter·작업 메뉴) 빈 칸.
 * 손질 도구(explodetool.ts — 손질 계산 explodetweak.ts·끌기 손짓 explodedrag.ts·손질 파일 explodefile.ts를 품는다)도 이 조각으로 받는다(앱은 이 모듈에서 꺼내 쓴다 — 첫 화면 JS 밖).
 * 48차: 옮기기 옆 "붙잡기" 누름 단추(기본 켬) — 끄면 끄는 동안 다른 부품 면에 붙지 않는다. 마우스의 Alt/⌥(누르는 동안만)와 달리 글쇠가 없는
 * 손가락 기기에서도 끄고 켤 수 있다(데스크톱 CAD의 수식 글쇠를 화면 단추로 옮긴 꼴 — SketchUp for iPad의 도구 방식, Fusion의 아래 막대 붙잡기 메뉴).
 * 끄는 동안 다른 손가락으로 눌러도 그 자리에서 바로 다시 본다.
 * 582차: 방식에 「조립한 방향으로」 — 떼는 쪽과 차례를 검사 워커에서 셈하는 동안은 부품이 제자리이고 단계 글 자리에 나아간 만큼을 보인다. 방향은 부품마다 정해지므로 방향 단추는 숨긴다.
 * 587차: 「조립 차례」 단추 — 단계의 목록을 패널에 연다(stepview.ts). 목록을 열었거나 고친 차례가 남아 있으면 「조립한 방향으로」가 그 차례의 단계를 거꾸로 벌리고, 단계 글은 조립 차례 PDF의 단계 번호다(밀대를 끝까지 밀면 1).
 * 문서 · 방식을 바꾸거나 막대를 닫으면 셈을 멈추고, 다시 고르면 처음부터 셈한다. 셈한 것은 장면마다 둔다
 */
import type { LineSet3d, Mesh3d, PointSet3d, Scene3d } from 'opencad-viewer3d/types';
import type { StepDoc } from './doc';
import { h, icon } from './dom';
import { EXPLODE_SCALE, explodeMoves, explodePlan, explodeStage, isFree, isScreenAxis, wayAsk, wayPlan, type ExplodeAxis, type ExplodeMode, type ExplodePlan, type ExplodeView } from './explode';
import { REDO_TIP, UNDO_TIP } from './explodetool';
import type { ExplodeTweaks } from './explodetweak';
import { composing } from './keys';
import { openMenu } from './menu';
import { fmtCount, fmtPercent } from './format';
import { fileSpan } from './ftext';
import { type OrderHost, StepOrder, storedOrder } from './steporder';
import { runUnmake } from './unmakerun';

export { ExplodeTweakTool } from './explodetool';

/** 화면 방향을 정한 카메라 각의 열쇠(같은 각이면 같은 계획) */
const viewKey = (v: ExplodeView | null | undefined) => (v ? `${v.yaw},${v.pitch}` : '0,0');

/**
 * 거리 칸 상태(43차): 그 끌기로 옮긴 거리(표시 단위, 점 소수), 단위 글, 분해 방향(받는 꼴 설명), 끄는 중인지.
 * fresh(45차): 끌지 않고 고른 것을 옮기려고 연 빈 칸 — 사방·화면 평면은 성분(쌍반점·음수 기호)을 쳐 넣어야 한다(282차부터 칸은 늘 글 자판)
 */
export interface DistState {
  value: string;
  unit: string;
  axis: ExplodeAxis;
  live: boolean;
  fresh?: boolean;
}

/**
 * 손질 도구가 거리 칸에 부르는 것: 상태 보이기(null = 숨기기), 그 글자로 쳐 넣기 시작(끄는 동안 숫자 글쇠), 칸에 들어가기(막 끈 뒤 Enter).
 * seed·focus는 칸이 보여 들어갔으면 true
 */
export interface DistField {
  show(s: DistState | null): void;
  seed(ch: string): boolean;
  focus(): boolean;
  /** 242차: 받지 못한 글의 알림 글(손질 도구가 알림 칸에 낸 것과 같은 원문) — 그 글이 칸에 남는 동안 칸에도 잇는다 */
  invalid?(msg: string): void;
}

/** 242차: 거리 칸 오류 설명 칸 id 셈 수(막대마다 하나 — 문서 안에서 하나뿐이게) */
let distErrors = 0;

/** 손질 칸 알림(옮기기 켜고 끄기·한 단계 되돌리기·다시 하기·모두 되돌리기, 손질 파일 내보내기·불러오기, 쳐 넣은 거리·거리 칸 달기) */
export interface TweakHandlers {
  move: (on: boolean) => void;
  /** 붙잡기 켜고 끄기(48차) */
  snap: (on: boolean) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  exportFile: () => void;
  pickFile: () => void;
  /** 쳐 넣은 거리로 이번 끌기를 맞춘다(맞췄으면 true) */
  typed: (text: string) => boolean;
  /** 거리 칸을 단다 */
  bind: (f: DistField) => void;
  /** 582차: 떼는 셈의 알림 */
  note: (msg: string, kind?: 'info' | 'warn') => void;
}

/** 582차: 조립한 방향으로 떼는 셈이 앱에 부르는 것 */
export interface WayHost {
  /** 셈이 끝났다: 겉모습과 막대를 다시 건다 */
  ready: () => void;
  /** 워커 파일을 받지 못했다(앱의 「다시 시도」 알림) */
  lost: (e: Event, again: () => void) => void;
  /** 화면 읽기 프로그램에만 */
  say: (msg: string) => void;
  /** 587차: 조립 차례 — 부품의 번호와 이름, 최근 문서의 저장소, 목록 열기, 목록으로 가는 단추가 달린 알림 */
  parts?: OrderHost['parts'];
  store?: OrderHost['store'];
  list?: () => unknown;
  tell?: (msgs: string[]) => void;
}
/** 장면마다 셈한 계획. 아직이면 옮길 것이 없는 계획과 나아간 만큼(0~1), 못 했으면 failed */
interface WayState {
  plan: ExplodePlan;
  part: number;
  stop?: () => void;
  failed?: true;
}

/** 손질 칸 상태 */
export interface TweakState {
  /** 옮기기(바로 끌기)를 켰는지 */
  on: boolean;
  /** 붙잡기를 껐는지(48차 — 없으면 켬) */
  snapOff?: boolean;
  /** 지금 방향에서 손질한 단위 수 */
  count: number;
  /** 되돌릴 단계가 있는지 */
  undo: boolean;
  /** 다시 할 단계가 있는지 */
  redo?: boolean;
  /** 어느 방향에든 손질이 있는지(손질 파일로 내보낼 것) */
  any?: boolean;
  /** 거리 칸(막 끈 뒤와 끄는 동안 쳐 넣기 시작한 뒤에만 — 없으면 숨긴다) */
  dist?: DistState | null;
}

/** 거리 칸 설명(방향마다 받는 꼴) */
const DIST_TITLES = {
  line: '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(음수는 반대쪽)',
  sp: '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(가로; 세로 두 수도 됩니다)',
  free: '옮긴 거리 — 수를 쳐 넣고 Enter를 누르면 이번 끌기를 그 거리로 맞춥니다(ΔX; ΔY; ΔZ 세 수도 됩니다)',
} as const;
/**
 * 136차: 끌기 없이 연 빈 칸(고른 것 옮기기 — 45차)의 설명. 끈 끌기가 없고, 화면 평면·사방은 끈 방향이 없어 수 하나를 받지 않는다(explodetweak typedDelta 'dir').
 * 전에는 위 끌기 설명을 그대로 써 「이번 끌기」·「두 수도 됩니다」(수 하나도 된다는 뜻)라 적었다
 */
const FRESH_TITLES = {
  line: '옮길 거리 — 수를 쳐 넣고 Enter를 누르면 고른 것을 지금 분해 방향으로 그만큼 옮깁니다(음수는 반대쪽)',
  sp: '옮길 거리 — 가로; 세로 두 수를 쳐 넣고 Enter를 누르면 고른 것을 그만큼 옮깁니다',
  free: '옮길 거리 — ΔX; ΔY; ΔZ 세 수를 쳐 넣고 Enter를 누르면 고른 것을 그만큼 옮깁니다',
} as const;
/** 거리 칸 이름(화면 읽기 — 끌기 칸은 방향과 상관없이 끈 거리 수 하나) */
const DIST_NAME = '옮긴 거리(숫자)';
/**
 * 206차: 거리 칸 이름표(보이는 글)는 칸 이름의 앞머리 — 끌기 칸 「옮긴 거리」, 끌기 없이 연 빈 칸 「옮길 거리」(WCAG 2.5.3).
 * 전에는 측정(3D 보기 위 글자·아래 띠·상태 막대·CSV)이 함께 쓰는 「거리」라 독일어에서 측정 낱말(Abstand)과 분해 낱말(Entfernung)을 가를 수 없었다
 */
const DIST_LABELS = { drag: '옮긴 거리', fresh: '옮길 거리' } as const;
/**
 * 137차: 끌기 없이 연 빈 칸의 이름 — 위 설명과 같은 낱말로 받는 꼴(축 하나는 수, 화면 평면·사방은 글 자판에 쌍반점 성분).
 * 전에는 늘 「옮긴 거리(숫자)」라 글 자판 칸도 「숫자」로 읽혔다
 */
const FRESH_NAMES = {
  line: '옮길 거리(숫자)',
  sp: '옮길 거리(가로; 세로)',
  free: '옮길 거리(ΔX; ΔY; ΔZ)',
} as const;

/** 선 아이콘(16px, 24 격자 경로) */
function lineIcon(d: string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}
/** 네 방향 화살표(옮기기) */
const MOVE_PATH = 'M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5';
/** 붙잡기: 큰 블록 면에 작은 블록이 맞닿은 꼴 */
const SNAP_PATH = 'M3 6h9v12H3zM12 9h9v6h-9';

/** 붙잡기 단추 설명(켜짐·꺼짐) */
const SNAP_TITLES = {
  on: '스냅 켬: 끄는 부품이 다른 부품 면에 닿거나 같은 높이가 되는 자리에 붙습니다 — 눌러서 끄기(마우스는 끄는 동안 Alt/⌥를 누르고 있으면 잠시 풉니다)',
  off: '스냅 끔: 끄는 부품이 다른 부품 면에 붙지 않습니다 — 눌러서 켜기',
} as const;

/** 582차: 떼는 차례를 셈하는 동안과, 뺄 것이 없을 때의 글(단계 글 자리와 알림이 함께 쓴다) */
const FINDING = '떼는 차례를 찾는 중…';
const NONE = '곧게 뺄 수 있는 부품이 없습니다';

export class ExplodeControls {
  /** 방향 단추 묶음(조립한 방향으로에서는 숨긴다) */
  private readonly axes: HTMLElement;
  /** 582차: 조립한 방향으로의 계획들과, 지금 셈하는 장면 */
  private readonly ways = new WeakMap<Scene3d, WayState>();
  private busy: Scene3d | null = null;
  /** 방식 단추 묶음·방향 단추 묶음과 단계 글, 손질 칸(막대의 .explode-opts에 넣는다) */
  readonly els: HTMLElement[];
  private readonly btns = new Map<ExplodeMode, HTMLButtonElement>();
  private readonly axisBtns = new Map<ExplodeAxis, HTMLButtonElement>();
  private readonly stage: HTMLElement;
  private readonly moveBtn: HTMLButtonElement;
  /** 붙잡기 누름 단추(48차) */
  private readonly snapBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly undoSeg: HTMLElement;
  private readonly resetSeg: HTMLElement;
  /** 거리 칸(43차): 칸 묶음·숫자 칸·단위 글, 마지막으로 보인 값과 마지막으로 건 글(칸을 떠날 때 두 번 걸지 않게) */
  private readonly distSeg: HTMLElement;
  private readonly distInput: HTMLInputElement;
  private readonly distUnit: HTMLElement;
  /** 칸 이름표(206차)와 마지막으로 건 이름표 원문(distName 꼴 — 바뀔 때만 다시 건다) */
  private readonly distKey: HTMLElement;
  /** 242차: 받지 못한 글의 오류 설명(숨은 글 — 보이는 글은 알림 칸, 번역층이 옮긴다) */
  private readonly distError: HTMLElement;
  private distLabel: string = DIST_LABELS.drag;
  private distShown = '';
  private distSent: string | null = null;
  /** 마지막으로 건 칸 이름(원문 — 바뀔 때만 다시 걸어 번역층이 옮긴 이름을 맞추기마다 덮지 않게) */
  private distName: string = DIST_NAME;
  /** 어느 방향에든 손질이 있는지(손질 파일 메뉴의 내보내기) — 마지막 sync 것 */
  private anyTweak = false;
  /** 장면·방식·방향마다 계획(묶음 범위를 한 번만 잰다 — 밀대를 움직일 때는 곱하기만). 화면 방향은 마지막 카메라 각 것만 둔다 */
  private readonly plans = new WeakMap<Scene3d, Map<string, ExplodePlan>>();

  constructor(
    onMode: (mode: ExplodeMode) => void,
    onAxis: (axis: ExplodeAxis) => void = () => {},
    private readonly tweak: Partial<TweakHandlers> = {},
    private readonly way: WayHost = { ready: () => {}, lost: () => {}, say: () => {} },
  ) {
    const seg = h('div', { class: 'seg explode-modes', role: 'radiogroup', 'aria-label': '분해 방식' });
    for (const [k, label, title] of [
      ['step', '단계별', '조립 단계별: 바깥 조립부터 벌립니다 — 하위 조립을 통째로 먼저 떼고, 더 밀면 그 안의 부품을 벌립니다'],
      ['all', '한꺼번에', '한꺼번에: 모든 부품을 조립 가운데에서 함께 벌립니다'],
      ['way', '조립한 방향으로', '조립한 방향으로: 부품마다 끼운 쪽으로 곧게 뺍니다 — 막는 것이 빠진 다음에 빼고, 가장 큰 부품은 제자리에 둡니다'],
    ] as const) {
      const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'false', title }, label);
      b.addEventListener('click', () => onMode(k));
      this.btns.set(k, b);
      seg.append(b);
    }
    const axes = (this.axes = h('div', { class: 'explode-axes', role: 'radiogroup', 'aria-label': '분해 방향' }));
    const world = h('div', { class: 'seg' });
    const screen = h('div', { class: 'seg' });
    const AIM = '분해를 켜거나 이 버튼을 누를 때의 카메라로 정하고, 다시 누르면 지금 카메라로 다시 맞춥니다';
    for (const [k, label, title, name, into] of [
      ['free', '사방', '사방: 부품이 조립 가운데에서 멀어지는 쪽으로 벌립니다', '', world],
      ['x', 'X', 'X축으로만: 부품을 X축 방향으로만 벌립니다', '', world],
      ['y', 'Y', 'Y축으로만: 부품을 Y축 방향으로만 벌립니다', '', world],
      ['z', 'Z', 'Z축으로만: 부품을 Z축 방향으로만 벌립니다', '', world],
      ['sx', '가로', `화면 가로로만: 부품을 지금 화면의 가로 방향으로만 벌립니다 — ${AIM}`, '화면 가로', screen],
      ['sy', '세로', `화면 세로로만: 부품을 지금 화면의 세로 방향으로만 벌립니다 — ${AIM}`, '화면 세로', screen],
      // 193차(WCAG 2.5.3): 이름은 보이는 글로 시작(전에는 「화면 평면」이라 음성 「가로세로 누르기」가 눌리지 않음 — 앞의 「화면」 글은 aria-hidden이라 뜻은 괄호에)
      ['sp', '가로세로', `화면 평면: 부품을 보는 방향에 수직인 화면 가로·세로로만 벌립니다 — ${AIM}`, '가로세로(화면 평면)', screen],
    ] as const) {
      const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'false', title, ...(name ? { 'aria-label': name } : {}) }, label);
      b.addEventListener('click', () => onAxis(k));
      this.axisBtns.set(k, b);
      into.append(b);
    }
    axes.append(world, h('span', { class: 'explode-screen' }, h('span', { class: 'explode-screen-label', 'aria-hidden': 'true' }, '화면'), screen));
    this.stage = h('span', { class: 'explode-stage', hidden: true });
    const list = h('button', { type: 'button', class: 'seg-btn explode-order', title: '조립 차례: 단계의 목록을 열어 차례를 바꾸고, 합치고, 부품을 옮기고, 할 일을 적습니다' }, icon('layers', 14), h('span', {}, '조립 차례'));
    list.addEventListener('click', () => way.list?.());
    // 손질 칸: 옮기기(누름 단추) · 되돌리기 · 모두 되돌리기(손질이 있을 때만)
    this.moveBtn = h(
      'button',
      { type: 'button', class: 'seg-btn explode-move', 'aria-pressed': 'false', title: '옮기기: 켜면 부품을 끌어 분해 자리를 손질합니다(손가락은 켜지 않아도 길게 누른 채 끕니다)' },
      lineIcon(MOVE_PATH),
      h('span', {}, '옮기기'),
    );
    this.moveBtn.addEventListener('click', () => tweak.move?.(this.moveBtn.getAttribute('aria-pressed') !== 'true'));
    this.snapBtn = h('button', { type: 'button', class: 'seg-btn explode-snap on', 'aria-pressed': 'true', title: SNAP_TITLES.on }, lineIcon(SNAP_PATH), h('span', {}, '스냅'));
    // 누르면 단추도 바로 맞춘다(막대 sync는 끄는 동안 부르지 않는다 — 다른 손가락으로 누른 때)
    const toggle = (): void => {
      const off = this.snapBtn.getAttribute('aria-pressed') === 'true';
      tweak.snap?.(!off);
      this.showSnap(off);
    };
    // 첫 손가락으로 끄는 동안 둘째 손가락으로 누르면 브라우저가 누르기(click)를 내지 않아(두 손가락 몸짓) 뗄 때 바로 바꾸고, 뒤따르는 click이 있으면 한 번 거른다
    let touched = -1;
    this.snapBtn.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch' || e.isPrimary) return;
      touched = e.timeStamp;
      toggle();
    });
    this.snapBtn.addEventListener('click', (e) => {
      if (touched >= 0 && e.timeStamp - touched < 800) touched = -1;
      else toggle();
    });
    // 손질 파일(…): 내보내기(JSON — 손질이 있을 때)·불러오기 메뉴. 200차(WCAG 4.1.2): 다른 메뉴 버튼처럼 처음부터 접힘(여닫을 때는 menu.ts — 전에는 한 번 연 뒤에야 false)
    const fileBtn = h(
      'button',
      { type: 'button', class: 'seg-btn explode-file-btn', 'aria-label': '손질 파일', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: '손질 파일: 분해 손질을 JSON 파일로 내보내거나 불러옵니다' },
      icon('more', 16),
    );
    fileBtn.addEventListener('click', () =>
      openMenu(
        fileBtn,
        [
          { label: '손질 내보내기(JSON 파일)', disabled: !this.anyTweak, run: () => tweak.exportFile?.() },
          { label: '손질 불러오기…', run: () => tweak.pickFile?.() },
        ],
        '손질 파일',
      ),
    );
    // 219차(WCAG 4.1.2): 같은 일을 하는 앱 키(keys.ts undo·redo — 같은 손질 도구 함수)를 단축키로 알린다(Ctrl·⌘ 둘, 다시 하기는 Windows 꼴 Ctrl+Y도 — 218차 캔버스 값과 같은 꼴).
    // 220차: 말풍선 키 글도 그 값과 같게(⌘·Ctrl+Y — 앱 말풍선 다수 꼴 「Ctrl·⌘+」). 474차: 원문은 explodetool.ts(작업 메뉴 키 글과 한 원문)
    this.undoBtn = h('button', { type: 'button', class: 'seg-btn explode-undo', title: UNDO_TIP, 'aria-keyshortcuts': 'Control+Z Meta+Z', hidden: true }, icon('reset', 14), h('span', {}, '되돌리기'));
    this.undoBtn.addEventListener('click', () => tweak.undo?.());
    this.redoBtn = h('button', { type: 'button', class: 'seg-btn explode-redo', title: REDO_TIP, 'aria-keyshortcuts': 'Control+Shift+Z Meta+Shift+Z Control+Y', hidden: true }, icon('reset', 14), h('span', {}, '다시 하기'));
    this.redoBtn.addEventListener('click', () => tweak.redo?.());
    this.resetBtn = h('button', { type: 'button', class: 'seg-btn explode-reset', title: '손질을 모두 지우고 계획 자리로', hidden: true }, '모두 되돌리기');
    this.resetBtn.addEventListener('click', () => tweak.reset?.());
    // 옮기기·되돌리기·모두 되돌리기 칸은 따로 묶어 좁은 막대에서는 다음 줄로 내려간다(긴 번역 — 독일어 등)
    this.undoSeg = h('div', { class: 'seg', hidden: true }, this.undoBtn, this.redoBtn);
    this.resetSeg = h('div', { class: 'seg', hidden: true }, this.resetBtn);
    // 거리 칸(막 끈 뒤·끄는 동안 쳐 넣기 시작하면): 점 소수 숫자(언어와 상관없이 — 쉼표 소수 언어는 쉼표도 받는다).
    // 282차: 손가락 기기도 글 자판 — 이 칸은 음수(반대쪽)·단위 글(10 mm)·쌍반점 성분을 받는데 소수 자판(decimal)에는 음수 기호·글자·쌍반점이 없다(iOS — 123차 단면 칸 꼴).
    // 글 자판의 자동 대문자·자동 고침은 끈다(단위 글이 바뀌지 않게)
    // 478차(WCAG 1.3.1·3.3.2): 이름 = 제 aria-label + 칸 뒤에 보이는 단위 글(「mm」 — 표시 단위를 따라 바뀌는 그 글) — 단면 칸 241차 꼴(칸 자신 · 곁 글을 aria-labelledby로).
    // 전에는 이름·설명 어디에도 단위가 없어 「옮길 거리(숫자), 12」로 읽혔다. 설명(aria-describedby)으로 잇지 않는다 — 설명은 그것이 있으면 title(받는 꼴 안내)을
    // 쓰지 않는다(HTML-AAM §4.2). 칸·단위·오류 글 id는 막대마다 같은 번호(242차 셈 수)
    const n = ++distErrors;
    this.distInput = h('input', {
      type: 'text',
      class: 'explode-num',
      id: `explode-num-${n}`,
      inputmode: 'text',
      autocapitalize: 'off',
      autocorrect: 'off',
      enterkeyhint: 'done',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': DIST_NAME,
      'aria-labelledby': `explode-num-${n} explode-unit-${n}`,
      title: DIST_TITLES.free,
    });
    this.distUnit = h('span', { class: 'explode-unit', id: `explode-unit-${n}` });
    this.distKey = h('span', { class: 'explode-distance-key' }, DIST_LABELS.drag);
    this.distError = h('span', { class: 'explode-error', id: `explode-error-${n}`, hidden: true });
    this.distSeg = h('label', { class: 'explode-distance', hidden: true }, this.distKey, this.distInput, this.distUnit, this.distError);
    const send = (): void => {
      const text = this.distInput.value;
      if (text === this.distShown || text === this.distSent) return;
      this.distSent = text;
      if (tweak.typed?.(text)) {
        this.valid();
        this.distInput.blur();
        this.distInput.value = this.distShown;
      } else if (document.activeElement === this.distInput) this.distInput.select();
      else {
        this.distInput.value = this.distShown;
        this.valid();
      }
    };
    this.distInput.addEventListener('keydown', (e) => {
      // 263차: 입력기 조합 중 Enter·Esc는 조합을 끝내는 키(입력기 몫) — 걸거나 칸을 떠나지 않는다(전에는 조합 중 글을 걸어 칸을 떠나거나 쓴 글을 버렸다)
      if (composing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        // 270차: 누르고 있는 Enter 되풀이는 다시 걸지 않는다(못 읽은 글이면 반복마다 경고 알림을 새로 내 알림 칸을 갈아 끼웠다)
        if (e.repeat) return;
        this.distSent = null;
        send();
      }
      // 칸의 Esc는 칸만(쳐 넣던 것을 버리고 나온다 — 끄는 중이면 끌기는 그대로, 한 번 더 누르면 끌기 취소)
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.distInput.value = this.distShown;
        this.distInput.blur();
      }
    });
    // 칸을 떠나면 바뀐 글을 건다(손가락 기기의 숫자 자판에는 Enter가 없다). 걸지 못한 글은 떠난 뒤 보일 값으로 되돌린다
    this.distInput.addEventListener('change', send);
    this.distInput.addEventListener('focus', () => (this.distSent = null));
    // 242차: 고쳐 쓰면 앞 글의 오류 표시를 뗀다(다시 Enter·떠남으로 건다)
    this.distInput.addEventListener('input', () => this.valid());
    this.distInput.addEventListener('blur', () => {
      if (this.distInput.value !== this.distShown) this.distInput.value = this.distShown;
      this.valid();
    });
    const field: DistField = {
      show: (s) => this.showDistance(s),
      // 242차(WCAG 3.3.1): 받지 못한 글이 칸에 남는 동안(Enter — 다시 쳐 넣게 고름) 칸에도 오류를 잇는다 — aria-invalid와 그 알림 글을 설명으로
      // (알림 칸 글은 5초 뒤 사라져 칸으로 돌아와도 무엇이 틀렸는지 다시 들을 길이 없었다). 칸을 떠나면 보일 값으로 되돌려 떼므로 남은 동안만
      invalid: (msg) => {
        if (this.distSeg.hidden) return;
        this.distError.textContent = msg;
        this.distInput.setAttribute('aria-invalid', 'true');
        this.distInput.setAttribute('aria-describedby', this.distError.id);
      },
      seed: (ch) => {
        if (this.distSeg.hidden) return false;
        this.distInput.value = ch;
        this.distInput.focus();
        try {
          this.distInput.setSelectionRange(ch.length, ch.length);
        } catch {
          /* 선택을 못 하는 칸 */
        }
        return true;
      },
      focus: () => {
        if (this.distSeg.hidden) return false;
        this.distInput.focus();
        this.distInput.select();
        return true;
      },
    };
    tweak.bind?.(field);
    const tw = h('div', { class: 'explode-tweak', role: 'group', 'aria-label': '분해 손질' }, h('div', { class: 'seg' }, this.moveBtn, this.snapBtn, fileBtn), this.undoSeg, this.resetSeg, this.distSeg);
    this.els = [seg, axes, this.stage, tw, h('div', { class: 'seg explode-steps' }, list)];
  }

  /** 붙잡기 단추 맞추기. 설명은 켜짐이 바뀔 때만 다시 건다(번역층이 옮긴 글을 sync마다 덮지 않게) */
  private showSnap(off: boolean): void {
    const pressed = String(!off);
    if (this.snapBtn.getAttribute('aria-pressed') === pressed) return;
    this.snapBtn.classList.toggle('on', !off);
    this.snapBtn.setAttribute('aria-pressed', pressed);
    this.snapBtn.title = SNAP_TITLES[off ? 'off' : 'on'];
  }

  /**
   * 128차: 초점이 있던 되돌리기·다시 하기·모두 되돌리기가 이번 맞추기로 숨었으면(그 버튼으로 마지막 단계를 되돌림·다시 함·모두 지움) 반대쪽으로 가는 버튼 —
   * 되돌리기 → 다시 하기, 다시 하기·모두 되돌리기(한 단계라 되돌리면 돌아온다) → 되돌리기 — 이 보이면 그리로 초점을 옮긴다(NC 120차·DWG 289차와 같은 꼴).
   * 전에는 키보드 길잡이(keynav.ts — 53차)가 3D 보기로 돌려 막대 안 제자리를 잃었다. 반대쪽도 숨었으면(막대째 닫힘) 그대로 — 길잡이가 3D 보기로
   */
  private keepFocus(was: Element | null): void {
    const to = was === this.undoBtn ? this.redoBtn : was === this.redoBtn || was === this.resetBtn ? this.undoBtn : null;
    if (to && was?.closest('[hidden]') && !to.closest('[hidden]')) to.focus({ preventScroll: true });
  }

  /** 242차: 받지 못한 글의 오류 표시 떼기(고쳐 씀·떠남·Esc·맞는 값·칸을 숨기거나 값을 갈아 끼움) */
  private valid(): void {
    if (!this.distInput.hasAttribute('aria-invalid')) return;
    this.distInput.removeAttribute('aria-invalid');
    this.distInput.removeAttribute('aria-describedby');
    this.distError.textContent = '';
  }

  /** 거리 칸 맞추기(null = 숨기기). 쳐 넣는 중(칸에 초점)이면 글은 그대로 두고 보일 값만 기억한다 */
  private showDistance(s: DistState | null): void {
    this.distSeg.hidden = !s;
    if (!s) {
      this.distShown = '';
      this.valid();
      return;
    }
    this.distShown = s.value;
    if (document.activeElement !== this.distInput) {
      this.distInput.value = s.value;
      this.valid();
    }
    this.distUnit.textContent = s.unit;
    this.distUnit.hidden = !s.unit;
    const kind = isFree(s.axis) ? 'free' : s.axis === 'sp' ? 'sp' : 'line';
    const title = (s.fresh ? FRESH_TITLES : DIST_TITLES)[kind];
    if (this.distInput.title !== title) this.distInput.title = title;
    const name = s.fresh ? FRESH_NAMES[kind] : DIST_NAME;
    if (name !== this.distName) this.distInput.setAttribute('aria-label', (this.distName = name));
    const label = s.fresh ? DIST_LABELS.fresh : DIST_LABELS.drag;
    if (label !== this.distLabel) this.distKey.textContent = this.distLabel = label;
  }

  /** 문서·방식·방향의 분해 계획(표현 PMI는 제자리). 화면 방향은 view(카메라 각)로 */
  plan(d: StepDoc, mode: ExplodeMode, axis: ExplodeAxis = 'free', view?: ExplodeView | null): ExplodePlan {
    if (mode === 'way') return this.wayOf(d).plan;
    let plans = this.plans.get(d.scene);
    if (!plans) this.plans.set(d.scene, (plans = new Map()));
    const head = `${mode}:${axis}`;
    const key = isScreenAxis(axis) ? `${head}:${viewKey(view)}` : head;
    let p = plans.get(key);
    if (!p) {
      p = explodePlan(
        this.items(d),
        d.products,
        mode,
        axis,
        view ? { view } : {},
      );
      // 화면 방향은 카메라 각마다 계획이 달라 앞 각의 것은 버린다(다시 맞출 때마다 쌓이지 않게)
      if (key !== head) for (const k of [...plans.keys()]) if (k.startsWith(`${head}:`)) plans.delete(k);
      plans.set(key, p);
    }
    return p;
  }

  /** 움직일 묶음(표현 PMI는 제자리) */
  private items(d: StepDoc): (Mesh3d | LineSet3d | PointSet3d)[] {
    return [...d.scene.meshes, ...d.scene.lines, ...(d.scene.points ?? [])].filter((x) => !d.vis.pmiIds.has(x.id));
  }

  /** 582차: 떼는 차례를 셈하는 중인지(끌기는 끝난 뒤에) */
  get waiting(): boolean {
    return !!this.busy || this.finding;
  }
  /** 587차: 조립 차례를 처음 셈하는 중인지(고친 뒤 다시 셈하는 동안은 앞 답을 보인다) */
  private finding = false;

  /** 587차: 문서의 조립 차례(없으면 앱이 셈할 차례로 만든다) */
  orderFor(d: StepDoc): StepOrder {
    return (d.order ??= new StepOrder(this.orders, d));
  }
  private readonly orders: OrderHost = {
    parts: (d) => this.way.parts?.(d) ?? Promise.resolve(null),
    store: () => this.way.store?.() ?? null,
    changed: (d) => {
      d.stepList?.refresh();
      this.showPart(d);
      if (d.order && (d.order.sheet !== this.drawn || d.order.failed)) {
        this.drawn = d.order.sheet;
        this.way.ready();
      }
    },
    lost: (e, again) => this.way.lost(e, again),
  };
  /** 마지막으로 그린 차례 */
  private drawn: StepOrder['sheet'] = null;
  /** 최근 문서에 남은 고친 차례를 잇는다. still은 그사이 다른 문서를 열지 않았는지 */
  async recall(d: StepDoc, still: () => boolean): Promise<void> {
    if (d.order) return;
    const got = await storedOrder(this.orders, d);
    if (!got || !still() || d.order) return;
    d.order = got;
    if (got.news) this.way.tell?.(['이름이 같은 앞 파일에서 고친 조립 차례를 이어 씁니다.', ...(got.news.lost.length ? [`이 파일에 없는 부품 ${fmtCount(got.news.lost.length)}개는 차례에서 뺐습니다.`] : [])]);
    this.way.ready();
  }
  /** 처음 셈하는 동안 나아간 만큼 */
  private showPart(d: StepDoc): void {
    const now = this.stage.querySelector('.num');
    if (now && this.finding && d.order?.busy != null) now.textContent = fmtPercent(d.order.busy);
  }

  /** 셈하던 것을 멈춘다(다시 고르면 처음부터) */
  private halt(): void {
    if (!this.busy) return;
    this.ways.get(this.busy)?.stop?.();
    this.ways.delete(this.busy);
    this.busy = null;
  }

  /** 조립한 방향으로의 계획. 처음이면 검사 워커에서 셈하기 시작한다 */
  private wayOf(d: StepDoc): WayState {
    if (d.order) {
      this.halt();
      d.order.need();
      return { plan: d.order.plan(), part: d.order.busy ?? 0, ...(d.order.failed ? { failed: true as const } : {}) };
    }
    const { scene } = d;
    const had = this.ways.get(scene);
    if (had) return had;
    this.halt();
    const items = this.items(d);
    const st: WayState = { plan: wayPlan(items, scene.meshes, d.products, null), part: 0 };
    this.ways.set(scene, st);
    this.busy = scene;
    this.way.say(FINDING);
    const end = (go: () => void): void => {
      if (this.busy !== scene) return;
      this.busy = null;
      delete st.stop;
      go();
    };
    st.stop = runUnmake(wayAsk(items, scene.meshes, d.products, d.faces), {
      progress: (part) => {
        st.part = part;
        const now = this.stage.querySelector('.num');
        if (now && this.busy === scene) now.textContent = fmtPercent(part);
      },
      done: (r) =>
        end(() => {
          st.plan = wayPlan(items, scene.meshes, d.products, r);
          this.way.ready();
          const n = r.stuck.reduce((s, l) => s + l.length, 0);
          if (!r.phases) this.tweak.note?.(NONE);
          else if (n) this.tweak.note?.(`서로 물려 곧게 뺄 수 없는 부품 ${fmtCount(n)}개는 함께 두었습니다.`);
        }),
      fail: (why) =>
        end(() => {
          st.failed = true;
          this.way.ready();
          if (typeof why === 'string') this.tweak.note?.(`떼는 차례를 찾지 못했습니다: ${why}`, 'warn');
          else
            this.way.lost(why, () => {
              this.ways.delete(scene);
              this.way.ready();
            });
        }),
    });
    return st;
  }

  /** 분해 정도 t(0~1)에서 묶음마다 옮길 양(손질이 있으면 그 방향의 덧이동을 더한다) */
  moves(d: StepDoc, mode: ExplodeMode, t: number, axis: ExplodeAxis = 'free', view?: ExplodeView | null, tweaks?: ExplodeTweaks | null): Map<string, [number, number, number]> {
    const plan = this.plan(d, mode, axis, view);
    return explodeMoves(plan, t, EXPLODE_SCALE, tweaks?.count(axis) ? tweaks.resolve(plan, axis, plan.view) : undefined);
  }

  /**
   * 방식·방향 단추와 단계 글 맞추기: 조립 단계별이고 단계가 둘 이상이면 "단계 2/3"(지금 벌리는 단계 — 방향을 고르면 그 방향으로 움직이는 단계만 센다).
   * 막대가 닫혀 있으면 계획을 세우지 않는다(큰 모형에서 문서를 열 때 범위를 재지 않게). 손질 칸은 tweak 상태대로
   */
  sync(d: StepDoc | null, mode: ExplodeMode, open: boolean, axis: ExplodeAxis = 'free', view?: ExplodeView | null, tweak?: TweakState): void {
    const tw = tweak ?? { on: false, count: 0, undo: false };
    const was = document.activeElement;
    this.moveBtn.classList.toggle('on', tw.on);
    this.moveBtn.setAttribute('aria-pressed', String(tw.on));
    this.showSnap(!!tw.snapOff);
    this.undoBtn.hidden = !tw.undo;
    this.redoBtn.hidden = !tw.redo;
    this.resetBtn.hidden = !tw.count;
    this.undoSeg.hidden = !tw.undo && !tw.redo;
    this.resetSeg.hidden = !tw.count;
    this.keepFocus(was);
    this.anyTweak = !!tw.any;
    this.showDistance(open ? (tw.dist ?? null) : null);
    for (const [k, b] of this.btns) {
      b.classList.toggle('on', k === mode);
      b.setAttribute('aria-checked', String(k === mode));
    }
    for (const [k, b] of this.axisBtns) {
      b.classList.toggle('on', k === axis);
      b.setAttribute('aria-checked', String(k === axis));
    }
    this.axes.hidden = mode === 'way';
    if (this.busy && (mode !== 'way' || !open || d?.scene !== this.busy)) this.halt();
    // 셈하지 못했으면 다른 방식을 골랐다 돌아올 때 처음부터
    if (d && mode !== 'way' && this.ways.get(d.scene)?.failed) this.ways.delete(d.scene);
    if (d?.order?.failed && mode !== 'way') d.order.failed = null;
    const plan = d && open && mode !== 'all' ? this.plan(d, mode, axis, view) : null;
    const levels = plan?.levels ?? 0;
    const own = mode === 'way' && plan ? d!.order : undefined;
    const st = own ? this.wayOf(d!) : mode === 'way' && plan ? this.ways.get(d!.scene) : undefined;
    this.finding = !!own && !own.sheet && !own.failed;
    const at = own?.sheet && levels ? levels + 1 - Math.max(1, explodeStage(plan!, d!.explode)) : 0;
    d?.stepList?.mark(at);
    const note = own?.sheet?.steps[at - 1]?.note;
    // 582차: 셈하는 동안과, 뺄 것이 없을 때(하나뿐이거나 서로 물린 부품들 — 슬라이더를 밀어도 그대로다)
    if (st && (this.busy || this.finding)) this.stage.replaceChildren(h('span', {}, FINDING), ' ', h('span', { class: 'num', 'aria-hidden': 'true' }, fmtPercent(st.part)));
    else if (st && !levels) this.stage.textContent = st.failed ? '떼는 차례를 찾지 못했습니다' : NONE;
    else if (at) this.stage.replaceChildren(`단계 ${at}/${levels}`, ...(note ? [' ', fileSpan(note)] : []));
    else if (plan && levels >= 2) this.stage.textContent = `단계 ${explodeStage(plan, d!.explode)}/${levels}`;
    this.stage.hidden = !st && levels < 2 ? true : !!st && !own && levels === 1;
  }
}
