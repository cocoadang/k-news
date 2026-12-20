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

export function companyProfileOptions(companies: CompanyProfile[]) {
  return companies.filter(company => company.enabled).map(company => {
    const logo = companyLogos.get(company.id);
    return {
      id: company.id,
      label: newsCompanyDisplayName(company.name),
      image: logo ? `/company-logos/${logo}.webp` : undefined,
      contain: true,
    };
  });
}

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
    ...companyProfileOptions(companies),
  ];

  return <ProfileFilters label={t('기업 선택', 'Select company')} options={options}
    selected={selectedCompany} onSelect={id => onSelectCompany(selectedCompany === id ? 'all' : id)} />;
};
