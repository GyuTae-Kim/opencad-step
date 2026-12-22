/**
 * 색: STYLED_ITEM·OVER_RIDING_STYLED_ITEM → PRESENTATION_STYLE_ASSIGNMENT → SURFACE_STYLE_USAGE → SURFACE_SIDE_STYLE
 * → SURFACE_STYLE_FILL_AREA → FILL_AREA_STYLE → FILL_AREA_STYLE_COLOUR → COLOUR_RGB·DRAUGHTING_PRE_DEFINED_COLOUR,
 * 투명도는 SURFACE_STYLE_RENDERING_WITH_PROPERTIES → SURFACE_STYLE_TRANSPARENT.
 * 면 색이 없을 때 CURVE_STYLE 색은 쓰지 않는다(선 색 — 곡선·와이어프레임·PMI 선 색으로 따로 모은다).
 * CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM은 항목 전체 색이 아니라 style_context가 가리키는 자리(인스턴스)에서만 쓰도록
 * contextColors로 따로 넘긴다(해석기가 조립 길을 따라가며 맞춘다).
 */
import type { Rgba } from 'opencad-viewer3d/types';
import { enumOf, num, refId, refList, text, type StepFile } from './part21';

/**
 * 미리 정한 색 이름(파일 글을 소문자로) → RGB. 347차: 빈 원형(Object.create(null)) — `{}`였을 때 이름이 'constructor'·'__proto__'면
 * 물려받은 Object 함수·Object.prototype을 색으로 돌려줘 메시·선 색이 [undefined ×3, 1](코어가 「잘못된 색」으로 고쳐 그리고 연 뒤 경고)이었다
 */
const PREDEFINED: Record<string, [number, number, number]> = Object.assign(Object.create(null), {
  red: [1, 0, 0],
  green: [0, 1, 0],
  blue: [0, 0, 1],
  yellow: [1, 1, 0],
  magenta: [1, 0, 1],
  cyan: [0, 1, 1],
  black: [0, 0, 0],
  white: [1, 1, 1],
});

/** 앞면(+) · 뒷면(−) 색(rgb) */
export type SideColors = readonly [front: readonly [number, number, number], back: readonly [number, number, number]];

export interface StyleInfo {
  /** 대상 개체(면·껍질·입체·사상 항목 등) → 색 */
  colors: Map<number, Rgba>;
  /**
   * 540차: 앞면(곡면 법선 쪽 — SURFACE_STYLE_USAGE의 surface_side positive)과 뒷면(negative) 색이 다른 대상 → [앞면 색, 뒷면 색].
   * 두 쪽이 같거나 한쪽만 적힌 대상은 없다(colors 하나로 그린다). 투명도는 colors의 것
   */
  sides: Map<number, SideColors>;
  /** 숨김(INVISIBILITY) 대상 — 표현이면 그 아래 모두(scene.ts) */
  hidden: Set<number>;
  /** 549차: 숨긴 자리별 덮어쓰기(INVISIBILITY → CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM) — item을 context가 가리키는 자리에서만 숨긴다 */
  contextHidden: Pick<ContextColor, 'item' | 'context'>[];
  /** 대상 개체 → 선 색(CURVE_STYLE). 곡선·와이어프레임 형상에 쓴다 */
  curveColors: Map<number, Rgba>;
  /** 양식 배정(PRESENTATION_STYLE_ASSIGNMENT 등) 번호들 → 선 색(없으면 면 색). PMI 주석처럼 양식이 붙은 항목에 직접 쓴다 */
  curveColorOf(styleIds: readonly number[]): Rgba | undefined;
  /**
   * 자리별 색 덮어쓰기(CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM). item은 표현(그 아래 모두) 또는 형상 항목,
   * context는 그 자리로 가는 길의 개체들(NEXT_ASSEMBLY_USAGE_OCCURRENCE·REPRESENTATION_RELATIONSHIP·MAPPED_ITEM 등)이다.
   * 해석기(scene.ts)는 지금 따라가는 길에 context가 모두 있을 때만 그 자리의 그물에 색을 칠한다.
   */
  contextColors: ContextColor[];
}

/** 자리별 색 덮어쓰기 하나 */
export interface ContextColor {
  item: number;
  context: number[];
  /** 덮어쓸 색(투명도만 바꾸면 null) */
  color: Rgba | null;
  alpha: number;
  /** 553차: 덮어쓴 자리별 덮어쓰기 사슬의 길이(클수록 앞선다) */
  rank: number;
  /** 554차: 앞면 · 뒷면(SURFACE_STYLE_USAGE의 쪽)을 달리 적었을 때만 — 적지 않은 쪽은 null(그대로 둔다) */
  sides?: readonly [front: SideStyle | null, back: SideStyle | null];
}

/** 한쪽에 덮어쓴 것(투명도만 바꾸면 color null) */
export interface SideStyle {
  color: Rgba | null;
  alpha: number;
}

/**
 * 덮어쓰기 둘을 겹친다: 색 없이 투명도만 덮어쓴 것(top)은 그 아래 덮어쓰기(low)의 색 위에(553차 — 전에는 자리별 색까지 파일 색으로 되돌렸다).
 * 554차: 한쪽만 적은 것은 적지 않은 쪽을 아래 것에서 받는다
 */
export function overColor(top: ContextColor | undefined, low: ContextColor | undefined): ContextColor | undefined {
  if (!top || !low) return top ?? low;
  const put = <T extends SideStyle>(t: T, l: SideStyle): T => (l.color && !t.color ? { ...t, color: l.color, alpha: Math.min(t.alpha, l.alpha) } : t);
  const out = put(top, low);
  if (!top.sides && !low.sides) return out;
  const both = (c: ContextColor): readonly (SideStyle | null)[] => c.sides ?? [c, c];
  const side = (k: 0 | 1): SideStyle | null => {
    const t = both(top)[k]!;
    const l = both(low)[k]!;
    return t && l ? put({ color: t.color, alpha: t.alpha }, l) : (t ?? l);
  };
  return { ...out, sides: [side(0), side(1)] };
}

export function readStyles(f: StepFile): StyleInfo {
  const colors = new Map<number, Rgba>();
  const sides = new Map<number, SideColors>();
  const hidden = new Set<number>();
  const curveColors = new Map<number, Rgba>();
  const colourCache = new Map<number, [number, number, number] | null>();
  const colour = (id: number): [number, number, number] | null => {
    const hit = colourCache.get(id);
    if (hit !== undefined) return hit;
    const e = f.get(id);
    let c: [number, number, number] | null = null;
    if (e) {
      if (e.type === 'COLOUR_RGB') {
        let r = num(e.args[1], 0);
        let g = num(e.args[2], 0);
        let b = num(e.args[3], 0);
        if (r > 1 || g > 1 || b > 1) {
          r /= 255;
          g /= 255;
          b /= 255;
        }
        c = [clamp01(r), clamp01(g), clamp01(b)];
      } else if (e.type === 'DRAUGHTING_PRE_DEFINED_COLOUR' || e.type === 'PRE_DEFINED_COLOUR') {
        c = PREDEFINED[text(e.args[0]).toLowerCase()] ?? null;
      }
    }
    colourCache.set(id, c);
    return c;
  };
  // 표현 양식 하나에서 면 색·투명도
  type StyleOut = { rgb: [number, number, number] | null; alpha: number; curve: [number, number, number] | null; pos?: [number, number, number]; neg?: [number, number, number]; posA?: number; negA?: number };
  /**
   * 양식 개체 → 결과(한 번만 구한다). 구하는 중인 개체는 빈 결과로 먼저 적어 두어 순환 참조를 끊는다 — 깨진 파일에서
   * 양식 목록이 서로를 가리키면 깊이 8까지 목록 길이의 거듭제곱만큼 되풀이해 멈췄다(57차 퍼징). 실제 파일의 양식 사슬은 순환이 없고
   * 깊이 8 안이라 결과가 같다
   */
  const styleMemo = new Map<number, StyleOut>();
  const surfaceStyle = (id: number, depth = 0): StyleOut => {
    const hit = styleMemo.get(id);
    if (hit) return hit;
    const out: StyleOut = { rgb: null, alpha: 1, curve: null };
    if (depth > 8) return out;
    const e = f.get(id);
    if (!e) return out;
    styleMemo.set(id, { rgb: null, alpha: 1, curve: null });
    const merge = (o: StyleOut) => {
      if (o.rgb && !out.rgb) out.rgb = o.rgb;
      if (o.alpha < 1) out.alpha = Math.min(out.alpha, o.alpha);
      if (o.curve && !out.curve) out.curve = o.curve;
      if (o.pos) out.pos ??= o.pos;
      if (o.neg) out.neg ??= o.neg;
      if (o.posA !== undefined) out.posA = Math.min(out.posA ?? 1, o.posA);
      if (o.negA !== undefined) out.negA = Math.min(out.negA ?? 1, o.negA);
    };
    switch (e.type) {
      case 'PRESENTATION_STYLE_ASSIGNMENT':
      case 'PRESENTATION_STYLE_BY_CONTEXT':
        for (const s of refList(e.args[0])) merge(surfaceStyle(s, depth + 1));
        break;
      case 'SURFACE_STYLE_USAGE': {
        const st = surfaceStyle(refId(e.args[1]), depth + 1);
        const side = enumOf(e.args[0]);
        merge({ ...st, ...(side !== 'NEGATIVE' ? { pos: st.rgb ?? undefined, posA: st.alpha } : {}), ...(side !== 'POSITIVE' ? { neg: st.rgb ?? undefined, negA: st.alpha } : {}) });
        break;
      }
      case 'SURFACE_SIDE_STYLE':
        for (const s of refList(e.args[1])) merge(surfaceStyle(s, depth + 1));
        break;
      case 'SURFACE_STYLE_FILL_AREA':
        merge(surfaceStyle(refId(e.args[0]), depth + 1));
        break;
      case 'FILL_AREA_STYLE':
        for (const s of refList(e.args[1])) merge(surfaceStyle(s, depth + 1));
        break;
      case 'FILL_AREA_STYLE_COLOUR':
        out.rgb = colour(refId(e.args[1]));
        break;
      case 'CURVE_STYLE':
        // (name, curve_font, curve_width, curve_colour)
        out.curve = colour(refId(e.args[3]));
        break;
      // 543차: 글 주석(ANNOTATION_TEXT_OCCURRENCE)의 색 — text_style.character_appearance → text_style_for_defined_font.text_colour(ISO 10303-46). 전에는 읽지 않아
      // 파일이 정한 글 색 대신 앱의 기본 선 색으로 그렸다(예제의 「DEBURR ALL EDGES 0.2」 — 치수 선은 빨강인데 글만 어두운 색)
      case 'TEXT_STYLE':
      case 'TEXT_STYLE_WITH_BOX_CHARACTERISTICS':
      case 'TEXT_STYLE_WITH_MIRROR':
      case 'TEXT_STYLE_WITH_SPACING':
        merge(surfaceStyle(refId(e.args[1]), depth + 1));
        break;
      case 'TEXT_STYLE_FOR_DEFINED_FONT':
        out.curve = colour(refId(e.args[0]));
        break;
      case 'SURFACE_STYLE_RENDERING':
      case 'SURFACE_STYLE_RENDERING_WITH_PROPERTIES': {
        const c = colour(refId(e.args[1]));
        if (c) out.rgb = c;
        for (const pid of refList(e.args[2])) {
          const p = f.get(pid);
          if (p && p.type === 'SURFACE_STYLE_TRANSPARENT') out.alpha = clamp01(1 - num(p.args[0], 0));
        }
        break;
      }
      default:
        break;
    }
    styleMemo.set(id, out);
    return out;
  };
  const styleOf = (styleIds: readonly number[]) => {
    let rgb: [number, number, number] | null = null;
    let alpha = 1;
    let curve: [number, number, number] | null = null;
    let pos: [number, number, number] | undefined;
    let neg: [number, number, number] | undefined;
    let posA: number | undefined;
    let negA: number | undefined;
    for (const s of styleIds) {
      const st = surfaceStyle(s);
      if (st.posA !== undefined) posA = Math.min(posA ?? 1, st.posA);
      if (st.negA !== undefined) negA = Math.min(negA ?? 1, st.negA);
      pos ??= st.pos;
      neg ??= st.neg;
      if (st.rgb && !rgb) rgb = st.rgb;
      if (st.curve && !curve) curve = st.curve;
      alpha = Math.min(alpha, st.alpha);
    }
    return { rgb, alpha, curve, pos, neg, posA, negA };
  };
  const apply = (ids: readonly number[], overriding = false) => {
    for (const id of ids) {
      const e = f.get(id);
      if (!e || e.parts) continue;
      const item = refId(e.args[2]);
      if (!item) continue;
      const st = styleOf(refList(e.args[1]));
      const { alpha, curve } = st;
      // 554차: 두 쪽 색이 다른 곡면의 한쪽만 덮어썼으면 다른 쪽은 그대로 — 전에는 앞면만 덮은 양식이 뒷면까지 바꿨다
      const was = overriding ? sides.get(item) : undefined;
      const pos = st.pos ?? was?.[0];
      const neg = st.neg ?? was?.[1];
      const rgb = was && !st.pos && st.rgb ? was[0] : st.rgb;
      if (curve) curveColors.set(item, [curve[0], curve[1], curve[2], 1]);
      if (rgb) {
        colors.set(item, [rgb[0], rgb[1], rgb[2], alpha]);
        if (pos && neg && pos.some((v, k) => v !== neg[k])) sides.set(item, [pos, neg]);
        else sides.delete(item);
      } else if (alpha < 1) {
        const prev = colors.get(item);
        if (prev) colors.set(item, [prev[0], prev[1], prev[2], alpha]);
      }
    }
  };
  apply(f.idsOfType('STYLED_ITEM'));
  // 518차: 덮어쓰기는 덮어쓴 양식 항목(over_ridden_style) 뒤에 — 덮어쓴 것이 또 덮어쓰기면 그 사슬 차례대로(ISO 10303-46 over_riding_styled_item),
  // 파일의 개체 차례 · 번호와 상관없이. 전에는 파일 차례대로 걸어, 덮어쓴 것을 다시 덮어쓴 항목이 앞에 적히면 가운데 색이 남았다(같은 뜻 다른 꼴 — samemeaning513 ⑨)
  const rank = new Map<number, number>();
  const rankOf = (id: number): number => {
    const path: number[] = [];
    const onPath = new Set<number>();
    let x = id;
    let base = 0;
    for (;;) {
      const known = rank.get(x);
      if (known !== undefined) {
        base = known;
        break;
      }
      const e = f.get(x);
      // 사슬 끝(덮어쓰기가 아닌 양식 항목 · 없는 번호)이나 깨진 파일의 순환은 0
      if (!e || e.parts || e.type !== 'OVER_RIDING_STYLED_ITEM' || onPath.has(x)) break;
      path.push(x);
      onPath.add(x);
      x = refId(e.args[3]);
    }
    for (let i = path.length - 1; i >= 0; i--) rank.set(path[i]!, ++base);
    return rank.get(id) ?? 0;
  };
  // 같은 차례끼리는 파일 차례 그대로(안정 정렬)
  apply([...f.idsOfType('OVER_RIDING_STYLED_ITEM')].sort((a, b) => rankOf(a) - rankOf(b)), true);
  // 자리(인스턴스)별 덮어쓰기: (이름, 양식, 항목, 덮어쓸 양식, style_context) — 항목 전체가 아니라 그 자리에서만 쓴다
  const contextColors: ContextColor[] = [];
  for (const id of f.idsOfType('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM')) {
    const e = f.get(id);
    if (!e || e.parts) continue;
    const item = refId(e.args[2]);
    const context = refList(e.args[4]);
    if (!item || !context.length) continue;
    const { rgb, alpha, pos, neg, posA, negA } = styleOf(refList(e.args[1]));
    if (!rgb && alpha >= 1) continue;
    // 553차: 덮어쓴 양식 항목(over_ridden_style)이 또 자리별 덮어쓰기면 그보다 앞선다
    let rank = 0;
    for (let x = refId(e.args[3]), n = 0; n < 32 && f.typeOf(x) === 'CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM'; n++) {
      rank++;
      x = refId(f.get(x)?.args[3]);
    }
    const c: ContextColor = { item, context, color: rgb ? [rgb[0], rgb[1], rgb[2], alpha] : null, alpha, rank };
    const side = (k: [number, number, number] | undefined, a: number | undefined): SideStyle | null => (a === undefined ? null : { color: k ? [k[0], k[1], k[2], a] : null, alpha: a });
    if ((posA === undefined) !== (negA === undefined) || posA !== negA || pos?.join() !== neg?.join()) c.sides = [side(pos, posA), side(neg, negA)];
    contextColors.push(c);
  }
  const contextHidden: StyleInfo['contextHidden'] = [];
  for (const id of f.idsOfType('INVISIBILITY')) {
    const e = f.get(id);
    if (!e) continue;
    for (const r of refList(e.args[0])) {
      // 숨긴 것이 양식 항목이면 그 대상
      const t = f.get(r);
      if (t && (t.type === 'STYLED_ITEM' || t.type === 'OVER_RIDING_STYLED_ITEM')) hidden.add(refId(t.args[2]));
      // 549차: 자리별 덮어쓰기도 양식 항목이라(ISO 10303-46 invisible_item = 주석 묶음 · 레이어 · 표현 · 양식 항목) 그 자리만 숨긴다 — 전에는 번호만 담아 아무것도 숨지 않았다
      else if (t?.type === 'CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM') contextHidden.push({ item: refId(t.args[2]), context: refList(t.args[4]) });
      else hidden.add(r);
    }
  }
  const curveColorOf = (styleIds: readonly number[]): Rgba | undefined => {
    let fill: [number, number, number] | null = null;
    for (const s of styleIds) {
      const st = surfaceStyle(s);
      if (st.curve) return [st.curve[0], st.curve[1], st.curve[2], 1];
      if (st.rgb && !fill) fill = st.rgb;
    }
    // 채운 글자(삼각형 주석)는 면 색만 있을 수 있다
    return fill ? [fill[0], fill[1], fill[2], 1] : undefined;
  };
  return { colors, sides, hidden, contextHidden, curveColors, curveColorOf, contextColors };
}

/** 0~1로 자른다(수가 아니면 0 — 깨진 파일의 색이 NaN으로 화면까지 가지 않게) */
function clamp01(x: number): number {
  return !(x > 0) ? 0 : x > 1 ? 1 : x;
}
