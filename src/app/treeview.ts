/**
 * 나무 조각(49차 — 뷰어 조각 viewerkit.ts에 든다, 첫 화면 JS 밖): 제품 나무와 "부품별 보이기" 표를 화면에 보이는 줄만 만드는 가상 목록(VList)으로 그린다.
 * 부품이 수천 개인 큰 조립에서 문서를 열 때·거를 때·펼칠 때 줄을 모두 만들지 않게(48차 프로필 — 나무 3,000줄 그리기 170~265 ms, 표 2,000줄과 함께 다시 그리기 0.3~0.9초).
 * - 패널 본문(스크롤 상자) 안의 목록 높이를 줄 수 × 줄 높이로 두고, 보이는 줄과 앞뒤 여유 줄만 absolute로 놓는다. 줄 높이는 그린 줄에서 잰다(손가락 기기 44px —
 *   55차부터 잰 줄의 크기가 바뀌면 다시 잰다).
 * - 나무는 WAI-ARIA tree: 줄마다 aria-level·aria-setsize·aria-posinset(형제 수·차례 — 화면 밖 줄이 없어도 스크린 리더가 구조를 읽는다), 탭 멈춤은 한 줄(roving tabindex).
 *   ↑↓로 앞뒤 줄, →로 펼치기·첫 자식, ←로 접기·부모, Home·End로 처음·끝 — 화면 밖 줄이면 스크롤해 만든 뒤 초점을 옮긴다. 초점이 든 줄은 화면 밖으로 스크롤해도 남긴다.
 * - 표는 ARIA table(aria-rowcount·aria-rowindex). 칸의 고르기 상자에 초점이 들면 앞뒤 줄을 만들어 두어 Tab이 끊기지 않는다.
 */
import type { GroupInfo } from 'opencad-viewer3d';
import { AIM_SLOP_PX, HOLD_MENU_MS } from './aim';
import { h, icon } from './dom';
import { fileSpan, isolateText } from './ftext';
import { bodyName, instanceCounts, isFileHiddenId, itemById, nodeItems, selectedBody, wireLabel, type StepDoc } from './doc';
import { fmtCount } from './format';
import { composing, isTextTarget, shortcutKey } from './keys';
import { openMenu, type MenuItem } from './menu';
import { FILE_HIDDEN, fileHidden, OUTSIDE_LABEL } from './looks';
import type { PanelHost } from './panel';
import { nodeInstances, nodeLabel, nodeVisible, toggleKey, type TreeRow } from './tree';

/**
 * 가상 목록: 스크롤 상자(scroller) 안의 목록(list)에 보이는 줄과 앞뒤 여유 줄만 둔다. 줄은 차례(data-i)대로 DOM에 끼우고, 이미 있는 줄은 옮기지 않는다
 * (초점·화면 언어 층의 번역을 지킨다). pinned()의 줄(나무의 탭 멈춤 줄)과 초점이 든 줄은 화면 밖이어도 둔다
 */
export class VList {
  /** 줄 높이(px — 처음 그린 줄에서 잰다) */
  rowH: number;
  /** 지금 DOM에 있는 줄(차례 → 요소) */
  readonly shown = new Map<number, HTMLElement>();
  private raf = 0;
  private measured = false;
  private readonly ro: ResizeObserver | null = null;
  /** 줄 높이를 잰 줄(크기가 바뀌면 다시 잰다) */
  private watched: HTMLElement | null = null;

  constructor(
    readonly list: HTMLElement,
    private readonly scroller: HTMLElement,
    readonly count: number,
    private readonly make: (i: number) => HTMLElement,
    rowH: number,
    private readonly pinned: () => number = () => -1,
  ) {
    this.rowH = rowH;
    list.classList.add('vlist');
    list.style.height = `${count * rowH}px`;
    scroller.addEventListener('scroll', this.onScroll, { passive: true });
    // 패널을 열거나(숨김 → 보임) 크기가 바뀌면 다시 센다. 줄 높이를 잰 줄도 지켜봐, 글자 크기가 바뀌면(55차 — 브라우저의 글자만 확대를
    // 문서를 연 뒤 바꿀 때) 줄 높이를 다시 재 줄이 겹치지 않게 한다(잰 줄이 화면 밖으로 빠지면 다음에 그린 줄로 다시 잰다)
    if (typeof ResizeObserver === 'function') (this.ro = new ResizeObserver(this.onResize)).observe(scroller);
    // 줄 안에 초점이 들면 앞뒤 줄도 만들어 둔다(Tab·Shift+Tab이 화면 밖 다음 줄로 이어지게)
    list.addEventListener('focusin', (ev) => {
      const i = this.indexOf(ev.target as Element);
      if (i >= 0) this.update([i - 1, i + 1]);
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.scroller.removeEventListener('scroll', this.onScroll);
    this.ro?.disconnect();
  }

  private readonly onScroll = (): void => {
    this.raf ||= requestAnimationFrame(() => {
      this.raf = 0;
      if (this.list.isConnected) this.update();
    });
  };

  /** 294차: 지난번 잰 굴림 상자 높이(onResize — 줄어들 때 보이던 탭 멈춤 줄을 다시 보이게) */
  private viewH = 0;

  private readonly onResize = (): void => {
    this.measured = false;
    // 294차: 창 높이가 줄거나(휴대폰 돌림·화면 나누기·시트 높이) 굴림 상자가 작아져 보이던 탭 멈춤 줄(고른 줄·초점 줄)이 아래로 빠지면 다시 보이게 굴린다 —
    // 전에는 굴림 자리 그대로라 고른 줄이 화면 밖에 남았다. 사용자가 굴려 그 줄이 이미 안 보이던 자리는 건드리지 않는다(새 듣개 없음 — 있던 크기 관찰자)
    const vh = this.scroller.clientHeight;
    const i = this.pinned();
    const top = i < 0 ? 0 : this.list.getBoundingClientRect().top + i * this.rowH - this.scroller.getBoundingClientRect().top - this.scroller.clientTop;
    if (i >= 0 && vh < this.viewH && top >= 0 && top + this.rowH <= this.viewH && top + this.rowH > vh) this.reveal(i);
    this.viewH = vh;
    this.onScroll();
  };

  /** 요소가 든 줄의 차례(이 목록의 줄이 아니면 -1) */
  indexOf(el: Element | null): number {
    const r = el?.closest?.<HTMLElement>('[data-i]');
    return r?.parentElement === this.list ? Number(r.dataset.i) : -1;
  }

  /** 보일 차례 범위(앞뒤로 화면 반쯤 여유) — 레이아웃이 없으면(숨김·jsdom) 창 높이만큼 처음부터 */
  private range(): [number, number] {
    const s = this.scroller.getBoundingClientRect();
    const top = s.top + this.scroller.clientTop - this.list.getBoundingClientRect().top;
    const view = this.scroller.clientHeight || innerHeight;
    const pad = Math.max(8, Math.ceil(view / this.rowH / 2));
    return [Math.max(0, Math.floor(top / this.rowH) - pad), Math.min(this.count - 1, Math.ceil((top + view) / this.rowH) + pad)];
  }

  /** 보이는 줄을 맞춘다(extra: 이번에 꼭 둘 줄) */
  update(extra: readonly number[] = []): void {
    const [a, b] = this.range();
    const more = [...extra, this.pinned()].filter((i) => i >= 0 && i < this.count && (i < a || i > b));
    const act = document.activeElement;
    for (const [i, el] of this.shown)
      if ((i < a || i > b) && !more.includes(i) && !el.contains(act)) {
        el.remove();
        this.shown.delete(i);
      }
    const add: number[] = [];
    for (let i = a; i <= b; i++) if (!this.shown.has(i)) add.push(i);
    for (const i of more) if (!this.shown.has(i) && !add.includes(i)) add.push(i);
    if (!add.length) {
      // 더할 줄이 없어도 줄 높이를 다시 재야 하면(잰 줄의 크기가 바뀜) 잰다
      if (!this.measured) this.measure();
      return;
    }
    add.sort((x, y) => x - y);
    const have = [...this.shown.keys()].sort((x, y) => x - y);
    let k = 0;
    for (const i of add) {
      while (k < have.length && have[k]! < i) k++;
      const el = this.make(i);
      el.dataset.i = String(i);
      el.style.top = `${i * this.rowH}px`;
      this.list.insertBefore(el, k < have.length ? this.shown.get(have[k]!)! : null);
      this.shown.set(i, el);
    }
    if (!this.measured) this.measure();
  }

  /** 처음 그린 줄의 높이로 줄 높이를 맞춘다(CSS — 손가락 기기·글자 크기) */
  private measure(): void {
    const first = this.shown.values().next().value;
    const hh = first?.getBoundingClientRect().height ?? 0;
    if (!hh) return;
    this.measured = true;
    if (this.ro && first !== this.watched) {
      if (this.watched) this.ro.unobserve(this.watched);
      this.ro.observe((this.watched = first!));
    }
    if (Math.abs(hh - this.rowH) < 0.25) return;
    this.rowH = hh;
    this.list.style.height = `${this.count * hh}px`;
    for (const [i, el] of this.shown) el.style.top = `${i * hh}px`;
    this.update();
  }

  /** i번 줄이 보이게 스크롤하고(가까운 쪽 — 이미 보이면 그대로) 만든다 */
  reveal(i: number): HTMLElement | undefined {
    const view = this.scroller.clientHeight;
    if (view) {
      const top = this.list.getBoundingClientRect().top + i * this.rowH - this.scroller.getBoundingClientRect().top - this.scroller.clientTop;
      if (top < 0) this.scroller.scrollTop += top;
      else if (top + this.rowH > view) this.scroller.scrollTop += top + this.rowH - view;
    }
    this.update([i]);
    return this.shown.get(i);
  }
}

/** 패널이 나무 조각에 주는 것 */
export interface TreeOpts {
  d: StepDoc;
  rows: readonly TreeRow[];
  host: PanelHost;
  /** 패널 본문(스크롤 상자) */
  scroller: HTMLElement;
  /** 펼침이 바뀜: 패널 본문을 다시 그린다(초점이 든 줄은 패널이 되돌린다) */
  redraw(): void;
  /** 나무 위 이름 거르기 칸: 첫 줄에서 ↑, 그리고 Ctrl·⌘+F(findToFilter)가 이 칸으로 */
  filter: HTMLInputElement;
  /** 나무 도구 단추 줄(모두 펼치기·접기·보이기·간섭 검사): 휴대폰 시트에서 접을 "⋯" 메뉴 단추를 끝에 붙인다(51차) */
  tools?: HTMLElement;
}

/**
 * 나무 도구 "⋯" 메뉴 단추(51차): 좁은 손가락 기기(휴대폰 시트 — styles.css)에서는 나무 도구 단추 줄을 숨기고 이 단추 하나를 거르기 칸 오른쪽에 둔다.
 * 고르면 같은 단추를 누른 것으로 친다(이름은 화면 언어로 바뀐 단추 글 그대로). 320×568에서 시트를 처음 열면 거르기 칸·도구 줄 아래 나무 줄이 하나도
 * 보이지 않던 것(독일어·일본어는 도구 줄이 두 줄이라 375px에서도 한 줄 적었다) — 시트에서 나무 줄이 먼저 보이게(Apple HIG 시트: 중간 높이에 가장 쓸모 있는 것을).
 * 넓은 화면·마우스 화면에서는 이 단추를 숨기고 도구 줄 그대로
 */
export function treeToolsMenu(tools: HTMLElement): HTMLButtonElement {
  const b = h('button', { type: 'button', class: 'btn icon-btn tree-more-btn', title: '나무 도구', 'aria-label': '나무 도구', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('more'));
  b.addEventListener('click', () =>
    openMenu(
      b,
      [...tools.querySelectorAll<HTMLButtonElement>('button:not(.tree-more-btn)')].map((t): MenuItem => ({ label: t.textContent ?? '', run: () => t.click() })),
      '나무 도구',
    ),
  );
  tools.append(b);
  return b;
}

/**
 * Ctrl·⌘+F가 옮겨 갈 거르기 칸(가장 최근에 그린 나무의 것 — 탭을 바꾸거나 다시 그리면 DOM에서 빠진다).
 * 260차: 약하게 쥔다 — 제품 구조가 없는 새 문서를 열면 나무를 그리지 않아 옛 나무의 칸(듣개가 옛 문서를 쥔다 — panel.ts renderTree)이 남았다
 */
let findFilter: WeakRef<HTMLInputElement> | null = null;
let findBound = false;

/**
 * Ctrl·⌘+F → 나무 위 이름 거르기 칸(50차). 가상 목록은 화면 밖 줄이 DOM에 없어 브라우저의 페이지 안 찾기가 그 줄을 찾지 못하므로,
 * 나무가 보이는 동안(패널이 열리고 제품 탭) 첫 Ctrl·⌘+F는 거르기 칸에 초점을 주고 글을 고른다. 그 칸에서 한 번 더 누르면 가로채지 않아
 * 브라우저 찾기가 열린다(GitHub 코드 보기와 같은 꼴 — GitHub Projects도 Ctrl·⌘+F가 거르기 칸으로 간다). 패널이 닫혔거나 다른 탭이면 브라우저 찾기 그대로.
 * Shift·Alt가 붙은 조합(브라우저·운영 체제의 다른 찾기)은 건드리지 않는다.
 * 51차: 다른 글 칸(단면 위치·분해 거리·대화 상자의 밀도 칸 등 — keys.ts isTextTarget)에 초점이 있으면 가로채지 않는다(쳐 넣던 칸을 떠나면 분해 거리 칸은
 * 그 글로 옮기고 단면 위치 칸은 값을 건다 — 반쯤 친 값이 걸리지 않게, 그 칸에서는 브라우저 찾기). 칸으로 초점이 옮겨지지 않으면(모달 대화 상자가 열려
 * 패널이 inert 등) 기본 동작을 막지 않는다(전에는 막기만 해서 아무 일도 일어나지 않았다).
 * 263차: F는 물리 키로도(keys.ts shortcutKey — 러시아 자판 Ctrl+а·한글 ㄹ도 F 자리면, 라틴 자판은 적힌 글자)
 */
export function findToFilter(ev: KeyboardEvent, f: HTMLInputElement | null = findFilter?.deref() ?? null): boolean {
  if (!f || ev.defaultPrevented || ev.altKey || ev.shiftKey || !(ev.ctrlKey || ev.metaKey) || !/^f$/i.test(shortcutKey(ev))) return false;
  // 270차: 누르고 있으면 첫 키로 이 칸에 온 뒤 되풀이가 칸(글 칸)에서 와 브라우저 찾기 막대로 넘어갔다 — 브라우저 찾기는 칸에서 한 번 더 누를 때만
  if (ev.repeat && ev.target === f) {
    ev.preventDefault();
    return true;
  }
  if (isTextTarget(ev.target) || !f.isConnected || f.closest('[hidden]')) return false;
  f.focus();
  if (document.activeElement !== f) return false;
  ev.preventDefault();
  f.select();
  return true;
}

/**
 * 132차: 나무 줄을 손가락으로 길게 누르면 작업 메뉴(오른쪽 누르기와 같은 일). 줄은 브라우저 contextmenu만 들었는데 iOS·iPadOS Safari는 길게 누르기에
 * contextmenu를 내지 않는다(MDN 호환 표 — WebKit 버그 213953). 그래서 3D 보기의 정밀 조준 모듈(aim.ts)과 같은 시간(HOLD_MENU_MS)·떨림 문턱(AIM_SLOP_PX)으로
 * 직접 센다: 한 손가락이 문턱 안에 머물면 그 손가락 자리에 연다. 문턱을 넘게 움직이면(목록 굴리기)·떼면·취소되면·다른 손가락이 닿으면 거둔다.
 * 같은 누름에 브라우저 contextmenu(Android 등)가 먼저 오면 그것으로 열고 시계를 거둔다(한 번만). 길게 눌러 연 누름 동안과 뗀 뒤 0.8초 안(새 누름 전)의
 * click(뗀 손가락 — 줄 고르기 뒤집기·눈·펼침 단추나 그 자리에 뜬 메뉴 항목)과 contextmenu는 그 누름의 것이라 거른다
 */
let hold: { id: number; x0: number; y0: number; x: number; y: number; timer?: ReturnType<typeof setTimeout>; open: ((x: number, y: number) => void) | null } | null = null;
/** 길게 눌러 메뉴를 연 누름을 뗀 시각(없으면 -1) */
let heldUp = -1;
let holdBound = false;

/** 길게 누르기를 그만 센다(연 누름을 뗐으면 그 시각을 남긴다) */
function dropHold(up?: Event): void {
  if (!hold) return;
  clearTimeout(hold.timer);
  if (up && !hold.open) heldUp = up.timeStamp;
  hold = null;
}

/** 373차: 탭이 숨을 때(앱의 탭 숨김 듣개가 부른다) 세던 길게 누르기를 거둔다 — 누른 채 숨으면 떼기가 오지 않아 숨은 동안 시계가 울려 작업 메뉴를 열었다 */
export function releaseHold(): void {
  dropHold();
}

/** 이 click·contextmenu가 길게 누르기의 것인지(거른다). 세는 중인 누름의 contextmenu면 시계를 거두고 false — 그것으로 연다 */
function holdTaken(e: Event): boolean {
  if (!hold) return heldUp >= 0 && e.timeStamp - heldUp < 800;
  if (!hold.open) return true;
  if (e.type === 'contextmenu') {
    clearTimeout(hold.timer);
    hold.open = null;
  }
  return false;
}

/** 나무 줄 pointerdown: 손가락 하나면 길게 누르기를 센다(open — 그 줄의 작업 메뉴) */
function holdStart(ev: PointerEvent, open: (x: number, y: number) => void): void {
  if (!holdBound) {
    holdBound = true;
    const end = (e: Event): void => void ((e as PointerEvent).pointerId === hold?.id && dropHold(e));
    document.addEventListener(
      'pointerdown',
      (e) => {
        heldUp = -1;
        if (e.pointerId !== hold?.id) dropHold();
      },
      true,
    );
    document.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== hold?.id) return;
        hold.x = e.clientX;
        hold.y = e.clientY;
        if (hold.open && !(Math.hypot(hold.x - hold.x0, hold.y - hold.y0) < AIM_SLOP_PX)) dropHold();
      },
      true,
    );
    document.addEventListener('pointerup', end, true);
    document.addEventListener('pointercancel', end, true);
    document.addEventListener(
      'click',
      (e) => {
        if (!holdTaken(e)) return;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
  }
  if (ev.pointerType !== 'touch' || !ev.isPrimary) return;
  dropHold();
  const { pointerId: id, clientX: x, clientY: y } = ev;
  // 255차: 누른 줄 — 누르는 동안 나무를 다시 그려(다른 문서를 엶) 그 줄이 빠졌으면 열지 않는다(옛 줄의 열쇠로 새 문서 마디를 고르고 작업 메뉴를 열었다)
  const row = ev.currentTarget as Element | null;
  const p: NonNullable<typeof hold> = { id, x0: x, y0: y, x, y, open };
  p.timer = setTimeout(() => {
    const f = p.open;
    if (hold !== p || !f || !row?.isConnected) return;
    p.open = null;
    f(p.x, p.y);
  }, HOLD_MENU_MS);
  hold = p;
}

export interface TreeView {
  readonly el: HTMLElement;
  readonly list: VList;
  /** 고르기만 바뀜: 그린 줄 표시를 고친다(고른 마디·몸체가 목록에 없으면 false) */
  patch(): boolean;
  /** 고른 줄(없으면 일부 고른 줄)이 보이게 스크롤 */
  reveal(): void;
  /** 열쇠 줄(eye면 그 눈 단추)에 초점 — 목록에 없으면 false */
  focusKey(key: string, eye?: boolean): boolean;
  /** i번 줄에 초점(화면 밖이면 스크롤해 만든다) */
  focusAt(i: number): void;
}

/** 나무 줄 표시에 쓰는 고른 항목: 여러 개 고르기 묶음이나 몸체 하나(마디를 통째로 고른 것은 열쇠로 따로), 없으면 null */
function treePicked(d: StepDoc): Set<string> | null {
  if (d.selKey) return null;
  if (d.items) return new Set(d.items.ids);
  const b = selectedBody(d);
  return b ? new Set([b]) : null;
}

/**
 * 줄 표시 [고름, 일부 고름]: 마디를 통째로 골랐거나 줄 아래 항목이 모두 고른 것에 들면 고름,
 * 아니면 부품 줄에 바로 놓인 몸체 가운데 고른 것이 있으면 일부 고름(몸체 단위·몸체 줄·여러 개 고르기)
 */
function rowMarks(d: StepDoc, r: TreeRow, picked: Set<string> | null): [boolean, boolean] {
  const sel = d.selKey === r.key || (!!picked && r.itemIds.length > 0 && r.itemIds.every((id) => picked.has(id)));
  return [sel, !sel && !!picked && r.body === undefined && nodeItems(r.node).some((id) => picked.has(id))];
}

function markRow(el: HTMLElement, sel: boolean, part: boolean): void {
  el.classList.toggle('sel', sel);
  el.classList.toggle('part-sel', part);
  el.setAttribute('aria-selected', String(sel));
}

/**
 * 형제 차례: 줄마다 부모 줄 차례(뿌리 -1)와 형제 가운데 차례(1부터), 형제 수. 줄은 깊이 우선 차례(부모 바로 뒤에 자식 — 몸체 줄은 자식 마디 앞)
 */
export function siblingInfo(rows: readonly { depth: number }[]): { parent: Int32Array; pos: Int32Array; size: Int32Array } {
  const n = rows.length;
  const parent = new Int32Array(n);
  const pos = new Int32Array(n);
  const kids = new Int32Array(n + 1);
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    const dep = rows[i]!.depth;
    while (stack.length && rows[stack[stack.length - 1]!]!.depth >= dep) stack.pop();
    const p = stack.length ? stack[stack.length - 1]! : -1;
    parent[i] = p;
    pos[i] = ++kids[p + 1]!;
    stack.push(i);
  }
  const size = new Int32Array(n);
  for (let i = 0; i < n; i++) size[i] = kids[parent[i]! + 1]!;
  return { parent, pos, size };
}

/** 제품 나무(가상 목록): 패널이 renderTree에서 부른다 */
export function treeView(o: TreeOpts): TreeView {
  const { d, rows, host } = o;
  const counts = instanceCounts(d.info);
  const { parent, pos, size } = siblingInfo(rows);
  const index = new Map(rows.map((r, i) => [r.key, i]));
  // 고른 항목(여러 개 고르기 묶음 등 — 줄을 만들 때마다 집합을 다시 만들지 않게, 고르기가 바뀌면 patch가 고친다)
  let picked = treePicked(d);
  // 185차: 여러 개 고르기(Ctrl·⌘·Shift + 누르기·3D 보기·레이어·PMI·간섭 묶음)는 늘 할 수 있고 바디 하나도 그 바디만 품은 줄을 함께 고르므로 여러 개 고르는 나무(늘).
  // 줄은 이미 그 꼴(고르지 않은 줄도 aria-selected="false" — APG 여러 개 고르는 나무)
  const el = h('div', { class: 'tree', role: 'tree', 'aria-label': '모델 트리', 'aria-multiselectable': 'true' });
  // Ctrl·⌘+F: 이 나무의 거르기 칸으로(창 글쇠는 처음 한 번만 듣는다). 칸에 단축키를 알린다(화면 읽기 프로그램·말풍선)
  findFilter = new WeakRef(o.filter);
  o.filter.setAttribute('aria-keyshortcuts', 'Control+F Meta+F');
  o.filter.title = 'Ctrl·⌘+F로 이 칸에 옵니다 — 칸에서 한 번 더 누르면 브라우저 찾기(화면 밖 나무 줄은 브라우저 찾기에 걸리지 않습니다)';
  if (!findBound) {
    findBound = true;
    window.addEventListener('keydown', (ev) => void findToFilter(ev));
  }
  if (o.tools) treeToolsMenu(o.tools);
  // 거르기 칸에서 ↓: 첫 줄로(거른 줄이 없으면 그대로)
  o.filter.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown') return;
    // 263차: 입력기 조합 중 ↓는 입력기 몫(변환 후보 고르기) — 칸에 남는다
    if (composing(ev)) return;
    // 348차: 수식 키 + ↓는 칸 편집(macOS Shift 끝까지 고르기·Option 문단 끝·⌘ 글 끝) — 첫 줄로 가지 않는다
    if (ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault();
    focusAt(0);
  });
  // 탭 멈춤 줄(roving tabindex): 고른 줄, 없으면 첫 줄 — 늘 DOM에 남긴다(Tab으로 들어오면 그 줄로)
  let active = Math.max(0, rows.findIndex((r) => d.selKey === r.key));
  const setActive = (i: number) => {
    if (i === active) return;
    for (const [j, t] of [
      [active, '-1'],
      [i, '0'],
    ] as const) {
      const row = vl.shown.get(j);
      row?.setAttribute('tabindex', t);
      row?.querySelector('.eye')?.setAttribute('tabindex', t);
    }
    active = i;
  };
  const focusAt = (i: number, eye = false) => {
    if (i < 0 || i >= rows.length) return;
    const row = vl.reveal(i);
    setActive(i);
    ((eye && row?.querySelector<HTMLElement>('.eye:not(:disabled)')) || row)?.focus({ preventScroll: true });
  };
  const toggle = (r: TreeRow) => {
    d.expanded = toggleKey(d.expanded, r.key);
    o.redraw();
  };

  const make = (i: number): HTMLElement => {
    const r = rows[i]!;
    const bodyId = r.body === undefined ? null : r.itemIds[0]!;
    const found = bodyId ? itemById(d.scene, bodyId) : undefined;
    // 몸체 줄 이름: 형상 항목 이름(파일 글), 없으면 "몸체 2"·"선 형상 1"(부품 마디 바로 아래라 부품 이름은 되풀이하지 않는다 — 말풍선에 "부품 · 몸체 2")
    const bname = bodyId ? bodyName(r.node, found?.[0], r.wire !== undefined) : '';
    const generic = r.wire !== undefined ? wireLabel(r.node, undefined, found?.[1], r.wire) : `바디 ${r.body}`;
    const { name, instance } = bodyId ? { name: bname || generic, instance: '' } : nodeLabel(r.node);
    // 이름이 파일 글인지(몸체 줄은 항목 이름, 마디 줄은 이름·제품 번호 — "몸체 2"·"(이름 없음)"은 화면 글). 화면 글과 섞이는 말풍선·이름은 FSI…PDI(ftext.ts)
    const isFile = bodyId ? !!bname : !!(r.node.name || r.node.productId);
    const an = isFile ? isolateText(name) : name;
    const nn = isolateText(r.node.name);
    // 550차: 아래에 그린 것이 하나도 없고 파일이 숨긴 형상(INVISIBILITY)이 있는 줄 — 흐린 이름과 「숨김」 칩으로 까닭을 말한다(전에는 이름만 있고 3D에는 없었다. 형상이 없는 줄의 눈은 화면에 없다 — styles.css .eye:disabled)
    const gone = !r.itemIds.length && fileHidden([r.node]) !== null;
    // 552차: 「숨긴 형상도 보이기」를 켠 문서 — 그 줄의 형상이 모두 파일이 숨긴 것이면 같은 칩(전에는 켜는 순간 칩이 사라져 어느 부품이 숨긴 것인지 가릴 수 없었다).
    // 그린 줄이라 이름은 흐리게 하지 않고 눈도 그대로 듣는다. 모두 숨긴 파일('all')은 가릴 것이 없어 두지 않는다(그 말은 속성 탭 · 정보 탭이 한다)
    const mark = gone || (d.hiddenShown === 'some' && r.itemIds.length > 0 && r.itemIds.every(isFileHiddenId));
    // 554차: 형상이 다른 파일에 있는 부품 — 흐린 이름 뒤에 그 파일 이름과 칩(전에는 형상 없는 이름만 있고 까닭이 없었다)
    const files = bodyId ? undefined : r.node.files;
    const fileText = files?.map((x) => x.name).join(' · ') ?? '';
    const visible = !gone && !files && nodeVisible(r.itemIds, (id) => host.isVisible(id));
    // 고름 · 이 부품의 몸체 일부만 고름(몸체 단위 고르기·몸체 줄·여러 개 고르기 — 줄에 옅게 표시)
    const [sel, part] = rowMarks(d, r, picked);
    const tab = i === active ? '0' : '-1';
    const tog = h('button', { type: 'button', class: `twisty${bodyId ? ' body-mark' : ''}`, tabindex: '-1', 'aria-hidden': 'true', disabled: !r.hasChildren });
    if (r.hasChildren) tog.append(icon(r.open ? 'chevronDown' : 'chevronRight', 14));
    else if (bodyId) tog.append(icon(r.wire !== undefined ? 'wire' : 'body', 13));
    tog.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggle(r);
    });
    // 313차(WCAG 4.1.2·2.4.6): 줄 이름 칸 id(나무 줄 이름 aria-labelledby·눈 설명 aria-describedby — 한 나무에서 줄 차례마다 하나)
    const lid = `tree-label-${i}`;
    const eye = h('button', {
      type: 'button',
      class: `eye${visible ? '' : ' off'}`,
      title: gone ? FILE_HIDDEN : files ? OUTSIDE_LABEL : visible ? '숨기기' : '보이기',
      // 313차: 이름은 상태와 상관없이 「… 숨기기」 — 눌림(aria-pressed = 숨김)이 상태를 나른다(APG 토글 — 전에는 숨기면 「… 보이기, 눌림」으로 엇갈려 읽혔다).
      // 설명은 그 줄 이름 칸(같은 부품 두 자리 「블록 · 블록-1」·「블록 · 블록-2」의 눈이 같은 이름이라 자리 이름으로 가른다)
      'aria-label': `${an} 숨기기`,
      'aria-describedby': lid,
      'aria-pressed': String(!visible),
      tabindex: tab,
      disabled: !r.itemIds.length,
    });
    eye.append(icon(visible ? 'eye' : 'eyeOff', 15));
    eye.addEventListener('click', (ev) => {
      ev.stopPropagation();
      host.setItemsVisible(r.itemIds, !visible);
    });
    const n = bodyId ? 0 : nodeInstances(r.node, counts);
    const lines = r.node.lineIds?.length ?? 0;
    // 말풍선은 bodyTitle과 같은 글("부품 / 항목" 또는 "부품 · 몸체 2") — 줄마다 나무를 다시 훑지 않게 줄의 마디로 바로 만든다
    const tip = bodyId
      ? r.wire !== undefined
        ? [bname ? `${nn} / ${an}` : `${nn} · ${generic}`, '두 번 누르면 이 선 형상으로 맞춰 봅니다']
        : [bname ? isolateText(found![0].name!) : `${nn} · ${generic}`, '두 번 누르면 이 바디로 맞춰 봅니다']
      : [r.node.productId ? `제품 번호 ${isolateText(r.node.productId)}` : '', files ? `형상이 있는 파일 ${isolateText(fileText)}` : '', `형상 ${fmtCount(r.node.meshIds.length)}개`, lines ? `선 형상 ${fmtCount(lines)}개` : '', '두 번 누르면 이 부품으로 맞춰 봅니다'];
    const item = h(
      'div',
      {
        class: `tree-row${bodyId ? ' body-row' : ''}${sel ? ' sel' : part ? ' part-sel' : ''}${visible ? '' : ' hidden-node'}${r.match ? ' match' : ''}`,
        role: 'treeitem',
        'aria-level': String(r.depth + 1),
        // 349차: 줄 수 한도(「더 보기」)로 잘린 형제도 센 수(tree.ts — 전에는 그린 줄만 세어 끝 줄이 「299개 가운데 299번째」로 더 있음을 몰랐다)
        'aria-setsize': String(r.size ?? size[i]),
        'aria-posinset': String(pos[i]),
        'aria-selected': String(sel),
        'aria-expanded': r.hasChildren ? String(r.open) : null,
        tabindex: tab,
        style: `--depth:${r.depth}`,
        title: tip.filter(Boolean).join(' · '),
        'data-key': r.key,
      },
      tog,
      eye,
      // 이름 없는 몸체 줄의 "몸체 2"·"선 형상 1"은 화면 글이라 번역층이 옮긴다(파일 이름인 .tree-name은 건너뛴다)
      // 59차: 이름·자리 이름 조각마다 방향을 가두고 길이 한도(ftext.ts — 닫지 않은 RLO가 " · 자리 이름"을 뒤집었다)
      // 130차: 이름·제품 번호 없는 마디 줄의 "(이름 없음)"도 화면 글이라 .tree-name-gen(자리 이름은 fileSpan이라 그대로 건너뛴다)
      bodyId && !bname ? h('span', { class: 'tree-name-gen', id: lid }, name) : h('span', { class: isFile ? 'tree-name' : 'tree-name-gen', translate: bname ? 'no' : null, id: lid }, isFile ? fileSpan(name) : name, instance ? h('span', { class: 'dim' }, ' · ', fileSpan(instance)) : null, files ? h('span', { class: 'dim' }, ' → ', fileSpan(fileText)) : null),
      // 323차(WCAG 1.1.1): 거르기에 맞은 줄 점(styles.css ::before 빈 생성 글 — 맞은 줄과 맥락으로 펼친 조상 줄을 가름)과 같은 뜻의 글(181차 남은 일).
      // 숨긴 칸이라 화면은 그대로이고 줄 이름 끝에 든다(보이는 이름이 처음 — 2.5.3). 칩 차례 전에 두어 줄 끝 자식(칩)은 그대로
      r.match ? h('span', { id: `${lid}-m`, hidden: true }, '거르기에 맞음') : null,
      mark ? h('span', { class: 'chip dim-chip', id: `${lid}-h`, title: FILE_HIDDEN }, '숨김') : null,
      files ? h('span', { class: 'chip dim-chip', id: `${lid}-h`, title: OUTSIDE_LABEL }, '다른 파일') : null,
      // 353차(숫자 꼴 ④): 말풍선·칩·줄 말풍선의 수는 셈 수 꼴(같은 나무 탭 「1,234줄 가운데…」·속성 탭 「놓인 수」와 한 꼴)
      n > 1 ? h('span', { class: 'chip', title: `이 부품이 모형에 ${fmtCount(n)}번 놓였습니다` }, `×${fmtCount(n)}`) : null,
    );
    // 313차(WCAG 4.1.2 — APG 트리): 줄 이름은 그 줄 이름 칸(+ ×n 칩)만 — 내용에서 세면 안에 든 눈 단추 이름이 앞에 섞여 「블록 숨기기 블록 · 블록-1」로 읽혔다
    // (음성 「블록 숨기기」가 줄과 눈 둘에 걸림). 칩 id는 만든 뒤 줄 끝 자식에(칩 줄은 그대로)
    if (n > 1) item.lastElementChild!.id = `${lid}-n`;
    item.setAttribute('aria-labelledby', `${n > 1 ? `${lid} ${lid}-n` : lid}${mark || files ? ` ${lid}-h` : ''}${r.match ? ` ${lid}-m` : ''}`);
    // 이 줄 고르기·맞춰 보기(몸체 줄은 그 몸체 하나, 마디 줄은 그 마디 아래 통째)
    const isSel = () => (bodyId ? selectedBody(d) === bodyId : d.selKey === r.key);
    const select = (on: boolean) => (bodyId ? host.selectBody(on ? bodyId : null) : host.selectKey(on ? r.key : null));
    const fit = () => (bodyId ? host.fitBody(bodyId) : host.fitKey(r.key));
    // 첫 누르기에 나무를 다시 그릴 수 있으므로 dblclick 대신 누른 횟수(detail)로 두 번 누르기를 가린다
    item.addEventListener('click', (ev) => {
      // Ctrl·⌘·Shift + 누르기(여러 개 고르기 모드면 그냥 누르기): 이 마디 아래 형상(몸체 줄은 그 몸체)을 여러 개 고르기에 더하거나 뺀다
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || host.multiPick) {
        if (ev.detail <= 1) host.toggleInSelection(r.itemIds);
        return;
      }
      if (ev.detail === 2) fit();
      else if (ev.detail <= 1) select(!isSel());
    });
    // 오른쪽 누르기(휴대폰은 길게 누르기)로 그 마디를 고르고 작업 메뉴
    const menu = (x: number, y: number): void => {
      // 여러 개 고르기 중에는 이 마디를 모은 것에 더해(이미 있으면 그대로) 메뉴가 모은 것 전체에 쓰이게 한다
      if (host.multiPick) {
        if (!rowMarks(d, r, treePicked(d))[0]) host.toggleInSelection(r.itemIds);
      } else if (!isSel()) select(true);
      host.openContextMenu(x, y);
    };
    item.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      // 132차: 손가락 길게 누르기가 이미 열었으면 다시 열지 않는다(세는 중이면 이것으로 연다 — holdTaken)
      if (!holdTaken(ev)) menu(ev.clientX, ev.clientY);
    });
    // 132차: 손가락 길게 누르기는 직접 센다(iOS·iPadOS Safari는 contextmenu를 내지 않는다 — holdStart)
    item.addEventListener('pointerdown', (ev) => holdStart(ev, menu));
    item.addEventListener('focusin', () => setActive(i));
    item.addEventListener('keydown', (ev) => {
      const k = ev.key;
      // 274차: Alt·⌘ + ←·→는 브라우저 뒤로·앞으로 가기(Windows·Linux Alt, macOS ⌘) — 줄 접기·옮기기로 막지 않는다(전에는 나무 줄에 초점이 있으면 뒤로 가기 대신 줄을 접었다)
      if ((ev.altKey || ev.metaKey) && (k === 'ArrowLeft' || k === 'ArrowRight')) return;
      // 348차: Alt+Home은 브라우저 홈페이지(Windows·Linux Chrome·Edge·Firefox) — 맨 위 줄로 막지 않는다(같은 꼴)
      if (ev.altKey && k === 'Home') return;
      // 눈 단추의 Enter·Space는 단추 그대로(보이기·숨기기), 화살표는 줄처럼
      if (ev.target !== item && (k === 'Enter' || k === ' ')) return;
      // 270차: 누르고 있는 Enter·Space 되풀이는 막기만(Space는 반복마다 고르기가 뒤집혔고 Enter는 고른 뒤 되풀이가 맞춰 보기로 넘어갔다 — 화살표 옮기기는 되풀이)
      if (ev.repeat && (k === 'Enter' || k === ' ')) return void ev.preventDefault();
      if (k === 'Enter') {
        // Enter: 고르기, 이미 골랐으면 맞춰 보기
        if (isSel()) fit();
        else select(true);
      } else if (k === ' ') select(!isSel());
      else if (k === 'ArrowRight' && r.hasChildren) (r.open ? focusAt(i + 1) : toggle(r));
      else if (k === 'ArrowLeft' && (r.open || parent[i]! >= 0)) (r.open ? toggle(r) : focusAt(parent[i]!));
      else if (k === 'ArrowDown') focusAt(i + 1);
      else if (k === 'ArrowUp') (i ? focusAt(i - 1) : o.filter.focus());
      else if (k === 'Home' || k === 'End') focusAt(k === 'Home' ? 0 : rows.length - 1);
      else return;
      ev.preventDefault();
    });
    return item;
  };
  const vl = new VList(el, o.scroller, rows.length, make, 28, () => active);

  return {
    el,
    list: vl,
    patch() {
      picked = treePicked(d);
      let found = !d.selKey && !selectedBody(d);
      if (!found) found = d.selKey ? index.has(d.selKey) : rows.some((r) => rowMarks(d, r, picked).some(Boolean));
      for (const [i, row] of vl.shown) markRow(row, ...rowMarks(d, rows[i]!, picked));
      return found;
    },
    reveal() {
      const marks = d.selKey ? null : rows.map((r) => rowMarks(d, r, picked));
      const i = d.selKey ? (index.get(d.selKey) ?? -1) : marks!.findIndex((m) => m[0]);
      const j = i >= 0 ? i : (marks?.findIndex((m) => m[1]) ?? -1);
      if (j >= 0) vl.reveal(j);
    },
    focusKey(key, eye = false) {
      const i = index.get(key);
      if (i === undefined) return false;
      focusAt(i, eye);
      return true;
    },
    focusAt: (i) => focusAt(i),
  };
}

/**
 * 부품별 보이기 표(가상 목록, ARIA table): 같은 이름의 부품 자리를 한꺼번에 숨기고 보인다(512차: 눈으로 일부만 끈 이름은 섞임 — 누르면 모두 켜기). 이름이 길면 말줄임(말풍선에 전체 이름)
 */
export function groupGrid(groups: readonly (GroupInfo & { mixed?: boolean })[], scroller: HTMLElement, onToggle: (name: string, on: boolean) => void): { el: HTMLElement; list: VList } {
  const body = h('div', { role: 'rowgroup' });
  const el = h(
    'div',
    { class: 'vgrid', role: 'table', 'aria-label': '부품별 보이기', 'aria-rowcount': String(groups.length + 1) },
    h('div', { class: 'vgrid-row vgrid-head', role: 'row', 'aria-rowindex': '1' }, h('span', { role: 'columnheader' }, '부품'), h('span', { class: 'num', role: 'columnheader' }, '자리')),
    body,
  );
  const make = (i: number): HTMLElement => {
    const g = groups[i]!;
    const cb = h('input', { type: 'checkbox', 'aria-label': `${isolateText(g.name)} 보이기` });
    cb.checked = g.visible && !g.mixed;
    cb.indeterminate = !!g.mixed;
    cb.addEventListener('change', () => onToggle(g.name, cb.checked));
    return h(
      'div',
      { class: `vgrid-row${g.visible ? '' : ' off'}`, role: 'row', 'aria-rowindex': String(i + 2) },
      h('label', { class: 'check', role: 'cell' }, cb, fileSpan(g.name, '', g.name)),
      h('span', { class: 'num', role: 'cell' }, fmtCount(g.count)),
    );
  };
  return { el, list: new VList(body, scroller, groups.length, make, 26) };
}
