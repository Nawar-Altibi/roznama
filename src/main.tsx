import '@fontsource-variable/alexandria/index.css';
import '@fontsource/lalezar/index.css';
import './styles/base.css';
import './styles/views.css';
import './styles/phone.css';
import './styles/desk.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startCloud } from './account';
import { App } from './app';
import { startFeed } from './google';
import { sweep } from './photos';
import { useStore } from './store';
import { keepFresh } from './update';

// Ask the browser not to clear the planner when disk space runs low.
void navigator.storage?.persist?.();

keepFresh();
startCloud();
void startFeed();
// Photos nothing points to any more. With an account, cloud.ts does this once everything has arrived.
if (!useStore.getState().owner) void sweep().catch(() => {});

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
