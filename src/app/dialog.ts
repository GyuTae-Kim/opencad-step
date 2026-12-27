/**
 * 작은 대화 상자(<dialog>, 모달): 제목·본문·닫기 단추. Esc·바깥 누르기·닫기로 닫고, 닫힐 때 onClose를 부른다.
 * showModal이 없는 환경(오래된 브라우저·시험)에서는 open 속성으로 띄운다. 한 번에 하나만 연다.
 */
import { h, hearLate, icon } from './dom';

let current: HTMLDialogElement | null = null;

export interface DialogHandle {
  el: HTMLDialogElement;
  close(): void;
}

/** 대화 상자가 열려 있는지(closeDialog가 닫을 것 — showModal·open 속성 갈래 모두). 154차: 열린 동안 앱 창 글쇠는 Esc 말고 받지 않는다(keys.ts routeKey) */
export function dialogOpen(): boolean {
  return !!current;
}

/** 열린 대화 상자 닫기(있었으면 true) */
export function closeDialog(): boolean {
  if (!current) return false;
  const d = current;
  current = null;
  if (d.open) {
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
  }
  d.remove();
  return true;
}

/**
 * 481차(WCAG 2.2 SC 4.1.3): 모달 상자(showModal)가 열린 동안 상자 밖은 inert라 알림 상자·상태 막대 알림 칸의 글이 화면 읽기 프로그램에 닿지 않는다 —
 * 열린 상자 안 보이지 않는 알림 칸(openDialog가 둠)에 같은 글을 넣는다(넣었으면 true). 같은 글을 다시 알릴 때도 읽게 한 그림 뒤에(app say 288차 꼴)
 */
export function dialogSay(node: Node): boolean {
  const slot = current?.querySelector(':scope > .dlg-say');
  if (!slot) return false;
  // 483차(WCAG 4.1.3): 칸이 하나라 같은 그림 안에 잇달아 든 글(열기 끝 「열었습니다」 뒤 끊긴 파일 경고 등)은 뒤 글이 아직 읽히기 전의 앞 글을 갈아 끼웠다
  // (상자 밖은 상태 막대 칸·알림 상자가 각자 칸이라 둘 다 읽혔다) — 아직 숨은 앞 마디(hearLate가 드러내기 전)는 남기고 덧붙인다.
  // 드러난 뒤의 새 글은 전처럼 갈아 끼우고(쌓이지 않음), 상자가 닫히면 상자째 지운다
  const keep = [...slot.children].filter((c) => c.getAttribute('aria-hidden') === 'true');
  if (node instanceof Element) hearLate([node]);
  slot.replaceChildren(...keep, node);
  return true;
}

export function openDialog(title: string, body: (HTMLElement | null)[], opts: { onClose?: () => void; cls?: string; note?: string | null } = {}): DialogHandle {
  closeDialog();
  // 닫으면 연 자리(단추)로 초점을 돌려준다(그 사이 사라졌으면 그대로)
  const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const close = h('button', { type: 'button', class: 'icon-btn dlg-close', 'aria-label': '닫기', title: '닫기' });
  close.append(icon('close', 16));
  // 317차(WCAG 1.3.1): 제목 id — 본문의 표가 이 제목을 표 이름으로 잇는다(키 도움말 표). 상자는 한 번에 하나라 id도 하나
  const head = h('div', { class: 'dlg-head' }, h('h2', { class: 'dlg-title', id: 'dlg-title' }, title), close);
  const content = h('div', { class: 'dlg-body' }, ...body.filter((x): x is HTMLElement => !!x));
  // 481차: 상자 안 보이지 않는 알림 칸(dialogSay — 모달이 열린 동안 상자 밖 알림은 읽히지 않음). 상태 막대 알림 칸(app sayEl)과 같은 꼴
  const say = h('div', { class: 'sr-only dlg-say', role: 'status' });
  // 608차: 본문을 갈아 끼워도 남는 한 줄(다 놓지 못한 조립의 수라는 말 — placed.ts)
  const el = h('dialog', { class: `dlg${opts.cls ? ` ${opts.cls}` : ''}`, 'aria-label': title }, head, opts.note ? h('p', { class: 'dlg-note' }, opts.note) : null, content, say) as HTMLDialogElement;
  let closed = false;
  const done = () => {
    if (closed) return;
    closed = true;
    if (current === el) current = null;
    el.remove();
    opts.onClose?.();
    // 294차: 연 단추가 그사이 크기 바뀜으로 숨었으면(넓은 화면 전용 「내보내기」로 연 그림 저장 상자를 연 채 좁은 화면) 그 도구 막대의 Tab 멈춤으로(293차 menu.ts back 꼴) —
    // 전에는 숨은 단추로 보내 초점이 문서로 빠졌다
    if (opener?.isConnected && !document.querySelector('dialog[open]')) (opener.checkVisibility?.() === false ? opener.closest('[role=toolbar]')?.querySelector<HTMLElement>('[tabindex="0"]') : opener)?.focus({ preventScroll: true });
  };
  close.addEventListener('click', () => {
    if (current === el) closeDialog();
    done();
  });
  el.addEventListener('close', done);
  el.addEventListener('cancel', () => done());
  // 바깥(배경) 누르기
  el.addEventListener('click', (e) => {
    if (e.target === el) {
      if (current === el) closeDialog();
      done();
    }
  });
  document.body.append(el);
  current = el;
  if (typeof el.showModal === 'function') el.showModal();
  else el.setAttribute('open', '');
  return {
    el,
    close: () => {
      if (current === el) closeDialog();
      done();
    },
  };
}

/** 안내 칸 id 셈 수(문서 안에서 하나뿐이게 — 대화 상자를 열 때마다 줄을 새로 만든다) */
let hints = 0;

/**
 * 이름표 + 고르기 칸 한 줄. 174차: 밑 안내 글(hint)이 있으면 고르기 칸의 aria-describedby로 잇는다(WCAG 1.3.1·3.3.2 — 감싼 label 안이지만
 * 이름은 aria-label이 정해, 초점으로 옮겨 다니면 안내가 이름에도 설명에도 들지 않았다)
 */
export function selectRow(label: string, options: [string, string][], value: string, onChange: (v: string) => void, hint?: string): HTMLElement {
  const id = hint ? `dlg-hint-${++hints}` : null;
  const sel = h('select', { class: 'dlg-select', 'aria-label': label, 'aria-describedby': id }) as HTMLSelectElement;
  for (const [v, text] of options) {
    const o = h('option', { value: v }, text) as HTMLOptionElement;
    if (v === value) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  return h('label', { class: 'dlg-row' }, h('span', { class: 'dlg-label' }, label), sel, hint ? h('span', { class: 'dlg-hint', id }, hint) : null);
}
