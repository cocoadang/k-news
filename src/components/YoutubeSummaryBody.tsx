import {tr} from '../i18n';
import React, {useEffect} from 'react';
import {parseSummary,summaryTopics} from './youtubeSummary.mjs';

export function YoutubeSummaryBody({text,videoId}:{text:string;videoId:string}) {
  // An outlook links straight to the supporting passage once the dialog opens.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith('topic-' + videoId + '-')) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id);
      target?.focus({preventScroll: true});
      target?.scrollIntoView({block: 'start'});
    });
    return () => cancelAnimationFrame(frame);
  }, [videoId, text]);
  const blocks=parseSummary(text,videoId);
  const headings=summaryTopics(blocks,videoId);
  const evidenceIndices = new Set(headings.flatMap(heading => heading.evidence.map(link => link.index)));
  let topic=0;
  return <div className="youtube-reading">
    {headings.length>0&&<nav className="youtube-toc" aria-label={tr('요약 주제 바로가기','Jump to topic')}>
      <ol>{headings.map(h=><li key={h.id} className="youtube-topic-row">
        <a href={`#${h.id}`} onClick={event => {
          const target = document.getElementById(h.id);
          if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          target.focus({preventScroll: true});
          target.scrollIntoView({block: 'start'});
        }}><span>{h.number}</span>{h.text}</a>
        {h.time&&<a className="youtube-topic-time" href={h.time.url} target="_blank" rel="noopener noreferrer" aria-label={`${h.text} · ${h.time.text}`}>{h.time.text} ↗</a>}
      </li>)}</ol>
    </nav>}
    <div className="youtube-prose">{blocks.map((block,i)=>{
      if (block.kind === 'heading') {
        const heading = headings[topic++];
        return <div className="youtube-heading-row" key={i}>
          <h3 id={heading.id} tabIndex={-1}><span>{heading.number.padStart(2,'0')}</span><span className="youtube-h3-text">{heading.text}</span></h3>
          {heading.evidence.map(link => <a className="youtube-time" key={link.index} href={link.url} target="_blank" rel="noopener noreferrer">{link.text} ↗</a>)}
        </div>;
      }
      if (evidenceIndices.has(i)) return null;
      // The dialog title already links to the full video.
      if (block.kind === 'link' && block.url === `https://www.youtube.com/watch?v=${videoId}` && block.text === '원문 영상') return null;
      if(block.kind==='link') return <a className="youtube-time" key={i} href={block.url} target="_blank" rel="noopener noreferrer">{block.text} ↗</a>;
      return <p key={i} className={i===0&&/상세 요약$/.test(block.text)?'youtube-source-title':undefined}>{block.text.split(/(https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}(?:&t=\d+s)?)/g).map((part,j)=>new RegExp(`^https://www\\.youtube\\.com/watch\\?v=${videoId}(?:&t=\\d+s)?$`).test(part)?<a key={j} href={part} target="_blank" rel="noopener noreferrer">{part}</a>:part)}</p>;
    })}</div>
  </div>;
}
