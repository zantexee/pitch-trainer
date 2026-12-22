import { useEffect, useLayoutEffect, useState } from 'react';

// "In tune" turns the whole screen green, so you can see it without reading.
// The switch waits a moment both ways: brief wobbles across the edge of the
// tolerance don't make the screen flicker (never more than 2.5 changes to
// green per second).

export const TUNE_ON_MS = 100;
export const TUNE_OFF_MS = 300;

const owners = new Set<object>();

function apply() {
  const root = document.documentElement;
  if (owners.size) root.dataset.tune = 'in';
  else delete root.dataset.tune;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

/** Green screen while `on`; always released when the component goes away. */
export function useTuneScreen(on: boolean) {
  useLayoutEffect(() => {
    if (!on) return;
    const me = {};
    owners.add(me);
    apply();
    return () => {
      owners.delete(me);
      apply();
    };
  }, [on]);
}

/** Follows `want` with the short delays above. */
export function useSteady(want: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setOn(want), want ? TUNE_ON_MS : TUNE_OFF_MS);
    return () => clearTimeout(id);
  }, [want]);
  return on;
}
