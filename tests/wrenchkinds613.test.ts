/**
 * 613차: 조일 공구의 갈래(src/app/wrenchkinds.ts)와 여러 공구를 한 번에 대어 보기(wrench.ts tryTools). 치수는 읽은 표에서 따로 옮겨 적은 것이고, 되는지는 두 벽 사이의 손셈이다. 무작위 견줌(볼트 180개)은 저장소 밖에서 했다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Trial } from '../src/app/wrench';
import { tryTools } from '../src/app/wrench';
import { keepOwn, kindsOf, type OwnTool, ownTools, readKinds } from '../src/app/wrenchkinds';
import { tallies } from '../src/app/wrenchtries';
import { nut, screw, stem } from './fastcheck';
import { Kit, plate, through } from './fitcheck';
import { reach } from './wrenchcheck';

const said = (key: string, side: 'out' | 'in' = 'out'): string[] => readKinds(side, key).map((k) => `${k.tool} ${Object.values(k.dims).join(' × ')}`);

describe('613차 조일 공구의 갈래', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('읽은 표에 있는 맞변만 두고, 반올림된 바깥지름은 크게, 스패너는 그 맞변이 든 줄 모두의 가장 두꺼운 것으로 본다', () => {
    expect(['17', '19', '24', '30', '22', '27', '13', '10', '5.5'].map((k) => said(k))).toEqual([
      // 63/64″ = 25.003, 1 7/64″ = 28.178 …에 0.2를 더해 올림
      ['socket 25.3 × 39.7'], ['socket 28.4 × 42.9'], ['socket 34.4 × 42.9'], ['socket 43.1 × 46'], ['socket 36.4 × 88.9'], ['socket 38.3 × 88.9'],
      ['spanner 8.5 × 223', 'spanner 8.5 × 135'], ['spanner 7 × 189', 'spanner 7 × 119'], ['spanner 4.5 × 139', 'spanner 4.5 × 81'],
    ]);
    // 표에 없는 맞변(두 줄 사이도), 다 읽지 못한 짝, 사각 쪽이 더 굵은 작은 소켓은 비워 둔다
    expect(['16', '18', '21', '14', '36', '12.7', '13.05'].flatMap((k) => said(k))).toEqual([]);
    expect([said('6', 'in'), said('7.94', 'in')]).toEqual([['key 96 × 38'], []]);
  });

  it('여러 공구를 볼트의 끝마다 대어 보고, 공구마다 되는 볼트와 안 되는 까닭으로 모은다', () => {
    // 관통 볼트 둘: 하나는 트인 데, 하나는 머리 쪽 양옆 14.5에 높이 100인 벽
    const kit = new Kit().add('판', plate([300, 200, 20], [-90, 0, through(4.5, 20)], [90, 0, through(4.5, 20)]));
    const [b, n] = [kit.part('볼트', screw({ stem: stem(8, 30), hex: { s: 13, k: 5.3 } })), kit.part('너트', nut(13, 6.647, 6.8))];
    for (const x of [-90, 90]) kit.put(b, [x, 0, -10]).put(n, [x, 0, -6.8]);
    for (const s of [1, -1]) kit.add(`벽${s}`, plate([5, 200, 100]), [90 + 17 * s, 0, 20]);
    const g = reach(kit);
    const own: OwnTool[] = [{ tool: 'socket', key: '13', name: '가는 소켓', dims: { wide: 18, long: 90, deep: 60 } }, { tool: 'socket', key: '17', name: '다른 맞변', dims: { wide: 5, long: 5, deep: 5 } }];
    const [{ list }] = kindsOf(g.ask.tools, own) as [ReturnType<typeof kindsOf>[number]];
    const says = tryTools(g.ask, list.map(({ tool, key, dims }): Trial => ({ tool, key, dims })));
    const got = tallies(says, list.length, ['1', '2'], [2, 2], (x) => x.say.why ?? '');
    // 넣은 소켓(Ø21.5 × 38)은 드는데 라쳇(폭 25)의 자루가 높이 100인 벽 사이에서 돌지 못하고, 길이 90이면 자루가 97까지라 여전히 벽 안이다. 스패너는 머리가 들지 않는다
    expect(list.map((k, i) => [k.name, got[i]!.yes.join(), got[i]!.hold.join(), got[i]!.no.map((q) => `${q.why} ${q.tags.join()}`).join('; ')])).toEqual([
      ['넣은 소켓', "1,1′,2′", '2', ''],
      ['넣은 스패너', "1,1′,2′", '', 'seat 2'],
      ['스패너 가장 긴 것 (ISO 10102)', "1,1′,2′", '', 'seat 2'],
      ['스패너 가장 짧은 것 (ISO 10102)', "1,1′,2′", '', 'seat 2'],
      ['가는 소켓', "1,1′,2′", '2', ''],
    ]);
  });

  it('제 공구는 이 브라우저에 남고, 깨진 것은 버린다', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    const mine: OwnTool = { tool: 'key', key: '6', name: '짧게 자른 것', dims: { long: 96, short: 20 } };
    keepOwn([mine]);
    expect(ownTools()).toEqual([mine]);
    const [name] = [...kept.keys()];
    kept.set(name!, JSON.stringify([null, { ...mine, tool: 'toString' }, { ...mine, dims: { long: 96 } }, { ...mine, dims: { long: '96', short: 20 } }, { ...mine, key: '-6' }, mine]));
    expect(ownTools()).toEqual([mine]);
    kept.set(name!, '{');
    expect(ownTools()).toEqual([]);
    keepOwn([]);
    expect([ownTools(), kept.get(name!)]).toEqual([[], '[]']);
  });
});
