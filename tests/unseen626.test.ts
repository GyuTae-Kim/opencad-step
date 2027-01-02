/**
 * 626차: 밖에서 보이지 않는 부품(unseen.ts). 상자로만 지은 통 안의 부품을, 눈으로 답을 아는 자리에 놓고 본다.
 * 무작위 통과 식으로 잰 줄의 견줌은 저장소 밖의 자(r626/unseenrand)가 한다
 */
import { expect, it } from 'vitest';
import { findUnseen, type UnseenMesh } from '../src/app/unseen';

type B = [number, number, number, number, number, number];
/** 상자들 하나의 그물 */
function mesh(list: readonly B[], more: Partial<UnseenMesh> = {}): UnseenMesh {
  const [P, I, S]: [number[], number[], number[]] = [[], [], [0]];
  for (const b of list)
    for (let k = 0; k < 3; k++)
      for (const s of [0, 3]) {
        const at = P.length / 3;
        for (const [p, q] of [[0, 0], [3, 0], [3, 3], [0, 3]] as const) {
          const c = [0, 0, 0];
          c[k] = b[k + s]!;
          c[(k + 1) % 3] = b[((k + 1) % 3) + p]!;
          c[(k + 2) % 3] = b[((k + 2) % 3) + q]!;
          P.push(...c);
        }
        I.push(at, at + 1, at + 2, at, at + 2, at + 3);
        S.push(I.length / 3);
      }
  return { positions: Float32Array.from(P), indices: Uint32Array.from(I), triStart: S, ...more };
}
/** 안이 빈 통(벽 w)의 위 벽에 네모 구멍 */
function crate(lo: number, hi: number, w: number, hole: readonly [number, number, number, number] | null): { body: B[]; lid: B[] } {
  const [a, b, t] = [lo + w, hi - w, hi - w];
  const body: B[] = [[lo, lo, lo, hi, hi, a], [lo, lo, a, a, hi, t], [b, lo, a, hi, hi, t], [a, lo, a, b, a, t], [a, b, a, b, hi, t]];
  if (!hole) return { body, lid: [[lo, lo, t, hi, hi, hi]] };
  const [x0, y0, x1, y1] = hole;
  return { body, lid: [[lo, lo, t, hi, y0, hi], [lo, y1, t, hi, hi, hi], [lo, y0, t, x0, y1, hi], [x1, y0, t, hi, y1, hi]] };
}
/** 부품마다의 갈래 */
const kinds = (...parts: UnseenMesh[]): string => findUnseen({ meshes: parts, seats: parts.map((_, i) => [i]) }).map((s) => s.kind).join(' ');
const part: B = [40, 40, 2, 60, 60, 12];

it('626차: 막힌 통 속은 막혔다고, 1 mm 구멍으로만 보이는 부품은 보인다고, 비쳐 보이는 뚜껑 밑은 보인다고 한다', () => {
  const shut = crate(0, 100, 2, null);
  const pin = crate(0, 100, 2, [49.5, 49.5, 50.5, 50.5]);
  const seen = [
    kinds(mesh([...shut.body, ...shut.lid]), mesh([part])),
    kinds(mesh([...pin.body, ...pin.lid]), mesh([part])),
    // 구멍에서 보이는 것은 바로 밑뿐이라, 벽 쪽의 얇은 것은 뚜껑에 가린다
    kinds(mesh([...pin.body, ...pin.lid]), mesh([[2, 2, 90, 10, 10, 98]])),
    kinds(mesh(shut.body), mesh(shut.lid, { clear: true }), mesh([part])),
  ];
  expect(seen).toEqual(['open shut', 'open some', expect.stringMatching(/^open (none|shut)$/), 'open open open']);
});

it('626차: 어긋난 두 구멍 너머는 이어져 있어도 보이지 않는다고 하고, 구멍으로 끝이 나온 부품은 보인다고 한다. 표가 없고 옮겨 놓은 그물도 같다', () => {
  const outer = crate(0, 100, 2, [5, 5, 25, 25]);
  const inner = crate(10, 90, 2, [70, 70, 85, 85]);
  const tip = crate(0, 100, 2, [40, 40, 52, 52]);
  const far = (m: UnseenMesh): UnseenMesh => ({ ...m, triStart: undefined, origin: [3, 0, 0], matrix: [0, 25.4, 0, 0, -25.4, 0, 0, 0, 0, 0, 25.4, 0, 9000, -4000, 70, 1] }) as UnseenMesh;
  const seen = [
    kinds(...[mesh([...outer.body, ...outer.lid]), mesh([...inner.body, ...inner.lid]), mesh([[14, 14, 12, 30, 30, 20]])].map(far)),
    kinds(mesh([...tip.body, ...tip.lid]), mesh([[40, 40, 12, 52, 52, 98.5]])),
  ];
  expect(seen).toEqual(['open open none', 'open some']);
});

it('626차: 두꺼운 뚜껑의 좁고 긴 틈으로는 길이 쪽으로 비스듬히도 보인다. 겉의 몇 %만 보이는 것도 찾는다', () => {
  // 벽 10 mm, 틈 1 × 40 mm. 부품은 틈의 바로 밑이 아니라 길이 쪽으로 20 mm 넘게 비켜 있다
  const slot = crate(0, 130, 10, [60, 40, 61, 80]);
  const box = mesh([...slot.body, ...slot.lid]);
  const seen = [
    kinds(box, mesh([[55, 100, 10, 66, 115, 40]])),
    // 가로막는 판의 끝(y = 90)을 스치는 줄은 부품의 윗면에서 y = 104에 닿는다: 거기부터의 띠(겉의 2%쯤)만 보인다
    kinds(box, mesh([[30, 15, 80, 90, 90, 82]]), mesh([[40, 20, 10, 80, 118, 30]])),
    // 틈의 폭 쪽으로 비켜 있으면 보이지 않는다
    kinds(box, mesh([[80, 50, 10, 100, 70, 40]])),
  ];
  expect(seen).toEqual(['open some', 'open some some', 'open none']);
});
