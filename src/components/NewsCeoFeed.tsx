import { useState } from 'react';
import { useLang } from '../i18n';
import { CeoMenu } from './ceo/CeoMenu';

export function NewsCeoFeed({ onOpenPerson }: { onOpenPerson?: (id: string) => void }) {
  const { t } = useLang();
  const [personId, setPersonId] = useState('');
  return <section aria-label={t('기술·금융 CEO 발언', 'Tech and finance CEO statements')}>
    <CeoMenu businessLeadersOnly selectedId={personId} onSelect={setPersonId}/>
    {onOpenPerson && personId && <button type="button" onClick={() => onOpenPerson(personId)}
      className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400">
      {t('CEO 발언에서 보기', 'View in CEO statements')}
    </button>}
  </section>;
}
