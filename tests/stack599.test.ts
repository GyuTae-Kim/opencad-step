/** 599차: 공차 쌓기의 셈(src/app/stack.ts). 답은 손셈이고, 손으로 더할 때 흔히 틀리는 일을 하나씩 둔다. 무작위로 지은 사슬을 부품을 다시 놓아 재는 다른 셈과 견주는 것은 저장소 밖에서 한 번 */
import { expect, it } from 'vitest';
import { type Dec, dec, readGeneral, readTol, show } from '../src/app/inspect';
import { codeLimits } from '../src/app/itgrade';
import { type Chain, chainOf, type Face, gotOf, lack, openOf, type Set1, shown, stackOf, tellLink, type Way } from '../src/app/stack';

let seq = 0;
/** x 방향의 틈: 평면과 z축의 둥근 면 */
const flat = (part: string, x: number, n: 1 | -1): Face => ({ part, id: `f${seq++}`, kind: 'plane', at: [x, 3, 4], dir: [n, 0, 0] });
const hole = (part: string, x: number, d: number, y = 0): Face => ({ part, id: `f${seq++}`, kind: 'round', at: [x, y, 9], dir: [0, 0, 1], r: d / 2, inner: true });
const pin = (part: string, x: number, d: number, y = 0): Face => ({ ...hole(part, x, d, y), inner: false });
const num = (d: Dec): string => shown(d, 6);
function told(faces: Face[], tols: (string | Set1)[], way: Way = 'auto', general = ''): unknown {
  const c = chainOf(faces, way, 4);
  if ('fault' in c) return [c.fault, c.face];
  const sets = c.links.map((_, i): Set1 => (typeof tols[i] === 'object' ? (tols[i] as Set1) : { own: readTol(tols[i] as string ?? '', 'size')! }));
  const t = c.links.map((l, i) => tellLink(l, sets[i], 'mm', readGeneral(general).list));
  const s = stackOf(c, t);
  const got = gotOf(t, sets);
  const m = got && stackOf(c, got).worst;
  return [`${num(s.nominal)}: ${num(s.worst.lo)} ~ ${num(s.worst.hi)}`, `${s.rss.lo.toFixed(4)} ~ ${s.rss.hi.toFixed(4)}`, [...s.spread, ...s.floats].map(num).join(' '), ...(m ? [`잰 값 ${num(m.lo)} ~ ${num(m.hi)}`] : [])];
}

it('599차: 쌓은 판의 틈은 한쪽 공차와 한계 치수를 그대로 더하고, 끼운 핀은 지름 차의 반만큼 양쪽으로 간다', () => {
  // 상자(50) 안에 20과 29.5를 쌓은 위의 틈 0.5: 토막의 윗면에서 아래로 내려가 상자의 바닥을 거쳐 천장까지
  const pile = [flat('b', 49.5, 1), flat('b', 20, -1), flat('a', 20, 1), flat('a', 0, -1), flat('box', 0, 1), flat('box', 50, -1)];
  // 판의 끝 → 구멍 30, 핀, 다른 판의 구멍 → 끝 20
  const pinned = (d: number): Face[] => { const p = pin('p', 30, d); return [flat('m', 0, 1), hole('m', 30, 10.2), p, hole('n', 30, 10.2), flat('n', 50, -1)]; };
  // 두 구멍의 곧은 거리 50이 틈의 방향과 60°
  const lean = [hole('m', 0, 10), hole('m', 25, 10, 25 * Math.sqrt(3))];
  expect({
    '한쪽 공차와 ±': told(pile, ['0/-0.1', '±0.05', '±0.1']),
    '한계 치수': told(pile, ['29.4 ~ 29.5', '19.95 ~ 20.05', '49.9 ~ 50.1']),
    '잰 값 하나': told(pile, [{ own: { low: '-0.1', high: '0' }, got: dec('29.45')! }, '±0.05', '±0.1']),
    '일반 공차와 공차 없음': told(pile, ['', '±0.05', ''], 'auto', '0 25 0.2\n25 40 0.3'),
    // 떠 있는 틈은 저마다 (10.25 − 9.98) ÷ 2 = 0.135, 핀 하나가 두 구멍에
    '핀이 두 구멍에': told(pinned(10), ['±0.1', '±0.05', '±0.02', '±0.05', '±0.1']),
    // 핀이 늘 더 굵으면 밀리지 않는다
    '꼭 끼는 핀': told(pinned(10.3), ['±0.1', '±0.05', '±0.02', '±0.05', '±0.1']),
    // 가장 헐거울 때만 (10.25 − 10.2) ÷ 2 = 0.025
    '꼭 낄 수도 있는 핀': told(pinned(10.25), ['±0.1', '±0.05', '±0.05', '±0.05', '±0.1']),
    // 벽에서 벽까지는 가운데 거리에 두 반지름을 더한 35: 곧은 거리의 ±0.1은 ±0.05, 지름의 ±0.02는 ±0.01씩
    '비스듬한 두 구멍': told(lean, ['±0.02', { own: { low: '-0.1', high: '0.1' }, straight: true }, '±0.02'], 'x'),
    // 등진 두 끝의 바깥 길이: 판의 왼쪽 끝에서 구멍까지, 핀으로 이은 봉의 겉까지
    '바깥 길이': told([flat('m', 0, -1), hole('m', 30, 10.2), pin('p', 30, 10)], ['±0.1', '±0.05', '±0.02'], 'out'),
    '평면에 얹힌 봉': told([flat('m', 0, 1), pin('r', 5, 10), flat('n', 30, -1)].slice(0, 2).concat([flat('r', 25, -1)]), ['±0.02', '±0.1']),
  }).toEqual({
    '한쪽 공차와 ±': ['0.5: 0.35 ~ 0.75', '0.4275 ~ 0.6725', '0.1 0.1 0.2'],
    '한계 치수': ['0.5: 0.35 ~ 0.75', '0.4275 ~ 0.6725', '0.1 0.1 0.2'],
    '잰 값 하나': ['0.5: 0.35 ~ 0.75', '0.4275 ~ 0.6725', '0.1 0.1 0.2', '잰 값 0.4 ~ 0.7'],
    '일반 공차와 공차 없음': ['0.5: 0.15 ~ 0.85', '0.1959 ~ 0.8041', '0.6 0.1 0'],
    '핀이 두 구멍에': ['50: 49.53 ~ 50.47', '49.6529 ~ 50.3471', '0.2 0.05 0.04 0.05 0.2 0.2 0.2'],
    '꼭 끼는 핀': ['50: 49.8 ~ 50.2', '49.8586 ~ 50.1414', '0.2 0 0 0 0.2 0 0'],
    '꼭 낄 수도 있는 핀': ['50: 49.75 ~ 50.25', expect.any(String), '0.2 0.025 0.05 0.025 0.2 0 0'],
    '비스듬한 두 구멍': ['35: 34.93 ~ 35.07', '34.9480 ~ 35.0520', '0.02 0.1 0.02'],
    // 30 + 5 = 35. 핀의 지름은 떠 있는 틈과 겉에 함께 든다: 오른쪽으로 밀리면 구멍의 벽(5.125)까지, 왼쪽이면 핀 지름만큼 덜 나온다
    '바깥 길이': ['35: 34.755 ~ 35.225', expect.any(String), '0.2 0.05 0.02 0.2'],
    '평면에 얹힌 봉': ['25: 24.89 ~ 25.11', '24.8995 ~ 25.1005', '0.02 0.2'],
  });
});

it('599차: 맞지 않는 면은 까닭과 자리를 말하고, 맞닿지 않은 면과 치우친 핀을 알며, 요구에 모자란 만큼은 십진수 그대로다', () => {
  const a = flat('m', 0, 1);
  const c = chainOf([a, flat('m', 10, 1), flat('n', 10.25, -1), hole('n', 40, 8), pin('p', 40.1, 7.5), flat('p', 60, -1)], 'auto', 4) as Chain;
  expect({
    '하나뿐': told([a], []),
    '방향을 모름': told([hole('m', 0, 5), hole('m', 9, 5)], []),
    '기운 면': told([a, { ...flat('m', 5, 1), dir: [0.6, 0.8, 0] }], []),
    '축이 방향과 나란함': told([a, { ...hole('m', 5, 4), dir: [1, 0, 0] }], []),
    '구멍과 구멍': told([a, hole('m', 5, 4), hole('n', 5, 4)], []),
    '평면과 구멍': told([a, flat('m', 5, 1), hole('n', 5, 4)], []),
    '등진 면': told([a, flat('m', 5, 1), flat('n', 5, 1)], []),
    // 되돌아온 같은 치수는 서로 지운다
    '갔다가 돌아옴': ((x: Face): unknown => told([a, x, a, flat('m', 30, -1)], ['±0.1', '±0.2']))(flat('m', 10, 1)),
    '떨어진 면과 치우친 핀': [c.apart.map((x) => [x.faces.join(), x.off.toFixed(3)]), c.loose.map((x) => [x.faces.join(), x.off.toFixed(3)]), c.measured],
    '요구': Object.values(lack({ lo: dec('0.35')!, hi: dec('0.7500001')! }, { min: dec('0.4'), max: dec('0.75') })).map((d) => d && show(d)),
  }).toEqual({
    '하나뿐': ['few', undefined], '방향을 모름': ['way', undefined], '기운 면': ['skew', 1], '축이 방향과 나란함': ['skew', 1], '구멍과 구멍': ['round', 2], '평면과 구멍': ['bore', 2], '등진 면': ['back', 2],
    '갔다가 돌아옴': ['30: 29.8 ~ 30.2', '29.8000 ~ 30.2000', '0 0.4'],
    '떨어진 면과 치우친 핀': [[['1,2', '0.250']], [['3,4', '0.100']], 60],
    '요구': ['0.05', '0.0000001'],
  });
});

it('624차: 끼움 기호와 IT 등급은 표의 허용차가 되고, 구간의 위 끝은 그 구간에 든다. 표에 없는 기호 · 인치 · 바뀐 구멍과 축은 까닭을 말한다', () => {
  const of = (code: string, n: string, inner?: boolean, unit = 'mm'): string => { const x = codeLimits(code, dec(n)!, unit, inner); return 'fault' in x ? x.fault : `${x.high}/${x.low}`; };
  // 도면에서 늘 보는 짝: 25 H7/g6, 30과 30.001 f7, 50 k6, 80 js10
  expect([of('H7', '25', true), of('g6', '25', false), of('f7', '30', false), of('f7', '30.001', false), of('k6', '50'), of('js10', '80'), of('F8', '10', true), of('p6', '3')]).toEqual(['0.021/0', '-0.007/-0.02', '-0.02/-0.041', '-0.025/-0.05', '0.018/0.002', '0.06/-0.06', '0.035/0.013', '0.012/0.006']);
  expect([of('K7', '25'), of('H4', '25'), of('Js7', '25'), of('H7', '25', false), of('h6', '25', true), of('H7', '1', true, 'in'), of('H7', '501'), of('H7', '0')]).toEqual(['code', 'code', 'code', 'side', 'side', 'unit', 'size', 'size']);
  // 두 자리 등급은 기호 하나다. 전에는 h11을 h1 ±1로, js10을 js1 ±0으로 읽었다
  expect(['h11', 'JS10', 'H7 +0.021/0', 'H11(+0.13/0)', 'h6'].map((v) => readTol(v, 'size'))).toEqual([{ fit: 'h11' }, { fit: 'JS10' }, { low: '0', high: '0.021', fit: 'H7' }, { low: '0', high: '0.13', fit: 'H11' }, { fit: 'h6' }]);
  // 표의 폭은 등급의 식(i = 0.45·∛D + 0.001·D, D는 구간의 기하 평균)에서 반올림만큼만(6 mm까지는 16%, 그 위는 9%) 다르다: 한 칸을 잘못 옮기면 걸린다
  const ends = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
  const off = ends.flatMap((to, k) => ([[6, 10], [7, 16], [8, 25], [9, 40], [10, 64], [11, 100], [12, 160], [13, 250], [14, 400]] as const).flatMap(([grade, many]) => {
    const D = Math.sqrt((k ? ends[k - 1]! : 1) * to);
    const want = (many * (0.45 * Math.cbrt(D) + 0.001 * D)) / 1000;
    const got = Number(of(`H${grade}`, String(to)).split('/')[0]);
    return Math.abs(got / want - 1) < (k < 2 ? 0.16 : 0.09) ? [] : [`${to} IT${grade} ${got} ≠ ${want.toFixed(4)}`];
  }));
  expect(off).toEqual([]);
});

it('624차: 거꾸로 밟는 데에서도 떨어진 것과 겹친 것을 바로 말하고, 틈에 들지 않는 치수의 공차는 몰라도 답한다', () => {
  // 오른쪽에서 왼쪽으로 밟아 온 두 면: 4.8은 떨어진 것, 5.1은 겹친 것이다
  const gap = (x: number): string => (chainOf([flat('m', 10, 1), flat('m', 5, -1), flat('n', x, 1), flat('n', 20, -1)], 'auto', 4) as Chain).apart.map((q) => q.gap.toFixed(3)).join();
  const a = flat('m', 0, 1);
  const x = flat('m', 10, 1);
  const c = chainOf([a, x, a, flat('m', 30, -1)], 'auto', 4) as Chain;
  const open = (...own: (string | null)[]): number[] => openOf(c, c.links.map((l, i) => tellLink(l, own[i] === null ? {} : { own: readTol(own[i]!, 'size')! }))).unknown;
  expect([gap(4.8), gap(5.1), gap(5), c.links.length, open(null, '±0.1'), open('±0.1', null), open('±0.1', '≤30')]).toEqual(['0.200', '-0.100', '', 2, [], [1], [1]]);
});
