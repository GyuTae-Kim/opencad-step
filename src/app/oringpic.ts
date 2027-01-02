/**
 * O링 자리의 단면 그림(629차 — 순수, DOM 없음): 홈과 맞은편 · 눌린 O링 · 눌리기 전의 굵기 · 백업 링. 가로는 축을 따라간 자리, 세로는 반지름이고 실제 비율이다. 화면(oringview.ts의 조각)과 종이(oringpaper.ts)가 함께 쓴다.
 * 눌린 O링은 넓이가 그대로인 둥근 네모로 어림한다: 실제 고무의 꼴이 아니다
 */
import type { Pic } from './foldpic';
import type { Gland } from './gland';
import type { Pressed, Side } from './oring';
import type { P2 } from './outline';

const arcOf = (c: P2, r: number, from: number, to: number, n = 20): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const w = from + ((to - from) * i) / n; return [c[0] + r * Math.cos(w), c[1] + r * Math.sin(w)]; });

/** 평면에 판 고리 홈(630차): 가로는 축에서 잰 반지름(왼쪽이 안쪽), 세로는 축을 따라간 높이. O링은 압력에 밀리는 벽에 붙인다(쪽을 모르면 가운데) */
function facePic(g: Gland, at: Pressed | null, press: Side | null): Pic {
  const [w, D] = [g.width, g.floor];
  const deep = D + g.mate;
  const thin = at?.thin ?? 0;
  const over = Math.max(0.45 * Math.max(deep, w), 0.3 * thin);
  const t = (g.draft / 2) * D;
  const fil = Math.min(g.round, D / 2, w / 2);
  const corner = (side: 1 | -1): P2[] => (fil > 0 ? arcOf([side * (w / 2 - fil), fil], fil, side < 0 ? -Math.PI : 0, -Math.PI / 2, 8) : [[(side * w) / 2, 0]]);
  const items: Pic['items'] = [
    { pts: [[-w / 2 - over, D], [-w / 2 - t, D], ...corner(-1), ...corner(1).reverse(), [w / 2 + t, D], [w / 2 + over, D], [w / 2 + over, -over], [-w / 2 - over, -over]], tone: 'punch' },
    { pts: [[-w / 2 - over, deep], [w / 2 + over, deep], [w / 2 + over, deep + over], [-w / 2 - over, deep + over]], tone: 'die' },
  ];
  if (at && thin > 0) {
    const flat = at.squeeze > 0 && deep > 0;
    const H = flat ? deep : thin;
    const half = flat ? Math.min(((Math.PI / 4) * (thin * thin - H * H)) / H, Math.max(0, w - H)) / 2 : 0;
    const room = Math.max(0, w / 2 - H / 2 - half);
    const mid = press === 'in' ? room : press === 'out' ? 0 - room : 0;
    const ring = [...arcOf([mid + half, H / 2], H / 2, -Math.PI / 2, Math.PI / 2), ...arcOf([mid - half, H / 2], H / 2, Math.PI / 2, (3 * Math.PI) / 2)];
    items.push({ pts: ring, tone: flat ? 'face' : 'bad' }, { pts: ring, tone: 'stop' });
    if (flat) arcOf([mid, thin / 2], thin / 2, 0, 2 * Math.PI, 40).forEach((q, i, l) => { if (i) items.push({ pts: [l[i - 1]!, q], tone: 'was' }); });
  }
  return { items, box: [-w / 2 - over, -over, w / 2 + over, deep + over] };
}
/** backs는 백업 링들의 너비. at이 없으면 O링 없이 홈만. thin은 눌리기 전의 굵기 */
export function sectionPic(g: Gland, at: Pressed | null, backs: readonly number[], press: Side | null = null): Pic {
  if (g.kind === 'face') return facePic(g, at, press);
  const shaft = g.kind === 'shaft';
  const s = shaft ? 1 : -1;
  const [r0, r1] = [g.floor / 2, g.mate / 2];
  const deep = (r1 - r0) * s;
  const w = g.width;
  const thin = at?.thin ?? 0;
  const over = Math.max(0.45 * Math.max(deep, w), 0.3 * thin);
  const [left, right] = [-w / 2 - over, w / 2 + over];
  // 세로는 바닥에서 맞은편 쪽으로 잰 것을 반지름으로
  const y = (h: number): number => r0 + s * h;
  const land = [(g.lands[0] / 2 - r0) * s, (g.lands[1] / 2 - r0) * s] as const;
  const t = (h: number): number => (g.draft / 2) * h;
  const fil = Math.min(g.round, deep / 2, w / 2);
  const corner = (side: 1 | -1): P2[] => (fil > 0 ? arcOf([side * (w / 2 - fil), fil], fil, side < 0 ? -Math.PI : 0, -Math.PI / 2, 8) : [[(side * w) / 2, 0]]);
  const groove: P2[] = [[left, land[0]], [-w / 2 - t(land[0]), land[0]], ...corner(-1), ...corner(1).reverse(), [w / 2 + t(land[1]), land[1]], [right, land[1]], [right, -over], [left, -over]];
  const items: Pic['items'] = [
    { pts: groove.map(([x, h]): P2 => [x, y(h)]), tone: 'punch' },
    { pts: ([[left, deep], [right, deep], [right, deep + over], [left, deep + over]] as P2[]).map(([x, h]): P2 => [x, y(h)]), tone: 'die' },
  ];
  // 백업 링: 하나면 오른쪽, 둘이면 양쪽
  let [a, b] = [-w / 2, w / 2];
  backs.forEach((v, i) => {
    const [p, q] = i % 2 ? [a, a + v] : [b - v, b];
    const box: P2[] = [[p, y(0)], [q, y(0)], [q, y(deep)], [p, y(deep)]];
    items.push({ pts: box, tone: 'punch' }, { pts: box, tone: 'stop' });
    if (i % 2) a += v;
    else b -= v;
  });
  if (at && thin > 0) {
    const mid = (a + b) / 2;
    const flat = at.squeeze > 0 && deep > 0;
    const H = flat ? deep : thin;
    const long = flat ? ((Math.PI / 4) * thin * thin - (Math.PI / 4) * H * H) / H : 0;
    // 넘치면 홈의 너비까지만: 채운 몫이 말한다
    const half = Math.min(long, Math.max(0, b - a - H)) / 2;
    const ring = [...arcOf([mid + half, H / 2], H / 2, -Math.PI / 2, Math.PI / 2), ...arcOf([mid - half, H / 2], H / 2, Math.PI / 2, (3 * Math.PI) / 2)];
    // 눌리지 않으면 안쪽의 면에 붙어 있다: 축의 홈이면 바닥, 구멍의 홈이면 축
    const lift = !flat && !shaft ? deep - thin : 0;
    const pts = ring.map(([x, h]): P2 => [x, y(h + lift)]);
    items.push({ pts, tone: flat ? 'face' : 'bad' }, { pts, tone: 'stop' });
    if (flat) {
      const free = arcOf([mid, shaft ? thin / 2 : deep - thin / 2], thin / 2, 0, 2 * Math.PI, 40);
      free.slice(1).forEach((q, i) => items.push({ pts: [free[i]!, q].map(([x, h]): P2 => [x, y(h)]), tone: 'was' }));
    }
  }
  const [y0, y1] = [y(-over), y(deep + over)];
  return { items, box: [left, Math.min(y0, y1), right, Math.max(y0, y1)] };
}
