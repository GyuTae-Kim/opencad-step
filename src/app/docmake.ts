/**
 * 해석 결과 → 문서 상태(createDoc)와 장면 meta(StepMeta) 읽기(순수, DOM 없음) — 555차에 doc.ts에서 옮김.
 * 문서는 3D 보기 조각을 받은 뒤에만 만들므로(app.ts load) 앱은 그 조각(viewerkit.ts)에서 받는다 — 첫 화면 JS 밖.
 * 워커에서 넘어온 meta는 구조적 복제를 거친 자료이므로 꼴을 하나씩 확인하며 읽는다.
 */
import type { Scene3d } from 'opencad-viewer3d';
import type { StepHeader } from '../part21';
import type { StepProductProps } from '../props';
import type { StepEdgeTable, StepFaceTable, StepMeta, StepPmiPresentation, StepPmiSemantic, StepSavedView } from '../scene';
import { hasBodies, TREE_LIMIT, type DocLayer, type DocPmi, type EdgeIndex, type FaceIndex, type ProductNode, type StepDoc, type StepInfo } from './doc';
import { entityOf, joinedParts } from './entityid';
import type { ParseResult } from './protocol';
import { Visibility } from './visibility';

let serial = 0;

export function createDoc(name: string, size: number, res: ParseResult): StepDoc {
  const products = stepProducts(res.scene);
  const layers = stepLayers(res.scene);
  const pmi = stepPmi(res.scene);
  return {
    id: ++serial,
    name,
    size,
    scene: res.scene,
    products,
    info: stepInfo(res.scene),
    hiddenShown: (res.scene.meta as { hiddenShown?: 'some' | 'all' } | undefined)?.hiddenShown,
    parseMs: res.ms,
    openMs: res.ms,
    expanded: defaultExpanded(products),
    selKey: null,
    pick: null,
    body: null,
    measure: null,
    panelTab: 'tree',
    layers,
    pmi,
    faces: stepFaceIndex(res.scene),
    edges: stepEdgeIndex(res.scene),
    source: res.source ?? null,
    vis: createVisibility(layers, pmi),
    face: null,
    faceSel: [],
    edge: null,
    ent: { picks: [], result: null },
    items: null,
    treeFilter: '',
    treeLimit: TREE_LIMIT,
    density: null,
    dim: null,
    opacity: new Map(),
    explode: 0,
    measureLog: [],
    props: res.props
      ? { state: 'running', pending: new Set(res.props.tables), done: 0, total: res.props.solids, timedOut: 0, ms: 0 }
      : { state: 'done', pending: new Set(), done: 0, total: 0, timedOut: 0, ms: 0 },
  };
}

/** 문서의 보이기 상태: 파일이 숨긴 레이어는 처음부터 끈다 */
export function createVisibility(layers: readonly DocLayer[], pmi: DocPmi): Visibility {
  const layersOf = new Map<string, number[]>();
  layers.forEach((l, i) => {
    for (const id of l.itemIds) layersOf.get(id)?.push(i) ?? layersOf.set(id, [i]);
  });
  const v = new Visibility(layersOf, new Set(pmi.presentations.map((p) => p.id)), layers.length > 0);
  layers.forEach((l, i) => {
    if (!l.visible) v.layerHidden.add(i);
  });
  return v;
}

/** 처음 펼침: 뿌리와 그 바로 아래(두 단계) — 몸체가 여럿인 뿌리 부품(부품 하나짜리 파일)은 몸체 줄까지 */
export function defaultExpanded(roots: readonly ProductNode[]): Set<string> {
  const exp = new Set<string>();
  roots.forEach((r, i) => {
    if (r.children.length || hasBodies(r)) exp.add(String(i));
    r.children.forEach((c, j) => {
      if (c.children.length && roots.length === 1) exp.add(`${i}/${j}`);
    });
  });
  return exp;
}

// ───────────────────────── meta 읽기 ─────────────────────────

/** meta.products를 안전하게 읽는다 */
export function stepProducts(scene: Scene3d): ProductNode[] {
  const p = (scene.meta as { products?: unknown } | undefined)?.products;
  if (!Array.isArray(p)) return [];
  const read = (x: unknown, depth: number): ProductNode | null => {
    if (!x || typeof x !== 'object' || depth > 64) return null;
    const o = x as Record<string, unknown>;
    const node: ProductNode = {
      name: String(o.name ?? ''),
      productId: String(o.productId ?? ''),
      meshIds: Array.isArray(o.meshIds) ? (o.meshIds as unknown[]).map(String) : [],
      children: [],
    };
    if (typeof o.instance === 'string' && o.instance) node.instance = o.instance;
    if (Array.isArray(o.lineIds) && o.lineIds.length) node.lineIds = (o.lineIds as unknown[]).map(String);
    if (typeof o.hidden === 'number') node.hidden = o.hidden;
    if (typeof o.def === 'number') node.def = o.def;
    if (Array.isArray(o.files) && o.files.length) node.files = o.files.map((x: { name?: unknown; at?: unknown } | null) => ({ name: String(x?.name ?? ''), ...(x?.at ? { at: String(x.at) } : {}) }));
    const props = readProps(o.props);
    if (props) node.props = props;
    if (Array.isArray(o.matrix) && o.matrix.length === 16 && o.matrix.every((v) => typeof v === 'number' && Number.isFinite(v))) node.matrix = o.matrix as number[];
    if (Array.isArray(o.children))
      for (const c of o.children) {
        const n = read(c, depth + 1);
        if (n) node.children.push(n);
      }
    return node;
  };
  return p.map((x) => read(x, 0)).filter((x): x is ProductNode => !!x);
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);

/** 제품 속성(meta.products[].props)을 꼴을 보며 읽는다 */
function readProps(v: unknown): StepProductProps | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const out: StepProductProps = {};
  for (const k of ['description', 'version', 'definition', 'material', 'densityText'] as const) if (typeof o[k] === 'string' && o[k]) out[k] = o[k] as string;
  if (typeof o.density === 'number' && o.density > 0 && Number.isFinite(o.density)) out.density = o.density;
  // 555차: 파일이 적은 형상 검증 값
  const check = o.check as StepProductProps['check'];
  if (check && typeof check === 'object') out.check = check;
  if (Array.isArray(o.items)) {
    const items = o.items.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2).map(([a, b]) => [String(a), String(b)] as [string, string]);
    if (items.length) out.items = items;
  }
  return Object.keys(out).length ? out : null;
}

/** meta.layers를 안전하게 읽는다 */
export function stepLayers(scene: Scene3d): DocLayer[] {
  const l = (scene.meta as { layers?: unknown } | undefined)?.layers;
  if (!Array.isArray(l)) return [];
  return l
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      name: String(x.name ?? ''),
      description: typeof x.description === 'string' ? x.description : '',
      visible: x.visible !== false,
      itemIds: [...strList(x.meshIds), ...strList(x.lineIds)],
    }));
}

/** meta.pmi를 안전하게 읽는다 */
export function stepPmi(scene: Scene3d): DocPmi {
  const p = (scene.meta as { pmi?: unknown } | undefined)?.pmi as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') return { presentations: [], semantic: [], views: [] };
  const rec = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  const joined = joinedParts(scene);
  const presentations: StepPmiPresentation[] = rec(p.presentations).map((x) => {
    const o: StepPmiPresentation = { id: String(x.id ?? ''), name: String(x.name ?? ''), type: String(x.type ?? ''), ...entityOf(joined, Number(x.stepId) || 0) };
    if (typeof x.plane === 'string' && x.plane) o.plane = x.plane;
    if (typeof x.model === 'string' && x.model) o.model = x.model;
    return o;
  });
  const semantic: StepPmiSemantic[] = rec(p.semantic).map((x) => {
    const o: StepPmiSemantic = {
      kind: x.kind === 'tolerance' || x.kind === 'datum' ? x.kind : 'dimension',
      type: String(x.type ?? ''),
      name: String(x.name ?? ''),
      value: String(x.value ?? ''),
      ...entityOf(joined, Number(x.stepId) || 0),
    };
    if (Array.isArray(x.faces) && x.faces.length) o.faces = x.faces.map(Number).filter((n) => n > 0);
    // 598차: 검사표가 견줄 수들
    if (x.spec && typeof x.spec === 'object') o.spec = x.spec as NonNullable<StepPmiSemantic['spec']>;
    return o;
  });
  const v3 = (v: unknown): [number, number, number] | null => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? (v as [number, number, number]) : null);
  const views: StepSavedView[] = [];
  for (const x of rec(p.views)) {
    const target = v3(x.target);
    const dir = v3(x.dir);
    const up = v3(x.up);
    if (!target || !dir || !up) continue;
    const view: StepSavedView = {
      id: Number(x.id) || 0,
      name: String(x.name ?? ''),
      target,
      dir,
      up,
      distance: Number(x.distance) || 0,
      projection: x.projection === 'perspective' ? 'perspective' : 'orthographic',
      width: Number(x.width) || 0,
      height: Number(x.height) || 0,
    };
    if (Array.isArray(x.pmiIds) && x.pmiIds.length) view.pmiIds = x.pmiIds.map(String);
    views.push(view);
  }
  return { presentations, semantic, views };
}

/** meta의 면 표를 읽는다(꼴이 맞지 않으면 null) */
export function stepFaceIndex(scene: Scene3d): FaceIndex | null {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const kinds = m.faceKinds;
  const tables = m.faceTables;
  const mt = m.meshFaceTable;
  if (!Array.isArray(kinds) || !Array.isArray(tables) || !(mt instanceof Int32Array)) return null;
  const ok = (t: unknown): t is StepFaceTable =>
    !!t && typeof t === 'object' && (t as StepFaceTable).triStart instanceof Uint32Array && (t as StepFaceTable).kinds instanceof Uint8Array && (t as StepFaceTable).params instanceof Float64Array && (t as StepFaceTable).stepIds instanceof Uint32Array;
  if (!tables.every(ok)) return null;
  const tableOf = new Map<string, number>();
  scene.meshes.forEach((mesh, i) => {
    const t = mt[i] ?? -1;
    if (t >= 0 && t < tables.length) tableOf.set(mesh.id, t);
  });
  const joined = joinedParts(scene);
  return { kinds: kinds.map(String), tables, tableOf, ...(joined ? { joined } : {}) };
}
/** meta의 모서리 표를 읽는다(꼴이 맞지 않으면 null) */
export function stepEdgeIndex(scene: Scene3d): EdgeIndex | null {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const kinds = m.edgeKinds;
  const tables = m.edgeTables;
  const mt = m.meshEdgeTable;
  if (!Array.isArray(kinds) || !Array.isArray(tables) || !(mt instanceof Int32Array)) return null;
  const ok = (t: unknown): t is StepEdgeTable =>
    !!t && typeof t === 'object' && (t as StepEdgeTable).segStart instanceof Uint32Array && (t as StepEdgeTable).kinds instanceof Uint8Array && (t as StepEdgeTable).params instanceof Float64Array && (t as StepEdgeTable).length instanceof Float64Array;
  if (!tables.every(ok)) return null;
  const tableOf = new Map<string, number>();
  scene.meshes.forEach((mesh, i) => {
    const t = mt[i] ?? -1;
    if (t >= 0 && t < tables.length) tableOf.set(mesh.id, t);
  });
  const joined = joinedParts(scene);
  return { kinds: kinds.map(String), tables, tableOf, ...(joined ? { joined } : {}) };
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** meta의 머리·단위·통계 */
export function stepInfo(scene: Scene3d): StepInfo {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const h = m.header as Record<string, unknown> | undefined;
  const header: StepHeader | null =
    h && typeof h === 'object'
      ? {
          description: strList(h.description),
          implementationLevel: str(h.implementationLevel),
          name: str(h.name),
          timeStamp: str(h.timeStamp),
          author: strList(h.author),
          organization: strList(h.organization),
          preprocessorVersion: str(h.preprocessorVersion),
          originatingSystem: str(h.originatingSystem),
          authorization: str(h.authorization),
          schemas: strList(h.schemas),
        }
      : null;
  const s = m.stats as Record<string, unknown> | undefined;
  const stats: StepMeta['stats'] | null =
    s && typeof s === 'object'
      ? {
          solids: numOrNull(s.solids) ?? 0,
          faces: numOrNull(s.faces) ?? 0,
          failedFaces: numOrNull(s.failedFaces) ?? 0,
          triangles: numOrNull(s.triangles) ?? 0,
          instances: numOrNull(s.instances) ?? 0,
          parseMs: numOrNull(s.parseMs) ?? 0,
          meshMs: numOrNull(s.meshMs) ?? 0,
          totalMs: numOrNull(s.totalMs) ?? 0,
        }
      : null;
  const productCounts = Array.isArray(m.productCounts)
    ? (m.productCounts as unknown[])
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map((x) => ({ name: String(x.name ?? ''), productId: String(x.productId ?? ''), instances: numOrNull(x.instances) ?? 0 }))
    : [];
  return {
    schema: strList(m.schema),
    header,
    lengthUnit: str(m.lengthUnit),
    ...(m.oldUnits === 'mm' || m.oldUnits === 'inch' || m.oldUnits === 'm' ? { oldUnits: m.oldUnits } : {}),
    entityCount: numOrNull(m.entityCount),
    stats,
    productCounts,
  };
}
