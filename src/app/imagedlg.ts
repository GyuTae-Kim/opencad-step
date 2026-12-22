/**
 * 큰 그림 저장 대화 상자 본문(viewerkit 조각 — 62차에 첫 화면 JS를 줄이려고 app.ts에서 옮겼다: 뷰어가 있어야 연다).
 * 크기(1~4배, 실제 화소 — 코어 snapshotSize가 4096² 한도에 맞춰 줄인 크기), 바탕(테마·투명), 덧그림(측정·좌표축·단면 표시).
 * 저장을 누르면 대화 상자를 닫고 save(고른 선택) — 그리기·건네기는 앱(saveImage)
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { closeDialog, selectRow } from './dialog';
import { h, icon } from './dom';
import { imageSizeLabel } from './format';

/** 큰 그림 저장 선택 */
export interface ImageOptions {
  scale: number;
  transparent: boolean;
  overlays: boolean;
}

export function imageDialogBody(v: Pick<Viewer3d, 'snapshotSize'>, cur: ImageOptions, save: (o: ImageOptions) => void): HTMLElement[] {
  // 277차(WCAG 3.3.7 중복 입력): 고르는 대로 받은 선택(앱이 세션 동안 기억하는 것)에 바로 적는다 — 전에는 사본에 적어 저장하지 않고 닫으면(닫기 단추·Esc·
  // 바깥 누르기) 고른 크기·바탕·덧그림을 버려, 다시 열면 앞 저장 값으로 돌아가 다시 골라야 했다
  const o = cur;
  const scale = selectRow(
    '크기',
    [1, 2, 3, 4].map((k): [string, string] => [String(k), imageSizeLabel(k, v.snapshotSize({ scale: k }))]),
    String(o.scale),
    (x) => (o.scale = Number(x) || 1),
    '화면 화소의 몇 배로 다시 그립니다. 선 굵기·글자도 같은 비율로 커지고, 아주 크면 전체 화소 수(가로 × 세로)가 4096 × 4096을 넘지 않게 줄입니다.',
  );
  const bg = selectRow(
    '바탕',
    [
      ['theme', '화면 바탕'],
      ['transparent', '투명(PNG 알파)'],
    ],
    o.transparent ? 'transparent' : 'theme',
    (x) => (o.transparent = x === 'transparent'),
  );
  const ov = selectRow(
    '덧그림',
    [
      ['on', '측정·좌표축·단면 표시 담기'],
      ['off', '형상만'],
    ],
    o.overlays ? 'on' : 'off',
    (x) => (o.overlays = x === 'on'),
  );
  const btn = h('button', { type: 'button', class: 'btn primary' }, icon('image', 16), h('span', {}, '저장'));
  btn.addEventListener('click', () => {
    closeDialog();
    save({ ...o });
  });
  return [scale, bg, ov, h('div', { class: 'dlg-actions' }, btn)];
}

/**
 * 275차: 인쇄(Ctrl+P·브라우저 메뉴) 동안 3D 보기를 지금 화면 그림으로 바꿔 둔다 — 코어 WebGL 캔버스는 그린 뒤 버퍼를 비우고(코어 설정) 인쇄 쪽 비율로 늘어나
 * 빈 칸·찌그러진 그림으로 찍힐 수 있었다. 화면 밖에서 다시 그린 화소(renderImage — 그림 저장과 같은 코어 길, 덧그림 포함·뷰 큐브 제외, 동기라 인쇄 전에 끝난다)를
 * 2D 캔버스에 담아 코어 감싸개 맨 뒤에 두고(스타일시트 @media print가 비율 그대로 보인다) 걷는 함수를 돌려준다. 그리지 못하면(문맥 잃음 등) null — 인쇄는 그대로
 */
export function printShot(v: Pick<Viewer3d, 'canvas' | 'renderImage'>): (() => void) | null {
  try {
    const px = v.renderImage();
    const c = document.createElement('canvas');
    c.className = 'print-shot';
    c.setAttribute('aria-hidden', 'true');
    c.width = px.width;
    c.height = px.height;
    c.getContext('2d')!.putImageData(px, 0, 0);
    v.canvas.parentElement!.append(c);
    return () => c.remove();
  } catch {
    return null;
  }
}
