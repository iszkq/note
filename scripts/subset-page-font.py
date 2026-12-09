"""Generate the OFL-licensed, renamed HanChan webfont shards.

Run from any directory with Python and fonttools[woff] installed.
"""
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'packages/frontend/core/public/fonts/page-fonts'
MANIFEST = ROOT / 'packages/frontend/core/src/modules/doc/hanchan-webfont.json'
SOURCE = ASSETS / 'HanChanFangKai.otf'
FAMILY = 'Affine HanChan Web'
POSTSCRIPT = 'AffineHanChanWeb-Regular'
VERSION = 'v1'


def gb2312_rows(first, last):
    return {
        ord(char)
        for row in range(first, last + 1)
        for column in range(0xA1, 0xFF)
        if (char := bytes([row, column]).decode('gb2312', errors='ignore'))
    }


def unicode_ranges(points):
    ranges = []
    for point in sorted(points):
        if ranges and ranges[-1][1] + 1 == point:
            ranges[-1][1] = point
        else:
            ranges.append([point, point])
    return ','.join(
        f'U+{start:X}' if start == end else f'U+{start:X}-{end:X}'
        for start, end in ranges
    )


def write_shard(label, points):
    font = TTFont(SOURCE, recalcTimestamp=False)
    opts = subset.Options()
    # Preserve copyright, license names and both horizontal and vertical layout.
    opts.name_IDs = ['*']
    opts.name_languages = ['*']
    opts.layout_features = ['*']
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=points)
    sub.subset(font)

    name_map = {
        1: FAMILY, 3: f'AffineHanChanWeb-{VERSION}-{label}',
        4: FAMILY, 6: POSTSCRIPT, 16: FAMILY,
    }
    for record in font['name'].names:
        if record.nameID in name_map:
            record.string = name_map[record.nameID].encode(record.getEncoding())
    cff = font['CFF '].cff
    cff.fontNames[0] = POSTSCRIPT
    cff[0].FamilyName = FAMILY
    cff[0].FullName = FAMILY

    filename = f'HanChanWeb-{VERSION}-{label}.woff2'
    font.flavor = 'woff2'
    font.save(ASSETS / filename)
    font.close()
    print(f'{filename}: {len(points)} glyphs, {(ASSETS / filename).stat().st_size:,} bytes')
    return {'file': filename, 'range': unicode_ranges(points)}


def main():
    with TTFont(SOURCE) as font:
        available = set(font.getBestCmap())
    common = available & (gb2312_rows(0xB0, 0xD7) | gb2312_rows(0xA1, 0xA9) | set(range(0x3000)))
    rest = available - common
    simplified = rest & gb2312_rows(0xD8, 0xF7)
    other = sorted(rest - simplified)
    groups = [('common', common), ('extended', simplified)]
    for start in range(0, len(other), 2000):
        groups.append((f'extra-{start // 2000 + 1}', other[start:start + 2000]))
    MANIFEST.write_text(
        json.dumps([write_shard(name, points) for name, points in groups], indent=2) + '\n',
        encoding='utf-8',
    )


if __name__ == '__main__':
    main()
