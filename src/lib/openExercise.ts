import { engine } from '../audio';
import { requestPersistence } from '../db/db';
import { go } from './router';

/**
 * Open an exercise from a tap, turning sound on in that same tap (iOS only
 * allows it there), so the "Tap to start" screen is only needed after a
 * reload or a direct link.
 */
export async function openExercise(path: string): Promise<void> {
  if (engine.status !== 'running') {
    void requestPersistence();
    await engine.start();
  }
  go(path);
}
