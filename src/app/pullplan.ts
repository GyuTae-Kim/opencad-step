/**
 * 부품을 빼는 차례에 공구를 대어 보기(616차 — 순수, DOM 없음. 워커 pull.worker.ts): 고른 차례(pullout.ts)의 볼트마다, 그때 이미 나간 것을 뺀 자리에서 공구가 들어가고 도는지를 조일 공구(wrench.ts)와 같은 눈으로 본다.
 * 들어가지 않는데 막는 것을 먼저 빼면 되는 볼트는, 그것을 먼저 빼는 차례로 다시 찾는다. 그래도 안 되면 막는 것을 그대로 말한다
 *
 * 일의 양: 볼트의 걸음마다 공구 갈래의 수만큼. 다시 찾기는 많아야 ROUNDS번
 */
import type { Bench, PullAnswer, PullAsk } from './pullout';
import { type EndSay, verdict, type WrenchAsk, wrenchEyes } from './wrench';

/** 볼트 걸음 하나의 공구: 2 됨, 1 모름, 0 안 됨 */
export interface PullTool {
  ends: EndSay[];
  can: 0 | 1 | 2;
}
export interface PullPlan {
  answer: PullAnswer;
  /** 걸음마다. 볼트가 아니거나 공구를 볼 수 없는 볼트면 null */
  tools: (PullTool | null)[];
  /** 공구가 들어가게 먼저 빼기로 한 것(볼트의 번호와 부품들) */
  before: { joint: number; atoms: number[] }[];
}
/** 공구의 물음과, 그 자리마다의 부품 번호 */
export interface PullWrench {
  ask: WrenchAsk;
  atomOf: number[];
}
const ROUNDS = 4;

export function planPull(bench: Pick<Bench, 'solve'>, ask: PullAsk, wrench: PullWrench | null, onProgress: (done: number, total: number) => void = () => {}): PullPlan {
  const eyes = wrench && wrenchEyes(wrench.ask);
  const absent = new Set(ask.gone);
  const seatsOf = (atoms: ReadonlySet<number>): Set<number> => new Set(wrench!.atomOf.flatMap((a, s) => (atoms.has(a) ? [s] : [])));
  const look = (joint: number, gone: ReadonlySet<number>): PullTool | null => {
    if (!eyes || !wrench!.ask.joints[joint]?.ends.length) return null;
    const ends = eyes(joint, seatsOf(gone));
    return { ends, can: verdict(ends) };
  };
  const toolsOf = (answer: PullAnswer): (PullTool | null)[] => answer.steps.map((s) => (s.joint === undefined ? null : look(s.joint, new Set([...absent, ...s.gone]))));
  let answer = bench.solve(ask, onProgress);
  let tools = toolsOf(answer);
  let before: PullPlan['before'] = [];
  const hopeless = new Set<number>();
  for (let n = 0; n < ROUNDS && answer.ok; n++) {
    const never = new Set([...answer.fixed, ...ask.target]);
    const more = answer.steps.flatMap((s, i): PullPlan['before'] => {
      const joint = s.joint;
      if (joint === undefined || tools[i]?.can !== 0 || hopeless.has(joint)) return [];
      const own = ask.joints[joint]!;
      const mine = new Set([...own.out, ...own.off, ...own.loose, ...own.held]);
      const gone = new Set([...absent, ...s.gone]);
      const extra = clear((x) => look(joint, new Set([...gone, ...x])), wrench!.atomOf, (a) => !never.has(a) && !mine.has(a) && !gone.has(a));
      if (!extra) hopeless.add(joint);
      return extra?.length ? [{ joint, atoms: extra }] : [];
    });
    if (!more.length) break;
    const next = [...before];
    for (const m of more) {
      const had = next.find((q) => q.joint === m.joint);
      if (had) had.atoms = [...new Set([...had.atoms, ...m.atoms])];
      else next.push(m);
    }
    const again = bench.solve({ ...ask, before: next }, onProgress);
    if (!again.ok) break;
    [answer, tools, before] = [again, toolsOf(again), next];
  }
  // 차례에 남지 않은 볼트의 것은 말하지 않는다
  const used = new Set(answer.steps.flatMap((s) => (s.joint === undefined ? [] : [s.joint])));
  return { answer, tools, before: before.filter((b) => used.has(b.joint)) };
}
/** 없애면 공구가 들어가는 것들: 막은 것으로 적힌 것부터 빼 보고, 되면 하나씩 되돌려 꼭 있어야 하는 것만. 안 되면 null */
function clear(look: (gone: readonly number[]) => PullTool | null, atomOf: readonly number[], may: (a: number) => boolean): number[] | null {
  let gone: number[] = [];
  for (let seen = look(gone); seen && !seen.can; seen = look(gone)) {
    const hits = new Set(seen.ends.flatMap((e) => [...e.path.hits, ...e.tools.flatMap((t) => (t.ok ? [] : t.hits))]).map((s) => atomOf[s]!));
    const more = [...hits].filter((a) => may(a) && !gone.includes(a));
    if (!more.length) return null;
    gone = [...gone, ...more];
  }
  for (const a of [...gone]) {
    const less = gone.filter((x) => x !== a);
    if (look(less)?.can) gone = less;
  }
  return gone;
}
