import './styles.css';
import { Stage } from './engine/stage';
import { App } from './ui/app';

const stage = new Stage(document.getElementById('app')!);
const q = new URLSearchParams(location.search);

async function boot() {
  // Dev tools: ?gallery shows every portrait, ?scene=<id> previews one scene.
  if (q.has('walkers')) { (await import('./dev/gallery')).walkerSheet(); return; }
  if (q.has('people')) { (await import('./dev/gallery')).peopleSheet(); return; }
  if (q.has('gallery') || q.get('scene')) {
    const dev = await import('./dev/gallery');
    if (q.has('gallery')) dev.gallery(stage);
    else dev.previewScene(stage, q.get('scene')!);
    return;
  }
  const app = new App(stage);
  app.title();
  (window as unknown as { elysium: App }).elysium = app;
}
void boot();
