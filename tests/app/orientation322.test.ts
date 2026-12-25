/**
 * 322차(WCAG 1.3.4 화면 방향 — 재발 막기): 휠체어에 붙인 태블릿이나 한 방향으로만 둔 기기를 쓰는 사람은 화면을 돌릴 수 없다. 앱이 한 방향으로 묶거나,
 * 한 방향에서만 칸을 숨기거나, 휴대폰 가로에서 막대·패널이 높이를 다 먹어 3D 보기·모델 트리가 0에 가까우면 그 사람은 핵심 일을 못 한다.
 * - 1부 소스 글 표: 매니페스트 orientation 없음, src·index.html·사이트 번역 코드에 방향 묶기·방향 읽기·「돌리세요」 0, 낮은 높이(가로의 대리) 질의 덩이와 그 숨김,
 *   앱 matchMedia 목록 = 감사 표(277차 wcag22new277 1부 위에 낮은 높이 덩이 표를 둔다).
 * - 2부 낮은 창 CSS 덩이 조건: 55차 마우스 낮은 창(쪽 굴림)과 322차 손가락 낮은 시트(폭 760 밑 휴대폰 가로 — 패널째 굴림·나무 본문 최소 96px,
 *   패널을 굴림 상자로 두되 손잡이는 작업 영역 기준이라 굴림 상자에 잘리거나 함께 굴러가지 않음).
 * - 3부 크기 표 셈: jsdom은 배치를 못 해 styles.css 규칙을 화면마다 미디어 조건으로 골라(뒤 규칙이 앞을 덮음) 고정 높이 합을 손셈한다 —
 *   휴대폰 가로 740×360·800×360·844×390·932×430(덧붙여 667×375)·태블릿 768×1024·1024×768과 그 돌린 화면에서 패널을 연 3D 보기 높이와
 *   모델 트리 본문 높이가 96px 이상인지(고른 것이 있어 패널 아래 띠가 34%까지 클 때 — 나쁜 쪽), 휴대폰 꼴·도구 막대 꼴이 방향에 따라 바뀌지 않는지.
 * 시험은 어긴 것 목록 전체를 메시지로 낸다. node 환경 — 앱·시계를 세우지 않아 파일 끝에 비울 것이 없다(ci-guard 18번).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** styles.css(주석 뺌) */
const CSS = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const APP = read('src/app/app.ts');

/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례 — 277차 꼴) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** 휴대폰 질의(app.ts PHONE — 좁은 화면이거나 손가락 기기의 낮은 가로 화면) */
const PHONE_Q = '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)';
/** 55차 마우스 낮은 창(1280px 창 400% — 쪽 세로 굴림·앱 480px) */
const FINE_LOW = '(pointer: fine) and (max-height: 320px)';
/** 322차 손가락 낮은 시트(폭 760 밑 휴대폰을 가로로) — 392차부터 손가락 손잡이(24px) 자리만 */
const SHEET_LOW = '(pointer: coarse) and (max-width: 759.98px) and (max-height: 499.98px)';
/** 392차 낮은 시트(포인터 없음 — 좁고 낮은 마우스 창도: 패널째 굴림·나무 본문 최소 96px·작업 영역 기준 손잡이, shortsheet392) */
const SHEET_LOW_ANY = '(max-width: 759.98px) and (max-height: 499.98px)';
/** 모델 트리 본문·패널을 연 3D 보기의 최소 높이(px — NC 311차 낮은 창 몸통 최소와 같은 값, 손가락 44px 줄 둘쯤) */
const MIN_PX = 96;

// ───────────────────────── 스타일시트 읽기 ─────────────────────────

/** @media 덩이마다 [조건, 몸](중괄호 짝으로 — 277차 꼴) */
function mediaBlocks(css: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of css.matchAll(/@media([^{]*)\{/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < css.length && depth; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    out.push([norm(m[1]!), css.slice(start, i - 1)]);
  }
  return out;
}

/** 덩이 몸에서 display: none을 둔 선택자 낱낱 */
const hiddenSels = (body: string): string[] =>
  [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /display:\s*none/.test(m[2]!)).flatMap((m) => m[1]!.split(',').map(norm));

interface Rule {
  media: string | null;
  sels: string[];
  decl: [string, string][];
}
/** 규칙 차례대로(감싼 @media 조건·선택자 낱낱·선언 — fontsize296 꼴) */
function parse(css: string): Rule[] {
  const out: Rule[] = [];
  let at: string | null = null;
  let sel: string | null = null;
  for (const m of css.matchAll(/([^{}]*)([{}])/g)) {
    const head = m[1]!.trim();
    if (m[2] === '{') {
      if (head.startsWith('@media')) at = norm(head.slice(6));
      else sel = head;
    } else if (sel === null) at = null;
    else {
      const decl = head
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d.includes(':'))
        .map((d): [string, string] => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).replace(/\s*!important$/, '').trim()]);
      out.push({ media: at, sels: sel.split(',').map(norm), decl });
      sel = null;
    }
  }
  return out;
}
const RULES = parse(CSS);

interface Screen {
  name: string;
  w: number;
  h: number;
  coarse: boolean;
  /** 아래 안전 영역(상태 막대 padding-bottom — iPhone 홈 표시줄) */
  safeBottom: number;
}

/** 미디어 조건 하나가 그 화면(브라우저 탭·보통 설정)에 맞는지 — 이 스타일시트가 쓰는 조건만(모르면 멈춘다) */
function feature(f: string, s: Screen): boolean {
  const t = f.trim();
  if (t === 'screen' || t === 'all') return true;
  if (t === 'print') return false;
  const m = /^\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)$/.exec(t);
  if (!m) throw new Error(`모르는 미디어 조건: ${f}`);
  const name = m[1]!;
  const v = m[2]!;
  if (name === 'max-width') return s.w <= parseFloat(v);
  if (name === 'min-width') return s.w >= parseFloat(v);
  if (name === 'max-height') return s.h <= parseFloat(v);
  if (name === 'pointer') return v === (s.coarse ? 'coarse' : 'fine');
  if (name === 'forced-colors') return v === 'none';
  if (name === 'prefers-reduced-motion' || name === 'prefers-reduced-transparency') return v === 'no-preference';
  if (name === 'display-mode') return v === 'browser';
  throw new Error(`모르는 미디어 조건: ${f}`);
}
/** 미디어 목록(쉼표 = 또는, and = 그리고, 앞 not = 뒤집기) */
function media(q: string, s: Screen): boolean {
  return q.split(',').some((part) => {
    let p = part.trim();
    const not = p.startsWith('not ');
    if (not) p = p.slice(4);
    const ok = p.split(/\s+and\s+/).every((f) => feature(f, s));
    return not ? !ok : ok;
  });
}

const pxOf = (v: string | undefined): number => {
  const m = /^(-?[\d.]+)px$/.exec((v ?? '').trim());
  return m ? Number(m[1]) : NaN;
};
/** 줄임 꼴 border 값의 굵기(px — 없으면 0) */
const borderW = (v: string | undefined): number => {
  const m = /^([\d.]+)px\b/.exec((v ?? '').trim());
  return m ? Number(m[1]) : 0;
};
const pctOf = (v: string | undefined): number => {
  const m = /^([\d.]+)%$/.exec((v ?? '').trim());
  if (!m) throw new Error(`% 값이 아님: ${v}`);
  return Number(m[1]) / 100;
};

interface Size {
  layout: '시트' | '옆 패널';
  /** 작업 영역(3D 보기 + 패널) 높이 */
  ws: number;
  /** 패널을 연 3D 보기 높이 */
  view: number;
  /** 패널 안 높이(위 테두리 뺌) · 머리(손잡이 띠·탭) · 아래 띠(고른 것 — 34%까지) */
  inner: number;
  head: number;
  headPad: number;
  foot: number;
  /** 모델 트리 본문(굴림 상자) 높이 */
  body: number;
  /** 패널째 굴림 */
  scrolls: boolean;
  position: string;
  /** 시트 손잡이 [위, 아래](시트 위 끝 기준 px) */
  resizer: [number, number] | null;
  wideOnlyHidden: boolean;
}

/** 그 화면의 규칙(선택자 글이 같은 것끼리 뒤가 앞을 덮음 — 세기는 보지 않는다)으로 높이를 손셈 */
function sizes(s: Screen): Size {
  const C = new Map<string, Map<string, [string, number]>>();
  let n = 0;
  for (const r of RULES) {
    if (r.media !== null && !media(r.media, s)) continue;
    for (const sel of r.sels) {
      const o = C.get(sel) ?? new Map<string, [string, number]>();
      for (const [p, v] of r.decl) o.set(p, [v, n++]);
      C.set(sel, o);
    }
  }
  const get = (sel: string, p: string): string | undefined => C.get(sel)?.get(p)?.[0];
  /** 여러 선언 이름 가운데 가장 뒤에 둔 것 [이름, 값] */
  const last = (sel: string, ps: string[]): [string, string] | null => {
    let best: [string, string, number] | null = null;
    for (const p of ps) {
      const d = C.get(sel)?.get(p);
      if (d && (!best || d[1] > best[2])) best = [p, d[0], d[1]];
    }
    return best && [best[0], best[1]];
  };
  const tall = (sel: string): number => Math.max(pxOf(get(sel, 'height')) || 0, pxOf(get(sel, 'min-height')) || 0);
  /** 위아래 여백 합(padding 줄임 꼴 — 위·아래, padding-block) */
  const padY = (sel: string): number => {
    const l = last(sel, ['padding', 'padding-block']);
    if (!l) return 0;
    const v = l[1].split(/\s+/).map((x) => pxOf(x) || 0);
    return l[0] === 'padding-block' ? v[0]! + (v[1] ?? v[0]!) : v[0]! + (v[2] ?? v[0]!);
  };
  const title = pxOf(get('.titlebar', 'height'));
  const toolbar = padY('.toolbar') + tall('.toolbar .btn') + borderW(get('.toolbar', 'border-bottom'));
  const status = (pxOf(get('.statusbar', 'min-height')) || 0) + borderW(get('.statusbar', 'border-top')) + s.safeBottom;
  const ws = s.h - title - toolbar - status;
  const sheet = get('.workspace', 'flex-direction') === 'column';
  const panelH = sheet ? pctOf(get(':root', '--sheet-h')) * ws : ws;
  const inner = panelH - borderW(get('.panel', 'border-top'));
  const hp = last('.panel-head', ['padding', 'padding-top']);
  const headPad = hp ? pxOf(hp[1].split(/\s+/)[0]) || 0 : 0;
  const head = headPad + tall('.tab') + borderW(get('.panel-head', 'border-bottom'));
  const foot = pctOf(get('.panel-foot', 'max-height')) * inner;
  const scrolls = /^(auto|scroll)$/.test(get('.panel', 'overflow-y') ?? get('.panel', 'overflow') ?? '');
  const free = inner - head - foot;
  const body = scrolls ? Math.max(pxOf(get('.panel-body', 'min-height')) || 0, free) : free;
  const position = get('.panel', 'position') ?? '';
  let resizer: [number, number] | null = null;
  if (sheet) {
    const rh = pxOf(get('.panel-resizer', 'height'));
    // 패널이 자리 잡지 않으면(static) 손잡이는 작업 영역 기준 — bottom = 시트 높이 − N이면 손잡이 아래 끝이 시트 위 끝 + N
    const below = /^calc\(var\(--sheet-h\) - ([\d.]+)px\)$/.exec(get('.panel-resizer', 'bottom') ?? '');
    const top = get('.panel-resizer', 'top') === 'auto' && below && position === 'static' ? Number(below[1]) - rh : pxOf(get('.panel-resizer', 'top'));
    resizer = [top, top + rh];
  }
  return {
    layout: sheet ? '시트' : '옆 패널',
    ws,
    view: sheet ? ws - panelH : ws,
    inner,
    head,
    headPad,
    foot,
    body,
    scrolls,
    position,
    resizer,
    wideOnlyHidden: get('.toolbar .wide-only', 'display') === 'none',
  };
}

// ───────────────────────── 1부: 소스 글 표 ─────────────────────────

/** 낮은 높이(가로의 대리) 질의 덩이: [조건, 숨기는 선택자, 판정 까닭] — styles.css 차례 */
const LOW: [string, string[], string][] = [
  [FINE_LOW, [], '55차 마우스 낮은 창(400% 확대) — 쪽 세로 굴림·앱 480px, 숨김 없음(손가락 가로는 셈 밖이라 그대로)'],
  [PHONE_Q, ['.toolbar .wide-only'], '휴대폰 한 줄 도구 막대 — 세로 좁은 화면과 같은 덩이, 넓은 화면 전용 단추는 「보기 설정」 메뉴에 같은 차례'],
  ['(pointer: coarse) and (max-width: 759.98px) and (max-height: 640px)', [], '손가락 시트 처음 높이 60%(51차) — 숨김 없음'],
  [SHEET_LOW_ANY, [], '392차 낮은 시트(포인터 없음 — 좁고 낮은 마우스 창도) — 패널째 굴림·나무 본문 최소 96px, 숨김 없음'],
  [SHEET_LOW, [], '322차 손가락 낮은 시트 — 손가락 손잡이 자리, 숨김 없음'],
  ['(pointer: coarse) and (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)', [], '휴대폰 도구 막대 좌우 틈 — 숨김 없음'],
  [PHONE_Q, ['.explode-label'], '휴대폰 위 띠 — 분해 이름표(밀대 이름은 aria), 세로와 같은 덩이'],
  ['(min-width: 480px) and (max-height: 499.98px)', [], '584차 낮은 창은 분해 막대의 칸이 왼쪽(587차부터 어느 창에서나 제 칸 — 나머지는 위) — 숨김 없음'],
  ['(min-width: 480px) and (max-width: 999.98px) and (max-height: 499.98px)', ['.view:has(.explode-bar:not([hidden])) .measure-bar .mb-btn > span'], '586차 분해 막대의 칸이 좁힌 3D 화면의 카드 단추 글(이름은 title · aria-label) — 세운 휴대폰(폭 480px 밑)과 같은 꼴'],
  [PHONE_Q, ['.section-lbl', '.section-add'], '휴대폰 단면 막대 — 「Z =」 이름표(축 단추가 축을 보임) · 「도면에 더하기」(도구 막대 「단면」 메뉴에 같은 일, 574차), 세로와 같은 덩이'],
  ['(max-width: 759.98px), (max-height: 599.98px)', [], '566차 견주기의 오가는 줄을 목록 위에 붙이지 않음(세부 글이 목록을 덮으므로) — 숨김 없음'],
];
/** 앱이 만드는 미디어 질의(파일: 인자) — 휴대폰 질의는 패널 처음 닫힘·작은 뷰 큐브, 숨김 아님 */
const MATCH_MEDIA = [
  "src/app/app.ts: '(prefers-color-scheme: dark)'",
  'src/app/app.ts: NARROW',
  'src/app/app.ts: PHONE',
  'src/app/app.ts: COARSE',
  "src/app/app.ts: '(display-mode: standalone)'",
];

describe('322차 1.3.4 소스 글 표: 방향 묶기·방향 읽기 0, 낮은 높이 질의 = 감사 표', () => {
  it('584 · 586 · 587차: 어느 창에서나 분해 막대 · 함께 켠 단면 막대는 제 칸에 서고, 3D 화면과 거기 얹힌 것은 남은 칸만 쓴다(전체 보기가 막대 뒤까지 맞추지 않는다)', () => {
    const LAND = '(min-width: 480px) and (max-height: 499.98px)';
    /** q가 빈 글이면 미디어 밖의 규칙 */
    const bare = mediaBlocks(CSS).reduce((t, [, b]) => t.replace(b, ''), CSS.replace(/\/\*[\s\S]*?\*\//g, ''));
    const of = (q: string, sel: string): string => {
      const body = q ? mediaBlocks(CSS).filter(([x]) => x === q).map(([, b]) => b).join('\n') : bare;
      return [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.split(',').map(norm).includes(`.view:has(.explode-bar:not([hidden]))${sel}`))?.[2]?.replace(/\s+/g, ' ').trim() ?? '없음';
    };
    // 낮은 창은 왼쪽 칸, 세운 창은 위 칸. 어느 쪽도 칸의 크기에 막대의 내용(auto · max-content)이 들지 않는다 — 손질하며 줄이 늘어도 3D 화면이 그대로다
    expect(of('', '')).toBe("--dock: 86px; --iso: 0px; display: grid; grid-template: 'cut' auto 'dock' minmax(0, calc(var(--dock) + var(--iso))) 'model' minmax(50%, 1fr) / minmax(0, 1fr);");
    // 587차: 칸의 높이는 창의 폭과 포인터로만 정한다
    expect(['(max-width: 1439.98px)', '(pointer: coarse)', '(max-width: 759.98px)'].map((q) => of(q, ''))).toEqual(['--dock: 120px;', '--dock: clamp(124px, (1280px - 100vw) * 999, 178px);', '--dock: 154px;']);
    expect(of(LAND, '')).toBe("grid-template: 'cut cut' auto 'dock model' minmax(0, 1fr) / clamp(258px, 37%, 312px) minmax(0, 1fr);");
    expect(CSS.indexOf('--dock: 86px;')).toBeLessThan(CSS.indexOf(`@media ${LAND} {`)); // 낮은 창(667×375)은 뒤의 왼쪽 칸
    expect(of('(pointer: coarse) and (max-width: 759.98px)', '')).toBe('--dock: clamp(230px, (480px - 100vw) * 999, 282px);');
    expect(['.viewer-host', '.section-handle', '.toasts', '.measure-bar'].map((x) => of('', ` ${x}`))).toEqual(Array(4).fill('grid-area: model;'));
    expect(['grid-area: dock;', 'position: relative;', 'align-self: stretch;', 'overflow-y: auto;'].filter((x) => !of('', ' .top-bars').includes(x))).toEqual([]);
    expect(['grid-area: cut;', 'position: relative;'].filter((x) => !of('', ' .section-bar').includes(x))).toEqual([]);
    // 칸이 3D 화면을 좁힌 눕힌 휴대폰에서 고른 부품 카드의 단추는 아이콘만(전에는 이름이 한 글자씩 세로로 섰다)
    expect(of('(min-width: 480px) and (max-width: 999.98px) and (max-height: 499.98px)', ' .measure-bar .mb-btn > span')).toBe('display: none;');
  });

  it('(가) 매니페스트 orientation 없음 · 방향 잠금·방향 읽기·「돌리세요」 안내 0 — 어긴 것 0', () => {
    const bad: string[] = [];
    const man = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
    if ('orientation' in man) bad.push(`public/manifest.webmanifest orientation: ${String(man.orientation)}`);
    const code = [...tsFiles('src'), 'index.html', 'site/i18n.mjs', 'site/i18n-core.mjs'];
    for (const f of code) if (/screen\.orientation|orientation\.lock|lockOrientation|orientationchange|\(\s*orientation\s*:|aspect-ratio/.test(read(f))) bad.push(`${f} — 화면 방향을 읽거나 묶음`);
    // 안내는 화면 글이라 주석을 뺀 글에서(app.ts 주석 「휴대폰을 세로에서 가로로 돌려도」는 크기 바뀜 설명)
    const uncomment = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    for (const f of code) if (/돌리세요|돌려 주세요|(가로|세로)로 (돌려|보세요)/.test(uncomment(read(f)))) bad.push(`${f} — 기기를 돌리라는 안내`);
    for (const [q] of mediaBlocks(CSS)) if (/orientation|aspect-ratio/.test(q)) bad.push(`styles.css @media ${q} — 화면 방향으로 가름`);
    expect(bad).toEqual([]);
  });

  it('(나) 낮은 높이 질의 덩이 열하나(392차 낮은 시트 · 566차 견주기 덩이 · 584 · 586차 분해 막대의 칸 더함)과 숨김 = 감사 표(숨기는 덩이는 세로 좁은 화면에도 같은 덩이), 앱 matchMedia 다섯 — 어긴 것 0', () => {
    const bad: string[] = [];
    const got = mediaBlocks(CSS)
      .filter(([q]) => /max-height/.test(q))
      .map(([q, body]) => `${q} ⟩ ${hiddenSels(body).join(', ') || '숨김 없음'}`);
    const want = LOW.map(([q, h]) => `${q} ⟩ ${h.join(', ') || '숨김 없음'}`);
    for (const line of got) if (!want.includes(line)) bad.push(`표 밖 낮은 높이 덩이: ${line}`);
    for (const line of want) if (!got.includes(line)) bad.push(`표에만 있는 덩이: ${line}`);
    for (const [q, h, why] of LOW) {
      // 세운 휴대폰의 덩이(폭 480px 밑)도 똑같이 숨기는 것은 가로만의 숨김이 아니다(586차 카드 단추 글)
      const tall = hiddenSels(mediaBlocks(CSS).filter(([x]) => x === '(max-width: 479.98px)').map(([, body]) => body).join('\n'));
      const only = h.filter((x) => !tall.includes(x.replace('.view:has(.explode-bar:not([hidden])) ', '')));
      if (only.length && !q.split(',').map(norm).includes('(max-width: 759.98px)')) bad.push(`${q} — 가로(낮은 높이)에서만 숨김: ${h.join(', ')}`);
      if (!why) bad.push(`${q} — 판정 까닭 없음`);
    }
    const mm = tsFiles('src').flatMap((f) => [...read(f).matchAll(/matchMedia\(('[^']*'|\w+)\)/g)].map((m) => `${f}: ${m[1]}`));
    if (JSON.stringify(mm) !== JSON.stringify(MATCH_MEDIA)) bad.push(`앱 matchMedia 표가 다름: ${mm.join(' · ')}`);
    // 휴대폰 질의(낮은 가로 포함)는 패널 처음 상태·뷰 큐브 크기만 — 세로 휴대폰도 맞아 돌려도 change가 없다
    for (const t of ['const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;', 'this.panelOpen = !this.phone?.matches;', 'return this.phone?.matches ? NARROW_CUBE : WIDE_CUBE;'])
      if (!APP.includes(t)) bad.push(`app.ts 휴대폰 질의 자리 없음: ${t}`);
    expect([got.length, bad]).toEqual([LOW.length, []]);
  });
});

// ───────────────────────── 2부: 낮은 창 CSS 덩이 ─────────────────────────

/** 그 조건 글과 똑같은 덩이의 선택자 → 선언(뒤가 앞을 덮음) */
function blockRules(q: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const r of RULES) if (r.media === q) for (const sel of r.sels) out.set(sel, { ...out.get(sel), ...Object.fromEntries(r.decl) });
  return out;
}

describe('322차 낮은 창 CSS 덩이 조건', () => {
  it('55차 마우스 낮은 창은 쪽 굴림·앱 480px 그대로, 낮은 시트(폭 760 밑·높이 500 밑 — 392차부터 포인터 없음)는 패널째 굴림·나무 본문 최소 96px·손잡이는 작업 영역 기준', () => {
    const F = blockRules(FINE_LOW);
    const A = blockRules(SHEET_LOW_ANY);
    const S = blockRules(SHEET_LOW);
    expect({
      fine: [F.get('body')?.['overflow-y'], F.get('#app.app')?.['min-height']],
      panel: A.get('.panel'),
      body: A.get('.panel-body'),
      // 마우스 손잡이(14px) 아래 끝 = 시트 위 끝 + 7px(높은 시트의 top −7px와 같은 자리 — 392차)
      resizer: A.get('.panel-resizer'),
      // 손가락 손잡이(24px) 아래 끝(시트 위 끝 + 14px)이 손가락 시트 머리 손잡이 띠와 같다
      coarse: [...S.keys(), S.get('.panel-resizer')],
      band: blockRules('(pointer: coarse) and (max-width: 759.98px)').get('.panel-head')?.['padding-top'],
    }).toEqual({
      fine: ['auto', '480px'],
      panel: { position: 'static', 'overflow-y': 'auto' },
      body: { 'min-height': `${MIN_PX}px` },
      resizer: { top: 'auto', bottom: 'calc(var(--sheet-h) - 7px)' },
      coarse: ['.panel-resizer', { bottom: 'calc(var(--sheet-h) - 14px)' }],
      band: '14px',
    });
  });
});

// ───────────────────────── 3부: 크기 표 셈 ─────────────────────────

const SCREENS: Screen[] = [
  { name: '휴대폰 가로 740×360(폭 760 밑 — 시트)', w: 740, h: 360, coarse: true, safeBottom: 0 },
  { name: '휴대폰 가로 800×360', w: 800, h: 360, coarse: true, safeBottom: 0 },
  { name: '휴대폰 가로 844×390(홈 표시줄 21px)', w: 844, h: 390, coarse: true, safeBottom: 21 },
  { name: '휴대폰 가로 932×430(홈 표시줄 21px)', w: 932, h: 430, coarse: true, safeBottom: 21 },
  { name: '휴대폰 가로 667×375(덧붙임 — 범위 밑 폭)', w: 667, h: 375, coarse: true, safeBottom: 0 },
  { name: '태블릿 세로 768×1024', w: 768, h: 1024, coarse: true, safeBottom: 0 },
  { name: '태블릿 가로 1024×768', w: 1024, h: 768, coarse: true, safeBottom: 0 },
];
/** 크기 표(반올림 px): [화면, 꼴, 작업 영역, 패널을 연 3D 보기, 모델 트리 본문] — README 개발 322차 문단 */
const TABLE: [string, string, number, number, number][] = [
  ['휴대폰 가로 740×360(폭 760 밑 — 시트)', '시트', 240, 96, 96],
  ['휴대폰 가로 800×360', '옆 패널', 238, 238, 112],
  ['휴대폰 가로 844×390(홈 표시줄 21px)', '옆 패널', 247, 247, 118],
  ['휴대폰 가로 932×430(홈 표시줄 21px)', '옆 패널', 287, 287, 144],
  ['휴대폰 가로 667×375(덧붙임 — 범위 밑 폭)', '시트', 255, 102, 96],
  ['태블릿 세로 768×1024', '옆 패널', 902, 902, 550],
  ['태블릿 가로 1024×768', '옆 패널', 646, 646, 381],
];

describe('322차 크기 표: 휴대폰 가로·태블릿 두 방향에서 3D 보기·모델 트리가 0에 가깝지 않다', () => {
  it('화면마다(그리고 돌린 화면) 패널을 연 3D 보기·모델 트리 본문 96px 이상, 패널째 굴리면 손잡이가 잘리지 않음, 휴대폰 꼴·도구 막대 꼴이 방향에 따라 같음 — 어긴 것 0', () => {
    const bad: string[] = [];
    const r = Math.round;
    const check = (s: Screen): void => {
      const z = sizes(s);
      if (z.view < MIN_PX) bad.push(`${s.name}: 패널을 연 3D 보기 ${r(z.view)}px < ${MIN_PX}`);
      if (z.body < MIN_PX) bad.push(`${s.name}: 모델 트리 본문 ${r(z.body)}px < ${MIN_PX}(${z.layout} 안 ${r(z.inner)} − 머리 ${r(z.head)} − 아래 띠 ${r(z.foot)})`);
      if (z.scrolls && z.inner < z.body) bad.push(`${s.name}: 패널을 굴려도 본문 ${r(z.body)}px가 패널 ${r(z.inner)}px에 다 들지 않음`);
      if (z.scrolls && z.position !== 'static') bad.push(`${s.name}: 패널이 굴림 상자인데 자리 잡은 채(${z.position || 'relative'}) — 손잡이가 잘리고 함께 굴러감`);
      if (z.resizer && (Number.isNaN(z.resizer[0]) || z.resizer[1] !== z.headPad || z.resizer[1] - z.resizer[0] < 24))
        bad.push(`${s.name}: 시트 손잡이 ${z.resizer.join('~')}px — 아래 끝이 머리 손잡이 띠(${z.headPad}px)·높이 24px 이상이어야`);
    };
    for (const s of SCREENS) {
      // 돌린 화면(세로 ↔ 가로): 휴대폰 세로는 홈 표시줄 34px
      const turned: Screen = { ...s, name: `${s.name} 돌림(${s.h}×${s.w})`, w: s.h, h: s.w, safeBottom: s.safeBottom ? 34 : 0 };
      check(s);
      check(turned);
      if (media(PHONE_Q, s) !== media(PHONE_Q, turned)) bad.push(`${s.name}: 휴대폰 꼴(app.ts PHONE)이 방향에 따라 바뀜 — 돌리면 패널이 저절로 여닫힘`);
      if (sizes(s).wideOnlyHidden !== sizes(turned).wideOnlyHidden) bad.push(`${s.name}: 도구 막대 꼴이 방향에 따라 바뀜`);
    }
    const table = SCREENS.map((s): [string, string, number, number, number] => {
      const z = sizes(s);
      return [s.name, z.layout, r(z.ws), r(z.view), r(z.body)];
    });
    expect({ bad, table }).toEqual({ bad: [], table: TABLE });
  });
});
