/**
 * 기어의 줄과 말(630차 — 순수, DOM 없음): 읽은 기어(gearread.ts)와 맞물림(gearmesh.ts)을 같은 것끼리 한 줄로 묶고, 기초 피치마다 모듈과 압력각의 짝을 늘어놓고, 걸리는 것을 말로 옮긴다. 화면은 gearview.ts, 파일은 gearpaper.ts.
 *
 * - 모듈과 압력각은 기초원 하나로 정해지지 않는다: 모듈 × cos(압력각) = 2 × 기초원의 반지름 ÷ 잇수를 지키는 짝은 모두 같은 옆면이다. 앱은 고르지 않고 짝을 보이며, 고르기 전에는 피치원 · 전위를 말하지 않는다
 * - 먼저 보이는 짝은 규격표가 아니라 수가 떨어지는 것이다: 압력각을 0.5°씩 바꿔 보아 모듈이나 지름 피치나 원주 피치가 읽은 정밀도 안에서 떨어지는 것. 우연히 떨어질 확률이 낮은 것부터
 * - 이끝원에서 모듈을 어림하지 않는다: 전위한 기어와 이끝을 깎은 기어는 이끝원이 다르다
 * - 얼마의 틈이 알맞은지는 앱이 말하지 않는다. 범위가 없어도 말하는 것은 셈만으로 틀림없는 것이다: 이가 낌 · 이끝이 파고듦 · 돌리다 걸림 · 물림률이 1보다 작음 · 기초 피치가 다름
 */
import type { PartAsk } from './bom';
import { type FitSide, sidesOf } from './fittable';
import { fmtCount } from './format';
import { type Gear, type GearResult, type Mesh, type Unread, unsure } from './gearmesh';
import type { GearWhy } from './gearread';
import type { Talk } from './hoseask';
import type { Said } from './oringask';

/** 기어 한 줄: 부품과 치수가 같은 것들. base는 기초 피치 무리의 차례 */
export interface GearRow {
  key: string;
  side: FitSide;
  g: Gear;
  places: Gear[];
  base: number;
}
/** 맞물림 한 줄 */
export interface MeshRow {
  key: string;
  a: FitSide;
  b: FitSide;
  p: Gear;
  q: Gear;
  m: Mesh;
  places: Mesh[];
}
/** 읽지 못한 것 한 줄 */
export interface OddRow {
  side: FitSide;
  x: Unread;
  places: Unread[];
}
/** 기초 피치가 같은 기어들: 모듈과 압력각의 짝은 이 무리마다 하나다 */
export interface Base {
  /** 모듈 × cos(압력각) */
  mb: number;
  /** 그 값을 어디까지 아는지(몫) */
  by: number;
  rows: GearRow[];
}
export interface GearTable1 {
  rows: GearRow[];
  meshes: MeshRow[];
  odd: OddRow[];
  bases: Base[];
}
/** 사람이 고른 것: 압력각(도)이나 모듈(mm) 가운데 하나 */
export interface Pick1 {
  by: 'angle' | 'module';
  v: number;
}

export function gearTable(r: GearResult, ids: readonly string[], parts: Pick<PartAsk, 'list'>, nameOf: (id: string) => string): GearTable1 {
  const side = sidesOf(parts);
  const sideOf = (k: number): FitSide => side.get(ids[k]!) ?? { no: null, name: nameOf(ids[k]!), body: 0 };
  const same = (s: FitSide, t: FitSide): boolean => s === t || (s.no === t.no && s.body === t.body && (s.no !== null || s.name === t.name));
  const close = (p: number, q: number, by = 1e-5): boolean => Math.abs(p - q) <= by * Math.max(Math.abs(p), Math.abs(q)) + 1e-6;
  const all = (p: readonly number[], q: readonly number[]): boolean => p.every((v, i) => close(v, q[i]!));
  const sizes = (g: Gear): number[] => [g.n, g.have.length, g.ra, g.rf, g.rb, g.eta, g.wide];
  const rows: GearRow[] = [];
  for (const g of r.gears) {
    const s = sideOf(g.seat);
    const had = rows.find((x) => same(x.side, s) && all(sizes(x.g), sizes(g)));
    if (had) had.places.push(g);
    else rows.push({ key: '', side: s, g, places: [g], base: 0 });
  }
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  rows.sort((p, q) => rank(p.side) - rank(q.side) || p.g.n - q.g.n || p.g.ra - q.g.ra);
  // 기초 피치가 같은 것끼리: 늘어놓고 이웃한 것을 읽은 정밀도 안에서 견준다
  const mbOf = (g: Gear): number => (2 * g.rb) / g.n;
  const bases: Base[] = [];
  for (const x of [...rows].sort((p, q) => mbOf(p.g) - mbOf(q.g))) {
    const last = bases[bases.length - 1];
    const by = unsure(x.g);
    if (last && Math.abs(mbOf(x.g) - last.mb) <= (by + last.by + 1e-5) * last.mb) {
      last.rows.push(x);
      // 가장 꼭 맞게 읽은 것의 값으로
      if (by < last.by) Object.assign(last, { mb: mbOf(x.g), by });
    } else bases.push({ mb: mbOf(x.g), by, rows: [x] });
  }
  bases.forEach((b, i) => b.rows.forEach((x) => void (x.base = i)));
  const meshes: MeshRow[] = [];
  for (const m of r.pairs) {
    const [p, q] = [r.gears[m.p]!, r.gears[m.q]!];
    const [a, b] = [sideOf(p.seat), sideOf(q.seat)];
    const turn = rank(a) > rank(b) || (rank(a) === rank(b) && p.n > q.n);
    const x: MeshRow = turn ? { key: '', a: b, b: a, p: q, q: p, m: swapped(m, q, p), places: [] } : { key: '', a, b, p, q, m, places: [] };
    const nums = (v: MeshRow): number[] => [v.m.a, v.m.wide, v.m.slack, v.m.least ?? -1, v.m.ratio, ...v.m.tips, ...sizes(v.p), ...sizes(v.q)];
    const pose = (v: Mesh): string => (!v.pose ? 'none' : v.pose.both ? 'gap' : 'over');
    const had = meshes.find((v) => same(v.a, x.a) && same(v.b, x.b) && v.m.no === x.m.no && pose(v.m) === pose(x.m) && all(nums(v), nums(x)));
    if (had) had.places.push(x.m);
    else meshes.push({ ...x, places: [x.m] });
  }
  meshes.sort((p, q) => Number(p.m.no === 'apart') - Number(q.m.no === 'apart') || rank(p.a) - rank(q.a) || rank(p.b) - rank(q.b) || p.m.a - q.m.a);
  const odd: OddRow[] = [];
  for (const x of r.odd) {
    const s = sideOf(x.seat);
    const had = odd.find((v) => same(v.side, s) && v.x.why === x.why && close(v.x.n, x.n) && close(v.x.r, x.r));
    if (had) had.places.push(x);
    else odd.push({ side: s, x, places: [x] });
  }
  odd.sort((p, q) => Number(p.x.why === 'low') - Number(q.x.why === 'low') || rank(p.side) - rank(q.side));
  const seen = new Map<string, number>();
  const keyed = (name: string): string => { seen.set(name, (seen.get(name) ?? 0) + 1); return `${name} ${seen.get(name)!}`; };
  for (const x of rows) x.key = keyed(`gear ${x.side.no ?? x.side.name}/${x.side.body} ${x.g.n.toFixed(1)} ${x.g.ra.toFixed(2)}`);
  for (const x of meshes) x.key = keyed(`mesh ${x.a.no ?? x.a.name}/${x.a.body} ${x.b.no ?? x.b.name}/${x.b.body} ${x.p.n.toFixed(1)} ${x.q.n.toFixed(1)} ${x.m.a.toFixed(2)}`);
  return { rows, meshes, odd, bases };
}
/** 두 기어의 차례를 바꾼 맞물림. 돌릴 수 있는 각은 바뀐 둘째 기어의 것으로 옮긴다 */
export function swapped(m: Mesh, p: Pick<Gear, 'n'>, q: Pick<Gear, 'n'>): Mesh {
  const k = q.n / p.n;
  const way = (v: number): number => v * (1 / k);
  return { ...m, p: m.q, q: m.p, tips: [m.tips[1], m.tips[0]], dig: [m.dig[1], m.dig[0]], pose: m.pose && { both: m.pose.both && [way(m.pose.both[0]), way(m.pose.both[1])], move: m.pose.move === null ? null : way(m.pose.move) } };
}

// ───────────────────────── 모듈과 압력각 ─────────────────────────

/** 짝 하나: 압력각(도)과 모듈(mm). even은 떨어지는 것과 그 값 */
export interface Duo {
  angle: number;
  m: number;
  even: { what: 'm' | 'dp' | 'cp'; v: number } | null;
}
export const duoAt = (mb: number, angle: number): number => mb / Math.cos((angle * Math.PI) / 180);
/** 고른 것 → 짝. 모듈이 기초원보다 작으면 없다 */
export function duoOf(mb: number, pick: Pick1): Duo | null {
  if (pick.by === 'angle') return pick.v >= 0 && pick.v < 89 ? { angle: pick.v, m: duoAt(mb, pick.v), even: null } : null;
  return pick.v >= mb * (1 - 1e-9) ? { angle: (Math.acos(Math.min(1, mb / pick.v)) * 180) / Math.PI, m: pick.v, even: null } : null;
}
/** 압력각을 이만큼씩 바꿔 본다(도) */
const [FROM, TO, STEP] = [10, 35, 0.5];
/** 우연히 떨어질 확률이 이보다 낮은 것만 */
const CHANCE = 0.03;
/** 수가 떨어지는 짝: 우연일 확률이 낮은 것부터 많아야 most */
export function duos(mb: number, by: number, most = 6): Duo[] {
  const out: (Duo & { chance: number })[] = [];
  for (let angle = FROM; angle <= TO + 1e-9; angle += STEP) {
    const m = duoAt(mb, angle);
    let best: { what: 'm' | 'dp' | 'cp'; v: number; chance: number } | null = null;
    for (const [what, v] of [['m', m], ['dp', 25.4 / m], ['cp', Math.PI * m]] as const) {
      const room = v * (by + 2e-6);
      for (const step of [1, 0.5, 0.25, 0.1, 0.05]) {
        const k = Math.round(v / step);
        // 둘 다 떨어지는 압력각(정수)이 먼저다
        const chance = ((2 * room) / step) * (Number.isInteger(angle) ? 1 : 2) * (what === 'm' ? 1 : 1.5);
        if (k > 0 && Math.abs(v - k * step) <= room && chance <= CHANCE && (!best || chance < best.chance)) best = { what, v: Number((k * step).toFixed(2)), chance };
      }
    }
    if (best) out.push({ angle, m: best.what === 'm' ? best.v : m, even: { what: best.what, v: best.v }, chance: best.chance });
  }
  return out.sort((p, q) => p.chance - q.chance || p.angle - q.angle).slice(0, most).map(({ chance: _, ...x }) => x);
}
/** 고른 짝에서의 치수(mm): 피치원의 지름, 그 원에서 이의 두께, 전위 계수, 이끝의 높이와 이뿌리의 깊이(모듈의 몫) */
export function sizesAt(g: Gear, { angle, m }: Pick<Duo, 'angle' | 'm'>): { d: number; thick: number; x: number; add: number; ded: number } {
  const t = (angle * Math.PI) / 180;
  const r = (m * g.n) / 2;
  const thick = 2 * r * (g.eta - (Math.tan(t) - t));
  return { d: 2 * r, thick, x: t > 0 ? (thick / m - Math.PI / 2) / (2 * Math.tan(t)) : NaN, add: (g.ra - r) / m, ded: (r - g.rf) / m };
}

// ───────────────────────── 말 ─────────────────────────

export const WHY: Record<Exclude<GearWhy, 'low'>, string> = {
  helix: '이가 축에 비스듬합니다(헬리컬). 아직 읽지 못하는 기어입니다',
  bevel: '이가 원뿔꼴로 좁아집니다(베벨). 아직 읽지 못하는 기어입니다',
  draft: '이의 옆면이 축에 나란하지 않습니다. 아직 읽지 못하는 기어입니다',
  inner: '안쪽으로 난 이입니다. 아직 읽지 못하는 기어입니다',
  shape: '이의 옆면이 인벌류트가 아닙니다',
};
export const LOW = '이가 낮거나 뾰족해 기어로 보지 않은 것(스플라인 · 풀리 · 스프로킷 · 널링)';
export interface MeshSaid {
  head: string;
  state: 'bad' | 'plain';
  bad: Said[];
  notes: Said[];
}
/** 옆면을 성기게 그렸다고 볼 벗어남(이의 높이의 몫) */
const ROUGH = 5e-4;
/** 그물의 좌표는 반 정밀도라 꼭 0.5인 틈이 0.499998로 읽힌다: 이만큼은 내려 적지 않는다(mm) */
const SHY = 2e-5;
/** 틈: 내려 적는다. 겹쳤으면(음수) 올려 적는다 */
export const gapText = (v: number, t: Pick<Talk, 'up' | 'down'>): string => (v < -SHY ? `−${t.up(-v - SHY)}` : t.down(Math.max(0, v) + SHY));
export const gapNum = (v: number, t: Pick<Talk, 'upNum' | 'downNum'>): number => (v < -SHY ? 0 - t.upNum(-v - SHY) : t.downNum(Math.max(0, v) + SHY)) + 0;
const deg = (v: number): number => (v * 180) / Math.PI;
/** 각은 반올림해 둘째 자리까지 */
export const angleText = (v: number, num: (v: number, places: number) => string): string => `${num(deg(v), 2)}°`;
export function judgeMesh({ p, q, m }: Pick<MeshRow, 'p' | 'q' | 'm'>, t: Talk, num: (v: number, places: number) => string): MeshSaid {
  const bad: Said[] = [];
  const notes: Said[] = [];
  const pitch = (g: Gear): string => t.near((2 * Math.PI * g.rb) / g.n);
  const tips = (): void => m.tips.forEach((v, i) => {
    if (v < -1e-4) bad.push([i ? '둘째 기어의 이끝이 첫 기어의 이뿌리를 파고듭니다.' : '첫 기어의 이끝이 둘째 기어의 이뿌리를 파고듭니다.', `겹친 깊이 ${t.up(-v)}`]);
  });
  if (m.no === 'apart') return { head: '떨어져 있어 물리지 않습니다', state: 'plain', bad, notes: [[`두 이끝원 사이가 ${t.near(m.a - p.ra - q.ra)} 벌어져 있습니다`]] };
  if (m.no === 'pitch') {
    bad.push([`기초 피치가 다릅니다. ${pitch(p)}, ${pitch(q)}`, '모듈이나 압력각이 달라 고르게 물리지 않습니다.']);
    tips();
    return { head: '맞물리는 짝이 아닙니다', state: 'bad', bad, notes };
  }
  if (m.no === 'close') {
    bad.push([`축 사이가 두 기초원의 반지름의 합보다 짧습니다. ${t.near(m.a)}, ${t.near(p.rb + q.rb)}`]);
    tips();
    return { head: '이가 낍니다', state: 'bad', bad, notes };
  }
  const tight = Math.abs(m.slack) <= m.sure;
  const jam = m.slack < 0 - m.sure;
  if (jam) bad.push([`이의 두께가 빈 데보다 ${t.up(-m.slack)} 두껍습니다.`, m.bind === null ? '' : `축 사이가 ${t.up(m.bind)}보다 멀어야 끼지 않습니다.`].filter(Boolean));
  tips();
  const hit = !jam && m.least === null && !m.tips.some((v) => v < -1e-4);
  if (hit) bad.push([tight ? '틈이 없는 데에 이끝이 상대의 이뿌리 쪽 살에 걸립니다.' : '옆면의 틈은 있지만, 돌리면 이끝이 상대의 이뿌리 쪽 살에 걸립니다.']);
  if (m.ratio < 1) {
    const said = `물림률이 1보다 작습니다(${num(Math.floor(m.ratio * 100) / 100, 2)}).`;
    // 성긴 꺾은선으로 그린 옆면은 인벌류트에 꼭 맞는 데가 짧게 읽힌다: 끊겨 돈다고 잘라 말하지 않는다
    if (m.most >= 1 && [p, q].some((g) => g.off > ROUGH * (g.ra - g.rf))) notes.push([said, '옆면을 성기게 그려 인벌류트에 꼭 맞는 데만 센 것이라 실제로는 더 클 수 있습니다.']);
    else bad.push([said, '한 이가 떨어지기 전에 다음 이가 닿지 않아 끊겨 돕니다.']);
  }
  if (tight && !hit) notes.push([`틈 없이 꼭 맞게 그려져 있습니다(±${t.up(m.sure)}).`, '축 사이가 조금만 가까워지거나 이가 조금만 두꺼워도 낍니다.']);
  const less = m.least !== null && m.least < m.slack - 2 * m.sure - 0.05 * Math.abs(m.slack);
  if (!jam && !tight && less) notes.push([`이끝이 상대의 이뿌리 쪽 살에 먼저 닿습니다. 돌려 본 가장 작은 틈은 ${gapText(m.least!, t)}입니다`]);
  else if (!jam && !hit && (m.dig[0] || m.dig[1])) notes.push(['이끝이 상대의 인벌류트가 끝난 데까지 들어갑니다. 그려진 대로는 걸리지 않습니다']);
  if (m.uneven !== null) notes.push([`두 기초 피치가 ${t.up(m.uneven)} 다릅니다`]);
  if (!jam && m.pose && !m.pose.both) notes.push(m.pose.move === null ? ['지금 놓인 자세에서는 이가 겹쳐 있습니다.'] : ['지금 놓인 자세에서는 이가 겹쳐 있습니다.', `둘째 기어를 ${num(Math.abs(deg(m.pose.move)), 3)}° 돌리면 틈의 가운데에 놓입니다.`]);
  if (!m.pose) notes.push(['마주 보는 데에 이가 모두 있지 않아 지금 놓인 자세는 보지 않았습니다']);
  return {
    bad, notes, state: bad.length ? 'bad' : 'plain',
    head: jam ? '이가 낍니다' : bad.length ? `걸리는 것 ${fmtCount(bad.length)}개` : tight ? '틈이 없습니다' : '틈이 있습니다',
  };
}
export const GEAR_LIMITS = [
  '평기어의 바깥 이만 읽습니다. 안쪽 이 · 랙 · 비스듬한 이(헬리컬) · 베벨 · 웜은 아직 읽지 않습니다.',
  '이는 원기둥이나 원뿔 면의 축 둘레에서 찾습니다. 그런 면이 하나도 없는 부채꼴 기어는 찾지 못합니다.',
  '틈은 그려진 치수로 낸 것입니다. 공차와 베어링의 놀음, 축의 휨, 데워져 커지는 몫은 들어 있지 않고, 얼마가 알맞은지는 말하지 않습니다.',
  '힘과 수명과 소음, 정밀도의 등급은 말하지 않습니다.',
] as const;
