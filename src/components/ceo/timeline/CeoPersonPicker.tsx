import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useLang } from '../../../i18n';
import portraits from './portraits.json';

type Person = { id: string; name: string; company: string; hasProfile: boolean };
const portraitIds = new Set(portraits);

const creatorId = 'youtube-migwajang';
const creatorChannel = 'https://www.youtube.com/channel/UC7JriZyW6E5phUSKfjoaEPA';

function useMigwajangPortrait(enabled: boolean) {
  const [thumbnailUrl, setThumbnailUrl] = useState<string>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const response = await fetch('/api/youtube/channel-portrait/migwajang', {credentials: 'omit', signal: controller.signal});
        if (!response.ok) return;
        const {portrait} = await response.json();
        if (controller.signal.aborted || typeof portrait?.thumbnailUrl !== 'string' || typeof portrait.expiresAt !== 'number') return;
        const responseClock = Date.parse(response.headers.get('Date') ?? '');
        const ttl = Math.min(6 * 60 * 60 * 1_000, portrait.expiresAt - (Number.isFinite(responseClock) ? responseClock : Date.now()));
        if (!Number.isFinite(ttl) || ttl <= 0) return;
        setThumbnailUrl(portrait.thumbnailUrl);
        timer = window.setTimeout(() => { setThumbnailUrl(undefined); void refresh(); }, ttl);
      } catch { /* The initials already rendered are the fallback. */ }
    };
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [enabled]);
  return enabled ? thumbnailUrl : undefined;
}

function Portrait({ person, remote }: { person: Person; remote?: string }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const source = remote ?? (portraitIds.has(person.id) ? `/ceo-portraits/${person.id}.webp` : undefined);
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return <span className="tl-person-avatar" aria-hidden="true">
    <span>{initials}</span>
    {source && source !== failedSrc && <img
      src={source}
      alt=""
      width={112}
      height={112}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy={remote ? 'no-referrer' : undefined}
      onError={() => setFailedSrc(source)}
    />}
  </span>;
}

export function CeoPersonPicker({ people, selected, onSelect, onOpenProfile }: {
  people: Person[];
  selected: string;
  onSelect: (id: string) => void;
  onOpenProfile: (id: string) => void;
}) {
  const { t } = useLang();
  const creatorPhoto = useMigwajangPortrait(people.some(person => person.id === creatorId));
  const touchTap = useRef<{id: string; time: number} | null>(null);
  const touchPointer = useRef(false);
  const drag = useRef<{ pointer: number; x: number; scroll: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const startDrag = (event: PointerEvent<HTMLUListElement>) => {
    const list = event.currentTarget;
    if (event.pointerType !== 'mouse' || event.button !== 0 || list.scrollWidth <= list.clientWidth) return;
    drag.current = { pointer: event.pointerId, x: event.clientX, scroll: list.scrollLeft, moved: false };
  };
  const moveDrag = (event: PointerEvent<HTMLUListElement>) => {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return;
    const distance = event.clientX - start.x;
    if (!start.moved) {
      if (Math.abs(distance) < 6) return;
      start.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    event.currentTarget.scrollLeft = start.scroll - distance;
  };
  const endDrag = (event: PointerEvent<HTMLUListElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  };

  return <section className="tl-head tl-person-picker" aria-label={t('인물 선택', 'Select a person')}>
    <ul className={dragging ? 'tl-people is-dragging' : 'tl-people'}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
      onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onPointerLeave={event => { if (!drag.current?.moved) endDrag(event); }}>
      {people.map(person => <li key={person.id} className={person.id === creatorId && creatorPhoto ? 'tl-person-with-source' : undefined}>
        <button type="button" className="tl-person" data-person={person.id}
          aria-label={`${person.name} · ${person.company}`} aria-pressed={selected === person.id}
          title={person.hasProfile ? t('두 번 누르거나 Enter로 프로필 열기', 'Double-click, double-tap or press Enter to open the profile') : undefined}
          aria-haspopup={person.hasProfile ? 'dialog' : undefined}
          onPointerDown={event => { touchPointer.current = event.pointerType === 'touch'; }}
          onDoubleClick={person.hasProfile ? () => onOpenProfile(person.id) : undefined}
          onKeyDown={event => {
            if (!person.hasProfile || event.key !== 'Enter') return;
            event.preventDefault();
            onSelect(person.id);
            onOpenProfile(person.id);
          }}
          onClick={event => {
            onSelect(person.id);
            if (!person.hasProfile || !touchPointer.current || event.detail === 0) return;
            const previous = touchTap.current;
            if (previous?.id === person.id && event.timeStamp - previous.time <= 400) {
              touchTap.current = null;
              onOpenProfile(person.id);
            } else {
              touchTap.current = {id: person.id, time: event.timeStamp};
            }
          }}>
          <Portrait person={person} remote={person.id === creatorId ? creatorPhoto : undefined}/>
          <span className="tl-person-name">{person.name}</span>
        </button>
        {person.id === creatorId && creatorPhoto && <a className="tl-person-youtube-source" href={creatorChannel}
          target="_blank" rel="noopener noreferrer" aria-label={t('미과장 사진 출처: 공식 YouTube 채널 (새 탭)', 'Migwajang photo source: official YouTube channel (new tab)')}>
          <img src="/ceo-portraits/youtube-small-use-red-12.svg" width={17.13} height={12} alt="" />
        </a>}
      </li>)}
    </ul>
  </section>;
}
