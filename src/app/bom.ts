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
 */
import { sceneMm, type Fmt } from './display';
import type { ProductNode, StepDoc } from './doc';
import { FILE_HIDDEN, OUTSIDE_LABEL } from './looks';
import { accuracyText, physProps, type PhysProps } from './physics';
import { nodeLabel } from './tree';

interface Line {
  /** 처음 나온 자리 차례(나무 차례로 적는다) */
  at: number;
  count: number;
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

/** 부품표 줄(머리 줄 포함)과 부품 종류 · 개수 합, 파일이 숨긴 부품이 있는지. label은 화면 언어로 옮기는 함수 */
export function bomRows(
  d: Pick<StepDoc, 'products' | 'scene' | 'faces' | 'density'>,
  f: Pick<Fmt, 'factor' | 'unit' | 'num'>,
  label: (ko: string) => string = (x) => x,
): { rows: (string | number)[][]; kinds: number; pieces: number; hidden: boolean } {
  const mm = sceneMm(d.scene.units);
  const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
  // 같은 형상(정점 배열)을 같은 크기로 놓은 자리는 한 번만 잰다
  const shape = new Map<object, number>();
  const seen = new Map<string, PhysProps>();
  const measure = (n: ProductNode): PhysProps | null => {
    const own = n.meshIds.flatMap((id) => mesh.get(id) ?? []);
    if (!own.length && !n.lineIds?.length) return null;
    const key = own
      .map(({ positions, matrix: M }) => {
        if (!shape.has(positions)) shape.set(positions, shape.size);
        const s = M ? Math.hypot(M[0]!, M[1]!, M[2]!) : 1;
        return `${shape.get(positions)}*${s.toPrecision(7)}`;
      })
      .join();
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
      hit.count++;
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
        const phys = measure(n);
        const attrs: Line['attrs'] = new Map();
        for (const [k, v] of p?.items ?? []) attrs.set(k, (attrs.get(k) ?? new Set()).add(v));
        const line: Line = { at: at++, count: 1, node: n, phys, hidden: n.hidden !== undefined, defs: new Set([n.def]), files, attrs };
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
  const lines = [...groups.values()].flat().sort((a, b) => a.at - b.at);

  const names = [...new Set(lines.flatMap((l) => [...l.attrs.keys()]))];
  const u = (n: '²' | '³') => (f.unit ? ` (${f.unit}${n})` : '');
  const rows: (string | number)[][] = [
    [label('이름'), label('제품 번호'), label('버전'), label('설명'), label('개수'), label('재질'), `${label('밀도')} (g/cm³)`, `${label('개당 부피')}${u('³')}`, `${label('개당 겉넓이')}${u('²')}`, `${label('개당 질량')} (kg)`, `${label('질량 합')} (kg)`, label('비고'), ...names.map((k) => k || label('속성'))],
  ];
  for (const { node: n, count, phys, hidden, files, attrs } of lines) {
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
      n.name || n.productId ? name : label(name),
      n.productId,
      p?.version ?? '',
      p?.description ?? '',
      count,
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
  return { rows, kinds: lines.length, pieces: lines.reduce((n, l) => n + l.count, 0), hidden: lines.some((l) => l.hidden) };
}
