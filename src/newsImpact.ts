import type { Lang } from './i18n';
import { isNewsForCompany, newsCompanyDisplayName } from './newsFeed';
import type { InvestmentImpact, NewsEvent } from './types';

const directions = {
  positive: { ko: '호재', en: 'Positive', color: 'text-emerald-300' },
  negative: { ko: '악재', en: 'Negative', color: 'text-rose-300' },
  neutral: { ko: '중립', en: 'Neutral', color: 'text-slate-300' },
} satisfies Record<InvestmentImpact, Record<Lang | 'color', string>>;

export const hasDetailedAnalysis = (event: NewsEvent) =>
  event.importance > 0 && (!event.analysisStatus || event.analysisStatus === 'completed');

// Call only when there is no usable impact. A valid first pass stays visible
// even if the more detailed analysis is still running or has failed.
export function newsEvaluationStatus(event: NewsEvent, lang: Lang) {
  if (event.isSentToTelegram || event.analysisStatus === 'completed' || event.analysisStatus === 'skipped' ||
      hasDetailedAnalysis(event) || event.analysisAutoRetry?.status === 'review_required' ||
      (event.analysisStatus === 'failed' && event.analysisAutoRetry?.status !== 'inflight')) return;
  return lang === 'ko' ? '평가 중' : 'Assessment pending';
}

export const hasNewsCompanies = (event: NewsEvent) =>
  Boolean(event.primaryCompanyId || event.matchedCompanyIds?.length || event.companyImpacts?.length ||
    event.relatedCompanies?.length || event.screening?.companyImpacts?.length);

// The collector initializes unassessed rows to neutral. Even a completed group
// can include those placeholders from a related article.
export function newsCompanyImpacts(event: NewsEvent, lang: Lang) {
  if (event.analysisStatus === 'skipped') return [];
  // A successful screen remains useful while the detailed analysis is pending.
  // A detailed result takes precedence for the same company, never its peers.
  const detailed = hasDetailedAnalysis(event) ? event.companyImpacts ?? [] : [];
  const screen = event.screening;
  const screened = (screen?.companyImpacts ?? []).filter(company =>
    company.companyId?.trim() && (event.primaryCompanyId === company.companyId ||
      event.matchedCompanyIds?.includes(company.companyId) || isNewsForCompany(event, company.companyId)));
  if (screen?.impact && !hasNewsCompanies(event)) {
    screened.push({ companyId: '_article', companyName: lang === 'ko' ? '기사' : 'Article', impact: screen.impact, rationale: screen.reason });
  }
  const seen = new Set<string>();
  return [...detailed, ...screened].flatMap(company => {
    const rationale = company.rationale?.trim();
    const id = company.companyId?.trim().toLowerCase();
    if (!id || seen.has(id) || !company.companyName?.trim() || !Object.hasOwn(directions, company.impact) ||
        !rationale || /분석 (?:대기|제외|실패)|^기업가치(?:에 미칠)? 영향 분석$/.test(rationale)) return [];
    seen.add(id);
    const direction = directions[company.impact];
    const name = /^Alphabet(?:\s*\(Google\))?$/i.test(company.companyName) ? 'Google' : newsCompanyDisplayName(company.companyName);
    return [{ ...company, companyId: id, name, rationale, label: direction[lang], color: direction.color }];
  });
}

export function groupImpactReasons(impacts: ReturnType<typeof newsCompanyImpacts>) {
  const groups = new Map<string, typeof impacts>();
  for (const row of impacts) groups.set(row.rationale, [...(groups.get(row.rationale) ?? []), row]);
  return groups;
}
