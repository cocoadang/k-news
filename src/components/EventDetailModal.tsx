import type { NewsEvent } from '../types';
import { useLang, categoryLabel } from '../i18n';
import { newsSummaryPoints, newsArticle } from '../newsFeed';
import { groupImpactReasons, hasDetailedAnalysis, hasNewsCompanies, newsCompanyImpacts, newsEvaluationStatus } from '../newsImpact';
import { DetailDialog } from './DetailDialog';

function Points({ items }: { items: string[] }) {
  return <ol className="space-y-2 rounded-xl border border-slate-700 p-3 sm:p-4">
    {items.map((text, index) => <li key={index} className="flex items-baseline gap-3">
      <span className="shrink-0 text-sm tabular-nums text-cyan-400">{index + 1}</span>
      <span className="min-w-0 whitespace-pre-wrap">{text}</span>
    </li>)}
  </ol>;
}

export function EventDetailModal({ event, onClose }: { event: NewsEvent | null; onClose: () => void }) {
  const { t, lang } = useLang();
  if (!event) return null;

  const { title, source, tier } = newsArticle(event, lang);
  const published = Number.isFinite(Date.parse(source.publishedAt)) ? source.publishedAt : null;
  const analysed = hasDetailedAnalysis(event);
  const reasons = groupImpactReasons(newsCompanyImpacts(event, lang));
  const status = reasons.size ? undefined : newsEvaluationStatus(event, lang);
  const points = newsSummaryPoints(event).filter(point => !reasons.has(point.trim()));
  const impact = analysed && (event.investmentImpactExplanation || event.impactRationale);
  const typeLabels = {
    official_announcement: t('공식 1차 발표', 'Official announcement'),
    financial_result: t('실적·재무', 'Financial results'),
    regulatory_event: t('규제·인허가', 'Regulatory'),
    contract: t('수주·계약', 'Contract'),
    product_event: t('신제품·기술', 'Product / tech'),
    analyst_opinion: t('애널리스트 의견', 'Analyst opinion'),
    market_commentary: t('시장 논평', 'Market commentary'),
    rumor: t('미확인 루머', 'Unconfirmed rumor'),
    recap: t('단순 요약', 'Recap'),
    new_fact: t('취재 사실', 'Reported fact'),
  };
  const tierLabels = {
    tier1: t('Tier 1 주요통신/공식', 'Tier 1 wire / official'),
    tier2: t('Tier 2 전문지', 'Tier 2 trade press'),
    tier3: t('Tier 3 일반매체', 'Tier 3 general media'),
  };
  const score = !analysed && event.screening && event.analysisStatus !== 'skipped'
    ? t('간단 평가', 'Quick score') + ' ' + event.screening.score + '★'
    : event.importance > 0 ? t('중요도', 'Importance') + ' ' + event.importance + '★' : status ? undefined : t('미평가', 'Unscored');

  return <DetailDialog source={source.name || t('뉴스 피드', 'News feed')} date={published} title={title} onClose={onClose}
    href={source.url}>
    {status && <p className="text-sm font-semibold text-slate-300">{status}</p>}
    {points.length > 0 && <Points items={points} />}
    {reasons.size || impact ? <section>
      <h3>{hasNewsCompanies(event) ? t('기업별 영향', 'Impact by company') : t('영향 평가', 'Impact')}</h3>
      {reasons.size ? [...reasons].map(([rationale, companies]) =>
        <div key={rationale} className="mb-3">
          {companies.map(company => <div key={company.companyId} className="flex flex-wrap items-baseline gap-x-3">
            <strong className="min-w-0 break-words">{company.name} {company.ticker && company.ticker !== company.name && `(${company.ticker})`}</strong>
            <span className={`text-sm font-semibold ${company.color}`}>{company.label}</span>
          </div>)}
          <p>{rationale}</p>
        </div>) : <p>{impact}</p>}
    </section> : null}
    {analysed && event.whyItMatters && !reasons.has(event.whyItMatters.trim()) && <section>
      <h3>{t('왜 중요한가', 'Why it matters')}</h3>
      <p>{event.whyItMatters}</p>
    </section>}
    {analysed && Boolean(event.keyCheckpointsToWatch?.length) && <section>
      <h3>{t('향후 확인할 사항', 'What to watch next')}</h3>
      <Points items={event.keyCheckpointsToWatch} />
    </section>}
    <section className="space-y-1 border-t border-slate-700/70 pt-3 text-sm text-slate-300">
      <h3>{t('기사 정보', 'Article information')}</h3>
      <p>{[categoryLabel(event.category, lang), typeLabels[event.contentType], score, tierLabels[tier]].filter(Boolean).join(' · ')}</p>
      {event.detectedOriginalSource && <p>{t('원출처', 'Original source')} · {event.detectedOriginalSource}</p>}
    </section>
  </DetailDialog>;
}
