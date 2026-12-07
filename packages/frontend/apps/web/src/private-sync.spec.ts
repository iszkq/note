// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { Doc, encodeStateAsUpdate, Map as YMap } from "yjs";
import { type PrivateApi, PrivateApiError } from "./private-api";
import { PrivateWorkspaceSync } from "./private-sync";

const fixture = vi.hoisted(() => ({
  docs: new Map<string, { bin: Uint8Array; timestamp: Date }>(),
  writes: new Map<string, Uint8Array>(),
  local: new Map<string, Uint8Array>(),
  versions: new Map<string, { clock: number; etag: string }>(),
}));
vi.mock("@affine/nbstore/idb", () => {
  const connection = {
    connect() {},
    disconnect() {},
    async waitForConnected() {},
  };
  return {
    IndexedDBDocStorage: class {
      connection = connection;
      async getDoc(id: string) {
        return fixture.docs.get(id);
      }
      async pushDocUpdate({ docId, bin }: { docId: string; bin: Uint8Array }) {
        fixture.docs.set(docId, { bin, timestamp: new Date(12345) });
      }
      async getDocTimestamps() {
        return Object.fromEntries(
          [...fixture.docs].map(([id, value]) => [id, value.timestamp]),
        );
      }
      async getPermanentDeletes() {
        return [];
      }
      async getPrivateR2DocVersions() {
        return new Map(fixture.versions);
      }
      async setPrivateR2DocVersion(
        id: string,
        version: { clock: number; etag: string } | null,
      ) {
        if (version) fixture.versions.set(id, version);
        else fixture.versions.delete(id);
      }
    },
    IndexedDBBlobStorage: class {
      connection = connection;
      async list() {
        return [...fixture.local].map(([key, data]) => ({
          key,
          size: data.length,
        }));
      }
      async set({ key, data }: { key: string; data: Uint8Array }) {
        fixture.writes.set(key, data);
        fixture.local.set(key, data);
      }
      async get(key: string) {
        const data = fixture.local.get(key);
        return data ? { data, mime: "image/png" } : null;
      }
    },
  };
});

afterEach(() => {
  localStorage.clear();
  fixture.docs.clear();
  fixture.writes.clear();
  fixture.local.clear();
  fixture.versions.clear();
  history.replaceState(null, "", "/");
});

test("opens the editor after the workspace root and does not wait for a large attachment", async () => {
  const doc = new Doc();
  doc.getMap("meta").set("name", "fixture workspace");
  const update = Uint8Array.from(encodeStateAsUpdate(doc));
  doc.destroy();
  const slowAsset = Promise.withResolvers<Response>();
  const downloading = Promise.withResolvers<void>();
  const get = vi.fn(async (path: string): Promise<Response> => {
    if (path === "workspaces/desk/docs/desk")
      return new Response(update, { headers: { ETag: '"root"' } });
    if (path === "workspaces/desk/blobs/large") {
      downloading.resolve();
      return slowAsset.promise;
    }
    throw new Error("Unexpected fetch " + path);
  });
  const json = async (path: string) => {
    if (path === "workspaces") return ["desk"];
    if (path.endsWith("/docs")) return [{ key: "desk", etag: '"root"' }];
    if (path.endsWith("/blobs")) return [{ key: "large", etag: '"blob"' }];
    return [];
  };
  const sync = new PrivateWorkspaceSync(
    { fetch: get, json } as unknown as PrivateApi,
    "test-account",
  );
  const stop = sync.start();
  let editorWasReady = false;
  const listen = sync.subscribe(() => {
    editorWasReady ||= sync.editorReady();
  });
  try {
    expect(sync.editorReady()).toBe(false);
    await sync.flush();
    expect(sync.isSynced).toBe(true);
    expect(get).not.toHaveBeenCalledWith(
      "workspaces/desk/blobs/large",
      expect.anything(),
    );
    const media = sync.loadBlob("desk", "large");
    expect(sync.loadBlob("desk", "large")).toBe(media);
    await downloading.promise;
    expect(editorWasReady).toBe(true);
    expect(sync.editorReady()).toBe(true);
    expect(sync.getWorkspaceIds()).toEqual(["desk"]);
    expect(sync.isSynced).toBe(true);
    expect(fixture.writes.has("large")).toBe(false);
    slowAsset.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "X-Affine-Blob-Type": "image/png" },
      }),
    );
    expect((await media)?.type).toBe("image/png");
    expect(fixture.writes.get("large")).toEqual(new Uint8Array([1, 2, 3]));
  } finally {
    listen();
    stop();
  }
});

test("allows a new account with no remote workspaces to open the editor", async () => {
  const sync = new PrivateWorkspaceSync(
    { json: async () => [] } as unknown as PrivateApi,
    "empty-account",
  );
  const stop = sync.start();
  try {
    expect(sync.editorReady()).toBe(false);
    await sync.flush();
    expect(sync.editorReady()).toBe(true);
    expect(sync.getWorkspaceIds()).toEqual([]);
  } finally {
    stop();
  }
});

test("does not show synced or allow silent close while an edit is waiting for R2 acknowledgement", async () => {
  const local = new Doc({ guid: "desk" });
  local.getMap("meta").set("name", "before");
  let remote = Uint8Array.from(encodeStateAsUpdate(local));
  let etag = '"before"';
  const waitForAck = Promise.withResolvers<Response>();
  const requestSent = Promise.withResolvers<void>();
  const api = {
    json: async (path: string) => {
      if (path === "workspaces") return ["desk"];
      if (path === "workspaces/desk/docs") return [{ key: "desk", etag }];
      return [];
    },
    fetch: async (path: string, options?: RequestInit) => {
      expect(path).toBe("workspaces/desk/docs/desk");
      if (options?.method === "PUT") {
        remote = Uint8Array.from(options.body as Uint8Array);
        requestSent.resolve();
        return waitForAck.promise;
      }
      return new Response(remote, { headers: { ETag: etag } });
    },
  } as unknown as PrivateApi;
  const sync = new PrivateWorkspaceSync(api, "write-test");
  const stop = sync.start();
  try {
    await sync.flush();
    expect(sync.isSynced).toBe(true);
    local.getMap("meta").set("name", "written but not yet uploaded");
    sync.recordLocalWrite({ workspaceId: "desk", doc: local });
    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    expect(sync.isSynced).toBe(false);
    fixture.docs.set("desk", {
      bin: encodeStateAsUpdate(local),
      timestamp: new Date(2020),
    });
    const saving = sync.flush();
    await requestSent.promise;
    expect(sync.hasPendingWrites).toBe(true);
    etag = '"after"';
    waitForAck.resolve(
      new Response(null, { status: 204, headers: { ETag: etag } }),
    );
    await saving;
    expect(sync.hasPendingWrites).toBe(false);
    expect(sync.isSynced).toBe(true);
    const saved = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
  } finally {
    stop();
    local.destroy();
  }
});

test("reports a missing indexed document and a missing referenced image", async () => {
  const doc = new Doc();
  doc.getMap("meta").set("pages", [{ id: "missing-doc" }]);
  const image = new YMap();
  image.set("sys:flavour", "affine:image");
  image.set("prop:sourceId", "missing-photo");
  doc.getMap("blocks").set("block-1", image);
  fixture.docs.set("desk", {
    bin: encodeStateAsUpdate(doc),
    timestamp: new Date(123),
  });
  doc.destroy();
  const json = async (path: string) => {
    if (path.endsWith("/docs?include=size"))
      return [{ key: "desk", etag: '"root"', size: 101 }];
    if (path.endsWith("/blobs?include=size"))
      return [{ key: "another-photo", etag: '"image"', size: 204 }];
    return [];
  };
  localStorage.setItem(
    "affine-private:audit-account:docs:desk",
    JSON.stringify({ desk: { clock: 123, etag: '"root"' } }),
  );
  const sync = new PrivateWorkspaceSync(
    { json } as unknown as PrivateApi,
    "audit-account",
  );
  const stop = sync.start();
  try {
    await expect(sync.auditWorkspace("desk")).resolves.toEqual({
      documents: 1,
      attachments: 1,
      bytes: 305,
      missingDocuments: 1,
      outdatedDocuments: 0,
      missingAttachments: 1,
      changedDuringCheck: false,
      attachmentIssues: [
        {
          id: "missing-photo",
          local: false,
          reason: "missing",
          documents: [{ id: "desk" }],
        },
      ],
    });
  } finally {
    stop();
  }
});

test("uploads a pasted image before publishing the Yjs note and keeps existing cloud files", async () => {
  const doc = new Doc({ guid: "note" });
  const image = new YMap();
  image.set("sys:flavour", "affine:image");
  image.set("prop:sourceId", "pasted");
  doc.getMap("blocks").set("image", image);
  const bin = Uint8Array.from(encodeStateAsUpdate(doc));
  fixture.docs.set("desk", { bin, timestamp: new Date(20) });
  fixture.docs.set("note", { bin, timestamp: new Date(20) });
  fixture.local.set("pasted", new Uint8Array([1, 2, 3]));
  const base = "affine-private:keep-cloud:";
  localStorage.setItem(base + "ids", '["desk"]');
  localStorage.setItem(base + "blobs:workspaces/desk", '["remote-only"]');
  localStorage.setItem(base + "deleted-blobs-pending:desk", '["remote-only"]');
  const cloud = new Set(["remote-only"]);
  const gate = Promise.withResolvers<void>();
  const attempted = Promise.withResolvers<void>();
  const writes: string[] = [];
  const api = {
    json: async (path: string) =>
      path === "workspaces"
        ? ["desk"]
        : path.endsWith("/blobs")
          ? [...cloud].map((key) => ({ key }))
          : [],
    fetch: async (path: string, init?: RequestInit) => {
      if (init?.method === "DELETE")
        throw new Error("Must not delete any blobs");
      if (init?.method === "PUT") {
        if (path.endsWith("/blobs/pasted")) {
          attempted.resolve();
          await gate.promise;
          cloud.add("pasted");
        }
        writes.push(path);
        return new Response(null, {
          status: 204,
          headers: { ETag: '"saved"' },
        });
      }
      expect(path.endsWith("/blobs/remote-only")).toBe(true);
      return new Response(new Uint8Array([9]));
    },
  };
  const sync = new PrivateWorkspaceSync(
    api as unknown as PrivateApi,
    "keep-cloud",
  );
  const stop = sync.start();
  try {
    const done = sync.flush();
    await attempted.promise;
    expect(writes).toEqual([]);
    gate.resolve();
    await done;
    expect(writes).toEqual([
      "workspaces/desk/blobs/pasted",
      "workspaces/desk/docs/desk",
      "workspaces/desk/docs/note",
    ]);
    expect(fixture.writes.has("remote-only")).toBe(false);
    expect(sync.isSynced).toBe(true);
  } finally {
    stop();
    doc.destroy();
  }
});

test("loads the selected document even while the workspace listing is blocked", async () => {
  const doc = new Doc();
  doc.getMap("meta").set("name", "selected note");
  const bytes = Uint8Array.from(encodeStateAsUpdate(doc));
  doc.destroy();
  const listing = Promise.withResolvers<string[]>();
  const sync = new PrivateWorkspaceSync(
    {
      json: () => listing.promise,
      fetch: async (path: string) => {
        expect(path).toBe("workspaces/desk/docs/opened");
        return new Response(bytes, { headers: { ETag: '"opened"' } });
      },
    } as unknown as PrivateApi,
    "direct-doc",
  );
  const stop = sync.start();
  try {
    const syncing = sync.flush();
    await expect(sync.loadDocument("desk", "opened")).resolves.toBe(true);
    expect(fixture.docs.get("opened")?.bin).toEqual(bytes);
    listing.resolve([]);
    await syncing;
  } finally {
    stop();
  }
});

test("distinguishes an unavailable media request from a missing R2 object", async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new PrivateApiError(503, "Unavailable"))
    .mockResolvedValueOnce(new Response(new Uint8Array([1])))
    .mockRejectedValueOnce(new PrivateApiError(404, "Missing"));
  const sync = new PrivateWorkspaceSync(
    { fetch } as unknown as PrivateApi,
    "media-errors",
  );
  const stop = sync.start();
  try {
    await expect(sync.loadBlob("desk", "cached-later")).rejects.toThrow(
      "Unavailable",
    );
    expect((await sync.loadBlob("desk", "cached-later"))?.size).toBe(1);
    await expect(sync.loadBlob("desk", "missing")).resolves.toBeNull();
  } finally {
    stop();
  }
});

test("migrates legacy document versions without redownloading known documents", async () => {
  const doc = new Doc();
  doc.getMap("meta").set("name", "cached root");
  fixture.docs.set("desk", {
    bin: encodeStateAsUpdate(doc),
    timestamp: new Date(123),
  });
  doc.destroy();
  const prefix = "affine-private:old-cache:";
  localStorage.setItem(prefix + "ids", '["desk"]');
  localStorage.setItem(
    prefix + "docs:desk",
    JSON.stringify({ desk: { clock: 123, etag: '"root"' } }),
  );
  const fetch = vi.fn();
  const sync = new PrivateWorkspaceSync(
    {
      fetch,
      json: async (path: string) =>
        path === "workspaces"
          ? ["desk"]
          : path.endsWith("/docs")
            ? [{ key: "desk", etag: '"root"' }]
            : [],
    } as unknown as PrivateApi,
    "old-cache",
  );
  const stop = sync.start();
  try {
    await sync.flush();
    expect(fetch).not.toHaveBeenCalled();
    expect(fixture.versions.get("desk")).toEqual({
      clock: 123,
      etag: '"root"',
    });
    expect(localStorage.getItem(prefix + "docs:desk")).toBeNull();
    expect(sync.isSynced).toBe(true);
  } finally {
    stop();
  }
});

test("downloads folders and the opened note ahead of unrelated document bodies", async () => {
  const doc = new Doc();
  doc.getMap("meta").set("name", "test data");
  const bytes = Uint8Array.from(encodeStateAsUpdate(doc));
  doc.destroy();
  const ids = ["desk", "large", "db$folders", "opened"];
  const order: string[] = [];
  history.replaceState(null, "", "/workspace/desk/opened");
  const api = {
    json: async (path: string) =>
      path === "workspaces"
        ? ["desk"]
        : path.endsWith("/docs")
          ? ids.map((key) => ({ key, etag: '"same"' }))
          : [],
    fetch: async (path: string) => {
      order.push(decodeURIComponent(path.split("/").at(-1) ?? ""));
      return new Response(bytes, { headers: { ETag: '"same"' } });
    },
  };
  const sync = new PrivateWorkspaceSync(
    api as unknown as PrivateApi,
    "priority",
  );
  const stop = sync.start();
  try {
    await sync.flush();
    expect(order.filter((key) => key !== "desk")).toEqual([
      "db$folders",
      "opened",
      "large",
    ]);
  } finally {
    stop();
  }
});

test("keeps a document local when a new attachment has no original on either side", async () => {
  const root = new Doc();
  const note = new Doc();
  note.getMap("blocks").set(
    "image",
    new YMap([
      ["sys:flavour", "affine:image"],
      ["prop:sourceId", "not-stored"],
    ]),
  );
  fixture.docs.set("desk", {
    bin: encodeStateAsUpdate(root),
    timestamp: new Date(2),
  });
  fixture.docs.set("note", {
    bin: encodeStateAsUpdate(note),
    timestamp: new Date(3),
  });
  root.destroy();
  note.destroy();
  localStorage.setItem("affine-private:missing-original:ids", '["desk"]');
  const writes: string[] = [];
  const sync = new PrivateWorkspaceSync(
    {
      json: async (path: string) => (path === "workspaces" ? ["desk"] : []),
      fetch: async (path: string) => {
        writes.push(path);
        return new Response(null, {
          status: 204,
          headers: { ETag: '"saved"' },
        });
      },
    } as unknown as PrivateApi,
    "missing-original",
  );
  const stop = sync.start();
  try {
    await sync.flush();
    expect(writes).toEqual(["workspaces/desk/docs/desk"]);
    expect(sync.statusText).toContain("新增附件的原件");
    expect(fixture.docs.has("note")).toBe(true);
  } finally {
    stop();
  }
});
