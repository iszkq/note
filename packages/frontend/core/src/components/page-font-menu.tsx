import { toast } from '@affine/component';
import { MenuItem, MenuSub, MobileMenuItem } from '@affine/component/ui/menu';
import { useI18n } from '@affine/i18n';
import { TextIcon } from '@blocksuite/icons/rc';
import { useLiveData, useService } from '@toeverything/infra';

import { DocService } from '../modules/doc';
import {
  getPageFont,
  loadPageFont,
  pageFonts,
} from '../modules/doc/page-fonts';

export function PageFontMenu({ mobile = false }: { mobile?: boolean }) {
  const doc = useService(DocService).doc;
  const t = useI18n();
  const savedFont = useLiveData(doc.properties$.selector(p => p.pageFont));
  const selected = getPageFont(savedFont)?.id ?? 'default';
  const title = t['com.affine.header.menu.page-font']();
  const rows = [
    { id: 'default', label: t['com.affine.header.menu.page-font.default']() },
    ...pageFonts,
  ];
  const Item = mobile ? MobileMenuItem : MenuItem;

  return (
    <MenuSub
      triggerOptions={{
        prefixIcon: <TextIcon />,
        'data-testid': 'page-font-menu',
      }}
      items={rows.map(({ id, label }) => (
        <Item
          key={id}
          checked={selected === id}
          data-testid={`page-font-${id}`}
          onSelect={() => {
            if (selected === id) return;
            void loadPageFont(
              id,
              new URL(environment.publicPath, location.href).href
            ).catch(() =>
              toast(t['com.affine.header.menu.page-font.unavailable']())
            );
            doc.record.setProperty('pageFont', id);
          }}
        >
          {label}
        </Item>
      ))}
    >
      {title}
    </MenuSub>
  );
}
