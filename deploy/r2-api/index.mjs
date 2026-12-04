import { createServer } from 'node:http';

import {
  accountKey,
  newAccount,
  putJson,
  validLogin,
  validName,
  validPassword,
} from './auth.mjs';
import { createHandler } from './routes.mjs';
import { createObjectStore } from './store.mjs';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const store = createObjectStore({
  bucket: required('AFFINE_S3_BUCKET'),
  endpoint: required('AFFINE_S3_ENDPOINT'),
  region: process.env.AFFINE_S3_REGION ?? 'auto',
  credentials: {
    accessKeyId: required('AFFINE_S3_ACCESS_KEY_ID'),
    secretAccessKey: required('AFFINE_S3_SECRET_ACCESS_KEY'),
    sessionToken: process.env.AFFINE_S3_SESSION_TOKEN,
  },
});

if (process.argv[2] === 'bootstrap-admin') {
  const login = required('AFFINE_ADMIN_LOGIN').trim().toLowerCase();
  const password = required('AFFINE_ADMIN_PASSWORD');
  const name = process.env.AFFINE_ADMIN_NAME ?? login;
  if (!validLogin(login) || !validPassword(password) || !validName(name)) {
    throw new Error(
      'Use a 3–64 character login, a display name and a password of at least 12 characters'
    );
  }
  const account = await newAccount(login, name, password, 'admin');
  if (!(await putJson(store, accountKey(login), account, null))) {
    throw new Error('This login already exists');
  }
  console.log(`Administrator created: ${login}`);
} else {
  const origin = new URL(required('AFFINE_WEB_ORIGIN'));
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(
    origin.hostname
  );
  if (
    origin.protocol !== 'https:' &&
    !(origin.protocol === 'http:' && loopback)
  ) {
    throw new Error('AFFINE_WEB_ORIGIN must use HTTPS except on localhost');
  }
  const handler = createHandler({
    store,
    origin: origin.origin,
    secret: required('AFFINE_SESSION_SECRET'),
    secure: origin.protocol === 'https:',
  });
  const port = Number(process.env.PORT ?? 3011);
  createServer(handler).listen(port, process.env.HOST ?? '0.0.0.0', () => {
    console.log(`AFFiNE R2 API listening on port ${port}`);
  });
}
