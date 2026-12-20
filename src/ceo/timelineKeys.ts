export function archivedOutlookKey(personId: string, entry: {
  date: string;
  url: string;
  headline: readonly [ko: string, en: string];
}) {
  if (personId.startsWith('youtube-')) return `${personId}:${entry.url}`;
  return `${personId}:${entry.date}:${entry.url}:${entry.headline[1]}`;
}
