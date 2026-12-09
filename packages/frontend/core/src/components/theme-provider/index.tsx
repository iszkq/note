import { PrivateR2Context } from '@affine/core/modules/private-r2/context';
import { AppThemeService } from '@affine/core/modules/theme';
import { useService } from '@toeverything/infra';
import { ThemeProvider as NextThemeProvider, useTheme } from 'next-themes';
import type { PropsWithChildren } from 'react';
import { useContext, useEffect, useSyncExternalStore } from 'react';

const themes = ['dark', 'light'];
const emptyPreference = () => undefined;
const emptySubscription = () => () => {};

function ThemeObserver() {
  const { resolvedTheme, setTheme } = useTheme();
  const service = useService(AppThemeService);
  const preference = useContext(PrivateR2Context)?.themePreference;
  const accountTheme = useSyncExternalStore(
    preference?.subscribe ?? emptySubscription,
    preference?.get ?? emptyPreference,
    emptyPreference
  );

  useEffect(() => {
    if (accountTheme) setTheme(accountTheme);
  }, [accountTheme, setTheme]);

  useEffect(() => {
    service.appTheme.theme$.next(resolvedTheme);
  }, [resolvedTheme, service.appTheme.theme$]);

  return null;
}

export const ThemeProvider = ({ children }: PropsWithChildren) => {
  const preference = useContext(PrivateR2Context)?.themePreference;
  return (
    <NextThemeProvider
      themes={themes}
      enableSystem={true}
      defaultTheme={preference?.get()}
      storageKey={preference?.storageKey}
    >
      {children}
      <ThemeObserver />
    </NextThemeProvider>
  );
};
