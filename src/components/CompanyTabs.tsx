import { chipClass, ChipRow } from './ui';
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
  const enabledCompanies = companies.filter(c => c.enabled);

  return (
    <ChipRow label={t('기업 선택', 'Select company')}>
      <button type="button" aria-pressed={selectedCompany === 'all'} onClick={() => onSelectCompany('all')}
        className={chipClass(selectedCompany === 'all')}>{t('전체', 'All')}</button>
      {enabledCompanies.map(comp => {
        const isSelected = selectedCompany === comp.id;
        const logo = companyLogos.get(comp.id);

        return (
          <button
            key={comp.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelectCompany(isSelected ? 'all' : comp.id)}
            className={chipClass(isSelected)}
          >
            {logo ? <img
              src={`/company-logos/${logo}.webp`}
              alt=""
              width={22}
              height={22}
              className="size-[22px] shrink-0 object-contain"
            /> : <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: comp.color }}
            />}
            <span>{newsCompanyDisplayName(comp.name)}</span>
          </button>
        );
      })}
    </ChipRow>
  );
};

