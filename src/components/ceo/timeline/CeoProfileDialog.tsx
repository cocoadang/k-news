import { lazy, Suspense, useEffect, useId, useRef, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import { useLang } from '../../../i18n';
import { getQuarterlyComparison } from './quarterlyComparisons';
import { CompanyEarnings, getCompanyEarnings } from './CompanyEarnings';
import { leopoldProfile, portfolioIdByPerson } from './filingProfiles';
import { founderLabel, marketCapFounders } from '../../../../shared/marketCapFounders';

const ProfileHoldings = lazy(() => import('./ProfileHoldings'));

const companyDescriptions: Readonly<Partial<Record<string, readonly [string, string]>>> = {
  'john-ternus': ['애플은 아이폰과 맥을 비롯한 기기와 소프트웨어, 디지털 서비스를 제공합니다.',
    'Apple makes iPhone, Mac and other devices and offers software and digital services.'],
  'andy-jassy': ['아마존은 온라인 쇼핑과 물류, 아마존 웹 서비스(AWS)를 운영합니다.',
    'Amazon operates online retail, logistics and Amazon Web Services (AWS).'],
  'hock-tan': ['브로드컴은 데이터센터용 반도체와 네트워크 장비용 칩을 설계하고 기업용 소프트웨어를 공급합니다.',
    'Broadcom designs data center and networking chips and provides enterprise software.'],
  'mark-zuckerberg': ['메타는 페이스북·인스타그램·왓츠앱을 운영하고 AI 모델과 스마트 안경을 개발합니다.',
    'Meta operates Facebook, Instagram and WhatsApp and develops AI models and smart glasses.'],
  'elon-musk': [
    '테슬라는 전기차와 에너지 저장장치를 만들고, 스페이스X는 재사용 로켓과 스타링크 위성 인터넷을 운영합니다.',
    'Tesla makes electric vehicles and energy storage systems. SpaceX operates reusable rockets and the Starlink satellite internet service.',
  ],
  'sam-altman': [
    '오픈AI는 GPT 모델을 연구·개발하고 ChatGPT와 개발자용 API를 제공합니다.',
    'OpenAI develops GPT models and provides ChatGPT and APIs for developers.',
  ],
  'satya-nadella': [
    '마이크로소프트는 윈도우와 마이크로소프트 365를 개발하고 애저 클라우드와 코파일럿을 제공합니다.',
    'Microsoft develops Windows and Microsoft 365 and provides Azure cloud services and Copilot.',
  ],
  'sundar-pichai': [
    '알파벳의 핵심 자회사인 구글은 검색·광고, 유튜브, 클라우드와 제미나이 AI를 운영합니다.',
    'Google, Alphabet’s main subsidiary, operates Search, advertising, YouTube, Google Cloud, and Gemini AI.',
  ],
  'jensen-huang': [
    '엔비디아는 AI 데이터센터와 게임용 GPU를 설계하고 CUDA 소프트웨어를 개발합니다.',
    'NVIDIA designs GPUs for AI data centers and gaming and develops the CUDA software platform.',
  ],
  'dario-amodei': [
    '앤트로픽은 클로드 AI 모델을 개발하며, 모델의 안전성과 해석 가능성을 연구합니다.',
    'Anthropic develops Claude AI models and studies model safety and interpretability.',
  ],
  'donald-trump': [
    '백악관은 미국 대통령의 집무 공간으로, 행정부의 주요 정책과 공식 발언을 발표합니다.',
    'The White House is the office of the U.S. president and publishes administration policies and official remarks.',
  ],
};

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function CeoProfileDialog({person, onClose}: {
  person: {id: string; name: string; company: string};
  onClose: () => void;
}) {
  const {t, lang} = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);
  const comparison = getQuarterlyComparison(person.id);
  const earnings = getCompanyEarnings(person.id);
  const portfolioId = portfolioIdByPerson[person.id];
  const description = comparison?.description ?? companyDescriptions[person.id]
    ?? (person.id === leopoldProfile.id ? leopoldProfile.description : undefined);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className={portfolioId || comparison || earnings.length ? 'tl-profile-dialog tl-profile-wide' : 'tl-profile-dialog'}
    aria-labelledby={titleId} onClose={onClose}
    onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
    onClick={event => {
      if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
      pressedBackdrop.current = false;
    }}>
    <header>
      <h2 id={titleId}>{comparison?.manager ?? (person.company || person.name)}</h2>
      <form method="dialog">
        <button className="tl-profile-close" aria-label={t('닫기', 'Close')} autoFocus>
          <X size={21} aria-hidden="true"/>
        </button>
      </form>
    </header>
    <div className="space-y-3 p-3 sm:p-4">
      <p className="text-sm text-slate-200">
        {description ? t(...description) : founderLabel(person.id, lang)
          ?? t('등록된 회사 소개가 없습니다.', 'No company overview is available.')}
      </p>
      {earnings.length > 0 && <CompanyEarnings reports={earnings}/>}
      {(marketCapFounders.has(person.id) || ['john-ternus', 'andy-jassy', 'hock-tan'].includes(person.id)) &&
        <a className="text-xs text-slate-400 hover:underline" href="/ceo-portraits/CREDITS.txt" target="_blank" rel="noopener noreferrer">
          {t('사진 출처', 'Photo credits')}
        </a>}
      {(portfolioId || comparison) && <Suspense fallback={<p role="status" className="text-sm text-slate-400">
        {t('보유 종목을 불러오는 중…', 'Loading holdings…')}
      </p>}>
        {portfolioId ? <ProfileHoldings portfolioId={portfolioId}/>
          : comparison && <ProfileHoldings comparison={comparison}/>}
      </Suspense>}
    </div>
  </dialog>;
}
