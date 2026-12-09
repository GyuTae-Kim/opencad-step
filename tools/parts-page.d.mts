import type { Plugin } from 'vite';

/** site/parts/*.json 여섯(빌드·시험이 같은 자료를 넘긴다) */
export interface PartsPageData {
  iso4762: typeof import('../site/parts/iso4762.json');
  iso4017: typeof import('../site/parts/iso4017.json');
  iso4032: typeof import('../site/parts/iso4032.json');
  iso7089: typeof import('../site/parts/iso7089.json');
  bearings: typeof import('../site/parts/bearings.json');
  keys: typeof import('../site/parts/keys.json');
}

/** 부품 갈래 절 하나(정적 표의 원문) */
export interface PartSection {
  id: string;
  title: string;
  lead: string;
  head: string[];
  rows?: string[][];
  groups?: { id: string; title: string; rows: string[][] }[];
  lengths?: number[];
  source: string;
}

export function rowId(kind: string, size: string): string;
export function partSections(data: PartsPageData): PartSection[];
export function sizeCount(data: PartsPageData): number;
export function renderPartsPage(html: string, data: PartsPageData): string;
export function partsPage(data: PartsPageData): Plugin;
