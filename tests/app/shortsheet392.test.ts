/**
 * 392차(SKP 397·398차 꼴 — 좁고 낮은 마우스 창의 아래 시트): 아래 시트는 포인터와 상관없이 폭 760px 밑에서 선다(styles.css `(max-width: 759.98px)` 덩이 —
 * 작업 영역 세로 · 패널 높이 --sheet-h). 322차는 그 시트가 낮을 때의 패널째 굴림 · 모델 트리 본문 최소 96px · 작업 영역 기준 손잡이를 손가락 갈래
 * `(pointer: coarse) and (max-width: 759.98px) and (max-height: 499.98px)`에만 두어, 같은 시트를 쓰는 좁고 낮은 마우스 · 트랙패드 창
 * (데스크톱 400% 확대 1280×1024 → 320×256 · 1920×1080 → 480×270, 200% 확대 1280×720 → 640×360, 작은 창 700×450)에는 닿지 않았다(391차 후보 표 (나)).
 * 392차는 그 자리 규칙을 포인터와 상관없는 `(max-width: 759.98px) and (max-height: 499.98px)` 덩이로 옮기고, 손가락 갈래에는 손가락 손잡이(24px) 자리만 남겼다.
 * jsdom은 배치를 하지 않으므로 배치를 재지 않고 미디어 조건 셈만(styles.css 규칙을 화면마다 골라 원문 뒤가 앞을 덮음 — SKP shortsheet397 · coarselow398 꼴).
 * 앱을 띄우지 않는다(소스 글만 — 정리할 시계 0).
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = strip(readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8'));
const APP = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');

// ───────────────────────── styles.css 규칙 읽기(SKP shortsheet397 꼴) ─────────────────────────

interface Rule {
  sels: string[];
  body: string;
  media: string[];
}
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** 규칙 차례대로(감싼 @media 조건 · 선택자 낱낱 · 몸) — @media 밖 @ 덩이(@keyframes 등)는 건너뜀 */
function readRules(src: string, media: string[] = [], out: Rule[] = []): Rule[] {
  for (let i = 0; ; ) {
    const open = src.indexOf('{', i);
    if (open < 0) return out;
    let depth = 1;
    let j = open + 1;
    for (; j < src.length && depth; j++) depth += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0;
    const head = src.slice(i, open).trim();
    const inner = src.slice(open + 1, j - 1);
    if (head.startsWith('@media')) readRules(inner, [...media, norm(head.slice(6))], out);
    else if (!head.startsWith('@')) out.push({ sels: head.split(',').map(norm), body: inner, media });
    i = j;
  }
}
const RULES = readRules(CSS);

interface Form {
  name: string;
  w: number;
  h: number;
  coarse: boolean;
}
/** 미디어 조건 하나(브라우저 탭 · 보통 설정 — 강제 색 · 움직임 줄이기 · 인쇄 · 설치 앱은 아님) */
function feature(f: string, m: Form): boolean {
  const t = f.trim();
  if (t === 'screen' || t === 'all') return true;
  const q = /^\(\s*([\w-]+)\s*:\s*([^)]*?)\s*\)$/.exec(t);
  if (!q) return false;
  const [, k, v] = q as unknown as [string, string, string];
  if (k === 'pointer') return v === (m.coarse ? 'coarse' : 'fine');
  if (k === 'max-width') return m.w <= parseFloat(v);
  if (k === 'min-width') return m.w >= parseFloat(v);
  if (k === 'max-height') return m.h <= parseFloat(v);
  if (k === 'min-height') return m.h >= parseFloat(v);
  return false;
}
/** 미디어 목록(쉼표 = 또는, and = 그리고, 앞 not = 뒤집기) */
const mediaMatch = (q: string, m: Form): boolean =>
  q.split(',').some((part) => {
    let p = part.trim();
    const not = p.startsWith('not ');
    if (not) p = p.slice(4);
    const ok = p.split(/\s+and\s+/).every((f) => feature(f, m));
    return not ? !ok : ok;
  });

/** 선택자마다 그 선택자를 품은 규칙(원문 차례) */
const BY_SEL = new Map<string, Rule[]>();
for (const r of RULES) for (const s of r.sels) BY_SEL.set(s, [...(BY_SEL.get(s) ?? []), r]);

/** 그 꼴에서 선택자가 받는 선언(같은 속성은 원문 뒤가 이김) */
function decls(m: Form, sel: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of BY_SEL.get(sel) ?? []) {
    if (!r.media.every((q) => mediaMatch(q, m))) continue;
    for (const d of r.body.split(';')) {
      const c = d.indexOf(':');
      if (c > 0) out.set(d.slice(0, c).trim(), d.slice(c + 1).trim());
    }
  }
  return out;
}
const px = (v: string | undefined): number => (v && /^-?\d+(\.\d+)?px$/.test(v.trim()) ? parseFloat(v) : NaN);

/** 패널 본문이 이만큼은 보여야(322차 · NC 311차 · SKP 325 · 397차와 같은 값) */
const BODY_MIN = 96;

interface Sheet {
  sheet: boolean;
  scrolls: boolean;
  position: string;
  bodyMin: number;
  /** 시트 손잡이 [위, 아래](시트 위 끝 기준 px — 패널이 자리를 잡지 않으면 작업 영역 기준 bottom = 시트 높이 − N) */
  resizer: [number, number] | null;
}
function sheetOf(m: Form): Sheet {
  const panel = decls(m, '.panel');
  const rz = decls(m, '.panel-resizer');
  const sheet = decls(m, '.workspace').get('flex-direction') === 'column';
  const position = panel.get('position') ?? '';
  const h = px(rz.get('height'));
  const below = /^calc\(var\(--sheet-h\) - ([\d.]+)px\)$/.exec(rz.get('bottom') ?? '');
  let resizer: [number, number] | null = null;
  if (sheet) {
    const top = rz.get('top') === 'auto' && below && position === 'static' ? Number(below[1]) - h : px(rz.get('top'));
    resizer = [top, top + h];
  }
  return {
    sheet,
    scrolls: /^(auto|scroll)$/.test(panel.get('overflow-y') ?? panel.get('overflow') ?? ''),
    position,
    bodyMin: px(decls(m, '.panel-body').get('min-height')) || 0,
    resizer,
  };
}
const lowSheet = (m: Form): boolean => {
  const s = sheetOf(m);
  return s.scrolls && s.bodyMin === BODY_MIN;
};

// ───────────────────────── 화면 꼴 ─────────────────────────

/** 좁고 낮은 마우스 창(아래 시트 — 고칠 꼴): 데스크톱 확대(WCAG 1.4.10 기준 320×256 포함) · 작은 창 · 꼴 경계 */
const SHORT_NARROW_MOUSE: Form[] = [
  { name: '400% 확대 1280×1024 → 320×256', w: 320, h: 256, coarse: false },
  { name: '400% 확대 1920×1080 → 480×270', w: 480, h: 270, coarse: false },
  { name: '200% 확대 1280×720 → 640×360', w: 640, h: 360, coarse: false },
  { name: '작은 마우스 창 700×450', w: 700, h: 450, coarse: false },
  { name: '좁은 · 낮은 꼴 경계 759×499', w: 759, h: 499, coarse: false },
];
/** 손잡이 자리 · 크기를 견줄 같은 포인터의 높은 시트(패널이 자리를 잡은 보통 시트) */
const TALL_MOUSE: Form = { name: '좁은 마우스 창 600×800', w: 600, h: 800, coarse: false };
const TALL_PHONE: Form = { name: '휴대폰 세로 390×844', w: 390, h: 844, coarse: true };
/** 322차 손가락 낮은 시트(그대로여야) */
const PHONE_LOW: Form = { name: '휴대폰 가로 740×360', w: 740, h: 360, coarse: true };
/** 바뀌지 않아야 할 꼴: 넓은 화면(옆 패널) · 좁고 높은 창 · 넓고 낮은 창(옆 패널) · 높이 경계 · 손가락 넓은 가로 */
const UNCHANGED: Form[] = [
  { name: '넓은 화면(마우스 1280×800)', w: 1280, h: 800, coarse: false },
  TALL_MOUSE,
  { name: '넓고 낮은 마우스 창(1280×450 — 옆 패널)', w: 1280, h: 450, coarse: false },
  { name: '넓은 꼴 경계 마우스 760×450(옆 패널)', w: 760, h: 450, coarse: false },
  { name: '높이 경계 마우스 700×500', w: 700, h: 500, coarse: false },
  TALL_PHONE,
  { name: '휴대폰 가로 844×390(옆 패널)', w: 844, h: 390, coarse: true },
  { name: '태블릿 가로 1024×768', w: 1024, h: 768, coarse: true },
];

describe('392차: 좁고 낮은 마우스 창의 아래 시트도 패널째 굴림 · 본문 최소 96px · 작업 영역 기준 손잡이(322차 덩이의 손가락 갈래)', () => {
  it('셈이 앱 꼴을 읽는다 — 폭 760 밑은 마우스도 아래 시트, 322차 휴대폰 가로는 낮은 시트 그대로(손잡이 24px · 아래 끝 = 머리 손잡이 띠 14px)', () => {
    expect(SHORT_NARROW_MOUSE.map((m) => sheetOf(m).sheet)).toEqual(SHORT_NARROW_MOUSE.map(() => true));
    expect(sheetOf(TALL_MOUSE)).toEqual({ sheet: true, scrolls: false, position: 'relative', bodyMin: 0, resizer: [-7, 7] });
    expect(sheetOf(PHONE_LOW)).toEqual({ sheet: true, scrolls: true, position: 'static', bodyMin: BODY_MIN, resizer: [-10, 14] });
    expect(sheetOf(TALL_PHONE).resizer).toEqual([-10, 14]);
  });

  it('좁고 낮은 마우스 창: 패널째 굴림(자리 잡지 않음) · 본문 최소 96px · 손잡이는 높은 마우스 시트와 같은 자리 · 크기(시트 위 끝 ± 7px)', () => {
    const bad: string[] = [];
    const want = sheetOf(TALL_MOUSE).resizer!;
    for (const m of SHORT_NARROW_MOUSE) {
      const s = sheetOf(m);
      if (!s.scrolls) bad.push(`${m.name}: 패널이 굴리지 않음`);
      if (s.scrolls && s.position !== 'static') bad.push(`${m.name}: 패널이 굴림 상자인데 자리 잡은 채(${s.position}) — 손잡이가 잘리고 함께 굴러감`);
      if (s.bodyMin !== BODY_MIN) bad.push(`${m.name}: 본문 최소 ${s.bodyMin}px(${BODY_MIN} 아님)`);
      if (JSON.stringify(s.resizer) !== JSON.stringify(want)) bad.push(`${m.name}: 손잡이 ${s.resizer?.join('~')}px(높은 마우스 시트 ${want.join('~')}px와 다름)`);
    }
    expect(bad, '어긴 것').toEqual([]);
  });

  it('덩이가 닿는 꼴 = 아래 시트(폭 760 밑)이면서 높이 500 밑 — 포인터와 상관없이 격자 전수, 손잡이는 포인터마다 높은 시트와 같은 자리', () => {
    const bad: string[] = [];
    for (const coarse of [false, true])
      for (let w = 280; w <= 1440; w += 40)
        for (let h = 200; h <= 1100; h += 30) {
          const m = { name: `${coarse ? '손가락' : '마우스'} ${w}×${h}`, w, h, coarse };
          const want = w <= 759.98 && h <= 499.98;
          if (lowSheet(m) !== want) bad.push(`${m.name}: 덩이 ${lowSheet(m) ? '닿음' : '안 닿음'}(바란 것 ${want ? '닿음' : '안 닿음'})`);
          if (want && JSON.stringify(sheetOf(m).resizer) !== JSON.stringify(sheetOf(coarse ? TALL_PHONE : TALL_MOUSE).resizer)) bad.push(`${m.name}: 손잡이 자리가 높은 시트와 다름`);
        }
    for (const [w, h] of [[759, 499], [760, 499], [759, 500], [760, 500]] as const)
      for (const coarse of [false, true]) {
        const m = { name: `${coarse ? '손가락' : '마우스'} ${w}×${h}`, w, h, coarse };
        if (lowSheet(m) !== (w <= 759.98 && h <= 499.98)) bad.push(`${m.name}: 경계 판정이 다름`);
      }
    for (const m of UNCHANGED) if (lowSheet(m)) bad.push(`${m.name}: 바뀌지 않아야 할 꼴에 덩이가 닿음`);
    expect(bad, '어긴 것').toEqual([]);
  });
});

// ───────────────────────── 가드: 손가락 · 낮은 창 갈래만 둔 덩이(SKP 398차 꼴) ─────────────────────────

/** 한 갈래(쉼표로 나눈 것)에 손가락 조건과 높이 상한이 함께 있음 */
const coarseLowPart = (q: string): boolean => q.split(',').some((p) => /\(\s*pointer\s*:\s*coarse\s*\)/.test(p) && /\(\s*max-height\s*:/.test(p));

/**
 * 손가락 입력 · 손가락 크기 맞춤이라 마우스 창에 없어야 맞는 「질의 → 선택자」(까닭과 함께 — 새로 더할 때도 까닭을 적는다).
 * 공간(본문 최소 · 굴림 · 자리) 규칙은 여기에 넣지 않는다.
 */
const TOUCH_ONLY: Record<string, string> = {
  '(pointer: coarse) and (max-width: 759.98px) and (max-height: 640px) → :root':
    '51차 손가락 시트 처음 높이 60% — 손가락 시트 처음 높이 50% 덩이(높이 조건 없음)와 짝인 손가락 기기 기본값; 마우스 시트 처음 높이 44%는 높이와 상관없이 하나, 낮은 마우스 창의 본문 96px은 392차 덩이가 지킴',
  '(pointer: coarse) and (max-width: 759.98px) and (max-height: 499.98px) → .panel-resizer':
    '322차 손가락 손잡이 24px(시트 위 10px · 머리 손잡이 띠 14px)의 작업 영역 기준 자리 — 마우스 손잡이(14px)는 392차 덩이의 시트 위 끝 ± 7px',
  '(pointer: coarse) and (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px) → .toolbar':
    '손가락 44px 단추 일곱이 한 줄에 들게 좌우 틈 4px — 마우스 막대는 55차 다시 흐르기 덩이',
};

interface Block {
  query: string;
  sels: string[];
}
/** 손가락 · 낮은 창 갈래를 품은 @media 덩이(질의마다 선택자 모음) */
function coarseLowBlocks(rules: Rule[]): Block[] {
  const by = new Map<string, string[]>();
  for (const r of rules) {
    const q = r.media.find(coarseLowPart);
    if (q === undefined) continue;
    by.set(q, [...(by.get(q) ?? []), ...r.sels]);
  }
  return [...by].map(([query, sels]) => ({ query, sels }));
}
/** 가드: 표의 손가락 전용 선택자가 아니면 좁고 낮은 마우스 창 모두에 닿아야 한다 */
function violations(blocks: Block[]): string[] {
  const bad: string[] = [];
  for (const b of blocks) {
    const rest = b.sels.filter((s) => !(`${b.query} → ${s}` in TOUCH_ONLY));
    if (!rest.length) continue;
    for (const m of SHORT_NARROW_MOUSE) if (!mediaMatch(b.query, m)) bad.push(`@media ${b.query} { ${rest.join(', ')} }: ${m.name}에 닿지 않음(손가락 갈래만)`);
  }
  return bad;
}
const BLOCKS = coarseLowBlocks(RULES);

describe('392차 가드: 손가락 · 낮은 창 갈래만 둔 자리 덩이 0(SKP 398차 꼴)', () => {
  it('셈이 덩이를 읽는다 — 손가락 · 낮은 창 갈래 덩이가 있고 모두 휴대폰 가로(740×360)에 닿는다', () => {
    expect(BLOCKS.length, '읽은 질의 수').toBeGreaterThanOrEqual(3);
    for (const b of BLOCKS) expect(mediaMatch(b.query, PHONE_LOW), b.query).toBe(true);
  });

  it('손가락 전용 표를 빼면 모두 좁고 낮은 마우스 창에도 닿는다', () => {
    expect(violations(BLOCKS), '어긴 덩이').toEqual([]);
  });

  it('손가락 전용 표는 실제로 그 덩이에 있는 「질의 → 선택자」만(낡은 뺌 0)', () => {
    const seen = new Set(BLOCKS.flatMap((b) => b.sels.map((s) => `${b.query} → ${s}`)));
    expect(Object.keys(TOUCH_ONLY).filter((k) => !seen.has(k)), '덩이에 없는 뺌').toEqual([]);
  });

  it('자기 확인: 392차 전 322차 덩이(손가락 갈래에 굴림 · 본문 최소)는 가드가 잡는다', () => {
    const before = readRules(
      strip(
        '@media (pointer: coarse) and (max-width: 759.98px) and (max-height: 499.98px) { .panel { position: static; overflow-y: auto; } .panel-body { min-height: 96px; } .panel-resizer { top: auto; bottom: calc(var(--sheet-h) - 14px); } }',
      ),
    );
    const bad = violations(coarseLowBlocks(before));
    expect(bad.length).toBe(SHORT_NARROW_MOUSE.length);
    expect(bad[0]).toContain('320×256');
    expect(bad[0]).toContain('.panel, .panel-body');
  });

  it('app.ts 휴대폰 질의(PHONE — 패널 처음 닫힘 · 작은 뷰 큐브)도 좁고 낮은 마우스 창에 닿는다(NARROW 갈래)', () => {
    const narrow = /^const NARROW = '([^']*)';$/m.exec(APP)?.[1];
    const phone = /^const PHONE = `\$\{NARROW\}, ([^`]*)`;$/m.exec(APP)?.[1];
    expect([narrow, phone]).toEqual(['(max-width: 759.98px)', '(pointer: coarse) and (max-height: 499.98px)']);
    const q = `${narrow}, ${phone}`;
    expect(SHORT_NARROW_MOUSE.filter((m) => !mediaMatch(q, m)).map((m) => m.name)).toEqual([]);
  });
});
