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
    message: string,
    readonly method?: string,
    readonly path?: string
  ) {
    super(message);
  }
}

export const privateSessionEvent = 'affine-private-session';

function statusMessage(status: number) {
  switch (status) {
    case 400:
      return '提交的信息格式不正确，请检查后重试';
    case 401:
      return '登录状态已失效，请重新登录';
    case 403:
      return '当前账号没有执行此操作的权限';
    case 404:
      return '请求的内容不存在或已被删除';
    case 409:
    case 412:
      return '资料刚刚发生变化，请刷新后重试';
    case 410:
      return '这份资料已删除，无法继续同步';
    case 413:
      return '文件超过允许的大小';
    case 428:
      return '资料版本信息缺失，请刷新后重试';
    case 429:
      return '尝试次数过多，请稍后再试';
    case 500:
    case 502:
    case 503:
    case 504:
      return '服务暂时不可用，请稍后重试';
    default:
      return '操作未能完成，请稍后重试';
  }
}

function networkMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return '请求超时，请检查网络后重试';
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return '请求已取消';
  }
  return '无法连接服务，请检查网络或稍后重试';
}

export class PrivateApi {
  constructor(
    readonly url: string,
    readonly account?: PrivateAccount,
    private readonly credentials: RequestCredentials = 'include'
  ) {}

  async fetch(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    if (this.account) headers.set('X-Affine-Account', this.account.id);
    let response: Response;
    try {
      response = await fetch(new URL(`/v1/${path}`, this.url), {
        ...init,
        headers,
        credentials: this.credentials,
        signal: init.signal ?? AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new PrivateApiError(0, networkMessage(error), method, path);
    }
    if (!response.ok) {
      if (
        this.account &&
        (response.status === 401 || response.status === 403)
      ) {
        window.dispatchEvent(new Event(privateSessionEvent));
      }
      const body = await response.json().catch(() => null);
      const message =
        typeof body?.error === 'string' && body.error.trim()
          ? body.error
          : statusMessage(response.status);
      throw new PrivateApiError(response.status, message, method, path);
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
