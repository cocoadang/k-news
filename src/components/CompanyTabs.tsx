import { ProfileFilters } from './ui';
import React from 'react';
import { CompanyProfile } from '../types';
import { useLang } from '../i18n';
import { newsCompanyDisplayName } from '../newsFeed';

const companyLogos = new Map([
  ['spacex', 'spacex'],
  ['tsla', 'tesla'],
  ['nvda', 'nvidia'],
  ['googl', 'google'],
  ['msft', 'microsoft'],
  ['aapl', 'apple'],
  ['amzn', 'amazon'],
  ['ant', 'anthropic'],
  ['avgo', 'broadcom'],
  ['meta', 'meta'],
]);

interface CompanyTabsProps {
  companies: CompanyProfile[];
  selectedCompany: string; // 'all' or company id
  onSelectCompany: (companyId: string) => void;
}

export const CompanyTabs: React.FC<CompanyTabsProps> = ({
  companies,
  selectedCompany,
  onSelectCompany,
}) => {
  const { t } = useLang();
  const options = [
    { id: 'all', label: t('전체', 'All') },
    ...companies.filter(comp => comp.enabled).map(comp => {
      const logo = companyLogos.get(comp.id);
      return {
        id: comp.id,
        label: newsCompanyDisplayName(comp.name),
        image: logo ? `/company-logos/${logo}.webp` : undefined,
        contain: true,
      };
    }),
  ];

  return <ProfileFilters label={t('기업 선택', 'Select company')} options={options}
    selected={selectedCompany} onSelect={id => onSelectCompany(selectedCompany === id ? 'all' : id)} />;
};
