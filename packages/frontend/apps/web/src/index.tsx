import './setup';

import { Telemetry } from '@affine/core/components/telemetry';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { createEditorApp } from './app';
import { PrivateApp } from './private-app';

function mountApp() {
  // oxlint-disable-next-line typescript/no-non-null-assertion
  const root = document.getElementById('app')!;
  const apiUrl = environment.privateR2ApiUrl;
  if (apiUrl) {
    createRoot(root).render(<PrivateApp apiUrl={apiUrl} />);
    return;
  }
  const App = createEditorApp();
  createRoot(root).render(
    <StrictMode>
      <Telemetry />
      <App />
    </StrictMode>
  );
}

try {
  mountApp();
} catch (err) {
  console.error('Failed to bootstrap app', err);
}
