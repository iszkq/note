// @vitest-environment happy-dom
import { expect, test } from "vitest";

import { sanitizeSharedHtml, sharedFrameDocument } from "./share-document";

const image = "data:image/png;base64,aGVsbG8=";

test("renders formatted text and explicit inline images without active content", () => {
  const safe = sanitizeSharedHtml(
    '<h2>示例</h2><p><strong>内容</strong></p><img src="assets/sample.png" alt="图片"><img src="https://example.test/image.png">',
    new Map([["assets/sample.png", image]]),
  );
  expect(safe).toContain("<h2>示例</h2><p><strong>内容</strong></p>");
  expect(safe).toContain(image);
  expect(safe).not.toContain("https://example.test");
});

test("treats the public API HTML as untrusted in addition to sandboxing the frame", () => {
  const page = sharedFrameDocument(
    '<p title="tooltip" data-extra="extra">可显示</p><script>ignored</script><iframe></iframe><svg></svg><form><button>ignored</button></form>',
  );
  expect(page).toContain("<p>可显示</p>");
  expect(page).toContain("default-src 'none'");
  expect(page).not.toMatch(/<script|<iframe|<svg|<form|ignored|data-extra/);
});

test("renders only approved video embeds and removes attacker-controlled attributes", () => {
  const raw =
    '<a href="https://www.bilibili.com/video/BV1xx411c7mD">视频</a>' +
    '<a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">YouTube</a>' +
    '<iframe src="https://evil.test/player" onload="alert(1)"></iframe>' +
    '<iframe src="https://player.bilibili.com.evil.test/player.html?bvid=BV1xx411c7mD"></iframe>';
  const page = sharedFrameDocument(sanitizeSharedHtml(raw));
  expect(page).toContain(
    "https://player.bilibili.com/player.html?bvid=BV1xx411c7mD",
  );
  expect(page).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  expect(page).not.toContain("evil.test");
  expect(page).not.toContain("onload");
  expect(page).toContain(
    "frame-src https://www.youtube-nocookie.com https://player.bilibili.com",
  );
});

test("preserves permitted media placeholders in their original position and rejects forged IDs", () => {
  const media = [{ id: "v1", name: "video.mp4", type: "video/mp4" }];
  const html = sanitizeSharedHtml(
    '<p>前</p><p>__AFFINE_SHARE_MEDIA_v1__</p><p>后</p><div data-share-media="other"></div>',
    undefined,
    media,
  );
  expect(html).toBe(
    '<p>前</p><div data-share-media="v1"></div><p>后</p><div></div>',
  );
  const frame = sharedFrameDocument(html, media);
  expect(frame).toContain(
    '<p>前</p><div data-share-media="v1"></div><p>后</p>',
  );
  expect(frame).not.toContain('data-share-media="other"');
  expect(frame).toContain("media-src blob:");
});

test("only restores allowlisted live component hosts and safe user-initiated links", () => {
  const page = sharedFrameDocument(
    '<div data-share-widget="0" onclick="evil()"></div><div data-share-widget="99"></div>' +
      '<a href="https://github.com/example/repo">仓库</a>' +
      '<a href="javascript:alert(1)">危险</a><a href="https://user:secret@example.test">凭证</a>',
    [],
    [],
    undefined,
    { widgets: new Set(["0"]) },
  );
  expect(page).toContain('<div data-share-widget="0"></div>');
  expect(page).toContain(
    'href="https://github.com/example/repo" rel="noopener noreferrer" target="_blank"',
  );
  expect(page).not.toMatch(
    /data-share-widget="99"|onclick|javascript:|user:secret/,
  );
});

test("uses only catalog fonts and rejects unapproved document controls and raw font CSS", () => {
  const markup =
    '<button data-share-doc="known">可打开</button><button data-share-doc="unknown">不可打开</button>';
  const html = sharedFrameDocument(
    markup,
    [],
    ["known"],
    { family: "Sans", page: "fangsong-gb2312", size: 18 },
  );
  expect(html).toContain('data-share-doc="known"');
  expect(html).not.toContain('data-share-doc="unknown"');
  expect(html).toContain('font-family:"Affine Page FangSong GB2312",');
  expect(html).toContain("font-size:18px");
  expect(html).toContain(`font-src ${location.origin};`);
  expect(html).toContain("@font-face");
  expect(html).toContain("/fonts/page-fonts/FangSongGB2312.ttf");
  const invalid = sharedFrameDocument(
    "",
    [],
    [],
    {
      family: "Custom",
      custom: '";}</style><script>bad</script>',
      page: "external",
    },
  );
  expect(invalid).not.toContain("<script>");
  expect(invalid).toContain("font-src 'none'");
  expect(invalid).not.toContain("@font-face");
});
