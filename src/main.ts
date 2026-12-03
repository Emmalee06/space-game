import './styles.css';
import { Screen } from './engine/screen';
import { App } from './ui/app';

const screen = new Screen(document.getElementById('app')!);
const app = new App(screen);
app.title();
