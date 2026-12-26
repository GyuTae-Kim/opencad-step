/**
 * 3D 화면을 종이에 넣을 그림으로(598차 — 두께와 구배의 PDF · 검사표의 PDF가 저장할 때 받는 조각): 지금 보는 방향과 크기 그대로, 어두운 테마에서도 밝은 테마의 선과 흰 바탕으로 다시 그려 부품이 있는 데만 잘라 낸다.
 *
 * - 화면은 바뀌지 않는다: 테마와 바닥 격자는 이 부름 안에서만 바꾸고 되돌린다(코어는 다음 프레임에야 화면을 그린다)
 * - 그림 위에 번호를 놓을 수 있게, 장면의 점이 잘라 낸 그림의 어디인지도 돌려준다. 다른 면에 가렸거나 화면 밖이면 null
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { P2 } from './outline';
import type { Picture } from './pdf';

export interface Shot extends Picture {
  /** 장면의 점 → 그림의 자리(가로 · 세로 0 ~ 1, 왼쪽 아래가 0). 보이지 않으면 null */
  at: (p: readonly number[]) => P2 | null;
}
/** 종이 180 mm에 1 mm마다 11화소쯤 */
const WIDE = 2000;
/** 잘라 낸 그림의 둘레에 남길 화소 */
const EDGE = 24;

/** 알파가 있는 화소들을 두른 네모(없으면 null) */
export function inkBox({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): [number, number, number, number] | null {
  const box: [number, number, number, number] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < box[0]) box[0] = x;
        if (x > box[2]) box[2] = x;
        if (y < box[1]) box[1] = y;
        box[3] = y;
      }
  return box[2] < 0 ? null : box;
}

/** 그리지 못하면(그래픽을 잃음 · 캔버스를 막은 브라우저) null */
export function shoot(v: Viewer3d): Shot | null {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const grid = v.gridVisible;
  let px: ImageData;
  try {
    if (theme === 'dark') v.setTheme('light');
    if (grid) v.setGridVisible(false);
    px = v.renderImage({ scale: Math.min(4, Math.max(1, WIDE / Math.max(1, v.canvas.clientWidth))), transparent: true, overlays: false });
  } catch {
    return null;
  } finally {
    if (theme === 'dark') v.setTheme('dark');
    if (grid) v.setGridVisible(true);
  }
  const ink = inkBox(px);
  if (!ink) return null;
  const [x0, y0, x1, y1] = [Math.max(0, ink[0] - EDGE), Math.max(0, ink[1] - EDGE), Math.min(px.width, ink[2] + 1 + EDGE), Math.min(px.height, ink[3] + 1 + EDGE)];
  const [w, h] = [x1 - x0, y1 - y0];
  try {
    const canvas = (cw: number, ch: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [cw, ch];
      return [c, c.getContext('2d')!];
    };
    const [from, a] = canvas(px.width, px.height);
    a.putImageData(px, 0, 0);
    const [to, b] = canvas(w, h);
    b.fillStyle = '#fff';
    b.fillRect(0, 0, w, h);
    b.drawImage(from, -x0, -y0);
    const url = to.toDataURL('image/jpeg', 0.9);
    if (!url.startsWith('data:image/jpeg;base64,')) return null;
    const raw = atob(url.slice(23));
    const k = px.width / Math.max(1, v.canvas.clientWidth);
    return {
      jpeg: Uint8Array.from(raw, (c) => c.charCodeAt(0)), w, h,
      at: (p) => {
        const q = v.project(p);
        if (!q?.visible) return null;
        // 칠한 바디는 불투명도 0이라 코어의 가림 판정(occlusion)이 지나친다: 그 화소에서 고르기가 맞는 면이 더 앞이면 가린 것이다
        const hit = v.pick(q.x, q.y, { meshesOnly: true });
        const front = hit && v.project(hit.point);
        if (front && front.depth < q.depth - 2e-3 * Math.abs(q.depth)) return null;
        const [x, y] = [(q.x * k - x0) / w, 1 - (q.y * k - y0) / h];
        return x < 0 || y < 0 || x > 1 || y > 1 ? null : [x, y];
      },
    };
  } catch {
    return null;
  }
}
