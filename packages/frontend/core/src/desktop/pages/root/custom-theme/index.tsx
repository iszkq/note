import { EditorSettingService } from '@affine/core/modules/editor-setting';
import { FeatureFlagService } from '@affine/core/modules/feature-flag';
import { ThemeEditorService } from '@affine/core/modules/theme-editor';
import { useLiveData, useServices } from '@toeverything/infra';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';

export const CustomThemeModifier = () => {
  const { themeEditorService, featureFlagService, editorSettingService } =
    useServices({
      ThemeEditorService,
      FeatureFlagService,
      EditorSettingService,
    });
  const enableThemeEditor = useLiveData(
    featureFlagService.flags.enable_theme_editor.$
  );
  const settings = useLiveData(editorSettingService.editorSetting.settings$);
  const customTheme = useLiveData(themeEditorService.customTheme$);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!enableThemeEditor || !customTheme) return;
    const mode = resolvedTheme === 'dark' ? 'dark' : 'light';
    const style = document.documentElement.style;
    const previous = new Map<string, { value: string; priority: string }>();
    for (const [key, value] of Object.entries(customTheme[mode])) {
      if (key === '--affine-font-base' || !value) continue;
      previous.set(key, {
        value: style.getPropertyValue(key),
        priority: style.getPropertyPriority(key),
      });
      style.setProperty(key, value);
    }

    return () => {
      for (const [key, { value, priority }] of previous) {
        style.setProperty(key, value, priority);
      }
    };
  }, [resolvedTheme, enableThemeEditor, customTheme]);

  // Apply font size CSS variable when settings change
  useEffect(() => {
    if (settings.fontSize) {
      document.documentElement.style.setProperty(
        '--affine-font-base',
        `${settings.fontSize}px`
      );
    }
  }, [settings.fontSize]);

  return null;
};
