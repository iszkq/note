import { copyFile, mkdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) {
  console.error(
    '用法：node scripts/install-page-fonts.mjs <已获授权的字体目录>'
  );
  process.exit(1);
}

const names = [
  'KaiTiGB2312.ttf',
  'FangSongGB2312.ttf',
  'XiaozhangReading-Light.ttf',
  'XiaozhangReading-Regular.ttf',
  'XiaozhangReading-Bold.ttf',
];

const output = fileURLToPath(
  new URL(
    '../packages/frontend/core/public/fonts/page-fonts/custom/',
    import.meta.url
  )
);

const fonts = await Promise.all(
  names.map(async name => {
    const file = resolve(source, name);
    const info = await stat(file);
    if (!info.isFile()) throw new Error('字体不是普通文件：' + file);
    return [name, file];
  })
);

await mkdir(output, { recursive: true });
for (const [name, file] of fonts) {
  await copyFile(file, resolve(output, name));
  console.log('已准备字体：' + name);
}
