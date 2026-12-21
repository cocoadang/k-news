import type { Lang } from './i18n';
import { newsCompanyDisplayName } from './newsFeed';
import type { InvestmentImpact, NewsEvent } from './types';

const directions = {
  positive: { ko: '호재', en: 'Positive', color: 'text-emerald-300' },
  negative: { ko: '악재', en: 'Negative', color: 'text-rose-300' },
  neutral: { ko: '중립', en: 'Neutral', color: 'text-slate-300' },
} satisfies Record<InvestmentImpact, Record<Lang | 'color', string>>;

export const hasDetailedAnalysis = (event: NewsEvent) =>
  event.importance > 0 && (!event.analysisStatus || event.analysisStatus === 'completed');

// The collector initializes unassessed rows to neutral. Even a completed group
// can include those placeholders from a related article.
export function newsCompanyImpacts(event: NewsEvent, lang: Lang) {
  if (!hasDetailedAnalysis(event)) return [];
  return (event.companyImpacts ?? []).flatMap(company => {
    const rationale = company.rationale?.trim();
    if (!company.companyId?.trim() || !company.companyName?.trim() || !Object.hasOwn(directions, company.impact) ||
        !rationale || /분석 (?:대기|제외|실패)|^기업가치(?:에 미칠)? 영향 분석$/.test(rationale)) return [];
    const direction = directions[company.impact];
    const name = /^Alphabet(?:\s*\(Google\))?$/i.test(company.companyName) ? 'Google' : newsCompanyDisplayName(company.companyName);
    return [{ ...company, name, rationale, label: direction[lang], color: direction.color }];
  });
}
