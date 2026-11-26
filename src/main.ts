import './styles.css';
import { App } from './ui/app';

const root = document.getElementById('app')!;
const app = new App(root);
app.toTitle();

// Handy for debugging in the browser console: `elysium.state`.
(window as unknown as { elysium: App }).elysium = app;
