import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

import { accountStorageLogin } from './self-account.mjs';

const derive = promisify(scrypt);
const duration = 7 * 24 * 60 * 60;

export const cookieName = 'affine_private';
export const accountKey = login => `accounts/${login}.json`;
export const validLogin = login =>
  typeof login === 'string' && /^[a-z0-9][a-z0-9_.-]{2,63}$/.test(login);
export const validPassword = password =>
  typeof password === 'string' &&
  password.length >= 8 &&
  Buffer.byteLength(password) <= 256;
export const validName = name =>
  typeof name === 'string' && name.trim().length > 0 && name.length <= 100;

export async function getJson(store, key) {
  const object = await store.get(key);
  return (
    object && {
      value: JSON.parse(Buffer.from(object.bytes).toString('utf8')),
      etag: object.etag,
    }
  );
}

export function putJson(store, key, value, etag) {
  return store.put(key, Buffer.from(JSON.stringify(value)), {
    etag,
    type: 'application/json',
  });
}

export function publicAccount({ id, login, name, role, enabled, createdAt }) {
  return { id, login, name, role, enabled, createdAt };
}

export async function passwordHash(
  password,
  salt = randomBytes(16).toString('hex')
) {
  const hash = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return { salt, hash: hash.toString('hex') };
}

export async function checkPassword(password, account) {
  const { hash } = await passwordHash(
    password,
    account?.password.salt ?? '0'.repeat(32)
  );
  return Boolean(
    account &&
    timingSafeEqual(
      Buffer.from(hash, 'hex'),
      Buffer.from(account.password.hash, 'hex')
    )
  );
}

export async function newAccount(login, name, password, role) {
  return {
    id: randomUUID(),
    login,
    name: name.trim(),
    role,
    enabled: true,
    createdAt: new Date().toISOString(),
    version: randomUUID(),
    password: await passwordHash(password),
  };
}

export function createSessions(secret, secure) {
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('AFFINE_SESSION_SECRET must be at least 32 bytes');
  const sign = payload => createHmac('sha256', secret).update(payload).digest();
  const cookie = (value, seconds) =>
    `${cookieName}=${value}; Max-Age=${seconds}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;

  return {
    login(account) {
      const payload = Buffer.from(
        JSON.stringify({
          login: accountStorageLogin(account),
          version: account.version,
          expires: Date.now() + duration * 1000,
        })
      ).toString('base64url');
      return cookie(
        `${payload}.${sign(payload).toString('base64url')}`,
        duration
      );
    },
    logout: () => cookie('', 0),
    async account(store, request) {
      const token = request.headers.cookie?.match(
        /(?:^|;\s*)affine_private=([A-Za-z0-9_.-]+)/
      )?.[1];
      const [payload, signature, extra] = token?.split('.') ?? [];
      if (!payload || !signature || extra || payload.length > 1024) return null;
      const provided = Buffer.from(signature, 'base64url');
      const expected = sign(payload);
      if (
        provided.length !== expected.length ||
        !timingSafeEqual(provided, expected)
      )
        return null;
      const session = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      );
      if (!validLogin(session.login) || session.expires <= Date.now())
        return null;
      const account = (await getJson(store, accountKey(session.login)))?.value;
      return account?.enabled && account.version === session.version
        ? account
        : null;
    },
  };
}
