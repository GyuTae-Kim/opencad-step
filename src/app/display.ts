/**
 * 표시 설정(순수, DOM 없음): 길이 단위(파일 단위·mm·인치)와 소수 자리, 곡면 품질(삼각화 세밀함), 화면 언어에 맞춘 수 꼴.
 * 모든 화면 글(측정 띠·패널·상태 막대·단면 값·속성)은 Fmt 하나로 숫자를 만든다.
 * 장면 좌표는 장면 단위(Scene3d.units) 그대로 두고, 보일 때만 배율(factor)을 곱한다.
 * 설정은 이 브라우저(localStorage)에 기억한다.
 */
import type { Scene3d } from 'opencad-viewer3d/types';

/** 길이 단위 고르기: 파일 단위 그대로, 밀리미터, 인치 */
export type UnitChoice = 'file' | 'mm' | 'in';

/** 곡면 품질(삼각화 세밀함): 보통(기본)·세밀·아주 세밀 */
export type Quality = 'normal' | 'fine' | 'finest';

export interface DisplaySettings {
  unit: UnitChoice;
  /** 소수 자리(0~6) */
  decimals: number;
  quality: Quality;
}

export const DEFAULT_DISPLAY: DisplaySettings = { unit: 'file', decimals: 3, quality: 'normal' };

/** 곡면 품질 → 삼각화 선택(크기 대비 현 높이, 최대 각 — 기본은 해석기 기본값) */
export const QUALITY_OPTIONS: Record<Quality, { tolerance?: number; angleTolerance?: number }> = {
  normal: {},
  fine: { tolerance: 0.0003, angleTolerance: 10 },
  finest: { tolerance: 0.0001, angleTolerance: 5 },
};
export const DISPLAY_KEY = 'opencad-step-display';
export const MAX_DECIMALS = 6;

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

/** 497차: 이 판이 아는 표시 설정 칸(그 밖은 모르는 칸 — 다른 판 탭이 더한 것) */
const DISPLAY_FIELDS: ReadonlySet<string> = new Set(['unit', 'decimals', 'quality']);

/** 기억한 표시 설정(없거나 꼴이 틀리면 기본) */
export function readDisplaySettings(store: Store): DisplaySettings {
  return readStored(store).known;
}

/**
 * 497차: 저장 읽기 한 곳 — 아는 칸(꼴이 틀리면 기본)과 모르는 칸(이 판보다 새 판 탭이 더한 칸 — 다시 쓸 때 그대로 낸다, `__proto__`는 빼고 원형을 바꾸지 않게).
 * SKP 486·488 꼴(Protocol Buffers 「Unknown Fields」). 전에는 아는 칸만 돌려줘 writeDisplaySettings가 새 판 칸을 지웠다
 */
function readStored(store: Store): { known: DisplaySettings; rest: Record<string, unknown> } {
  try {
    const raw = store?.getItem(DISPLAY_KEY);
    if (!raw) return { known: { ...DEFAULT_DISPLAY }, rest: {} };
    const o = JSON.parse(raw) as Partial<DisplaySettings>;
    const unit: UnitChoice = o.unit === 'mm' || o.unit === 'in' ? o.unit : 'file';
    // 299차(손으로 고친 값·다른 판 탭이 쓴 값): 소수 자리는 수만 — 전에는 Number()가 null(NaN을 JSON으로 쓴 꼴)·''·false를 0, true를 1, '4'·[4]를 4로 바꿔
    // 기본(3) 대신 그 자리 수로 측정·속성 값을 보였다. 수가 아니면 Number.isInteger가 걸러 기본
    const d = o.decimals ?? NaN;
    const quality: Quality = o.quality === 'fine' || o.quality === 'finest' ? o.quality : 'normal';
    const rest = typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([k]) => !DISPLAY_FIELDS.has(k) && k !== '__proto__')) : {};
    return { known: { unit, decimals: Number.isInteger(d) ? Math.max(0, Math.min(MAX_DECIMALS, d)) : DEFAULT_DISPLAY.decimals, quality }, rest };
  } catch {
    return { known: { ...DEFAULT_DISPLAY }, rest: {} };
  }
}

/** 289차: 저장소마다 쓰지 못한 칸(저장 공간 가득·잠깐 막힘) — 다음 쓰기에 함께 쓴다 */
const unsaved = new WeakMap<object, Partial<DisplaySettings>>();

/**
 * 표시 설정 쓰기 — 바꾼 칸만. 266차(같은 앱을 연 다른 탭): 쓰기 직전 저장소를 다시 읽어 합친다 — 전에는 이 탭이 읽어 둔 묶음 전체를 써,
 * 다른 탭이 그 사이 고른 길이 단위·곡면 품질을 옛 값으로 지웠다(이 탭 화면은 다른 탭을 따라가지 않는다 — 다시 열면 합친 값).
 * 289차(저장 실패): 앞서 쓰지 못한 칸도 함께 — 전에는 실패한 칸이 다음 쓰기(다른 칸)에서 빠져 다시 열면 그 칸만 옛 값이었다
 */
export function writeDisplaySettings(store: Store, s: Partial<DisplaySettings>): void {
  if (!store) return;
  s = { ...unsaved.get(store), ...s };
  try {
    const { known, rest } = readStored(store);
    const m = { ...known, ...s };
    // 497차: 모르는 칸(rest)도 그대로 낸다 — 다시 쓸 수 없을 만큼 깊으면(JSON.stringify RangeError — 299차 깊은 중첩 견딤) 모르는 칸만 빼고 쓴다(설정 저장이 막히지 않게)
    store.setItem(DISPLAY_KEY, JSON.stringify({ ...(writable(rest) ? rest : {}), unit: m.unit, decimals: m.decimals, quality: m.quality }));
    unsaved.delete(store);
  } catch {
    /* 저장소를 못 쓰는 환경 — 다음 쓰기에 함께 */
    unsaved.set(store, s);
  }
}

/** 497차: 다시 쓸 수 있는 모르는 칸인지(깊게 겹쳐 JSON.stringify가 던지면 아님) */
function writable(rest: Record<string, unknown>): boolean {
  try {
    JSON.stringify(rest);
    return true;
  } catch {
    return false;
  }
}

/** 장면 단위 1이 몇 mm인지(모르면 NaN) */
export function sceneMm(u: Scene3d['units']): number {
  return u === 'mm' ? 1 : u === 'inch' ? 25.4 : u === 'm' ? 1000 : NaN;
}

/**
 * 520차: 남겨 둔 장면 좌표 값(보기 링크 카메라 · 단면 · 손질, 최근 문서 손질)을 지금 문서 단위로 바꾸는 배율 — 적은 단위는 낱말 unit이 있으면 그것,
 * 없으면 그 값을 쓴 519차 앞 판의 장면 단위(old — 지금과 다를 때만 있음), 그도 없으면 지금 단위(1). 둘 다 알 때만, 아니면 1.
 * 519차가 데시미터 · 밀 · 피트 · 야드 · 마일 파일의 장면 단위를 바꿔, 옛 판이 만든 링크 · 손질이 25.4배 · 39.37배 다른 크기로 걸렸다
 */
export function savedScale(unit: unknown, old: Scene3d['units'] | undefined, now: Scene3d['units']): number {
  const a = sceneMm((typeof unit === 'string' ? unit : (old ?? now)) as Scene3d['units']);
  const b = sceneMm(now);
  return Number.isFinite(a) && Number.isFinite(b) ? a / b : 1;
}

/**
 * 305차: 입력 칸 값 글(단면 위치·분해 거리 — 언어와 상관없이 점 소수·묶음 없음, 다시 읽는 글): 소수 digits 자리 반올림(Fmt.num과 같은 toFixed), −0은 「0」,
 * 1e21 이상도 지수 없이(전에는 String이 「1e+21」 — 분해 거리 칸은 지수를 받지 않아 다시 읽지 못했다). 화면 언어 꼴인 format.ts plainNum(크기·시간)과 다르다
 */
export function fieldNum(v: number, digits: number): string {
  const r = Number(v.toFixed(digits)) + 0;
  return Math.abs(r) < 1e21 ? String(r) : r.toLocaleString('en', { useGrouping: false });
}

/** 화면 언어(lang 속성, 예: ko·en·de·zh-CN) → Intl 로캘 */
export function numberLocale(lang: string | undefined): string {
  const l = (lang || 'ko').trim();
  return l === 'ko' ? 'ko-KR' : l;
}

/** 번역층(i18n.ts metadata)이 고른 화면 언어 — 서기 전·거둔 뒤는 빈 글 */
let screenLang = '';
export function setScreenLanguage(lang: string): void {
  screenLang = lang;
}
/**
 * 276차: 앱 화면 언어(수 꼴·캔버스 측정 글·CSV 머리·최근 문서 시각). 브라우저 쪽 번역(Chrome·Edge 「이 페이지 번역」)은 `<html lang>`을 대상 언어(vi·th 등 —
 * 사전이 없는 언어)로 바꿔, 그 값을 읽던 곳이 한국어 원문·그 언어의 소수점으로 앱 화면과 갈렸다. 번역층이 서기 전(node 시험·첫 그림)만 `<html lang>`
 */
export function screenLanguage(): string {
  return screenLang || (typeof document === 'undefined' ? '' : document.documentElement.lang) || 'ko';
}

/**
 * 496차: 단축키 칩 글(메뉴 키 글·도움말 키 표 kbd — 번역층 밖 translate="no", 한글 없는 글은 사전에 둘 수 없음). 독일어 화면은 독일어 자판 낱말 —
 * Microsoft 독일어 바로 가기 표 「STRG」·「UMSCHALT」·「EINGABE」(SKP 481 꼴 — 같은 화면 풀이 글(de 사전 Strg·Umschalt·Eingabetaste)과 한 갈래).
 * 조합(+)·목록(·) 안 키 이름마다 바꾸고, 다른 언어는 라틴 이름 그대로.
 * 497차: Home → Pos1(독일어 자판의 키 이름 — 독일어 바로 가기 글이 「Strg+Pos1」 꼴; 칩에 든 키만 — End·Bild는 칩에 없음)
 */
const DE_KEYS: Readonly<Record<string, string>> = { Ctrl: 'Strg', Shift: 'Umschalt', Enter: 'Eingabe', Home: 'Pos1' };
export function chipText(k: string, lang = screenLanguage()): string {
  return /^de(-|$)/i.test(lang) ? k.replace(/\b(?:Ctrl|Shift|Enter|Home)\b/g, (m) => DE_KEYS[m] ?? m) : k;
}

/**
 * 265차: 수 글 함수 num을 감싸, 0이 아닌 값이 소수 자리 반올림으로 「0」이 되면 유효 숫자 셋(지수 없이, 화면 언어 꼴)으로 — 아주 작은 모형(0.001 mm 정육면체의
 * 부피 1e-9 mm³·질량 7.85e-15 kg)이 「0 mm³」·「0 g」·「0 g·mm²」로 보였다. 549차: 1보다 작은 값은 0이 되지 않아도 유효 숫자 셋을 지킨다 — m 단위 파일의
 * 겉넓이 0.0356 m²가 「0.036 m²」, 부피 0.0006 m³가 「0.001 m³」(67% 큼)였다. 1 이상 · 0 · 설정 소수 자리가 더 자세한 값은 num 그대로.
 * 550차: 면 · 간섭의 넓이 · 부피(Fmt.area · vol)도 같은 규칙이라 physics.ts에서 옮겼다
 */
export function keepTiny(num: (v: number, digits?: number) => string, locale: string): (v: number, digits?: number) => string {
  return (v, digits) => {
    const s = num(v, digits);
    if (!v || !(Math.abs(v) < 1)) return s;
    const fine = v.toLocaleString(locale, { maximumSignificantDigits: 3 });
    return fine.length > s.length ? fine : s;
  };
}

/**
 * 수 꼴 만들기: 장면 단위 값을 표시 단위로 바꾸고, 소수 자리·언어에 맞춰 쓴다.
 * 장면 단위를 모르면(unknown) 단위 없이 값 그대로(바꾸지 않는다).
 */
export class Fmt {
  /** 장면 단위 1 → 표시 단위 몇 */
  readonly factor: number;
  /** 표시 단위 글(mm·in·m, 모르면 '') */
  readonly unit: string;
  readonly decimals: number;
  /**
   * 550차: 길이 · 좌표의 소수 자리(설정보다 적지 않음). m로 보일 때는 셋을 더해 mm로 보일 때와 같은 눈금이고(설정 3 = 0.001 mm = 0.000001 m), 외형(bounds)이 1보다 작은 모형은
   * 그 크기의 유효 숫자 넷까지(속성 탭 549차와 같은 뜻). 전에는 모두 설정 자리라 m 파일의 측정 · 면 정보 · 정보 탭 범위가 1 mm 눈금이었다(R 4.25 mm가 「R0.004 m」)
   */
  readonly places: number;
  readonly locale: string;
  /** 좌표 구분 글: 소수점이 쉼표인 언어(독일어 등)는 "; " */
  readonly sep: string;
  private readonly nf: Intl.NumberFormat;

  constructor(sceneUnits: Scene3d['units'] = 'mm', settings: DisplaySettings = DEFAULT_DISPLAY, locale = 'ko-KR', bounds?: Scene3d['bounds']) {
    const mm = sceneMm(sceneUnits);
    const choice = Number.isFinite(mm) ? settings.unit : 'file';
    this.decimals = Math.max(0, Math.min(MAX_DECIMALS, Math.round(settings.decimals)));
    if (choice === 'mm') {
      this.factor = mm;
      this.unit = 'mm';
    } else if (choice === 'in') {
      this.factor = mm / 25.4;
      this.unit = 'in';
    } else {
      this.factor = 1;
      this.unit = sceneUnits === 'mm' ? 'mm' : sceneUnits === 'inch' ? 'in' : sceneUnits === 'm' ? 'm' : '';
    }
    const size = bounds ? Math.max(...bounds.max.map((v, k) => v - bounds.min[k]!)) * this.factor : 0;
    this.places = Math.min(MAX_DECIMALS, Math.max(this.decimals + (this.unit === 'm' ? 3 : 0), size > 0 && size < 1 ? 3 - Math.floor(Math.log10(size)) : 0));
    let nf: Intl.NumberFormat;
    try {
      nf = new Intl.NumberFormat(locale, { maximumFractionDigits: this.decimals });
    } catch {
      nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: this.decimals });
    }
    this.nf = nf;
    this.locale = nf.resolvedOptions().locale;
    this.sep = nf.format(1.5).includes(',') ? '; ' : ', ';
  }

  /** 단위 없는 수(소수 자리 digits, 기본은 설정) — 반올림해 0이면 "0"(−0 없음) */
  num(v: number | undefined | null, digits = this.decimals): string {
    if (v === undefined || v === null || !Number.isFinite(v)) return '—';
    const r = Number(v.toFixed(Math.max(0, Math.min(MAX_DECIMALS, digits))));
    if (r === 0 || Object.is(r, -0)) return '0';
    return digits === this.decimals ? this.nf.format(r) : r.toLocaleString(this.locale, { maximumFractionDigits: digits });
  }

  /** 길이(장면 단위) → 표시 단위 수(단위 글 없이) */
  lenNum(v: number | undefined | null): string {
    return this.num(v === undefined || v === null ? v : v * this.factor, this.places);
  }

  /** 길이 → "12.345 mm" */
  len(v: number | undefined | null): string {
    return `${this.lenNum(v)}${this.unit ? ` ${this.unit}` : ''}`;
  }

  /** 넓이 · 부피(560차: 단면 2차 모멘트까지)의 수(배율의 pow제곱) — 1보다 작으면 유효 숫자 셋(keepTiny) */
  tiny(v: number | undefined | null, pow: number): string {
    return v === undefined || v === null ? '—' : keepTiny((x) => this.num(x), this.locale)(v * this.factor ** pow);
  }

  /** 넓이(장면 단위²) → "12.3 mm²" */
  area(v: number | undefined | null): string {
    return `${this.tiny(v, 2)}${this.unit ? ` ${this.unit}²` : ''}`;
  }

  /** 부피(장면 단위³) → "12.3 mm³" */
  vol(v: number | undefined | null): string {
    return `${this.tiny(v, 3)}${this.unit ? ` ${this.unit}³` : ''}`;
  }

  /** 좌표(장면 단위) → "x, y, z"(단위 글 없이, 쉼표 소수 언어는 "; ") */
  pt(p: readonly number[] | undefined | null): string {
    if (!p || p.length < 3) return '—';
    return [0, 1, 2].map((k) => this.lenNum(p[k])).join(this.sep);
  }

  /** 방향(단위 없는 벡터) → "x, y, z" */
  dir(p: readonly number[] | undefined | null): string {
    if (!p || p.length < 3) return '—';
    return [0, 1, 2].map((k) => this.num(p[k])).join(this.sep);
  }

  /** 각도(도) → "30°" */
  deg(v: number | undefined | null): string {
    return `${this.num(v)}°`;
  }

  /**
   * 0보다 큰 값만 그리는 행·칩의 수(394차 — NC 386차 꼴: 부품 정보 회전 각·간섭 오차 칩): 소수 digits 자리(기본은 설정)로 반올림해 「0」이면
   * 그 값만 첫 유효 자리까지(화면 언어 꼴) — 행이 있는 까닭(값 > 0)과 글이 어긋나지 않게. 반올림해 0이 아니면 num 그대로
   */
  posNum(v: number, digits = this.decimals): string {
    const s = this.num(v, digits);
    return s === '0' && Number.isFinite(v) && v !== 0 ? v.toLocaleString(this.locale, { maximumSignificantDigits: 1 }) : s;
  }

  /** 표시 단위 값 → 장면 단위(숫자 입력 칸에서 받은 값을 되돌릴 때) */
  toScene(v: number): number {
    return v / this.factor;
  }
}
