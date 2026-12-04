import { createPagesHandler } from '../../deploy/r2-api/pages.mjs';

export const onRequest = context => createPagesHandler(context);
