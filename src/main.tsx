import '@fontsource-variable/alexandria/index.css';
import '@fontsource/lalezar/index.css';
import './styles/base.css';
import './styles/views.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startCloud } from './account';
import { App } from './app';
import { startFeed } from './google';

// Ask the browser not to clear the planner when disk space runs low.
void navigator.storage?.persist?.();

startCloud();
void startFeed();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
