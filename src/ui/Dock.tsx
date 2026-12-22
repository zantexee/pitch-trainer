import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// One bar at the bottom of the screen for the buttons you need mid-exercise
// (Play, Stop, Skip, Next), so they never scroll away. A screen or card puts
// its buttons in <Dock>; they appear in the bar. In a Daily Mix the bar is the
// session's own, between Pause and Skip round.

export const DockCtx = createContext<HTMLElement | null>(null);

export function Dock({ children }: { children: ReactNode }) {
  const el = useContext(DockCtx);
  return el ? createPortal(children, el) : null;
}
