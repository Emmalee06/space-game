import './styles.css';
import { Stage } from './engine/stage';
import { Director } from './ui/director';
import { titleScreen } from './ui/title';
import { UI } from './ui/ui';

const stage = new Stage(document.getElementById('app')!);
const q = new URLSearchParams(location.search);

async function boot() {
  // Dev tools: ?gallery shows every asset, ?scene=<id> previews one scene.
  if (q.has('gallery') || q.get('scene')) {
    const dev = await import('./dev/gallery');
    if (q.has('gallery')) dev.gallery(stage);
    else dev.previewScene(stage, q.get('scene')!);
    return;
  }
  const ui = new UI(stage.overlay);
  const toTitle = async () => {
    const { skipIntro } = await titleScreen(stage, ui);
    const director = new Director(stage, ui, () => void toTitle());
    await director.play(skipIntro);
  };
  await toTitle();
}

void boot();
