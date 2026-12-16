/**
 * 잘린 파일 글의 전체 보기(512차 — 뷰어 조각: 속성·정보·PMI·레이어 탭이 쓴다, 첫 화면 JS 밖). 화면 글은 ftext.ts가 1,000자(FILE_TEXT_MAX)에서 자르므로
 * 잘린 자리마다 단추 하나를 두어 원래 글을 통째로 본다(사용자 원칙 2026-11-02 「크기로 자르지 말 것」, SKP 앱 47차 attrview.ts와 같은 꼴·같은 글)
 */
import { h } from './dom';
import { fmtCount } from './format';
import { FILE_TEXT_MAX, fileSpan } from './ftext';

/**
 * 512차: 잘린 파일 글의 「전체 값 보기(N자)」 단추 — 누르면 그 자리에 원래 글 전체를 읽기 전용 글 칸으로(고르고 복사, 초점도). 잘리지 않은 글이면 null.
 * shown은 화면에 넣은 글이 s와 다를 때(경로 — 이름 조각마다 가둠 글자가 들고 조각마다 잘림). name은 그 칸 이름(앱 글, 파일 글이면 isolateText)
 */
export function fullText(s: string, name: string, shown = s): HTMLElement | null {
  if (Math.max(s.length, shown.length) <= FILE_TEXT_MAX) return null;
  const b = h('button', { type: 'button', class: 'btn small full-btn' }, `전체 값 보기(${fmtCount(s.length)}자)`);
  b.addEventListener('click', () => {
    const box = h('textarea', { class: 'dlg-input full-text', readonly: true, rows: 8, spellcheck: 'false', 'aria-label': `${name} 전체 값`, 'data-i18n-ui': '' });
    box.value = s;
    b.replaceWith(box);
    box.focus();
  });
  return b;
}

/** 이름·값 줄의 파일 글 값 칸(dd): 짧으면 fileSpan 그대로, 잘리면 글과 단추를 함께 담는다(단추 글은 번역하므로 번역하지 않는 글 조각 밖) */
export function fileValue(s: string, name: string, full = s): HTMLElement {
  const b = fullText(full, name, s);
  return b ? h('dd', { class: 'v' }, fileSpan(s, '', s), b) : fileSpan(s, 'v', s, 'dd');
}
