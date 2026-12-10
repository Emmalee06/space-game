import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/500.css';
import '@fontsource/pixelify-sans/700.css';
import './styles.css';
import { Stage } from './engine/stage';
import { App } from './ui/app';

const stage = new Stage(document.getElementById('app')!);
const q = new URLSearchParams(location.search);

async function boot() {
  // Dev previews: ?scene=<id> shows one scene, ?ship=<area> walks a room with the cast in it.
  if (q.get('scene') || q.get('ship')) {
    const dev = await import('./dev/gallery');
    if (q.get('ship')) dev.previewShip(stage, q.get('ship')!, Number(q.get('x') ?? 300));
    else dev.previewScene(stage, q.get('scene')!);
    return;
  }
  const app = new App(stage);
  app.title();
  (window as unknown as { elysium: App }).elysium = app;
}
void boot();
