// 규격 부품 CAD 생성기의 치수 자료 여섯(site/parts/*.json — 파일마다 출처·대조 결과). 빌드(vite.config.ts partsPage)와 시험이 같은 묶음을 쓴다
import iso4762 from './parts/iso4762.json' with { type: 'json' };
import iso4017 from './parts/iso4017.json' with { type: 'json' };
import iso4032 from './parts/iso4032.json' with { type: 'json' };
import iso7089 from './parts/iso7089.json' with { type: 'json' };
import bearings from './parts/bearings.json' with { type: 'json' };
import keys from './parts/keys.json' with { type: 'json' };

export const partsData = { iso4762, iso4017, iso4032, iso7089, bearings, keys };
