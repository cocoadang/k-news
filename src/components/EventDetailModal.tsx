import { safeHttpUrl } from '../ceo/text';
import type { NewsEvent } from '../types';
import { useLang, categoryLabel } from '../i18n';
import { newsCompanyDisplayName, newsSummaryPoints } from '../newsFeed';
import { DetailDialog, detailDate } from './DetailDialog';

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

  const title = lang === 'en' ? event.originalTitle || event.title : event.titleKo || event.title;
  const source = event.primarySource;
  const published = Number.isFinite(Date.parse(source.publishedAt)) ? source.publishedAt : null;
  const related = (event.relatedSources ?? []).filter(item => item.url !== source.url && item.title && safeHttpUrl(item.url));
  const points = newsSummaryPoints(event);
  const analysed = event.analysisStatus === 'completed' || (!event.analysisStatus && event.importance > 0);
  const impact = event.investmentImpactExplanation || event.impactRationale;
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
  const tier = event.sourceTier ?? source.sourceTier;
  const tierLabels = {
    tier1: t('Tier 1 주요통신/공식', 'Tier 1 wire / official'),
    tier2: t('Tier 2 전문지', 'Tier 2 trade press'),
    tier3: t('Tier 3 일반매체', 'Tier 3 general media'),
  };
  const score = event.analysisStatus === 'screened' && event.screening
    ? t('간단 평가', 'Quick score') + ' ' + event.screening.score + '★'
    : event.importance > 0 ? t('중요도', 'Importance') + ' ' + event.importance + '★' : t('미평가', 'Unscored');

  return <DetailDialog source={source.name || t('뉴스 피드', 'News feed')} date={published} title={title} onClose={onClose}
    href={source.url}>
    {Boolean(event.relatedCompanies?.length) && <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-cyan-300">
      {event.relatedCompanies.map(company => <span key={company}>#{newsCompanyDisplayName(company)}</span>)}
    </div>}
    {points.length > 0 && <Points items={points} />}
    {analysed && (event.companyImpacts?.length || impact) ? <section>
      <h3>{t('기업별 영향', 'Impact by company')}</h3>
      {event.companyImpacts?.length ? event.companyImpacts.map((company, index) =>
        <div key={index} className="mb-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <strong>{newsCompanyDisplayName(company.companyName)} {company.ticker && `(${company.ticker})`}</strong>
            {company.impact === 'positive' ? <span className="text-sm text-emerald-400">{t('긍정적', 'Positive')}</span>
              : company.impact === 'negative' ? <span className="text-sm text-rose-400">{t('부정적', 'Negative')}</span>
              : <span className="text-sm text-amber-300">{t('중립적', 'Neutral')}</span>}
          </div>
          <p>{company.rationale}</p>
        </div>) : <p>{impact}</p>}
    </section> : null}
    {analysed && event.whyItMatters && <section>
      <h3>{t('왜 중요한가', 'Why it matters')}</h3>
      <p>{event.whyItMatters}</p>
    </section>}
    {analysed && Boolean(event.keyCheckpointsToWatch?.length) && <section>
      <h3>{t('향후 확인할 사항', 'What to watch next')}</h3>
      <Points items={event.keyCheckpointsToWatch} />
    </section>}
    <details className="text-sm text-slate-400">
      <summary>{t('기사 정보', 'Article information')}</summary>
      <p>{[categoryLabel(event.category, lang), typeLabels[event.contentType], score, tierLabels[tier]].filter(Boolean).join(' · ')}</p>
      {event.detectedOriginalSource && <p>{t('원출처', 'Original source')} · {event.detectedOriginalSource}</p>}
      {related.map(item => <p key={item.url}><a className="text-cyan-300 hover:underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a></p>)}
      <p>{t('최초 발견', 'First seen')} · {detailDate(Date.parse(event.firstSeenAt))}</p>
    </details>
  </DetailDialog>;
}
