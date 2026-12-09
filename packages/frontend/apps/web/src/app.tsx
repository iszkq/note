import { AffineContext } from '@affine/core/components/context';
import { AppContainer } from '@affine/core/desktop/components/app-container';
import { router } from '@affine/core/desktop/router';
import { configureCommonModules } from '@affine/core/modules';
import { I18nProvider } from '@affine/core/modules/i18n';
import { LifecycleService } from '@affine/core/modules/lifecycle';
import {
  configureLocalStorageStateStorageImpls,
  GlobalState,
  NbstoreProvider,
} from '@affine/core/modules/storage';
import { PopupWindowProvider } from '@affine/core/modules/url';
import { configureBrowserWorkbenchModule } from '@affine/core/modules/workbench';
import { configureBrowserWorkspaceFlavours } from '@affine/core/modules/workspace-engine';
import createEmotionCache from '@affine/core/utils/create-emotion-cache';
import { getWorkerUrl } from '@affine/env/worker';
import { StoreManagerClient } from '@affine/nbstore/worker/client';
import { setTelemetryTransport } from '@affine/track';
import { CacheProvider } from '@emotion/react';
import { Framework, FrameworkRoot, getCurrentStore } from '@toeverything/infra';
import { OpClient } from '@toeverything/infra/op';
import { Suspense } from 'react';
import { RouterProvider } from 'react-router-dom';

import type { PrivatePreferences } from './private-preferences';
import type { PrivateWorkspaceSync } from './private-sync';

const cache = createEmotionCache();

export function createEditorApp(
  privateSync?: PrivateWorkspaceSync,
  preferences?: PrivatePreferences
) {
  let storeManagerClient: StoreManagerClient;

  const workerUrl = getWorkerUrl('nbstore');

  if (
    !privateSync &&
    window.SharedWorker &&
    localStorage.getItem('disableSharedWorker') !== 'true'
  ) {
    const worker = new SharedWorker(workerUrl, {
      name: 'affine-shared-worker',
    });
    storeManagerClient = new StoreManagerClient(new OpClient(worker.port));
  } else {
    const worker = new Worker(workerUrl);
    storeManagerClient = new StoreManagerClient(new OpClient(worker));
  }
  if (!privateSync) setTelemetryTransport(storeManagerClient.telemetry);
  window.addEventListener('beforeunload', () => {
    storeManagerClient.dispose();
  });
  window.addEventListener('focus', () => {
    storeManagerClient.resume();
  });
  window.addEventListener('click', () => {
    storeManagerClient.resume();
  });
  window.addEventListener('blur', () => {
    storeManagerClient.pause();
  });

  const framework = new Framework();
  configureCommonModules(framework);
  configureBrowserWorkbenchModule(framework);
  configureLocalStorageStateStorageImpls(
    framework,
    privateSync?.storageFlavour
  );
  if (preferences) framework.override(GlobalState, preferences);
  configureBrowserWorkspaceFlavours(framework, privateSync);
  framework.impl(NbstoreProvider, {
    realtime: storeManagerClient.realtime,
    openStore(key, options) {
      return storeManagerClient.open(key, options);
    },
  });
  framework.impl(PopupWindowProvider, {
    open: (target: string) => {
      const targetUrl = new URL(target);

      let url: string;
      // safe to open directly if in the same origin
      if (targetUrl.origin === location.origin) {
        url = target;
      } else {
        const redirectProxy = location.origin + '/redirect-proxy';
        const search = new URLSearchParams({
          redirect_uri: target,
        });

        url = `${redirectProxy}?${search.toString()}`;
      }
      window.open(url, '_blank', 'popup noreferrer noopener');
    },
  });
  const frameworkProvider = framework.provider();

  // setup application lifecycle events, and emit application start event
  window.addEventListener('focus', () => {
    frameworkProvider.get(LifecycleService).applicationFocus();
  });
  frameworkProvider.get(LifecycleService).applicationStart();

  return function EditorApp() {
    return (
      <Suspense fallback={<AppContainer fallback />}>
        <FrameworkRoot framework={frameworkProvider}>
          <CacheProvider value={cache}>
            <I18nProvider defaultLanguage={privateSync ? 'zh-Hans' : undefined}>
              <AffineContext store={getCurrentStore()}>
                <RouterProvider router={router} />
              </AffineContext>
            </I18nProvider>
          </CacheProvider>
        </FrameworkRoot>
      </Suspense>
    );
  };
}
