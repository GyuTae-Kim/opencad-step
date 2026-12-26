/**
 * 부품 겉모습(순수, DOM 없음): 부품별 불투명도, 격리의 "나머지 흐리게", 부품 색 구분, 분해 보기를
 * 그물마다 코어 묶음 겉모습(바뀐 묶음만 한 목록으로 Viewer3d.setItemLooks — 불투명도·고르기·색·행렬)으로 바꾼다.
 *
 * - 불투명도: 사용자가 정한 값(0~1). 흐리게 하는 중이면 초점 밖 항목은 DIM_ALPHA로 흐리게 하고 고르기에서 뺀다
 * - 부품 색: 같은 제품(이름·제품 번호)은 같은 색 — 골든 각으로 색상환을 돈다(조립의 같은 부품을 알아보게)
 * - 분해: 묶음마다 옮길 양을 받아 이동 행렬로 건다(양은 분해 조각 explode.ts가 조립 단계별·한꺼번에로 구한다 — 첫 화면 JS 밖)
 * 코어는 setScene마다 겉모습을 모두 풀므로 앱이 새 장면에 다시 건다(applyLooks — 바뀐 묶음만 putLooks로).
 * 66차: 뷰어 조각(viewerkit.ts)에만 든다 — 앱은 뷰어를 만들 때 LookSync를 조각에서 만든다(겉모습은 뷰어가 있어야 건다). 반투명 보기 판정은 doc.ts
 */
import type { ItemLookInput, Pick3d, Viewer3d } from 'opencad-viewer3d';
import type { LineSet3d, Mesh3d, PointSet3d, Rgba } from 'opencad-viewer3d/types';

/** 겉모습을 거는 묶음(그물·선·점) */
export type LookItem = Mesh3d | LineSet3d | PointSet3d;
import { isFileHiddenId, type ProductNode, type StepDoc } from './doc';
import { seatCount, seatsOf } from './seats';
import type { Visibility } from './visibility';

/** 550차: 파일이 숨겨(INVISIBILITY) 그리지 않은 형상의 이름표(나무 칩 · 눈 말풍선, 정보 탭 줄) */
export const FILE_HIDDEN = '파일이 숨긴 형상(INVISIBILITY)';
/**
 * 550차: 고른 마디(없으면 모형)에 숨긴 형상이 있다는 안내(속성 탭 · 「모두 보이기」 알림). 551차: 간섭 검사 결과 · 내보내기 알림 · 면을 찾지 못한 의미 PMI에도
 * 같은 글 — 전에는 그 셋이 숨긴 부품을 빼고도 말하지 않았다
 */
export const FILE_HIDDEN_NOTE = '파일이 숨긴 형상(INVISIBILITY)이 있습니다 — 3D에 그리지 않고 물리 속성 · 간섭 검사 · 내보내기에서도 뺐습니다.';
/** 551차: 그 형상도 그린 문서(「숨긴 형상도 보이기」 — app.ts showFileHidden)의 안내 */
export const FILE_SHOWN_NOTE = '파일이 숨긴 형상(INVISIBILITY)도 보이는 중입니다 — 물리 속성 · 간섭 검사 · 내보내기에도 듭니다.';
/** 551차: 숨긴 형상도 그려 다시 해석하는 단추 */
export const SHOW_FILE_HIDDEN = '숨긴 형상도 보이기';
/** 550차: 마디들과 그 아래에서 파일이 숨긴 입체 · 면 형상 수(StepProductNode.hidden의 합 — 선 형상만 숨겼으면 0), 숨긴 것이 없으면 null */
export function fileHidden(nodes: readonly ProductNode[]): number | null {
  let sum: number | null = null;
  for (const n of nodes) for (const v of [n.hidden, fileHidden(n.children)]) if (typeof v === 'number') sum = (sum ?? 0) + v;
  return sum;
}

/** 551차: 마디들 아래에 파일이 숨겨 그리지 않은 형상이 있으면 안내 글, 없거나 그것도 그린 문서면 null */
export const fileHiddenNote = (d: Pick<StepDoc, 'hiddenShown' | 'products'>, nodes: readonly ProductNode[] = d.products): string | null => (d.hiddenShown || fileHidden(nodes) === null ? null : FILE_HIDDEN_NOTE);

/** 554차: 형상이 다른 파일에 있는 부품(StepProductNode.files)의 이름표(나무 칩 · 눈 말풍선)와 안내 */
export const OUTSIDE_LABEL = '형상이 다른 파일에 있음';
export const OUTSIDE_NOTE = '형상이 다른 파일에 있는 부품이 있습니다 — 3D에 없고 물리 속성 · 간섭 검사 · 내보내기에도 들지 않습니다.';
/** 마디들과 그 아래에 형상이 다른 파일에 있는 부품이 있는지 */
export const outside = (nodes: readonly ProductNode[]): boolean => nodes.some((n) => !!n.files || outside(n.children));

/** 556차: 마디들 아래의 부품이 형상을 둔 다른 파일 이름들(되풀이 없이) */
export const outsideFiles = (nodes: readonly ProductNode[]): string[] => [...new Set(nodes.flatMap((n) => [...(n.files ?? []).map((x) => x.name), ...outsideFiles(n.children)]))];

/** 554차: 마디들 아래에서 3D · 물리 속성 · 간섭 검사 · 내보내기에 들지 않은 것의 안내들(파일이 숨긴 형상 · 다른 파일에 있는 형상) */
export const leftOut = (d: Pick<StepDoc, 'hiddenShown' | 'products'>, nodes: readonly ProductNode[] = d.products): string[] => {
  const gone = fileHiddenNote(d, nodes);
  return [...(gone ? [gone] : []), ...(outside(nodes) ? [OUTSIDE_NOTE] : [])];
};

/** 551차: 장면에서 그런 묶음의 id 모두 */
export const fileHiddenIds = (s: { meshes: readonly { id: string }[]; lines: readonly { id: string }[]; points?: readonly { id: string }[] }): string[] =>
  [...s.meshes, ...s.lines, ...(s.points ?? [])].map((x) => x.id).filter(isFileHiddenId);

/** 흐리게 할 때 불투명도 */
export const DIM_ALPHA = 0.12;
/** 불투명도 메뉴 값 */
export const OPACITY_STEPS = [1, 0.75, 0.5, 0.25, 0.1] as const;

/** 그물 하나의 겉모습(null = 바꾸지 않음) */
export interface Look {
  alpha: number | null;
  pickable: boolean;
  color: Rgba | null;
  matrix: number[] | null;
}

export interface LookInput {
  /** 장면의 모든 묶음(그물·선·점) */
  items: readonly LookItem[];
  products: readonly ProductNode[];
  /** 사용자가 정한 불투명도(그물 id → 0~1) */
  opacity: ReadonlyMap<string, number>;
  /** 흐리게 하는 중이면 초점 항목(그 밖은 흐리게) */
  dim: ReadonlySet<string> | null;
  partColors: boolean;
  /** 분해 보기로 옮길 양(묶음 id → 세계 이동, 없으면 제자리 — explode.ts explodeMoves) */
  moves?: ReadonlyMap<string, readonly [number, number, number]>;
  /** 597차: 움직여 본 부품의 자세(묶음 id → 열 우선 4×4)와, 걸린 부품에 입힐 색(moveview.ts) */
  poses?: ReadonlyMap<string, readonly number[]>;
  tint?: ReadonlyMap<string, Rgba>;
  /** 부품 색·분해에서 빼는 묶음(표현 PMI — 불투명도·흐리게만 따른다) */
  fixed?: ReadonlySet<string>;
  /** 부품 색 표를 미리 구했으면(partColorMap — LookSync가 묶음·나무가 같으면 다시 쓴다, 566차: 앞 판과 견주기의 갈래 색). partColors일 때만 본다 */
  colors?: ReadonlyMap<string, Rgba>;
}

/** 색상환 i번째 부품 색(골든 각, 채도·밝기 고정) */
export function partColor(i: number): Rgba {
  const h = ((i * 137.508) % 360) / 360;
  const s = 0.55;
  const l = 0.58;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [ch(h + 1 / 3), ch(h), ch(h - 1 / 3), 1];
}

/** 부품 자리(그물·선이 놓인 나무 마디)마다 묶음 id와 제품 열쇠. 나무에 없는 묶음은 하나씩 */
export function partPlacements(items: readonly Pick<LookItem, 'id'>[], products: readonly ProductNode[]): { ids: string[]; product: string }[] {
  const out: { ids: string[]; product: string }[] = [];
  const seen = new Set<string>();
  const known = new Set(items.map((m) => m.id));
  const walk = (list: readonly ProductNode[]) => {
    for (const n of list) {
      const ids = [...n.meshIds, ...(n.lineIds ?? [])].filter((id) => known.has(id) && !seen.has(id));
      if (ids.length) {
        for (const id of ids) seen.add(id);
        out.push({ ids, product: `${n.productId}\u0000${n.name}` });
      }
      walk(n.children);
    }
  };
  walk(products);
  for (const m of items) if (!seen.has(m.id)) out.push({ ids: [m.id], product: `\u0001${m.id}` });
  return out;
}

/** 부품 색 표(묶음 id → 부품 색 — 같은 제품은 같은 색, 부품 색에서 빼는 묶음은 없다) */
export function partColorMap(items: readonly Pick<LookItem, 'id'>[], products: readonly ProductNode[], fixed?: ReadonlySet<string>): Map<string, Rgba> {
  const colorOf = new Map<string, Rgba>();
  const productIndex = new Map<string, number>();
  for (const pl of partPlacements(fixed?.size ? items.filter((x) => !fixed.has(x.id)) : items, products)) {
    let i = productIndex.get(pl.product);
    if (i === undefined) productIndex.set(pl.product, (i = productIndex.size));
    const c = partColor(i);
    for (const id of pl.ids) colorOf.set(id, c);
  }
  return colorOf;
}

/** 앞 겉모습 p가 이 값들과 같은지(색은 성분마다, 행렬은 옮길 양 셋 — desiredLooks가 p를 그대로 다시 쓴다) */
function sameLook(p: Look, alpha: number | null, pickable: boolean, color: Rgba | null, d: readonly [number, number, number] | undefined, full: readonly number[] | undefined): boolean {
  if (p.alpha !== alpha || p.pickable !== pickable) return false;
  const c = p.color;
  if (c !== color && (!c || !color || c[0] !== color[0] || c[1] !== color[1] || c[2] !== color[2] || c[3] !== color[3])) return false;
  const m = p.matrix;
  if (full) return !!m && full.every((v, i) => v === m[i]);
  return d ? !!m && m[12] === d[0] && m[13] === d[1] && m[14] === d[2] : !m;
}

/**
 * 그물마다 겉모습(바꿀 것이 없는 그물은 빠진다). prev(지난 결과)를 주면 값이 같은 묶음은 그 겉모습 객체를 그대로 넣는다 —
 * 바뀐 묶음만 겉모습(행렬 배열)을 새로 만들고, putLooks는 같은 객체면 열쇠를 다시 셈하지 않는다(37차 — 끌기 한 번에 부품 하나만 바뀐다)
 */
export function desiredLooks(inp: LookInput, prev?: ReadonlyMap<string, Look> | null): Map<string, Look> {
  const out = new Map<string, Look>();
  const colorOf = inp.partColors ? (inp.colors ?? partColorMap(inp.items, inp.products, inp.fixed)) : null;
  for (const m of inp.items) {
    const id = m.id;
    const user = inp.opacity.get(id);
    const dimmed = !!inp.dim && !inp.dim.has(id);
    const alpha = dimmed ? Math.min(DIM_ALPHA, user ?? 1) : user !== undefined && user < 1 ? user : null;
    const color = inp.tint?.get(id) ?? colorOf?.get(id) ?? null;
    const d = inp.fixed?.has(id) ? undefined : inp.moves?.get(id);
    const full = inp.fixed?.has(id) ? undefined : inp.poses?.get(id);
    if (alpha === null && !color && !d && !full) continue;
    const pickable = !dimmed;
    const p = prev?.get(id);
    out.set(id, p && sameLook(p, alpha, pickable, color, d, full) ? p : { alpha, pickable, color, matrix: full ? [...full] : d ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d[0], d[1], d[2], 1] : null });
  }
  return out;
}

/** 반투명 보기인지(66차 — doc.ts로 옮겼다: 첫 화면은 그것만 쓰고 이 모듈은 뷰어 조각에. 같은 함수를 다시 내보낸다) */
export { translucentView } from './doc';

/** 겉모습 비교 열쇠(같으면 코어에 다시 넘기지 않는다) */
export function lookKey(l: Look): string {
  return `${l.alpha ?? ''}|${l.pickable ? 1 : 0}|${l.color ? l.color.map((x) => x.toFixed(4)).join(',') : ''}|${l.matrix ? l.matrix.slice(l.matrix[0] === 1 && l.matrix[5] === 1 ? 12 : 0, 15).map((x) => x.toPrecision(9)).join(',') : ''}`;
}

/** 코어에 건 겉모습(묶음 id → 건 겉모습 객체와 그 열쇠 — putLooks가 고친다) */
export type AppliedLooks = Map<string, { look: Look; key: string }>;

/**
 * 원하는 겉모습(want)을 코어에 건다 — 바뀐 묶음만(applied, 여기서 고친다) 한 목록으로(코어 0.33.0 setItemLooks —
 * 묶음마다 setItemOpacity·setItemColor·setItemMatrix를 부른 것과 같은 결과, 그림자·고르기 목록은 한 번만 버리고 행렬을 바꾼 묶음만 범위를 다시 센다).
 * 바뀌었는지는 겉모습 열쇠(lookKey)로 가른다 — 건 겉모습 객체 그대로면(desiredLooks의 prev) 열쇠를 셈하지 않는다.
 * want에 없는 묶음은 불투명도·색·행렬을 되돌린다(필드 null — 앱이 걸지 않는 겉모습은 건드리지 않는다). 건 묶음 수를 돌려준다
 */
export function putLooks(v: Pick<Viewer3d, 'setItemLooks'>, applied: AppliedLooks, want: ReadonlyMap<string, Look>): number {
  const list: [string, ItemLookInput][] = [];
  for (const id of applied.keys())
    if (!want.has(id)) {
      list.push([id, { opacity: null, color: null, matrix: null }]);
      applied.delete(id);
    }
  for (const [id, l] of want) {
    const a = applied.get(id);
    if (a?.look === l) continue;
    const key = lookKey(l);
    if (a?.key === key) {
      a.look = l;
      continue;
    }
    list.push([id, { opacity: l.alpha, pickable: l.pickable, color: l.color, matrix: l.matrix }]);
    applied.set(id, { look: l, key });
  }
  if (list.length) v.setItemLooks(list);
  return list.length;
}

/** LookSync에 묶음·나무가 같은지(부품 색 표를 다시 쓸지 — 앱은 부를 때마다 묶음 목록을 새로 만든다) */
function sameItems(a: readonly LookItem[], b: readonly LookItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * 앱 하나의 겉모습 걸기(37차): 지난 원하는 겉모습을 다시 써서(desiredLooks prev) 바뀐 묶음만 겉모습·열쇠를 새로 만들고 코어에 한 목록으로 건다.
 * 부품 색 표는 묶음·나무·빼는 묶음이 같으면 다시 쓴다. 분해 이동 표(moves)는 물을 때 만든다. 코어가 겉모습을 모두 푸는 새 장면에서는 clear
 */
export class LookSync {
  private readonly applied: AppliedLooks = new Map();
  private want: ReadonlyMap<string, Look> = new Map();
  private colors: { items: readonly LookItem[]; products: readonly ProductNode[]; fixed: ReadonlySet<string> | undefined; map: Map<string, Rgba> } | null = null;
  private moveMap: Map<string, [number, number, number]> | null = null;

  /** 건 것을 모두 잊는다(새 장면 — 코어가 이미 풀었다) */
  clear(): void {
    this.applied.clear();
    this.want = new Map();
    this.colors = null;
    this.moveMap = null;
  }

  /** 움직여 본 묶음(분해로 옮긴 것이 아니다) */
  private poses: LookInput['poses'];

  /** 원하는 겉모습을 구해 바뀐 묶음만 건다. 건 묶음 수 */
  apply(v: Pick<Viewer3d, 'setItemLooks'>, inp: LookInput): number {
    let colors: ReadonlyMap<string, Rgba> | undefined;
    if (inp.partColors && !inp.colors) {
      const c = this.colors;
      if (c && c.products === inp.products && c.fixed === inp.fixed && sameItems(c.items, inp.items)) colors = c.map;
      else this.colors = { items: inp.items, products: inp.products, fixed: inp.fixed, map: (colors = partColorMap(inp.items, inp.products, inp.fixed)) };
    }
    this.want = desiredLooks(colors ? { ...inp, colors } : inp, this.want);
    this.moveMap = null;
    this.poses = inp.poses;
    return putLooks(v, this.applied, this.want);
  }

  /** 분해로 옮긴 양(묶음 id → 세계 이동 — 행렬을 건 묶음만) */
  moves(): ReadonlyMap<string, readonly [number, number, number]> {
    if (!this.moveMap) {
      this.moveMap = new Map();
      for (const [id, l] of this.want) if (l.matrix && !this.poses?.has(id)) this.moveMap.set(id, [l.matrix[12]!, l.matrix[13]!, l.matrix[14]!]);
    }
    return this.moveMap;
  }

  /** 545차: 누른 것의 점을 제자리로(분해로 옮겨 그린 만큼 뺌 — 아래 띠의 「점」이 같은 띠의 중심 · 축 위 점 · 끝점과 같은 자리의 좌표가 되게) */
  atRest(p: Pick3d): Pick3d {
    const m = this.moves().get(p.id);
    return m ? { ...p, point: [p.point[0] - m[0], p.point[1] - m[1], p.point[2] - m[2]] } : p;
  }
}

/** 512차: 「부품별 보이기」 줄 — 같은 이름 부품(해석기가 단 group)의 항목과 켜짐(visible = 하나라도, mixed = 일부만) */
export interface PartGroup {
  name: string;
  /** 놓인 자리의 수(580차 — 몸체가 여럿인 부품도 하나) */
  count: number;
  visible: boolean;
  mixed?: boolean;
  ids: readonly string[];
}

/** 부품별 보이기 줄(처음 나온 차례 — 코어 groups()와 같음). 켜짐은 문서의 보이기 상태(visibility.ts on)에서 — 눈·「숨기기」·격리와 같은 상태다 */
export function partGroups(scene: { meshes: readonly Grouped[]; lines: readonly Grouped[]; points?: readonly Grouped[] }, vis: { on(id: string): boolean }, products: readonly ProductNode[]): PartGroup[] {
  const out = new Map<string, string[]>();
  for (const x of [...scene.meshes, ...scene.lines, ...(scene.points ?? [])]) {
    if (x.group === undefined) continue;
    const ids = out.get(x.group);
    if (ids) ids.push(x.id);
    else out.set(x.group, [x.id]);
  }
  const seats = seatsOf(products);
  return [...out].map(([name, ids]) => {
    const n = ids.filter((id) => vis.on(id)).length;
    return { name, count: seatCount(products, ids, seats), visible: n > 0, mixed: n > 0 && n < ids.length, ids };
  });
}
type Grouped = { id: string; group?: string };

/** 513차: 레이어 여럿에 든 형상의 규칙(레이어 탭 안내 줄·알림 — visibility.ts 머리) */
export const MANY_LAYERS = '여러 레이어에 든 형상은 그 레이어가 모두 켜져 있어야 보입니다.';

/**
 * 512차: 켠 뒤에도 보이지 않는 것이 있으면 그 까닭 글(없으면 null). layer가 없으면 켠 항목(ids, 없으면 장면 모두) 가운데 레이어로 꺼진 것이 있는지,
 * 550차: 모두 보이기(ids 없음)면 파일이 숨긴 형상(products)도. layer(null = 모두 켜기)면 켠 레이어의 것이 하나도 보이지 않는지(숨김·격리·PMI 끔). 513차: 켠 레이어의 것 가운데 꺼진 다른 레이어에도 들어 보이지 않는 것이 있으면 그 규칙(MANY_LAYERS)
 */
export function hiddenNote(vis: Pick<Visibility, 'hiddenBy' | 'visible' | 'layers'>, scene: Parameters<typeof putVisibility>[2], ids?: readonly string[] | null, layer?: number | null, products: readonly ProductNode[] = []): string | null {
  const all = ids ?? [...scene.meshes, ...scene.lines, ...(scene.points ?? [])].map((x) => x.id);
  if (layer === undefined)
    return all.some((id) => vis.hiddenBy(id) === 'layer') ? '레이어가 꺼져 있어 보이지 않는 형상이 있습니다 — 레이어 탭에서 켜십시오.' : !ids && fileHidden(products) !== null ? FILE_HIDDEN_NOTE : null;
  const own = all.filter((id) => layer === null || vis.layers(id).includes(layer));
  if (own.some((id) => vis.hiddenBy(id) === 'layer')) return MANY_LAYERS;
  return own.length && !own.some((id) => vis.visible(id)) ? '켠 레이어의 형상을 숨겼거나 격리해 보이지 않습니다 — 모델 트리의 「모두 보이기」(PMI는 PMI 탭)로 보이십시오.' : null;
}

/**
 * 문서의 보이기(visibility.ts — 나무 눈 단추·레이어·PMI·격리를 함께 따진 값)를 뷰어 묶음에 건다(ids를 주면 그것만, 없으면 장면의 그물·선·점 모두).
 * 숨길 묶음은 늘 다시 건다(코어 0.64.0부터 같은 값이면 아무것도 하지 않는다), 보일 묶음은 뷰어와 다를 때만.
 * 106차: 앱 입구 applyVisibility에서 옮겼다(뷰어가 있어야 건다 — 첫 화면 JS 밖)
 */
export function putVisibility(
  v: Pick<Viewer3d, 'isVisible' | 'setItemVisible'>,
  vis: { visible(id: string): boolean },
  scene: { meshes: readonly { id: string }[]; lines: readonly { id: string }[]; points?: readonly { id: string }[] },
  ids?: readonly string[],
): void {
  const set = (id: string): void => {
    const on = vis.visible(id);
    if (v.isVisible(id) !== on || !on) v.setItemVisible(id, on);
  };
  if (ids) for (const id of ids) set(id);
  else {
    for (const m of scene.meshes) set(m.id);
    for (const l of scene.lines) set(l.id);
    for (const p of scene.points ?? []) set(p.id);
  }
}
