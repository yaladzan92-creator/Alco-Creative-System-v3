import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initializeBusinessStorage } from './lib/firebase';

void initializeBusinessStorage().catch(error => {
  console.error("ACS storage initialization failed", error);
}).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  window.setTimeout(() => window.dispatchEvent(new Event("acs-storage-ui-ready")), 500);
});