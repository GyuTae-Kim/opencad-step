/**
 * 조일 공구의 갈래(613차 — 순수, DOM 없음): 넣은 치수 말고도 한 번에 대어 볼 공구들. 직접 읽은 표에 있는 맞변과 치수만 두고, 두 줄 사이를 잇거나 없는 것을 지어내지 않는다. 제 공구는 이름을 붙여 이 브라우저에 남긴다. 셈은 wrench.ts의 tryTools
 *
 * 2026-12-28에 읽은 것:
 * - 소켓: McMaster-Carr의 DIN 3124 제품표(바깥지름 · 온 길이). 1/64″까지 반올림된 값이라 바깥지름에 0.2 mm를 더한다. 8 · 10 · 13은 1/2″ 사각의 대각선(18 mm)보다 가늘거나 비슷해 소켓 쪽만의 지름이고, 더 굵은 사각 쪽이 표에 없어 넣지 않는다. 속 깊이는 표에 없다
 * - 양구 스패너: ISO 10102:2018을 옮긴 표(amesweb.info — 가장 짧은 길이 · 가장 긴 길이 · 가장 두꺼운 머리). 표가 13 × 17에서 끝나 맞변 14부터는 더 큰 짝의 줄을 못 읽었으므로 넣지 않는다. 입의 바깥 폭은 ISO 3318의 것이라 표에 없다
 * - 육각 렌치: 609차의 ISO 2936 표준형(wrenchask.ts KEYS)
 */
import { safeLocalStorage } from './theme';
import type { InSize, OutSize, Tools, Trial, TrySay } from './wrench';
import { KEYS, sizesOf } from './wrenchask';

const INCH = 25.4;
/** 맞변, 바깥지름(인치), 온 길이(인치) */
const SOCKETS = [[17, 63 / 64, 1.5625], [19, 1 + 7 / 64, 1.6875], [24, 1 + 11 / 32, 1.6875], [30, 1 + 11 / 16, 1.8125]] as const;
const LONG_SOCKETS = [[22, 1 + 27 / 64, 3.5], [27, 1.5, 3.5]] as const;
/** 두 맞변, 가장 짧은 길이 · 가장 긴 길이 · 가장 두꺼운 머리(mm) */
const SPANNERS = [
  [3.2, 4, 81, 113, 3], [3.2, 5.5, 81, 113, 3.5], [4, 5, 87, 122, 3.5], [5, 5.5, 95, 133, 3.5], [5.5, 7, 99, 139, 4.5], [6, 7, 103, 144, 4.5], [7, 8, 111, 155, 4.5], [8, 9, 119, 167, 5], [8, 10, 119, 167, 5.5], [10, 11, 135, 189, 6],
  [10, 12, 135, 189, 6.5], [10, 13, 135, 189, 7], [11, 13, 143, 200, 7], [12, 13, 151, 211, 7], [12, 14, 159, 223, 7], [13, 14, 159, 223, 7], [13, 15, 159, 223, 7.5], [13, 16, 159, 223, 8], [13, 17, 159, 223, 8.5],
] as const;
/** 이보다 큰 맞변은 짝이 되는 줄을 다 읽지 못했다 */
const WHOLE = 13;

/** 대어 볼 공구 하나와 그 이름. now는 넣은 치수, own은 제 공구의 번호 */
export interface Kind extends Trial {
  name: string;
  now?: true;
  own?: number;
}
/** 제 공구: 이름과 맞변, 재어 넣은 치수 */
export interface OwnTool extends Trial {
  name: string;
}
const same = (a: number, b: number): boolean => Math.abs(a - b) < 0.02;
/** 바깥지름은 반올림된 만큼 크게, 0.1 mm로 올려서 */
const wide = (inch: number): number => Math.ceil((inch * INCH + 0.2) * 10 - 1e-6) / 10;
const mm1 = (inch: number): number => Math.round(inch * INCH * 10) / 10;

/** 이 맞변의 읽은 치수들 */
export function readKinds(side: 'out' | 'in', key: string): Kind[] {
  const s = Number(key);
  if (side === 'in') return KEYS.filter((k) => same(k[0], s)).map(([, long, short]) => ({ tool: 'key', key, dims: { long, short }, name: '육각 렌치 표준형 (ISO 2936)' }));
  const rows = s > WHOLE + 0.02 ? [] : SPANNERS.filter(([a, b]) => same(a, s) || same(b, s));
  const thick = rows.reduce((m, r) => Math.max(m, r[4]), 0);
  return [
    ...SOCKETS.filter((k) => same(k[0], s)).map(([, d, l]): Kind => ({ tool: 'socket', key, dims: { wide: wide(d), long: mm1(l) }, name: '소켓 1/2″ (DIN 3124 제품표)' })),
    ...LONG_SOCKETS.filter((k) => same(k[0], s)).map(([, d, l]): Kind => ({ tool: 'socket', key, dims: { wide: wide(d), long: mm1(l) }, name: '긴 소켓 3/4″ (DIN 3124 제품표)' })),
    ...(rows.length
      ? [
          { tool: 'spanner', key, dims: { thick, arm: rows.reduce((m, r) => Math.max(m, r[3]), 0) }, name: '스패너 가장 긴 것 (ISO 10102)' } satisfies Kind,
          { tool: 'spanner', key, dims: { thick, arm: rows.reduce((m, r) => Math.min(m, r[2]), Infinity) }, name: '스패너 가장 짧은 것 (ISO 10102)' } satisfies Kind,
        ]
      : []),
  ];
}
/** 이 볼트들의 맞변마다 대어 볼 것 모두: 넣은 치수, 읽은 치수, 제 공구 */
export function kindsOf(t: Pick<Tools, 'out' | 'in'>, own: readonly OwnTool[]): { side: 'out' | 'in'; key: string; list: Kind[]; read: boolean }[] {
  const of = (side: 'out' | 'in', key: string): { side: 'out' | 'in'; key: string; list: Kind[]; read: boolean } => {
    const read = readKinds(side, key);
    const now: Kind[] = side === 'in' ? [{ tool: 'key', key, dims: {}, name: '넣은 육각 렌치', now: true }] : [{ tool: 'socket', key, dims: {}, name: '넣은 소켓', now: true }, { tool: 'spanner', key, dims: {}, name: '넣은 스패너', now: true }];
    return { side, key, read: read.length > 0, list: [...now, ...read, ...own.flatMap((o, i): Kind[] => ((o.tool === 'key') === (side === 'in') && same(Number(o.key), Number(key)) ? [{ ...o, key, own: i }] : []))] };
  };
  return [...sizesOf(t.out).map((k) => of('out', k)), ...sizesOf(t.in).map((k) => of('in', k))];
}

/** 공구 하나의 답: 되는 끝 · 잡을 수만 있는 끝 · 안 되는 끝과 그 까닭 */
export interface Tally {
  yes: string[];
  hold: string[];
  no: { why: string; tags: string[] }[];
}
/** 끝마다의 답을 공구마다로 모은다. 두 끝을 다 보는 볼트는 어느 끝인지도 적는다. 까닭은 글이 같은 것끼리 */
export function tallies(says: readonly (readonly TrySay[])[], count: number, tags: readonly string[], ends: readonly number[], say: (x: TrySay) => string): Tally[] {
  const out = Array.from({ length: count }, (): Tally => ({ yes: [], hold: [], no: [] }));
  says.forEach((l, j) => {
    for (const x of l) {
      const tag = ends[j]! > 1 ? `${tags[j]!}${x.end ? '′' : ''}` : tags[j]!;
      const one = out[x.trial]!;
      if (x.say.ok) one.yes.push(tag);
      else if (x.say.hold) one.hold.push(tag);
      else {
        const why = say(x);
        const had = one.no.find((n) => n.why === why);
        if (had) had.tags.push(tag);
        else one.no.push({ why, tags: [tag] });
      }
    }
  });
  return out;
}

// ───────────────────────── 제 공구 ─────────────────────────

const KEY = 'opencad-step.wrench-own';
/** 공구마다 남기는 치수 */
export const OWN_DIMS = { socket: ['wide', 'long', 'deep'], spanner: ['jaw', 'thick', 'arm'], key: ['long', 'short'] } as const;
/** 이 브라우저에 남긴 제 공구들. 깨진 것은 버린다 */
export function ownTools(): OwnTool[] {
  try {
    const l = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(l)) return [];
    return l.flatMap((x: Partial<OwnTool> | null): OwnTool[] => {
      const need = x && Object.hasOwn(OWN_DIMS, String(x.tool)) ? OWN_DIMS[x.tool!] : null;
      if (!need || typeof x!.name !== 'string' || !x!.name || !(Number(x!.key) > 0)) return [];
      const dims = x!.dims as Record<string, unknown> | undefined;
      if (!need.every((k) => typeof dims?.[k] === 'number' && Number.isFinite(dims[k]) && (dims[k] as number) > 0)) return [];
      return [{ tool: x!.tool!, key: String(Number(x!.key)), name: x!.name, dims: Object.fromEntries(need.map((k) => [k, dims![k]])) as Partial<OutSize & InSize> }];
    });
  } catch {
    return [];
  }
}
export function keepOwn(list: readonly OwnTool[]): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(list));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
