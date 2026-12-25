// One check for every page: words that a person could not read.

// Text that is cut off, off screen, or sitting on other text.
// ignore: a CSS selector for things that may leave the screen or cover others on purpose.
export const layoutProblems = (page, options) => page.evaluate(findProblems, ...choices(options));
export const choices = ({ ignore = '#nothing', scrolls = '#end, #survey' } = {}) => [ignore, scrolls];

// Runs inside the page.
export const findProblems = (ignored, scrolling) => {
  const found = [];
  const shown = (node) => {
    for (let n = node; n instanceof Element; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.05) return false;
    }
    return true;
  };
  const boxes = [];
  for (const node of document.querySelectorAll('body *')) {
    if (node.closest('#stage, script, style, svg, option') || node.closest('.skip') || node.closest(ignored) || !shown(node)) continue;
    const words = [...node.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
    if (!words.length) continue;
    const range = document.createRange();
    range.setStartBefore(words[0]);
    range.setEndAfter(words.at(-1));
    const r = range.getBoundingClientRect();
    const spare = range.getClientRects()[0].height * 0.18;     // empty space above and below the letters of one line
    const name = `${node.id ? `#${node.id}` : node.tagName.toLowerCase()} "${node.textContent.trim().slice(0, 30)}"`;
    const scrolls = node.closest(scrolling);
    if (r.left < -1 || r.right > innerWidth + 1) found.push(`off screen: ${name}`);
    if (!scrolls && (r.top < -1 || r.bottom > innerHeight + 1)) found.push(`off screen: ${name}`);
    boxes.push({ node, r: { left: r.left, right: r.right, top: r.top + spare, bottom: r.bottom - spare }, name });
  }
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      if (a.node.contains(b.node) || b.node.contains(a.node)) continue;
      if (a.node.closest('p, a, button') && a.node.closest('p, a, button') === b.node.closest('p, a, button')) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 2 && y > 4) found.push(`overlap: ${a.name} and ${b.name}`);
    }
  }
  const end = document.querySelector('#end');
  if (end && document.body.dataset.phase === 'end' && end.scrollWidth > end.clientWidth + 1) found.push('results scroll sideways');
  return found;
};
