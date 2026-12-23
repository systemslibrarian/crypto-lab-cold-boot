/**
 * The exhibit strip.
 *
 * A real ARIA tablist: arrow keys move between tabs, Home and End jump to the
 * ends, and only the selected tab is in the tab order. Panels are hidden with
 * the `hidden` attribute and nothing else, so a panel the code believes is
 * hidden really is -- a class rule that set `display` would outrank the user
 * agent's `[hidden]` rule and paint it anyway.
 */

/**
 * A pointer click on a cell of the strip brings the top of the panel it opened
 * to just under the sticky top bar. Keyboard activation (Enter or Space, a
 * click with `detail` 0) and the arrow keys do not scroll, so the focused tab
 * stays in view.
 */
function showPanelTop(panel: HTMLElement): void {
  const bar = document.querySelector<HTMLElement>('.cl-topbar')?.offsetHeight ?? 0;
  const top = panel.getBoundingClientRect().top + window.scrollY - bar - 12;
  window.scrollTo({ top: Math.max(0, top) });
}

export function wireTabs(root: ParentNode): void {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  const panels = new Map<string, HTMLElement>();
  for (const button of buttons) {
    const id = button.getAttribute('aria-controls');
    const panel = id ? root.querySelector<HTMLElement>(`#${id}`) : null;
    if (panel) panels.set(button.id, panel);
  }

  const select = (button: HTMLButtonElement, focus = true): void => {
    for (const other of buttons) {
      const selected = other === button;
      other.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) other.removeAttribute('tabindex');
      else other.setAttribute('tabindex', '-1');
      const panel = panels.get(other.id);
      if (panel) panel.hidden = !selected;
    }
    button.dispatchEvent(new CustomEvent('coldboot:tabselected', { bubbles: true }));
    if (focus) button.focus();
  };

  for (const [index, button] of buttons.entries()) {
    button.addEventListener('click', (event) => {
      select(button, false);
      const panel = panels.get(button.id);
      if (panel && event.detail > 0) showPanelTop(panel);
    });
    button.addEventListener('keydown', (event) => {
      const next = {
        ArrowRight: (index + 1) % buttons.length,
        ArrowLeft: (index - 1 + buttons.length) % buttons.length,
        Home: 0,
        End: buttons.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(buttons[next]);
    });
  }

  const routeHash = (): void => {
    const legacy = location.hash === '#student-adversary' || location.hash === '#attack-challenge';
    if (legacy) history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
    if (legacy || location.hash === '#challenge' || location.hash.startsWith('#share=')) {
      const challenge = buttons.find((button) => button.id === 'tab-challenge');
      if (challenge) select(challenge, false);
    }
  };
  window.addEventListener('hashchange', routeHash);
  routeHash();
}
