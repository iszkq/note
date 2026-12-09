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

const fonts = [];
for (const ttf of names) {
  for (const name of [ttf.replace(/\.ttf$/u, '.woff2'), ttf]) {
    const file = resolve(source, name);
    const info = await stat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!info) continue;
    if (!info.isFile()) throw new Error('字体不是普通文件：' + file);
    fonts.push([name, file]);
    break;
  }
}
if (!fonts.length) {
  console.error('目录中没有可安装的页面字体。请检查文件名。');
  process.exit(1);
}

await mkdir(output, { recursive: true });
for (const [name, file] of fonts) {
  await copyFile(file, resolve(output, name));
  console.log('已准备字体：' + name);
}
