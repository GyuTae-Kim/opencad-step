/**
 * 보기 링크(순수, DOM 없음): 카메라·단면·고른 것·분해만 주소 해시(#)에 담는다 — 파일은 담지 않는다(파일은 이 브라우저 밖으로 나가지 않는다).
 * 받는 사람이 같은 파일을 열면(또는 ?sample, 같은 사이트 ?open=) 그 보기를 적용한다.
 *
 * #view=cam:tx,ty,tz,distance,yaw,pitch,p|o;sec:nx,ny,nz,offset;sel:0/2/1,0/3.2;iso:1;exp:60,step
 * iso:1은 고른 것(sel)을 격리한 것, 격리한 것이 고른 것과 다르면 sel과 같은 낱말로 iso:0/0,0/3(512차 — 수 하나뿐인 뿌리 마디는 iso:1과 헷갈리지 않게 1-1.
 * 511차까지의 앱은 1이 아닌 iso를 건너뛰어 격리 없이 연다). dim은 「나머지 흐리게」로 격리한 것 — iso와 같은 꼴(513차, 512차까지의 앱은 건너뛴다).
 * (수는 유효 숫자 7자리, 각은 라디안, p = 원근·o = 평행)
 * sel은 나무 자리 낱말을 쉼표로 이은 것(마디·몸체·이웃 범위 — 만들고 푸는 것은 selink.ts). 예전 링크의 마디 하나(sel:0/2/1)도 같은 꼴이다.
 * exp는 분해 정도(1~100%)와 방식(step = 조립 단계별, all = 한꺼번에, 582차 way = 조립한 방향으로 — 방식이 없거나 모르는 것이면 step), 방향을 고르면 셋째 값으로 그 방향
 * (x·y·z, 화면 가로 sx·화면 세로 sy·화면 평면 sp — 예: exp:60,step,z, 없으면 사방). 화면 방향은 넷째·다섯째 값으로 그 방향을 정한
 * 카메라 각(yaw·pitch, 라디안 — 예: exp:60,step,sx,0.7853982,0.5235988)을 담아, 받는 쪽이 링크의 카메라와 상관없이 같은 방향으로 벌린다.
 * 예전 앱은 모르는 열쇠라 건너뛰고, 방향을 모르는 앱(31차까지는 화면 방향을 모른다)은 셋째 값 뒤를 건너뛰어 사방으로 벌린다.
 * exm은 끌어 옮긴 부품의 손질(exp의 방향 것 — 꼴은 분해 조각 explodetweak.ts가 만들고 푼다, 여기서는 글 그대로 나른다). exp가 없으면 버린다.
 * 34차까지의 앱은 모르는 열쇠라 건너뛰어 손질 없이 계획대로 벌린다.
 * 515차: hid는 숨긴 것(눈·숨기기·부품별 보이기 — sel과 같은 낱말), lay는 끈 레이어 번호(레이어 없음은 −1)를 쉼표로 — 파일 처음 켜고 끄기와 다를 때만(모두 켜면 빈 값 lay:).
 * 받는 쪽은 둘 다 링크대로(없으면 숨긴 것 없음 · 파일 처음 레이어 — 격리와 같음). 전에는 담지 않아 받는 쪽이 보낸 쪽이 숨긴 것을 보거나 켠 레이어를 보지 못했다. 514차까지의 앱은 건너뛴다.
 * 516차: pmi는 끈 표현 PMI(PMI 탭 차례 번호, 0부터 — 이웃은 범위 2-5, 상자 · 「숨기기」로 끈 것 모두), 「표현 PMI 보이기」를 껐으면 맨 앞에 off — 꺼진 것이 있을 때만(pmi:off,1 · pmi:0-1).
 * 받는 쪽은 링크대로(없으면 모두 켬 — 파일 처음). 전에는 담지 않아 받는 쪽이 보낸 쪽이 끈 PMI를 봤다. 515차까지의 앱은 건너뛴다.
 * 517차: psel은 고른 표현 PMI, piso · pdim은 「이것만 보기」 · 「나머지 흐리게」로 격리한 표현 PMI(pmi와 같은 PMI 탭 차례 번호 · 범위 — 나무에 없어 sel · iso · dim 낱말에 들지 않는다).
 * iso:1 · dim:1은 sel과 psel을 합한 고른 것을 격리한 것. 전에는 PMI만 고르거나 격리하면 고른 것 · 격리가 빠지고, 부품과 함께면 받는 쪽이 그 PMI를 숨겼다. 516차까지의 앱은 건너뛴다.
 * 520차: unit은 카메라 · 단면 · 손질 값을 적은 장면 단위(mm · inch · m) — 519차 앞 판과 장면 단위가 다른 문서(데시미터 · 밀 · 피트 · 야드 · 마일 등 — doc oldUnits)에서만 담는다.
 * unit이 없는 링크는 받는 문서의 519차 앞 단위로 적힌 것으로 읽고(그 판들이 만든 링크), 다르면 앱이 scaleViewLink · 손질 도구로 이 문서 단위로 바꾼다.
 * 전에는 519차가 그 파일들의 장면 단위를 바꿔 옛 링크가 25.4배 · 39.37배 다른 크기로 걸렸다. 519차까지의 앱은 건너뛴다.
 * 597차: mov는 움직여 본 자세(모델 트리의 「움직여 보기」) — t(돌리기) · s(밀기), 축 위의 점 셋, 방향 셋, 처음 · 끝 · 지금(각은 도, 길이는 장면 단위), 그 뒤 움직인 부품(sel과 같은 낱말). 596차까지의 앱은 건너뛴다.
 */
import type { CameraState } from 'opencad-viewer3d';
import type { ExplodeAxis, ExplodeMode, ExplodeView } from './explode';

export interface ViewLink {
  cam?: Pick<CameraState, 'target' | 'distance' | 'yaw' | 'pitch' | 'projection'>;
  /** 단면 평면(normal·p > offset 쪽을 잘라 낸다) */
  sec?: { normal: [number, number, number]; offset: number };
  /** 고른 것: 나무 자리 낱말(마디 "0/2", 몸체 "0/2.3", 범위 "0/2/1-4"·"0/2.1-3") */
  sel?: string[];
  /** 격리: true = 고른 것(sel)만 보기, 낱말 = 고른 것과 다른 격리(512차) */
  iso?: boolean | string[];
  /** 나머지 흐리게(513차 — iso와 같은 꼴, 둘 가운데 하나만) */
  dim?: boolean | string[];
  /** 숨긴 것(515차 — sel과 같은 낱말) */
  hid?: string[];
  /** 끈 레이어 번호(515차 — NO_LAYER는 −1, 빈 배열은 모두 켬). 없으면 파일 처음 켜고 끄기 */
  lay?: number[];
  /** 표현 PMI(516차): off = 「표현 PMI 보이기」 끔, hid = 끈 PMI 번호 범위들([처음, 끝] — PMI 탭 차례). 없으면 모두 켬 */
  pmi?: { off: boolean; hid: [number, number][] };
  /** 고른 표현 PMI(517차 — PMI 탭 차례 번호 범위들) */
  psel?: [number, number][];
  /** 「이것만 보기」 · 「나머지 흐리게」로 격리한 표현 PMI(517차 — 같은 꼴, iso · dim과 같은 쪽 하나만). 격리가 고른 것과 같으면 iso:1 · dim:1 */
  piso?: [number, number][];
  pdim?: [number, number][];
  /** 분해 보기: 정도(0~1, 링크에는 1~100%)와 방식, 방향을 고르면 그 방향(없으면 사방), 화면 방향이면 그 방향을 정한 카메라 각 */
  exp?: { t: number; mode: ExplodeMode; axis?: Exclude<ExplodeAxis, 'free' | 'way'>; view?: ExplodeView };
  /** 분해 손질(exp의 방향에서 끌어 옮긴 부품 — explodetweak.ts 꼴의 글) */
  exm?: string;
  /** 움직여 본 자세(597차) */
  mov?: MoveLink;
  /** 520차: 값을 적은 장면 단위(519차 앞 판과 단위가 다른 문서에서만 — 없으면 받는 문서의 519차 앞 단위) */
  unit?: 'mm' | 'inch' | 'm';
}

/** 돌리거나 민 부품들(sel과 같은 낱말)과 축, 범위와 지금(각은 도) */
export interface MoveLink {
  kind: 'turn' | 'slide';
  o: [number, number, number];
  a: [number, number, number];
  from: number;
  to: number;
  s: number;
  ids: string[];
}
/** 격리 두 꼴의 열쇠(이것만 보기 · 나머지 흐리게) */
const ISO = ['iso', 'dim'] as const;
/** 517차: 고른 · 격리한 표현 PMI의 열쇠 */
const PMI_SETS = ['psel', 'piso', 'pdim'] as const;
/** 손질 글 꼴(수·낱말 글자만, 길이 한도) */
const EXM = /^[0-9.e+\-:,/]{1,4000}$/;
/** 520차: 장면 단위 낱말(unit) */
const UNITS: ReadonlySet<string> = new Set(['mm', 'inch', 'm']);

/**
 * 수 글(유효 숫자 7자리). 265차: scale(보는 거리)을 주면 값이 그 1,000배를 넘는 자릿수만큼 더 — 원점에서 먼 모형(1e9 mm 둘레 3 mm 부품)의 대상점·단면 위치가
 * 7자리로는 100 mm 단위로 반올림돼 링크를 연 쪽이 부품 밖을 봤다. 값이 보는 거리의 1,000배 안이면(보통 모형·확대) 전과 같은 글
 */
const n7 = (v: number, scale?: number): string => {
  const k = scale ? Math.ceil(Math.log10(Math.abs(v) / scale)) - 3 : 0;
  return String(Number(v.toPrecision(k > 0 ? Math.min(17, 7 + k) : 7)));
};
/** 분해 방향 낱말(사방은 링크에 적지 않는다) */
const AXES: ReadonlySet<string> = new Set(['x', 'y', 'z', 'sx', 'sy', 'sp']);
/** 화면 방향(카메라 각을 함께 적는다) */
const SCREEN: ReadonlySet<string> = new Set(['sx', 'sy', 'sp']);
/** 나무 자리 낱말 꼴(마디·몸체, 범위) */
const TOKEN = /^\d+(?:\/\d+)*(?:\.\d+)?(?:-\d+)?$/;
const okSel = (s: readonly string[] | undefined): s is string[] => !!s?.length && s.length <= 5000 && s.every((t) => TOKEN.test(t));
/** 끈 레이어 글(515차 — 번호를 쉼표로, 레이어 없음 −1, 빈 글은 모두 켬) */
const LAY = /^(?:(?:-1|\d{1,6})(?:,(?:-1|\d{1,6})){0,4999})?$/;
/** 끈 표현 PMI 글(516차 — 맨 앞 off, 번호 · 범위를 쉼표로, 빈 글은 모두 켬) */
const PMI = /^(?:(?:off|\d{1,6}(?:-\d{1,6})?)(?:,\d{1,6}(?:-\d{1,6})?){0,4999})?$/;
/** 고른 · 격리한 표현 PMI 글(517차 — 번호 · 범위를 쉼표로, 빈 글은 없음) */
const SPANS = /^\d{1,6}(?:-\d{1,6})?(?:,\d{1,6}(?:-\d{1,6})?){0,4999}$/;
/** PMI 번호 범위들 → 글(이웃은 2-5 — 516차 pmi:와 같은 꼴) */
const spanText = (r: readonly [number, number][]): string => r.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join();
/** 글 → PMI 번호 범위들(꼴은 부르는 쪽이 본다) */
const spansOf = (t: readonly string[]): [number, number][] =>
  t.map((x): [number, number] => {
    const [a, b] = x.split('-').map(Number);
    return [a!, b ?? a!];
  });
/**
 * 258차: 받은 카메라 대상점·거리와 단면 위치(offset ÷ 법선 길이)의 한도 — 코어 장면 좌표 한도(bounds.ts COORD_LIMIT)와 같은 1e15(이 밖의 좌표는 코어도 깨진 값으로 뺀다).
 * 코어는 유한하면 큰 값도 받아 거리 1e308은 투영 행렬이 NaN(먼 면이 Infinity), 대상점 1e308은 시점 행렬이 넘쳐 빈 화면이었고, 단면 위치 −1e308은 모두 잘랐다 — 그 값만 버린다
 */
const LIMIT = 1e15;
const inLimit = (x: number): boolean => Math.abs(x) <= LIMIT;

/** 보기 → 해시 글(앞의 # 없이) */
export function encodeViewLink(v: ViewLink): string {
  const parts: string[] = [];
  if (v.cam) {
    const c = v.cam;
    parts.push(`cam:${[...c.target.map((x) => n7(x, c.distance)), n7(c.distance), n7(c.yaw), n7(c.pitch)].join(',')},${c.projection === 'orthographic' ? 'o' : 'p'}`);
  }
  if (v.sec) parts.push(`sec:${[...v.sec.normal.map((x) => n7(x)), n7(v.sec.offset, v.cam?.distance)].join(',')}`);
  const sel = okSel(v.sel);
  if (sel) parts.push(`sel:${v.sel!.join(',')}`);
  for (const k of ISO) {
    const i = v[k];
    if (Array.isArray(i)) {
      if (okSel(i)) parts.push(`${k}:${/^\d+$/.test(i.join()) ? `${i[0]}-${i[0]}` : i.join()}`);
    } else if (i && (sel || v.psel?.length)) parts.push(`${k}:1`);
  }
  // 517차: 고른 · 격리한 표현 PMI(앱이 PMI 탭 차례로 만든 범위 — 길이는 앱이 본다)
  for (const k of PMI_SETS) {
    const t = v[k]?.length ? spanText(v[k]!) : '';
    if (SPANS.test(t)) parts.push(`${k}:${t}`);
  }
  if (okSel(v.hid)) parts.push(`hid:${v.hid.join()}`);
  if (v.lay && LAY.test(v.lay.join())) parts.push(`lay:${v.lay.join()}`);
  // 앱이 PMI 탭 차례로 만든 범위라 꼴은 늘 맞다 — 길이는 앱이 본다(링크 2,000자에 들지 않으면 빼고 알림)
  const pmi = v.pmi && [...(v.pmi.off ? ['off'] : []), ...(v.pmi.hid.length ? [spanText(v.pmi.hid)] : [])].join();
  if (pmi) parts.push(`pmi:${pmi}`);
  if (v.exp && v.exp.t > 0) {
    const a = v.exp.axis;
    const w = v.exp.view;
    const ax = a && AXES.has(a) ? `,${a}${SCREEN.has(a) && w && Number.isFinite(w.yaw) && Number.isFinite(w.pitch) ? `,${n7(w.yaw)},${n7(w.pitch)}` : ''}` : '';
    parts.push(`exp:${Math.max(1, Math.min(100, Math.round(v.exp.t * 100)))},${v.exp.mode}${ax}`);
    if (v.exm && EXM.test(v.exm)) parts.push(`exm:${v.exm}`);
  }
  if (v.mov && okSel(v.mov.ids)) {
    const { kind, o, a, from, to, s, ids } = v.mov;
    parts.push(`mov:${kind === 'turn' ? 't' : 's'},${[...o.map((x) => n7(x, v.cam?.distance)), ...[...a, from, to, s].map((x) => n7(x))].join()},${ids.join()}`);
  }
  if (parts.length && v.unit && UNITS.has(v.unit)) parts.push(`unit:${v.unit}`);
  return parts.length ? `view=${parts.join(';')}` : '';
}

/**
 * 해시 글(# 있어도 됨) → 보기, 아니면 null.
 * 500차: dropped를 주면 꼴이 아니라 버린 칸의 열쇠(cam·sec·sel·exp·exm·515차 hid·lay·516차 pmi·517차 psel·piso·pdim·520차 unit)와 쌍점 없는 조각(잘린 끝 — 빈 열쇠 '')을 담는다 — 남은 칸만 걸 때
 * 앱이 「일부를 읽지 못했습니다」를 알린다(NN/g 오류 메시지 「Concisely and precisely describe the issue」). 앞 판이 모르는 열쇠·빈 조각은 담지 않는다
 */
export function decodeViewLink(hash: string, dropped?: string[]): ViewLink | null {
  const h = hash.replace(/^#/, '');
  const m = /(?:^|&)view=([^&]*)/.exec(h);
  if (!m) return null;
  let body: string;
  try {
    body = decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
  const out: ViewLink = {};
  for (const part of body.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) {
      if (part) dropped?.push('');
      continue;
    }
    const key = part.slice(0, i);
    const val = part.slice(i + 1);
    if (key === 'cam') {
      const xs = val.split(',');
      const nums = xs.slice(0, 6).map(Number);
      if (nums.length === 6 && nums.every(Number.isFinite) && nums[3]! > 0 && nums.slice(0, 4).every(inLimit)) out.cam = { target: [nums[0]!, nums[1]!, nums[2]!], distance: nums[3]!, yaw: nums[4]!, pitch: nums[5]!, projection: xs[6] === 'o' ? 'orthographic' : 'perspective' };
      else dropped?.push(key);
    } else if (key === 'sec') {
      const nums = val.split(',').map(Number);
      const len = Math.hypot(nums[0]!, nums[1]!, nums[2]!);
      if (nums.length === 4 && nums.every(Number.isFinite) && len > 0 && len < Infinity && inLimit(nums[3]! / len)) out.sec = { normal: [nums[0]!, nums[1]!, nums[2]!], offset: nums[3]! };
      else dropped?.push(key);
    } else if (key === 'sel') {
      const t = val.split(',');
      if (okSel(t)) out.sel = t;
      else dropped?.push(key);
    }
    else if (key === 'hid') {
      const t = val.split(',');
      if (okSel(t)) out.hid = t;
      else dropped?.push(key);
    } else if (key === 'lay') {
      if (LAY.test(val)) out.lay = val ? val.split(',').map(Number) : [];
      else dropped?.push(key);
    } else if (key === 'pmi') {
      // 맨 앞 off, 그 뒤 번호 · 범위(처음-끝)
      const t = val ? val.split(',') : [];
      if (PMI.test(val)) out.pmi = { off: t[0] === 'off', hid: spansOf(t.filter((x) => x !== 'off')) };
      else dropped?.push(key);
    } else if (key === 'psel' || key === 'piso' || key === 'pdim') {
      if (SPANS.test(val)) out[key] = spansOf(val.split(','));
      else dropped?.push(key);
    } else if (key === 'iso' || key === 'dim') {
      const t = val.split(',');
      if (/^\d+$/.test(val) || !okSel(t)) out[key] = val === '1';
      else out[key] = t;
    }
    else if (key === 'exp') {
      const [pct, mode, axis, yaw, pitch] = val.split(',');
      const n = Number(pct);
      if (pct && Number.isFinite(n) && n > 0) {
        out.exp = { t: Math.min(100, n) / 100, mode: mode === 'all' || mode === 'way' ? mode : 'step' };
        // 조립한 방향으로는 방향을 고르지 않는다
        if (mode !== 'way' && axis && AXES.has(axis)) out.exp.axis = axis as Exclude<ExplodeAxis, 'free' | 'way'>;
        // 화면 방향의 카메라 각(없거나 수가 아니면 받는 쪽이 링크의 카메라로 정한다)
        const w = [yaw, pitch].map((x) => (x ? Number(x) : NaN));
        if (axis && SCREEN.has(axis) && w.every(Number.isFinite)) out.exp.view = { yaw: w[0]!, pitch: w[1]! };
      } else dropped?.push(key);
    } else if (key === 'exm') {
      if (EXM.test(val)) out.exm = val;
      else dropped?.push(key);
    } else if (key === 'mov') {
      const [kind, ...t] = val.split(',');
      const n = t.slice(0, 9).map(Number);
      const ids = t.slice(9);
      if ((kind === 't' || kind === 's') && n.length === 9 && n.every((x) => Number.isFinite(x) && inLimit(x)) && Math.hypot(n[3]!, n[4]!, n[5]!) > 0 && n[6]! <= 0 && n[7]! >= 0 && n[8]! >= n[6]! && n[8]! <= n[7]! && okSel(ids))
        out.mov = { kind: kind === 't' ? 'turn' : 'slide', o: [n[0]!, n[1]!, n[2]!], a: [n[3]!, n[4]!, n[5]!], from: n[6]!, to: n[7]!, s: n[8]!, ids };
      else dropped?.push(key);
    } else if (key === 'unit') {
      if (UNITS.has(val)) out.unit = val as ViewLink['unit'];
      else dropped?.push(key);
    }
  }
  for (const k of ISO) if (out[k] === true && !out.sel && !out.psel) delete out[k];
  if (out.exm && !out.exp) delete out.exm;
  return out.cam || out.sec || out.sel || out.exp || out.mov || out.hid || out.lay || out.pmi || PMI_SETS.some((k) => out[k]) || ISO.some((k) => Array.isArray(out[k])) ? out : null;
}

/**
 * 520차: 받는 문서 단위로 바꾼 링크 — k(링크 단위 → 문서 단위 배율, display.ts savedScale)배로 카메라 대상점 · 거리와 단면 위치를 바꾼다
 * (각 · 투영 · 법선은 그대로, 손질 글은 손질 도구가 같은 k로). 바꾼 값이 받을 때의 한도(LIMIT) 밖이면 그 칸을 뺀다. k가 1이면 그대로
 */
export function scaleViewLink(v: ViewLink, k: number): ViewLink {
  if (k === 1 || !(k > 0) || !Number.isFinite(k)) return v;
  const out: ViewLink = { ...v };
  if (v.cam) {
    const target = v.cam.target.map((x) => x * k) as typeof v.cam.target;
    const distance = v.cam.distance * k;
    if (distance > 0 && [...target, distance].every(inLimit)) out.cam = { ...v.cam, target, distance };
    else delete out.cam;
  }
  if (v.sec) {
    const offset = v.sec.offset * k;
    if (inLimit(offset / Math.hypot(...v.sec.normal))) out.sec = { ...v.sec, offset };
    else delete out.sec;
  }
  if (v.mov) {
    const q = v.mov.kind === 'slide' ? k : 1;
    out.mov = { ...v.mov, o: v.mov.o.map((x) => x * k) as MoveLink['o'], from: v.mov.from * q, to: v.mov.to * q, s: v.mov.s * q };
  }
  return out;
}

/** 지금 주소에 보기 해시를 붙인 공유 주소(다른 해시 인자는 남기고 view만 바꾼다) */
export function viewUrl(href: string, v: ViewLink): string {
  const u = new URL(href);
  const rest = u.hash
    .replace(/^#/, '')
    .split('&')
    .filter((p) => p && !p.startsWith('view='));
  const enc = encodeViewLink(v);
  u.hash = [...rest, ...(enc ? [enc] : [])].join('&');
  return u.href;
}
