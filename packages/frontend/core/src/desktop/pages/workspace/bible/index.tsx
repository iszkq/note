import { ViewBody, ViewIcon, ViewTitle } from '@affine/core/modules/workbench';

import { ReadingPage } from './reading-page';

export const Component = () => (
  <>
    <ViewTitle title="读经" />
    <ViewIcon icon="bible" />
    <ViewBody>
      <ReadingPage />
    </ViewBody>
  </>
);
