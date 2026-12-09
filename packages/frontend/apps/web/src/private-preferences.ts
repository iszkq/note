import type {
  AccountTheme,
  AccountThemePreference,
} from '@affine/core/modules/private-r2/context';
import { StorageMemento } from '@affine/core/modules/storage/impls/storage';
import type { CustomTheme } from '@affine/core/modules/theme-editor/types';

import type { PrivateApi } from './private-api';

type Preferences = Record<string, string | null>;
type Pending = Record<string, { value: string | null; id: string }>;

const editorKey = 'editor-setting';
const customThemeKey = 'custom-theme';
const appearanceKey = 'appearance-theme';
const route = 'me/preferences';

function serialize(key: string, value: unknown): Preferences {
  if (key === editorKey) {
    return Object.fromEntries(
      Object.entries((value ?? {}) as Record<string, string>).map(
        ([name, setting]) => [`editor:${name}`, setting]
      )
    );
  }
  if (key === customThemeKey) {
    const theme = value as CustomTheme | undefined;
    return Object.fromEntries(
      (['light', 'dark'] as const).flatMap(mode =>
        Object.entries(theme?.[mode] ?? {}).map(([name, setting]) => [
          `theme:${mode}:${name}`,
          setting,
        ])
      )
    );
  }
  return typeof value === 'string' ? { appearance: value } : {};
}

export class PrivatePreferences extends StorageMemento {
  private readonly syncKey: string;
  readonly theme: AccountThemePreference;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;

  constructor(
    private readonly api: PrivateApi,
    accountScope: string
  ) {
    super(localStorage, `global-state:${accountScope}:`);
    this.syncKey = `affine-private-preferences:${accountScope}`;
    this.theme = {
      storageKey: `${this.syncKey}:theme`,
      get: () => this.get<AccountTheme>(appearanceKey),
      set: value => this.set(appearanceKey, value),
      subscribe: listener => {
        const subscription = this.watch(appearanceKey).subscribe(listener);
        return () => subscription.unsubscribe();
      },
    };
  }

  private readPending(): Pending {
    try {
      return JSON.parse(localStorage.getItem(this.syncKey) ?? '{}') ?? {};
    } catch {
      return {};
    }
  }

  get hasPendingWrites() {
    return Object.keys(this.readPending()).length > 0;
  }

  override set<T>(key: string, value: T) {
    if (key !== editorKey && key !== customThemeKey && key !== appearanceKey) {
      super.set(key, value);
      return;
    }
    const before = serialize(key, this.get(key));
    const after = serialize(key, value);
    const pending = this.readPending();
    let changed = false;
    for (const field of new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ])) {
      if (before[field] === after[field]) continue;
      pending[field] = { value: after[field] ?? null, id: crypto.randomUUID() };
      changed = true;
    }
    if (!changed) return;
    localStorage.setItem(this.syncKey, JSON.stringify(pending));
    super.set(key, value);
    this.schedule();
  }

  start() {
    this.refresh();
    const interval = window.setInterval(() => {
      if (!document.hidden || this.hasPendingWrites) this.refresh();
    }, 30_000);
    window.addEventListener('focus', this.refresh);
    window.addEventListener('online', this.refresh);
    document.addEventListener('visibilitychange', this.refresh);
    return () => {
      clearTimeout(this.timer);
      window.clearInterval(interval);
      window.removeEventListener('focus', this.refresh);
      window.removeEventListener('online', this.refresh);
      document.removeEventListener('visibilitychange', this.refresh);
    };
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.refresh, 300);
  }

  private refresh = () => {
    void this.flush().catch(() => {
      // Keep unsent edits in local storage for the next sync or reconnect.
    });
  };

  flush() {
    this.running ??= this.sync().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async sync() {
    const pending = this.readPending();
    const changes = Object.fromEntries(
      Object.entries(pending).map(([key, { value }]) => [key, value])
    );
    const initializedKey = `${this.syncKey}:initialized`;
    const defaults = localStorage.getItem(initializedKey)
      ? {}
      : Object.assign(
          {},
          ...[editorKey, customThemeKey, appearanceKey].map(key =>
            serialize(key, this.get(key))
          )
        );
    const remote =
      Object.keys(changes).length || Object.keys(defaults).length
        ? await this.api.json<Preferences>(route, 'PATCH', {
            changes,
            defaults,
          })
        : await this.api.json<Preferences>(route);

    const remaining = this.readPending();
    for (const [key, update] of Object.entries(pending)) {
      if (remaining[key]?.id === update.id) delete remaining[key];
    }
    const merged = { ...remote };
    for (const [key, { value }] of Object.entries(remaining))
      merged[key] = value;
    this.apply(merged);
    localStorage.setItem(this.syncKey, JSON.stringify(remaining));
    localStorage.setItem(initializedKey, 'true');
    if (Object.keys(remaining).length) this.schedule();
  }

  private apply(preferences: Preferences) {
    const editor: Record<string, string> = {};
    const customTheme: CustomTheme = { light: {}, dark: {} };
    for (const [key, value] of Object.entries(preferences)) {
      if (value === null) continue;
      if (key.startsWith('editor:')) editor[key.slice(7)] = value;
      if (key.startsWith('theme:light:'))
        customTheme.light[key.slice(12)] = value;
      if (key.startsWith('theme:dark:'))
        customTheme.dark[key.slice(11)] = value;
    }
    this.applyLocal(editorKey, editor);
    this.applyLocal(customThemeKey, customTheme);
    if (['light', 'dark', 'system'].includes(preferences.appearance ?? '')) {
      this.applyLocal(appearanceKey, preferences.appearance);
    }
  }

  private applyLocal(key: string, value: unknown) {
    if (JSON.stringify(this.get(key)) !== JSON.stringify(value)) {
      super.set(key, value);
    }
  }
}
