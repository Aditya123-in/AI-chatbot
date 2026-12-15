import { getFilesByIds, getFilesByCollection } from "./db";

/**
 * Work out which documents a request is about.
 * Accepts { fileIds: [...] }, { collectionId }, or the old single { fileId }.
 * Returns { ready, notReady } so the chat can use what is ready and tell the
 * user about the rest instead of failing.
 */
export async function resolveScope({ fileIds, fileId, collectionId }) {
  let files = [];
  if (collectionId) files = await getFilesByCollection(collectionId);
  else {
    const ids = Array.isArray(fileIds) ? fileIds : fileId ? [fileId] : [];
    files = await getFilesByIds([...new Set(ids)].slice(0, 50));
  }
  return {
    ready: files.filter((f) => f.status === "ready"),
    notReady: files.filter((f) => f.status !== "ready"),
  };
}

export { cleanHistory } from "./history";
