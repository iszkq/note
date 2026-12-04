export interface PrivateAccount {
  id: string;
  login: string;
  name: string;
  role: 'admin' | 'user';
  enabled: boolean;
  createdAt: string;
}

export class PrivateApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export const privateSessionEvent = 'affine-private-session';

export class PrivateApi {
  constructor(
    readonly url: string,
    readonly account?: PrivateAccount
  ) {}

  async fetch(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (this.account) headers.set('X-Affine-Account', this.account.id);
    const response = await fetch(new URL(`/v1/${path}`, this.url), {
      ...init,
      headers,
      credentials: 'include',
      signal: init.signal ?? AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      if (
        this.account &&
        (response.status === 401 || response.status === 403)
      ) {
        window.dispatchEvent(new Event(privateSessionEvent));
      }
      const error = await response.json().catch(() => null);
      throw new PrivateApiError(response.status, error?.error ?? '请求失败');
    }
    return response;
  }

  async json<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const response = await this.fetch(path, {
      method,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    return response.json();
  }
}
