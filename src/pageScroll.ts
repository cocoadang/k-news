export function getPageScroller(): Element {
  const content = document.querySelector<HTMLElement>('main.app-content');
  return content && getComputedStyle(content).overflowY === 'auto'
    ? content
    : document.scrollingElement ?? document.documentElement;
}
