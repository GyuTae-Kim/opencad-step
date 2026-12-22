/**
 * 부품 속성 줄(순수, DOM 없음): 고른 제품 나무 마디의 경로·제품 번호·설명·판·재질·밀도·사용자 속성·놓인 자리(위치·회전).
 * 속성 패널 탭(panel.ts)이 이 줄들을 그대로 그린다. 이름표는 번역할 화면 글, 값은 파일 글·숫자(번역하지 않는다).
 */
import type { Fmt } from './display';
import type { ProductNode } from './doc';
import { fmtCount } from './format';
import { nodeLabel } from './tree';

export type V3 = [number, number, number];

/** 열쇠("0/2/1")의 마디와 그 조상들(뿌리부터) */
export function nodePath(roots: readonly ProductNode[], key: string): ProductNode[] {
  const out: ProductNode[] = [];
  let list = roots;
  for (const part of key.split('/')) {
    if (!/^\d+$/.test(part)) return [];
    const n = list[Number(part)];
    if (!n) return [];
    out.push(n);
    list = n.children;
  }
  return out;
}

/**
 * 경로 글: "조립 › 하위 조립 › 부품 · 자리 이름". file은 이름 조각마다 씌울 것(59차 — 화면은 ftext.ts isolateText로 조각마다 방향을 가둔다:
 * 한 이름의 닫지 않은 RLO가 뒤 이름들을 뒤집었다)
 */
export function pathText(path: readonly ProductNode[], file: (s: string) => string = (s) => s): string {
  return path
    .map((n) => {
      const l = nodeLabel(n);
      return l.instance ? `${file(l.name)} · ${file(l.instance)}` : file(l.name);
    })
    .join(' › ');
}

export interface Placement {
  /** 원점 이동(장면 단위) */
  origin: V3;
  /** 회전축(단위 벡터, 회전이 없으면 null) */
  axis: V3 | null;
  /** 회전각(도) */
  angleDeg: number;
  /** 고른 배율(1이면 크기 그대로) */
  scale: number;
  /** 554차: 거울 자리(왼손 틀 — 대칭 복사한 부품)면 거울 면의 법선. axis · angleDeg는 그 거울 뒤에 도는 것 */
  mirror?: V3;
}

/** 열 우선 4×4 변환 → 원점 이동·회전축·각·배율 */
export function placementOf(m: readonly number[] | undefined): Placement {
  if (!m || m.length < 16) return { origin: [0, 0, 0], axis: null, angleDeg: 0, scale: 1 };
  const sx = Math.hypot(m[0]!, m[1]!, m[2]!);
  const sy = Math.hypot(m[4]!, m[5]!, m[6]!);
  const sz = Math.hypot(m[8]!, m[9]!, m[10]!);
  const scale = Math.cbrt(Math.max(sx * sy * sz, 1e-300));
  // 554차: 거울 자리는 회전이 아니라 「거울 면에 비춘 뒤 그 법선 둘레로 돌린 것」이다. 전에는 거울 행렬을 회전으로 풀어 x 거울이 「없음」, 비스듬한 거울이 틀린 축 · 각이었다.
  // 부호를 뒤집은 −M은 회전 R(n, φ)이고 M = R(n, φ + 180°) · (법선 n의 거울) — 돌린 각은 −n 둘레로 180° − φ
  const flip = m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!) < 0 ? -1 : 1;
  const r = (i: number, j: number) => (flip * m[j * 4 + i]!) / [sx, sy, sz][j]!;
  const tr = r(0, 0) + r(1, 1) + r(2, 2);
  const c = Math.max(-1, Math.min(1, (tr - 1) / 2));
  const angle = Math.acos(c);
  let axis: V3 | null = null;
  if (angle > 1e-9) {
    // 비대칭 부분 = 2·sinθ·축
    let a: V3 = [r(2, 1) - r(1, 2), r(0, 2) - r(2, 0), r(1, 0) - r(0, 1)];
    if (angle > (3 * Math.PI) / 4) {
      // 180° 가까이: sinθ가 작아 비대칭 부분이 흐리다 — 대칭 부분 (R + Rᵀ)/2 = cosθ·I + (1 − cosθ)·n nᵀ에서
      // 가장 큰 대각 성분 k로 n_k를 구하고 나머지는 n_k n_j로 나눈다(축의 x가 0이어도 부호가 맞게). 방향은 비대칭 부분 쪽(정확히 180°면 n_k > 0)
      const nn = (i: number, j: number) => ((r(i, j) + r(j, i)) / 2 - (i === j ? c : 0)) / (1 - c);
      const k = [0, 1, 2].reduce((b, i) => (nn(i, i) > nn(b, b) ? i : b), 0);
      const nk = Math.sqrt(Math.max(0, nn(k, k)));
      const n: V3 = [0, 0, 0];
      for (let j = 0; j < 3; j++) n[j] = j === k ? nk : nk > 0 ? nn(k, j) / nk : 0;
      const sgn = n[0] * a[0] + n[1] * a[1] + n[2] * a[2] < 0 ? -1 : 1;
      a = [n[0] * sgn, n[1] * sgn, n[2] * sgn];
    }
    const l = Math.hypot(...a);
    axis = l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : null;
  }
  if (flip < 0) {
    // 점 대칭(−M이 단위 행렬)은 법선이 아무 쪽이나 된다 — Z 거울 뒤 Z 둘레 180°
    const n: V3 = axis ?? [0, 0, 1];
    const sin = Math.hypot(r(2, 1) - r(1, 2), r(0, 2) - r(2, 0), r(1, 0) - r(0, 1)) / 2;
    const left = axis ? Math.atan2(sin, -c) : Math.PI;
    // 거울 면의 법선은 두 쪽이 같다 — 첫 0 아닌 성분이 양수인 쪽으로 적는다
    const up = (n.find((v) => Math.abs(v) > 1e-9) ?? 1) < 0 ? -1 : 1;
    const mirror: V3 = [n[0] * up + 0, n[1] * up + 0, n[2] * up + 0];
    return { origin: [m[12]!, m[13]!, m[14]!], axis: left > 1e-9 ? [-n[0], -n[1], -n[2]] : null, angleDeg: left > 1e-9 ? (left * 180) / Math.PI : 0, scale, mirror };
  }
  return { origin: [m[12]!, m[13]!, m[14]!], axis, angleDeg: axis ? (angle * 180) / Math.PI : 0, scale };
}

/** 밀도(kg/m³) → "7.85 g/cm³" */
export function densityText(kgm3: number, f: Fmt): string {
  return `${f.num(kgm3 / 1000, Math.max(2, f.decimals))} g/cm³`;
}

/** 속성 한 줄: 이름표·값. kData·vData면 파일에서 읽은 글(번역하지 않는다) */
export interface PropRow {
  k: string;
  v: string;
  kData?: boolean;
  vData?: boolean;
  /** 512차: v가 원래 글과 다르면(경로·밀도 — 조각마다 가두고 자름) 「전체 값 보기」가 보일 원래 글 */
  full?: string;
}

/**
 * 마디 속성 줄. 경로·제품 번호·설명·판·정의·재질·밀도·사용자 속성, 자리면 놓인 위치·회전.
 * count는 같은 제품이 모형에 놓인 수, file은 경로 글의 이름 조각마다 씌울 것(pathText).
 */
export function partRows(path: readonly ProductNode[], f: Fmt, count = 1, file?: (s: string) => string): PropRow[] {
  const node = path[path.length - 1];
  if (!node) return [];
  const rows: PropRow[] = [];
  const data = (k: string, v: string) => rows.push({ k, v, vData: true });
  const l = nodeLabel(node);
  data('이름', l.name);
  if (l.instance) data('자리 이름', l.instance);
  if (path.length > 1) rows.push({ k: '경로', v: pathText(path, file), vData: true, full: pathText(path) });
  if (node.productId && node.productId !== l.name) data('제품 번호', node.productId);
  // 554차: 형상이 다른 파일에 있으면 그 파일(하위 조립째 밖이면 그 조립에 적힌 것). 위치는 글로만 — 링크로 두지 않는다
  for (const x of path.findLast((n) => n.files)?.files ?? []) {
    data('형상이 있는 파일', x.name);
    if (x.at) data('파일 위치', x.at);
  }
  const p = node.props;
  if (p?.description) data('설명', p.description);
  if (p?.version) data('버전', p.version);
  if (p?.definition) data('정의', p.definition);
  if (p?.material) data('재질', p.material);
  // 339차(WCAG 1.3.2): 파일의 밀도 글은 앱 글(수·「g/cm³」·괄호)과 한 칸이라 file로 가둔다 — 전에는 그 글의 덮어쓰기(RLO)가 뒤 「)」를 뒤집었다(말풍선·칸 글)
  if (p?.density) {
    const v = (t?: string) => `${densityText(p.density!, f)}${t ? ` (${t})` : ''}`;
    rows.push({ k: '밀도', v: v(p.densityText && file ? file(p.densityText) : p.densityText), vData: true, full: v(p.densityText) });
  }
  // 이름 없는 속성의 자리 이름은 앱 낱말이라 번역하는 칸(208차 — 파일 글 칸에 두어 다른 언어 화면에서 한국어로 남았다)
  for (const [k, v] of p?.items ?? []) rows.push(k ? { k, v, kData: true, vData: true } : { k: '속성', v, vData: true });
  // 353차(숫자 꼴 ④): 놓인 수는 셈 수 꼴(나무 줄 칩 「×1,008」과 같음)
  if (count > 1) rows.push({ k: '놓인 수', v: `×${fmtCount(count)}`, vData: true });
  if (node.matrix) {
    const pl = placementOf(node.matrix);
    rows.push({ k: '놓인 위치', v: `${f.pt(pl.origin)}${f.unit ? ` ${f.unit}` : ''}`, vData: true });
    if (pl.mirror) rows.push({ k: '거울 자리', v: `면의 법선 ${f.dir(pl.mirror)}` });
    // 394차(NC 386차 꼴): 축은 각이 1e-9 rad를 넘을 때만 — 설정 자리로 반올림해 「0°」이던 작은 각(셈 잡음 행렬 포함)은 첫 유효 자리까지
    rows.push(pl.axis ? { k: '회전', v: `${f.posNum(pl.angleDeg)}° · 축 ${f.dir(pl.axis)}` } : { k: '회전', v: '없음' });
    // 391차(NC 382·383차 꼴): 배율은 파일 값 — 소수 6자리로 반올림하던 때는 줄이 보이는(1과 1e-9 넘게 다른) 1.0000001이 「1」, 4e-7이 「0」이었다.
    // 유효 10자리(해석기 PMI·속성 값 글과 같은 자리 — 셈 잡음은 걸러짐), 화면 언어 꼴
    if (Math.abs(pl.scale - 1) > 1e-9) rows.push({ k: '배율', v: pl.scale.toLocaleString(f.locale, { maximumSignificantDigits: 10 }), vData: true });
  }
  return rows;
}
