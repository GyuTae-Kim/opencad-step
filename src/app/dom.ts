/**
 * 작은 DOM 도우미: 요소 만들기(h)와 SVG 아이콘 넣기, 알림 칸 한도(pushToast), 다음 프레임에 한 번 부르기(nextFrame).
 */
import { ICONS, type IconName } from './icons';

type Attrs = Record<string, string | number | boolean | null | undefined>;
type Child = Node | string | null | undefined | false;

/**
 * 요소 만들기. attrs의 class·text·html·style·hidden·disabled 등을 다루고, 값이 false·null·undefined면 넣지 않는다.
 * html은 우리 코드의 고정 글(아이콘 SVG)만 넣는다(파일에서 읽은 글은 text나 자식 문자열로 넣는다).
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (k === 'hidden') el.hidden = !!v;
    else if (k === 'disabled') (el as HTMLButtonElement).disabled = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c);
  }
  return el;
}

const iconCache = new Map<string, SVGSVGElement>();

/** 아이콘 SVG 요소(이름·크기마다 한 번 읽어 두고 복제한다 — 큰 제품 나무는 줄마다 눈·펼침·몸체 아이콘을 만든다) */
export function icon(name: IconName, size = 18): SVGSVGElement {
  const k = `${name}/${size}`;
  let svg = iconCache.get(k);
  if (!svg) {
    const t = document.createElement('template');
    t.innerHTML = `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
    iconCache.set(k, (svg = t.content.firstElementChild as SVGSVGElement));
  }
  return svg.cloneNode(true) as SVGSVGElement;
}

/** 아이콘 + 글 단추 */
export function iconButton(name: IconName, label: string, opts: { title?: string; cls?: string; hideLabel?: boolean } = {}): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `btn ${opts.cls ?? ''}`.trim(), title: opts.title ?? label });
  b.append(icon(name));
  const span = h('span', { class: opts.hideLabel ? 'btn-label sr-only' : 'btn-label' }, label);
  b.append(span);
  if (opts.hideLabel) b.setAttribute('aria-label', label);
  return b;
}

/**
 * 294차: 한 번만 할 일 단추의 누르기 — 두 번 누름(마우스 두 번 누르기·손가락 두 번 두드리기)의 둘째부터(누른 횟수 detail 2 이상)는 버린다.
 * 첫 누름이 단추를 닫거나 다시 그리면(알림·여는 중 덮개·최근 문서 줄·측정 띠) 둘째 누름은 그 자리에 온 칸을 눌러 다른 일을 했다(다음 줄 ✕·다음 알림·밑의 시작 화면).
 * 키보드(Enter·Space — 0)와 따로 누른 것(1)은 그대로. 나무 줄·레이어·PMI 이름의 「두 번 누르면 맞춰 보기」(detail 2)와 같은 셈이다
 */
export const once = (run: () => unknown) => (e: MouseEvent): void => void (e.detail < 2 && run());

/** 알림 칸마다 그 칸 밖에서 초점이 들어오기 전 자리(들어올 때 relatedTarget — 없었으면 null, 166차) */
const cameFrom = new WeakMap<Element, HTMLElement | null>();
/** 283차: 시간으로 닫는 알림마다 문서 visibilitychange 듣개(탭 숨김 — 그 알림 시계를 멈추고 다시 건다)를 떼는 함수 — 알림이 빠질 때(drop) 부른다 */
const offVisible = new WeakMap<Element, () => void>();
/** 289차: 알림을 닫는 함수 → 그 알림(아직 떠 있는지 — loadFailed가 같은 글 알림을 갈아 끼우지 않게. 562차: 투영도 알림의 나아간 만큼도) */
export const toastOf = new WeakMap<() => void, Element>();
/** 289차: 받지 못한 조각 알림의 닫는 함수 → 그 알림 단추가 할 일(떠 있는 동안 같은 글이 또 나면 할 일만 새로 — 약하게 쥔다, 260차) */
const actOf = new WeakMap<() => void, { label: string; run: () => void }>();
/** 371차: 끊김 덧붙임(OFFLINE_NOTE)을 달고 띄운 알림 — 연결이 돌아오면 앱이 offlineNoted로 한 번 받아 그 덧붙임을 뗀다(약하게 쥔다 — 260차) */
const noted = new Set<WeakRef<Element>>();
/**
 * 372차: 끊긴 때 다시 열 길이 없어 단추 없이 띄운 알림의 닫는 함수(약하게) → 연결된 때 그 알림 단추가 할 일(「새로 고침」 — 301차). 연결이 돌아오면 앱이 offlineBare로
 * 받아 단추를 단다(덧붙임 없이 뜬 3D 보기 글도 — 글에 「연결」이 있어 noted 밖)
 */
const bare = new Map<WeakRef<() => void>, { label: string; run: () => void }>();

/**
 * 240차(WCAG 2.4.11): 알림 칸(box)이 담는 칸(3D 보기) 아래에서 덮는 높이(담는 칸 아래 끝 − 알림 칸 위 끝)를 담는 칸의 --toast-band로 — 알림이 없으면 지운다.
 * 시작 화면(굴림 칸)이 그만큼 scroll-padding-bottom을 두어 Tab이 간 칸을 알림 위로 굴린다(styles.css .start — 좁은 화면은 알림이 시작 카드보다 넓어 최근 문서 줄을 통째로 덮었다)
 */
function markBand(box: Element): void {
  const view = box.parentElement;
  if (!view) return;
  const band = box.children.length ? view.getBoundingClientRect().bottom - box.getBoundingClientRect().top : 0;
  if (band > 0) view.style.setProperty('--toast-band', `${Math.ceil(band)}px`);
  else view.style.removeProperty('--toast-band');
}

/**
 * 알림 칸에 알림 t를 넣고, max개를 넘으면 하나씩 뺀다 — 닫을 때까지 남기는 안내(data-keep: 그래픽 문맥 잃음 — 되찾을 때까지)는
 * 건너뛰고(144차 — 잃은 동안 저장 오류 알림이 쌓여 그 안내가 먼저 빠졌다), 가장 오래된 안내(class info)부터, 안내가 없으면 가장 오래된 것부터 뺀다
 * (152차 — 다시 볼 곳 없는 오류·경고가 뒤이은 안내에 밀려 제 시간 전에 빠졌다). 모두 남길 것이면 맨 앞을 빼 한도는 늘 지킨다.
 * ms를 주면 그 시간 뒤 저절로 닫되, 마우스가 올라 있거나 초점이 그 안(닫기·동작 버튼)이면 멈추고 둘 다 떠나면 처음 시간을 다시 센다
 * (160차 — WCAG 2.2.1 시간 조절의 연장: 전에는 읽거나 버튼에 가 있는 동안에도 사라졌고, 초점이 있던 버튼과 함께 사라지면 초점이 문서로 빠졌다).
 * 처음 시간을 다시 주어 끝 무렵에 올렸다 떼도 곧바로 사라지지 않는다. 손가락은 누르는 동안만(pointerenter~pointerleave) 멈춘다.
 * 돌려준 함수가 그 알림을 닫는다(앱의 닫기·동작 버튼·문맥 되찾음 등). 닫거나 한도로 빼거나 시간이 다 되어 빠지는 알림 안에 초점이 있었으면 알림 칸 밖에서 들어오기 전 자리로,
 * 그 자리가 없거나(문서에서 곧장 옴) 빠졌거나 초점을 받지 못하면 home()으로 돌려준다(166차 — WCAG 2.4.3: 전에는 초점이 문서로 빠져 다음 Tab이 처음부터 돌았다).
 * 초점이 그 알림 밖이면(명령이 이미 옮김) 건드리지 않는다. 포인터로 누른 알림(누름이 버튼에 초점을 주는 브라우저 — 그 뒤 알림 안 글쇠 없음)을 닫을 때는
 * 들어오기 전 자리가 글 칸이면 그 칸 대신 home()으로 간다(손가락 화면 자판이 다시 뜨지 않게 — 166차 덧고침)
 */
export function pushToast(box: Element, t: Element, max: number, ms?: number, home?: () => HTMLElement | null | undefined): () => void {
  const drop = (x: Element, pressed?: boolean): void => {
    const a = document.activeElement;
    const had = !!a && x.contains(a);
    x.remove();
    offVisible.get(x)?.();
    markBand(box);
    if (!had) return;
    const to = cameFrom.get(box);
    if (to?.isConnected && !(pressed && to.matches('input, textarea, select, [contenteditable]'))) to.focus({ preventScroll: true });
    if (document.activeElement !== to) home?.()?.focus({ preventScroll: true });
  };
  let pressed = false;
  const close = (): void => drop(t, pressed);
  toastOf.set(close, t);
  box.append(t);
  t.addEventListener('pointerdown', () => (pressed = true));
  t.addEventListener('keydown', () => (pressed = false));
  // 알림 칸 밖에서 들어온 초점만 기억한다(알림끼리 옮기면 처음 들어온 자리 그대로)
  t.addEventListener('focusin', (e) => {
    const r = (e as FocusEvent).relatedTarget as HTMLElement | null;
    if (!box.contains(r)) cameFrom.set(box, r);
  });
  while (box.children.length > max) {
    const free = [...box.children].filter((c) => !c.hasAttribute('data-keep'));
    drop(free.find((c) => /\binfo\b/.test(c.className)) ?? free[0] ?? box.children[0]!);
  }
  markBand(box);
  if (ms === undefined) return close;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  let inside = false;
  // 283차(WCAG 2.2.1·4.1.3): 탭이 숨은 동안(다른 탭·앱, 휴대폰 화면 꺼짐)도 멈추고 다시 보이면 처음 시간을 다시 센다 — 숨은 탭에서도 시계는 (늦게라도) 돌아
  // 숨은 동안 뜬 열기 오류·「다시 시도」·내보내기 결과 알림이 사용자가 돌아오기 전에 닫혔다. 듣개는 알림마다 하나, 알림이 빠질 때(drop) 뗀다
  const arm = (): void => {
    clearTimeout(timer);
    timer = over || inside || document.hidden ? undefined : setTimeout(close, ms);
  };
  const on = (type: string, set: (e: Event) => void) =>
    t.addEventListener(type, (e) => {
      set(e);
      arm();
    });
  on('pointerenter', () => (over = true));
  on('pointerleave', () => (over = false));
  on('focusin', () => (inside = true));
  // 안에서 옮기면(동작 ↔ 닫기) relatedTarget이 안이라 멈춘 채, 밖·창 밖(null)이면 떠남
  on('focusout', (e) => (inside = t.contains((e as FocusEvent).relatedTarget as Node | null)));
  document.addEventListener('visibilitychange', arm);
  // 297차: 알림이 빠질 때(닫기·한도·앱이 부르는 닫기) 그 시계도 지운다 — 전에는 일찍 닫은 알림의 시계가 남아 문맥 잃음 안내(24시간)는 되찾을 때마다 하나씩 쌓였다
  offVisible.set(t, () => (clearTimeout(timer), document.removeEventListener('visibilitychange', arm)));
  arm();
  return close;
}

/**
 * 224차: 받지 못한 조각 알림 — 글마다 지금 떠 있는 알림을 닫는 함수(같은 글이면 앞 알림을 떼고 새로).
 * 260차: 약하게 쥔다 — 떠 있는 동안은 알림의 닫기 단추·시계가 굳게 쥐고, 닫힌 알림의 닫는 함수(알림 → 「다시 시도」 → 옛 문서를 잡는 되살리기 등)는
 * 같은 글이 다시 실패할 때까지 이 표에 남았다
 */
const failing = new Map<string, WeakRef<() => void>>();
/** 225차: 「다시 시도」를 누른 글(이 문서 동안) — 그 글이 또 받지 못하면 단추가 「새로 고침」. 448차: 글 대신 key(언어 사전은 언어 코드 — loadFailed) */
const tried = new Set<string>();

/** 225차: 열 때 받는 조각(예제 모형·3D 보기)을 받지 못함 — 열기 오류 알림에 「다시 시도」를 다는 표지(app.ts load). cause에 브라우저 까닭 */
export class ChunkGone extends Error {}

/** 301차: 페이지 다시 읽기 — 받지 못한 조각 알림·새 판 알림의 「새로 고침」이 함께 쓴다(시험이 바꿔 끼운다 — 문서 location은 바꿀 수 없다) */
export const page = { reload: (): void => location.reload() };

/**
 * 224차(WCAG 3.3.1·4.1.3): 열 때 받는 조각(import())을 받지 못했을 때(오프라인에서 새 판과 옛 캐시가 엇갈림·네트워크 끊김) — 까닭(e — 브라우저 TypeError, 영어 글)은
 * 콘솔에만 남기고 show로 msg 알림과 「다시 시도」(누르면 retry — 그 명령을 처음부터 다시, 또 받지 못하면 그 길이 다시 여기로)를 띄운다. 같은 글 알림은 하나로
 * (앞 알림을 떼고 새로 — 분해 밀대를 움직일 때마다 쌓이지 않게). 전에는 내보내기·보기 링크·분해 손질 파일·언어 메뉴가 아무 알림 없이 끝났다(처리하지 않은 거절).
 * catch에 그대로 넣을 수 있게 undefined로 풀린다(부른 쪽은 그만둔다).
 * 225차: 다시 시도를 누른 글이 또 받지 못하면 그 알림의 단추만 「새로 고침」(reload — 페이지를 다시 받아 서비스 워커가 새 판을 받게)으로 바꾼다 — 글은 그대로(같은 글 하나),
 * 새로 고침은 다시 시도를 부르지 않는다(되풀이 고리 없음). 브라우저가 같은 문서에서 받지 못한 모듈 받기를 기억하면(HTML module map) 다시 시도는 다시 받지 않기 때문.
 * 누른 글은 이 문서 동안 기억한다 — 다시 시도로 받았으면 그 조각은 다시 받지 않아(모듈 지도·explodeLoad·뷰어) 같은 글이 또 나지 않는다.
 * 448차: 기억 열쇠는 key(없으면 글) — 언어 사전은 언어 코드(main.ts). 사전은 언어마다 다른 조각인데 글이 하나라, 다시 시도로 한 언어를 받은 뒤 다른 언어를 처음
 * 받지 못해도 처음부터 「새로 고침」이었다(225차는 한 번 받지 못한 문서라 새 판을 받는 길로 봤지만, 다시 시도로 받았으면 판 엇갈림이 아니고 새로 고침은 연 문서를 잃음)
 * 301차: retry가 없으면(다시 열 길이 없는 파일 — 고르기·끌어 놓기·연결 프로그램) 처음부터 「새로 고침」 — 새 판 배포 뒤 옛 조각은 404라 다시 열어도
 * 또 받지 못했는데 전에는 단추가 없어 같은 글만 되풀이됐다(새로 고친 뒤 파일을 다시 고른다 — 최근 문서에 남은 것은 시작 화면에서)
 * 310차(오프라인): 연결이 끊긴 때(navigator.onLine false)는 「새로 고침」을 권하지 않는다 — 조각을 받지 못한 페이지는 서비스 워커가 맡지 않았을 수 있어(첫 방문 설치가
 * 끝나기 전·저장소 비움) 다시 읽으면 브라우저의 연결 없음 쪽으로 바뀌어 연 문서와 앱을 잃었다. 다시 열 길이 있으면 「다시 시도」(누를 때 연결돼 있을 때만 누른 글로 친다 —
 * 끊긴 동안 누른 것은 새로 고침으로 넘기지 않음), 없으면 단추 없이(연결된 뒤 파일을 다시 연다). 글 뒤에 「연결되면 다시」(show의 note — 글에 이미 연결 안내가
 * 있으면(3D 보기) 없이). 끊김을 듣는 듣개는 두지 않는다(누를 때 다시 받기 — 앱 쪽 약속은 받지 못하면 비운다)
 * 371차(SKP 376 꼴): 덧붙임을 단 알림은 기억해 두어(noted) 연결이 돌아오면 앱이 그 덧붙임만 뗀다 — 전에는 연결된 뒤에도 닫힐 때까지 「끊겼습니다」였다(다시 받기는 그대로 누를 때)
 * 372차: 다시 열 길이 없어 단추 없이 띄운 알림도 기억해 두어(bare) 연결이 돌아오면 앱이 연결된 때와 같은 「새로 고침」을 단다 — 끊긴 때 뺀 까닭(다시 읽으면 연 문서와
 * 앱을 잃음)은 연결되면 없어지는데 전에는 닫힐 때까지 단추가 없었다
 */
export const OFFLINE_NOTE = '인터넷 연결이 끊겼습니다 — 연결되면 다시 시도하십시오.';
export function loadFailed(e: unknown, msg: string, retry: (() => unknown) | undefined, show: (msg: string, action?: { label: string; run: () => void }, note?: string) => () => void, reload = () => page.reload(), key = msg): undefined {
  console.error(e);
  const off = navigator.onLine === false;
  const act = off ? retry && { label: '다시 시도', run: () => (navigator.onLine && tried.add(key), retry()) } : tried.has(key) || !retry ? { label: '새로 고침', run: reload } : { label: '다시 시도', run: () => (tried.add(key), retry()) };
  // 289차(WCAG 4.1.3): 같은 글·같은 단추 알림이 아직 떠 있으면 알림은 그대로 두고 단추가 할 일만 새로(같은 받기의 뒤 손잡이 — 225차 보기 링크의 다시 시도는 그 링크).
  // 전에는 분해 조각을 받지 못한 채 분해 밀대를 끌면 input마다 앞 알림을 떼고 새로 붙여(새 알림 마디) 끄는 동안 거듭 읽혔다. 닫힌 뒤(✕·시간·단추) 또 받지 못하면 새 알림
  const was = failing.get(msg)?.deref();
  const on = was && toastOf.get(was)?.parentElement ? actOf.get(was) : undefined;
  if (act && on?.label === act.label) return void (on.run = act.run);
  failing.get(msg)?.deref()?.();
  const note = off && !msg.includes('연결') ? OFFLINE_NOTE : undefined;
  const close = show(msg, act, note);
  failing.set(msg, new WeakRef(close));
  if (act) actOf.set(close, act);
  const t = note && toastOf.get(close);
  if (t) noted.add(new WeakRef(t));
  if (off && !act) bare.set(new WeakRef(close), { label: '새로 고침', run: reload });
}

/** 371차: 연결이 돌아옴(앱 online 듣개) — 끊김 덧붙임을 달고 아직 떠 있는 알림들을 돌려주고 잊는다 */
export function offlineNoted(): Element[] {
  const out = [...noted].flatMap((r) => (r.deref()?.parentElement ? [r.deref()!] : []));
  noted.clear();
  return out;
}

/**
 * 372차: 연결이 돌아옴(앱 online 듣개) — 끊긴 때 다시 열 길이 없어 단추 없이 띄우고 아직 떠 있는 알림마다 [알림, 닫는 함수, 할 일]을 돌려주고 잊는다.
 * 그 할 일을 그 알림 단추로 기억해(actOf) 연결된 뒤 같은 글이 또 받지 못하면 알림은 그대로 할 일만 새로(289차)
 */
export function offlineBare(): [Element, () => void, { label: string; run: () => void }][] {
  const out: [Element, () => void, { label: string; run: () => void }][] = [];
  for (const [r, a] of bare) {
    const close = r.deref();
    const t = close && toastOf.get(close);
    if (!close || !t?.parentElement) continue;
    actOf.set(close, a);
    out.push([t, close, a]);
  }
  bare.clear();
  return out;
}

/**
 * 다음 프레임에 한 번 부르기: 앞서 잡은 예약(prev, 0 = 없음)은 지우고 지금 다시 잡는다. 그사이 다른 쪽이 잡은 프레임 일(코어가 포인터 사건에서
 * 예약한 그리기 — 그때 커서 아래 붙잡을 점을 구한다)보다 먼저 돌아 옛 값을 읽지 않게. 돌려준 수를 다음 부름의 prev로 준다
 */
export function nextFrame(prev: number, cb: FrameRequestCallback): number {
  if (prev) cancelAnimationFrame(prev);
  return requestAnimationFrame(cb);
}

/**
 * 288차(WCAG 4.1.3): 알림 칸에 넣은 마디(els)를 한 번 그린 뒤까지 접근성 트리에서 뺀다(aria-hidden — 보이는 글·자리는 그대로) — 그때 칸에 더해진 글로 읽힌다.
 * 숨었던 칸이 보이는 차례에 넣은 글(칸과 함께 트리에 새로 생겨 읽지 않았다 — 157차 단계 칸 꼴)과 같은 글을 다시 넣을 때(바뀐 것이 없어 읽지 않았다)에 쓴다.
 * 이미 aria-hidden인 마디(알리지 않는 칸)는 건드리지 않는다
 */
export function hearLate(els: Iterable<Element>): void {
  for (const e of els)
    if (!e.hasAttribute('aria-hidden')) {
      e.setAttribute('aria-hidden', 'true');
      requestAnimationFrame(() => setTimeout(() => e.removeAttribute('aria-hidden')));
    }
}

/**
 * 287차: 자체 칸(메뉴·휴대폰 시트)이 열린 동안 안드로이드 뒤로 단추·뒤로 몸짓(닫기 요청 — 데스크톱은 막지 않은 Esc)으로 그 칸을 닫는다. 전에는 받는 것이 없어
 * 브라우저가 앞 쪽으로 가 앱을 떠났다(연 문서·고른 것·보기가 사라짐 — 다시 열면 큰 파일을 다시 읽음). 닫기 감시(CloseWatcher — 크롬 120+)가 있을 때만 만들고
 * 없으면 null(사파리 뒤로 몸짓은 history로만 받아 쓰지 않음). 칸을 다른 길로 닫으면 부르는 쪽이 destroy하고, 겹치면 브라우저가 나중 것(맨 위)부터 닫는다.
 * 모달 대화 상자(showModal)는 브라우저가 cancel 사건으로 닫는다(dialog.ts). 닫힘은 close 사건으로 듣는다(262차 — 앱 글에 on* 열쇠를 두지 않음)
 */
export function closeWatch(close: () => void): { destroy(): void } | null {
  const W = (globalThis as { CloseWatcher?: new () => EventTarget & { destroy(): void } }).CloseWatcher;
  if (!W) return null;
  const w = new W();
  w.addEventListener('close', close);
  return w;
}
