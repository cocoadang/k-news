// Only Tesla 8-K documents. Neither the index nor an exhibit is evidence of a CEO quote by itself.
export const TESLA_INDEX = 'https://data.sec.gov/submissions/CIK0001318605.json';
const directory = 'https://www.sec.gov/Archives/edgar/data/1318605/';
export function teslaFilings(text: string, cutoff: number, now: number) {
  const doc = JSON.parse(text);
  const r = doc?.filings?.recent;
  if (doc?.cik !== '0001318605' || !Array.isArray(r?.form)) throw new Error('Invalid Tesla SEC index');
  const entries = new Map<string, {url:string; modified:string; filedAt:string}>();
  for (let i=0; i<r.form.length; i++) {
    const date = r.filingDate?.[i], id = r.accessionNumber?.[i], file = r.primaryDocument?.[i];
    if (r.form[i] !== '8-K' || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        new Date(date).toJSON()?.slice(0,10) !== date || Date.parse(date)<cutoff || Date.parse(date)>now ||
        typeof id !== 'string' || !/^\d{10}-\d{2}-\d{6}$/.test(id) ||
        typeof file !== 'string' || !/^[\w-]+\.html?$/i.test(file)) continue;
    const url = directory + id.replace(/-/g,'') + '/' + file;
    entries.set(url, {url, filedAt:date, modified:date});
  }
  if (!entries.size) throw new Error('No valid Tesla SEC filings');
  return [...entries.values()].sort((a,b)=>b.filedAt.localeCompare(a.filedAt)).slice(0,60);
}

export function teslaExhibit(url:string, html:string) {
  if (!url.startsWith(directory) || !/^\d{18}\/tsla-\d{8}\.html?$/i.test(url.slice(directory.length))) return;
  for (const match of html.matchAll(/<a\s[^>]*?\bhref=["']((?:exhibit|ex)[-_]?99[-_.]?1[\w-]*\.html?)["']/gi)) {
    return new URL(match[1], url).href;
  }
}
