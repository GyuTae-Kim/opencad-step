/**
 * 598차: 검사표의 셈(src/app/inspect.ts) — 한계 · 잰 값의 읽기 · 판정 · 번호 · 고친 파일로 잇기. 답은 모두 손으로 적었다. 무작위(부품을 지어 파일에서 읽고 저장한 엑셀까지 앱 밖에서 읽는 것)는 저장소 밖에서 돌렸다.
 * 화면은 tests/app/inspectview598.test.ts
 */
import { describe, expect, it } from 'vitest';
import { addRows, carry, fitsPart, type General, type Item, joinRow, judgeRow, limitsOf, marksOf, needText, notesOf, readGeneral, readTol, type Sheet, shortName, show, signedText, splitRow, tolText } from '../src/app/inspect';

const size: Item = { group: 'dim', code: 'pmi.DIMENSIONAL_SIZE@1', what: '크기 치수', name: 'diameter', sign: 'Ø', nominal: '25', unit: 'mm', places: 0, tol: { low: '-0.05', high: '0.1' }, mods: '', datums: '', count: 1, at: [], marks: [] };
const four: Item = { ...size, nominal: '8', tol: { low: '0', high: '0.1' }, count: 4 };
const place: Item = { ...size, group: 'geo', code: 'pmi.POSITION_TOLERANCE@2', what: '위치도 ⌖', name: '', sign: '⌀', nominal: '0.2', tol: { max: '0.2' }, datums: 'A|B' };
const sheetOf = (items: Item[], cells: string[][]): Sheet => {
  const s: Sheet = { v: 1, next: 1, rows: [], samples: cells[0]!.map(() => ''), head: { part: '', rev: '', by: '', date: '' } };
  addRows(s, items);
  s.rows.forEach((r, i) => (r.cells = [...cells[i]!]));
  return s;
};
/** 「판정 벗어난양 의심 여유」 */
const told = (items: Item[], cells: string[][], k = 0, general: General[] = []): string => {
  const s = sheetOf(items, cells);
  const j = judgeRow(s, s.rows[k]!, general);
  return [j.verdict, j.off && signedText(j.off), ...new Set(j.cells.flatMap((c) => c.doubt ?? [])), ...new Set(j.cells.flatMap((c) => (c.bonus ? [`여유 ${c.bonus.map((d) => show(d)).join(' ')}`] : [])))].filter(Boolean).join(' ');
};
const one = (cell: string, x: Partial<Item> = {}, general: General[] = []): string => told([{ ...size, ...x }], [[cell]], 0, general);
/** 표: 이름 → [나온 것, 답] 가운데 다른 칸 */
const wrong = (l: [string, unknown, unknown][]): unknown[] => l.filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b));

describe('598차 검사표의 셈', () => {
  it('적은 값을 반올림하지 않고 한계와 견주고, 쉼표 소수 · 단위 · 게이지의 답을 읽고, 잘못 적은 듯한 것을 말한다', () => {
    const cells: Record<string, string> = {
      '25.1': 'ok', '24.95': 'ok', '25.10': 'ok', '25.1001': 'out +0.0001', '24.946': 'out -0.004', '25,03': 'ok', '25,11': 'out +0.01', '': 'blank', ' ': 'blank', '25.03 mm': 'ok', 'Ø25.03': 'ok', '２５．０３': 'ok', '2.503e1': 'ok', OK: 'ok', NG: 'out', 불합격: 'out',
      '12.5': 'out -12.45 radius', '0.984': 'out -23.966 inch', '−25.03': 'out -49.98 sign', '25.03in': 'bad', abc: 'bad', '25.03 abc': 'bad', '25.2 abc': 'out +0.1', '25.0.3': 'bad', '24.8 25.2': 'out -0.15',
    };
    expect(wrong(Object.entries(cells).map(([c, w]) => [c, one(c), w]))).toEqual([]);
    const plain = { sign: '', tol: { low: '-1', high: '1' } };
    expect(
      wrong([
        ['0.1 + 0.2에 꼭 맞음', one('0.3', { nominal: '0.1', tol: { low: '-0.1', high: '0.2' } }), 'ok'],
        ['천 단위 쉼표', one('1,234', { ...plain, nominal: '1234' }), 'ok'], ['소수 쉼표', one('1,234', { sign: '', nominal: '1.234', tol: { low: '-0.001', high: '0.001' } }), 'ok'], ['점 하나는 늘 소수', one('1.234', { ...plain, nominal: '1234' }), 'out -1231.766'],
        ['1,234.5', one('1,234.5', { ...plain, nominal: '1234' }), 'ok'], ['1.234,5', one('1.234,5', { ...plain, nominal: '1234' }), 'ok'], ['묶음이 아닌 쉼표', one('12,34.5', { nominal: '12' }), 'bad'],
        ['인치 도면에 mm', one('25.4', { sign: '', nominal: '1', unit: 'in', tol: { low: '-0.01', high: '0.01' } }), 'out +24.39 mm'], ['반지름 자리에 지름', one('10.02', { sign: 'R', nominal: '5', tol: { low: '-0.1', high: '0.1' } }), 'out +4.92 diameter'],
        ['도분초', one('30° 30\'', { sign: '', nominal: '30', unit: '°', tol: { low: '-0.5', high: '0.5' } }), 'ok'],
      ]),
    ).toEqual([]);
  });

  it('여럿인 줄은 모두 재야, 시료가 여럿이면 시료마다 재야 합격이고, 한계가 없거나 끼움 기호 · 참고 치수면 가리지 않는다', () => {
    expect(
      wrong([
        ['넷 가운데 하나', told([four], [['8.02']]), 'part'], ['넷 모두', told([four], [['8.02 8.01;8.0 / 8.1']]), 'ok'], ['쉼표 소수 넷', told([four], [['8,02, 8,01, 8,0, 8,1']]), 'ok'], ['넷 가운데 하나 벗어남', told([four], [['8.02 8.01 8.0 8.11']]), 'out +0.01'],
        ['시료 하나 비움', told([size], [['25', '']]), 'part'], ['시료 하나 벗어남', told([size], [['25', '25.2', '']]), 'out +0.1'],
        ['끼움 기호만', one('25.01', { tol: { fit: 'H7' } }), 'fit'], ['참고', one('27', { tol: { ref: 'ref' } }), 'ref'], ['이론', one('27', { tol: { ref: 'basic' } }), 'ref'], ['공차 없음', one('25.01', { tol: null }), 'none'], ['게이지', one('OK', { tol: null }), 'ok'],
        ['위 한계만', one('25.001', { tol: { max: '25' } }), 'out +0.001'], ['둘 다 양수', one('25.05', { tol: { low: '0.1', high: '0.2' } }), 'out -0.05'], ['음수로 적은 위치도', told([place], [['-0.01']]), 'bad sign'],
      ]),
    ).toEqual([]);
  });

  it('재료 조건은 같은 시료에서 잰 크기만큼만 여유를 더하고, 재지 않았으면 가리지 않는다', () => {
    const mmc = (mods: string, inner: boolean): Item => ({ ...place, mods, size: { code: four.code, inner } });
    const hole = { ...four, count: 1 };
    const list: [string, string, string, boolean, string][] = [
      ['8.05', '0.25', 'Ⓜ', true, 'ok 여유 0.05'], ['8.05', '0.2501', 'Ⓜ', true, 'out +0.0001 여유 0.05'], ['8.2', '0.31', 'Ⓜ', true, 'out +0.01 여유 0.1'], ['7.9', '0.21', 'Ⓜ', true, 'out +0.01 여유 0'],
      ['8', '0.3', 'Ⓜ', false, 'ok 여유 0.1'], ['8.1', '0.21', 'Ⓜ', false, 'out +0.01 여유 0'], ['8', '0.3', 'Ⓛ', true, 'ok 여유 0.1'], ['', '0.25', 'Ⓜ', true, 'size +0.05'], ['', '0.2', 'Ⓜ', true, 'ok'],
    ];
    expect(wrong(list.map(([d, p, mods, inner, w]) => [`${mods} ${inner ? '구멍' : '축'} ${d} ${p}`, told([hole, mmc(mods, inner)], [[d], [p]], 1), w]))).toEqual([]);
    const all = [four, { ...mmc('Ⓜ', true), count: 4 }];
    expect([told(all, [['8 8.1 8.05 8'], ['0.2 0.3 0.25 0.2']], 1), told(all, [['8 8.1 8.05'], ['0.2 0.3 0.25 0.2']], 1), told([{ ...place, datums: 'A|BⓂ' }], [['0.21']])]).toEqual(['ok 여유 0 0.1 0.05 0', 'size +0.1', 'size +0.01']);
    // 나눈 줄은 같은 차례의 크기와
    const s = sheetOf([{ ...four, at: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]] }, all[1]!], [['8 8.1 8.05 8'], ['0.2 0.3 0.25 0.2']]);
    splitRow(s, s.rows[0]!);
    expect(judgeRow(s, s.rows.at(-1)!).verdict).toBe('ok');
  });

  it('넣는 공차의 글과 일반 공차의 표를 읽고, 뜻이 둘인 글은 받지 않는다', () => {
    const table: Record<string, string> = {
      '±0.1': '±0.1', '0.1': '±0.1', '+/-0,1': '±0.1', '+0.1/-0.05': '+0.1/-0.05', '-0.05 +0.1': '+0.1/-0.05', '0/-0.02': '0/-0.02', '+0.2/+0.1': '+0.2/+0.1', '24.9 ~ 25.1 mm': '24.9 ~ 25.1', '≤25': '≤ 25', 'max 25': '≤ 25', 'min 3': '≥ 3', H7: 'H7',
      'H7 (+0.021/0)': 'H7 +0.021/0', ref: 'REF', BASIC: 'BASIC', '': '', '25.1~24.9': '?', '0.1/0.05': '?', '+0.1/+0.1': '?', '-0.1': '?', abc: '?',
    };
    const read = (t: string): string => { const r = readTol(t, 'dim'); return r === undefined ? '?' : tolText(r); };
    expect(wrong(Object.entries(table).flatMap(([t, w]): [string, unknown, unknown][] => [[t, read(t), w], ...(w === '?' ? [] : [[`${t} 다시`, read(w), w] as [string, unknown, unknown]])]))).toEqual([]);
    expect([tolText(readTol('⌀0.05', 'geo')), readTol('±0.05', 'geo')]).toEqual(['≤ 0.05', undefined]);
    const { list, bad } = readGeneral('0.5 3 0.1\n3~6: ±0.1\n6 30 0,2');
    const at = (v: string, x: Partial<Item> = {}): string => { const l = limitsOf({ ...size, tol: null, nominal: v, ...x }, list); return l ? `${show(l.lo!)} ${show(l.hi!)} ${l.from}` : ''; };
    expect([bad, at('0.5'), at('6'), at('6.0001'), at('30.01'), at('10', { unit: '°' }), at('10', { tol: { fit: 'H7' } }), at('10', { tol: { low: '-1', high: '1' } })]).toEqual([0, '0.4 0.6 general', '5.9 6.1 general', '5.8001 6.2001 general', '', '', '', '9 11 file']);
    expect(['1 2', '1 5 0.1\n4 8 0.2', '1 5 0.1\n5 3 0.2', '1 5 0'].map((t) => readGeneral(t).bad)).toEqual([1, 2, 2, 1]);
    expect([needText({ ...size, places: 2 }), needText({ ...four, tol: { low: '-0.1', high: '0.1' } }), needText({ ...place, mods: 'Ⓜ' }), shortName('A1, A2, A3'), shortName('A1, A3, A4')]).toEqual(['Ø25.00 +0.10/-0.05', '4× Ø8 ±0.1', '⌀0.2 Ⓜ | A | B', 'A1 – A3', 'A1, A3, A4']);
  });

  it('나누고 합쳐도 번호가 남고, 고친 파일에서 같은 것에 같은 번호를 잇고, 달라진 것과 없어진 것을 말한다', () => {
    const at: Item['at'] = [[0, 0, 0], [30, 0, 0], [0, 30, 0], [30, 30, 0]];
    const holes: Item = { ...four, group: 'hole', code: 'hole.d@A', name: 'A1, A2, A3, A4', at, marks: at.map((p) => ({ texts: [], at: p, r: 4 })), spec: 'a' };
    const s = sheetOf([size, holes, place], [['25'], ['8 8.01 8.02 8.03'], ['0.1']]);
    splitRow(s, s.rows[1]!);
    expect(s.rows.map((r) => `${r.no} ${r.name} ${r.cells}`)).toEqual(['1 diameter 25', '2.1 A1 8', '2.2 A2 8.01', '2.3 A3 8.02', '2.4 A4 8.03', '3  0.1']);
    // 나눈 채로: 하나는 옮겨지고(그 줄에만 적힌다) 하나는 새로 생겼다
    const more = carry(s, [size, place, { ...holes, count: 5, at: [at[0]!, at[1]!, at[2]!, [31, 30, 0], [15, 15, 0]], marks: [...holes.marks, holes.marks[0]!] }], 0.01);
    expect(more.rows.map((r) => `${r.no} ${r.cells} ${r.gone ? '없음' : JSON.stringify(r.was ?? null)}`)).toEqual(['1 25 null', '2.1 8 {"count":4}', '2.2 8.01 {"count":4}', '2.3 8.02 {"count":4}', '2.4 8.03 없음', '2.5  {"count":4}', '2.6  {"count":4}', '3 0.1 null']);
    joinRow(s, s.rows[2]!);
    s.rows.splice(0, 1);
    addRows(s, [size]);
    expect(s.rows.map((r) => `${r.no} ${r.count} ${r.cells}`)).toEqual(['2 4 8 8.01 8.02 8.03', '3 1 0.1', '4 1 ']);
    expect(marksOf(s.rows).map((m) => m.texts)).toEqual([['2']]);
    const to = (l: Item[]): string[] => carry(s, l, 0.01).rows.map((r) => `${r.no} ${r.gone ? '없음' : JSON.stringify(r.was ?? null)}`);
    expect({
      그대로: to([place, size, holes]), 지름: to([{ ...holes, nominal: '8.5', spec: 'b' }, place, size])[0], 공차: to([holes, place, { ...size, tol: { low: '-0.02', high: '0.02' } }])[2], 없어짐: to([place, size])[0], 옮김: to([{ ...holes, at: [at[0]!, at[1]!, at[2]!, [31, 30, 0]] }, place, size])[0],
    }).toEqual({ 그대로: ['2 null', '3 null', '4 null'], 지름: '2 {"nominal":"8"}', 공차: '4 {"tol":"+0.1/-0.05"}', 없어짐: '2 없음', 옮김: '2 {"moved":true}' });
    // 구멍 하나의 자리: 가까이 옮긴 것은 따라가고, 멀리 새로 낸 것은 다른 구멍이다
    const x = (p: [number, number, number], nominal: string): Item => ({ ...size, group: 'hole', code: `hole.x@${p.join()}`, name: '', sign: '', nominal, tol: null, at: [p], marks: [{ texts: [], at: p, r: 4 }], spec: 'a' });
    const lone = sheetOf([x([10, 10, 0], '10')], [['10.01']]);
    expect([[12, 10, 0], [60, 10, 0]].map((p) => carry(lone, [x(p as [number, number, number], String(p[0]))], 0.01).rows.map((r) => (r.gone ? '없음' : r.was)))).toEqual([[{ nominal: '10', moved: true }], ['없음']]);
    // 세로가 같은 데에 새로 낸 구멍: 가로가 끊기면 세로도 끊긴다(공칭이 같은 것이 하나뿐이어도 그 구멍의 자리가 아니다)
    const pair = (p: [number, number, number]): Item[] => [x(p, String(p[0])), { ...x(p, String(p[1])), code: `hole.y@${p.join()}` }];
    expect(carry(sheetOf(pair([10, 10, 0]), [['10.01'], ['10.02']]), pair([60, 10, 0]), 0.01).rows.map((r) => (r.gone ? '없음' : r.was))).toEqual(['없음', '없음']);
    expect([fitsPart(carry(s, [size], 0.01)), fitsPart(carry(s, [size, place], 0.01))]).toEqual([false, true]);
    const row = lone.rows[0]!;
    expect(notesOf({ ...row, ...place, was: { nominal: '0.1', count: 2 }, datums: '' }, [], null)).toEqual(['데이텀이 적혀 있지 않습니다', '앞 판의 공칭 0.1', '앞 판의 개수 2']);
  });
});
