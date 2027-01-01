/**
 * 부품표(BOM) CSV 줄(순수, DOM 없음 — 뷰어 조각 viewerkit.ts에 묶인다: 물리 속성 계산을 함께 쓴다). 553차.
 *
 * 세는 것은 화면이 아니라 파일의 제품 구조다: 숨기기 · 격리 · 레이어 · 단면 · 분해와 상관없이 놓인 부품을 모두 센다(모델 트리의 「×n」과 같은 자리).
 * - 줄은 형상이 바로 놓인 마디와 아래가 없는 마디(부품)다. 하위 조립은 줄로 두지 않고, 여러 번 쓴 하위 조립의 부품은 그만큼 곱해진다(나무가 자리마다 마디를 가진다)
 * - 이름 · 제품 번호 · 버전 · 설명 · 재질 · 밀도와 개당 부피 · 겉넓이가 모두 같으면 한 줄로 합친다. 이름이 같아도 형상이나 재질이 다르면 다른 줄
 * - 파일이 숨긴 부품(INVISIBILITY)과 형상을 읽지 못한 자리도 개수에 든다 — 다른 자리에 그려진 같은 제품 정의가 있으면 그 줄에 더하고, 비고에 적는다
 * - 554차: 형상이 다른 파일에 있는 부품(StepProductNode.files)은 비고에 그 파일 이름을 적는다(그 아래 마디도). 전에는 「형상 없음」이었다.
 *   사용자 속성은 이름마다 열 하나(비고 뒤, 처음 나온 차례) — 합친 줄에서 값이 다르면 「; 」로 잇는다
 * - 부피 · 질량을 모르면(닫힌 입체 없음 · 밀도 없음 · 단위 모름) 0이 아니라 빈칸, 근삿값은 비고에
 * - 619차: 볼트 종류를 줄여 두었으면 「바꿀 볼트 길이」 칸 — 파일의 길이와 살 길이, 그 개수
 * - 617차: 전에 만든 부품을 찾아 두었으면 「전에 만든 것」 칸 — 그 부품에 가장 가까운 파일과 갈래
 * - 587차: 조립 차례를 사람이 고쳤으면 「끼우는 단계」 칸 — 그 부품을 놓는 단계(조립 차례 PDF · 분해 보기와 같은 번호). 여러 단계에 나눠 놓으면 모두
 * - 579차: 줄마다 번호(1부터 — 줄의 차례). 투영도의 부품 번호와 부품표(partsheet.ts)도 이 줄에서 나오므로 숨긴 부품이 있어도 CSV와 같은 번호다
 */
import { kindName } from '../archive';
import { sceneMm, type Fmt } from './display';
import type { ProductNode, StepDoc } from './doc';
import { FILE_HIDDEN, OUTSIDE_LABEL } from './looks';
import { accuracyText, physProps, type PhysProps } from './physics';
import { nodeLabel } from './tree';

interface Line {
  /** 처음 나온 자리 차례(나무 차례로 적는다) */
  at: number;
  /** 놓인 자리마다의 마디 */
  places: ProductNode[];
  node: ProductNode;
  /** 바로 놓인 형상의 부피 · 겉넓이, 그려진 것이 없으면 null */
  phys: PhysProps | null;
  hidden: boolean;
  /** 이 줄에 든 제품 정의 번호 */
  defs: Set<number | undefined>;
  /** 형상이 있는 다른 파일들의 이름 */
  files: string;
  /** 사용자 속성: 이름 → 값들(이 줄에 든 자리들의 것) */
  attrs: Map<string, Set<string>>;
}

/** 같은 값으로 볼 상대 차(같은 형상을 다른 좌표에 적은 파일의 반올림) */
const SAME = 1e-6;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= SAME * Math.max(Math.abs(a), Math.abs(b));

/** 부품 종류마다 한 줄(번호 차례). unsure는 이름 · 재질까지 같은데 그물이 다른 부품이 있는지 — 부피 적분이 끝나면 한 줄로 합쳐질 수 있다 */
function bomLines(d: Pick<StepDoc, 'products' | 'scene' | 'faces'>): { lines: Line[]; unsure: boolean } {
  const mm = sceneMm(d.scene.units);
  const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
  // 같은 형상(정점 배열)을 같은 크기로 놓은 자리는 한 번만 잰다
  const shape = new Map<object, number>();
  const seen = new Map<string, PhysProps>();
  /** 줄의 열쇠마다 처음 나온 그물 */
  const first = new Map<string, string>();
  let unsure = false;
  const measure = (n: ProductNode, line: string): PhysProps | null => {
    const own = n.meshIds.flatMap((id) => mesh.get(id) ?? []);
    if (!own.length && !n.lineIds?.length) return null;
    const key = own
      .map(({ positions, matrix: M }) => {
        if (!shape.has(positions)) shape.set(positions, shape.size);
        const s = M ? Math.hypot(M[0]!, M[1]!, M[2]!) : 1;
        return `${shape.get(positions)}*${s.toPrecision(7)}`;
      })
      .join();
    if ((first.get(line) ?? key) !== key) unsure = true;
    first.set(line, key);
    let p = seen.get(key);
    if (!p) seen.set(key, (p = physProps(own, null, { faces: d.faces, sceneMm: mm })));
    return p;
  };
  const groups = new Map<string, Line[]>();
  /** 그려진 것이 없는 자리(파일이 숨김 · 읽지 못함) — 그려진 것을 다 모은 뒤에 넣는다 */
  const bare: { key: string; line: Line }[] = [];
  const put = (key: string, line: Line, same: (l: Line) => boolean): void => {
    let l = groups.get(key);
    if (!l) groups.set(key, (l = []));
    const hit = l.find(same);
    if (hit) {
      hit.places.push(line.node);
      hit.hidden ||= line.hidden;
      hit.defs.add(line.node.def);
      for (const [k, v] of line.attrs) hit.attrs.set(k, new Set([...(hit.attrs.get(k) ?? []), ...v]));
      hit.at = Math.min(hit.at, line.at);
    } else l.push(line);
  };
  let at = 0;
  const walk = (list: readonly ProductNode[], above = ''): void => {
    for (const n of list) {
      const files = n.files?.map((x) => x.name).join(' · ') ?? above;
      if (n.meshIds.length || n.lineIds?.length || n.hidden !== undefined || !n.children.length) {
        const p = n.props;
        const key = JSON.stringify([n.name, n.productId, p?.version, p?.description, p?.material, p?.density]);
        const phys = measure(n, key);
        const attrs: Line['attrs'] = new Map();
        for (const [k, v] of p?.items ?? []) attrs.set(k, (attrs.get(k) ?? new Set()).add(v));
        const line: Line = { at: at++, places: [n], node: n, phys, hidden: n.hidden !== undefined, defs: new Set([n.def]), files, attrs };
        if (phys) put(key, line, (l) => l.phys!.closed === phys.closed && l.phys!.open === phys.open && near(l.phys!.volume, phys.volume) && near(l.phys!.area, phys.area));
        else bare.push({ key, line });
      }
      walk(n.children, files);
    }
  };
  walk(d.products);
  for (const { key, line } of bare) {
    // 이름만 같은 다른 부품의 줄에 더하지 않는다(그 부피 · 질량이 아니다)
    const drawn = groups.get(key)?.find((x) => x.phys && x.defs.has(line.node.def));
    put(key, line, (x) => (drawn ? x === drawn : !x.phys && x.files === line.files));
  }
  return { lines: [...groups.values()].flat().sort((a, b) => a.at - b.at), unsure };
}

/** 579차: 투영도에 적을 부품들. 번호 · 이름 · 제품 번호와, 보이는 자리마다의 그물(보이는 것이 없는 줄은 뺀다) */
export interface PartAsk {
  list: { no: number; name: string; id: string; places: string[][] }[];
  /** 부품표 CSV의 개수 합과, 제품 구조에 이어지지 않아 번호가 없는 보이는 그물의 수 */
  pieces: number;
  loose: number;
  /** 부피 적분이 끝나면 번호가 바뀔 수 있는지 */
  unsure: boolean;
}
/** 줄바꿈 · 보이지 않는 글자 없이 한 줄로 */
export const flat = (v: string): string => kindName(v.normalize('NFC')).replace(/[\s\p{Cc}]+/gu, ' ').trim();
export function partAsk(d: Pick<StepDoc, 'products' | 'scene' | 'faces'>, shown: (id: string) => boolean): PartAsk {
  const left = new Set(d.scene.meshes.filter((m) => shown(m.id)).map((m) => m.id));
  let pieces = 0;
  const { lines, unsure } = bomLines(d);
  const list = lines.flatMap(({ node, places }, i) => {
    pieces += places.length;
    const own = places.map((n) => n.meshIds.filter((id) => left.delete(id))).filter((x) => x.length);
    return own.length ? [{ no: i + 1, name: flat(node.name), id: flat(node.productId), places: own }] : [];
  });
  return { list, pieces, loose: left.size, unsure };
}

/**
 * 그릴 그물들의 부품. 이름이 같고 그물이 다른 부품은 부피까지 보아야 한 종류인지 알므로, 그런 것이 있으면 부피 적분이 끝나기를 기다린다(번호가 부품표 CSV와 같게).
 * wait는 까닭을 알리고 기다리는 길이고, 그사이 다른 문서를 열었으면 거짓 — 그때는 null
 */
export async function partsFor(d: StepDoc, meshes: readonly { id: string }[], wait: (why: string) => Promise<boolean>, why = '부피를 구하는 중입니다 — 끝나면 투영도를 저장합니다.'): Promise<PartAsk | null> {
  const ids = new Set(meshes.map((m) => m.id));
  const ask = (): PartAsk => partAsk(d, (id) => ids.has(id));
  const now = ask();
  if (!now.unsure || d.props.state !== 'running') return now;
  return (await wait(why)) ? ask() : null;
}

/** 590차: 부품 도면 한 벌에 적을 부품 종류 하나(부품표 CSV의 줄 하나 — 번호 · 개수 · 재질 · 질량이 같다) */
export interface KindRow {
  no: number;
  /** 파일의 이름과 제품 번호(없으면 빈 글) */
  name: string;
  id: string;
  material: string;
  /** 하나의 질량(kg — 부피나 밀도를 모르면 null)과, 삼각형으로 어림한 부피인지, 파일에 없어 화면에서 고른 밀도인지 */
  kg: number | null;
  rough: boolean;
  picked: boolean;
  /** 592차: 밀도(kg/m³ — 모르면 null)와 하나의 겉넓이(장면 단위², 그려진 면이 없으면 null) */
  rho: number | null;
  area: number | null;
  count: number;
  /** 형상이 그려진 자리마다의 그물들과 그 자리의 세계 변환 */
  places: { ids: string[]; matrix?: number[] }[];
  /** 형상이 든 다른 파일의 이름(이 파일에 없으면) */
  files: string;
}
export function kindRows(d: Pick<StepDoc, 'products' | 'scene' | 'faces' | 'density'>): KindRow[] {
  const mm = sceneMm(d.scene.units);
  return bomLines(d).lines.map(({ node: n, places, phys, files }, i): KindRow => {
    const rho = n.props?.density ?? d.density ?? undefined;
    return {
      no: i + 1,
      name: flat(n.name),
      id: flat(n.productId),
      material: flat(n.props?.material ?? ''),
      kg: phys?.closed && rho && Number.isFinite(mm) ? rho * phys.volume * (mm / 1000) ** 3 : null,
      rough: !!phys?.closed && !phys.exact,
      picked: !n.props?.density,
      rho: rho ?? null,
      area: phys && phys.closed + phys.open ? phys.area : null,
      count: places.length,
      places: places.flatMap((x) => (x.meshIds.length ? [{ ids: x.meshIds, ...(x.matrix ? { matrix: x.matrix } : {}) }] : [])),
      files,
    };
  });
}

/** 부품표 줄(머리 줄 포함)과 부품 종류 · 개수 합, 파일이 숨긴 부품이 있는지. label은 화면 언어로 옮기는 함수 */
export function bomRows(
  d: Pick<StepDoc, 'products' | 'scene' | 'faces' | 'density' | 'order' | 'made' | 'lens'>,
  f: Pick<Fmt, 'factor' | 'unit' | 'num'>,
  label: (ko: string) => string = (x) => x,
): { rows: (string | number)[][]; kinds: number; pieces: number; hidden: boolean } {
  const mm = sceneMm(d.scene.units);
  const { lines } = bomLines(d);
  const names = [...new Set(lines.flatMap((l) => [...l.attrs.keys()]))];
  const u = (n: '²' | '³') => (f.unit ? ` (${f.unit}${n})` : '');
  const hand = d.order?.steps ? d.order : null;
  /** 617차: 전에 만든 부품을 찾아 두었으면 부품마다 가장 가까운 것 */
  const old = d.made && d.made.before([], label) !== null ? d.made : null;
  /** 619차: 볼트 종류를 줄여 두었으면 바꿀 길이 */
  const buy = d.lens?.bought([], label) !== undefined ? d.lens! : null;
  /** 놓이는 단계들. 형상이 없는 자리는 단계가 없다 */
  const turns = (l: readonly ProductNode[]): string => [...new Set(l.flatMap((n) => n.meshIds.map((id) => hand!.stepOf(id))))].filter(Boolean).sort((a, b) => a - b).join(', ');
  const rows: (string | number)[][] = [
    [label('번호'), label('이름'), label('제품 번호'), label('버전'), label('설명'), label('개수'), ...(hand ? [label('끼우는 단계')] : []), ...(old ? [label('전에 만든 것')] : []), ...(buy ? [label('바꿀 볼트 길이')] : []), label('재질'), `${label('밀도')} (g/cm³)`, `${label('개당 부피')}${u('³')}`, `${label('개당 겉넓이')}${u('²')}`, `${label('개당 질량')} (kg)`, `${label('질량 합')} (kg)`, label('비고'), ...names.map((k) => k || label('속성'))],
  ];
  for (const [i, { node: n, places, places: { length: count }, phys, hidden, files, attrs }] of lines.entries()) {
    const p = n.props;
    const rho = p?.density ?? d.density ?? undefined;
    const volume = phys?.closed ? phys.volume : null;
    const kg = volume !== null && rho && Number.isFinite(mm) ? rho * volume * (mm / 1000) ** 3 : null;
    const notes: string[] = [];
    if (hidden) notes.push(FILE_HIDDEN);
    if (!phys) {
      if (!hidden && !files) notes.push('형상 없음');
    } else if (!phys.closed) notes.push('닫힌 입체 없음');
    else {
      if (phys.open) notes.push('열린 메시(닫히지 않은 면)는 부피·질량에서 뺐습니다.');
      if (!phys.exact) notes.push(accuracyText(phys, (v, dg) => f.num(v, dg)).text);
      if (kg !== null && !p?.density) notes.push('고른 재질의 밀도');
    }
    const name = nodeLabel(n).name;
    rows.push([
      i + 1,
      n.name || n.productId ? name : label(name),
      n.productId,
      p?.version ?? '',
      p?.description ?? '',
      count,
      ...(hand ? [turns(places)] : []),
      ...(old ? [old.before(places.flatMap((x) => x.meshIds), label) ?? ''] : []),
      ...(buy ? [buy.bought(places.flatMap((x) => x.meshIds), label) ?? ''] : []),
      p?.material ?? '',
      p?.density || kg !== null ? Number((rho! / 1000).toPrecision(12)) : '',
      volume !== null ? Number((volume * f.factor ** 3).toPrecision(15)) : '',
      phys && phys.closed + phys.open ? Number((phys.area * f.factor ** 2).toPrecision(15)) : '',
      kg ?? '',
      kg !== null ? kg * count : '',
      [...notes.map(label), ...(!phys && files ? [`${label(OUTSIDE_LABEL)}: ${files}`] : [])].join('; '),
      ...names.map((k) => [...(attrs.get(k) ?? [])].join('; ')),
    ]);
  }
  return { rows, kinds: lines.length, pieces: lines.reduce((n, l) => n + l.places.length, 0), hidden: lines.some((l) => l.hidden) };
}
