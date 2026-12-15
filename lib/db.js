import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.warn(
    "Supabase environment variables are missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
  );
}

export const supabaseAdmin = createClient(supabaseUrl || "http://localhost", supabaseServiceKey || "missing", {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const STORAGE_BUCKET = "pdfs";

// ---------- Files -------------------------------------------------------------

export async function getFileById(fileId) {
  const { data, error } = await supabaseAdmin.from("files").select("*").eq("id", fileId).single();
  if (error) throw error;
  return data;
}

export async function getFilesByIds(fileIds) {
  if (!fileIds.length) return [];
  const { data, error } = await supabaseAdmin.from("files").select("*").in("id", fileIds);
  if (error) throw error;
  return data || [];
}

export async function getFilesByCollection(collectionId) {
  const { data, error } = await supabaseAdmin
    .from("files")
    .select("*")
    .eq("collection_id", collectionId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listFiles() {
  const { data, error } = await supabaseAdmin.from("files").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateFileStatus(fileId, status, errorMessage = null) {
  const { data, error } = await supabaseAdmin
    .from("files")
    .update({ status, error_message: errorMessage, updated_at: new Date().toISOString() })
    .eq("id", fileId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateFileDetails(fileId, details) {
  const { error } = await supabaseAdmin
    .from("files")
    .update({ ...details, updated_at: new Date().toISOString() })
    .eq("id", fileId);
  if (error) throw error;
}

// ---------- Collections ---------------------------------------------------------

export async function listCollections() {
  const { data, error } = await supabaseAdmin.from("collections").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createCollection(name) {
  const { data, error } = await supabaseAdmin.from("collections").insert({ name }).select().single();
  if (error) throw error;
  return data;
}

// ---------- Chunks --------------------------------------------------------------

export async function insertChunks(chunks) {
  const { error } = await supabaseAdmin.from("document_chunks").insert(chunks);
  if (error) throw error;
}

export async function deleteChunksByFileId(fileId) {
  const { error } = await supabaseAdmin.from("document_chunks").delete().eq("file_id", fileId);
  if (error) throw error;
}

// ---------- Conversations ---------------------------------------------------------

/** A conversation belongs to an exact set of documents; the sorted ids form its key. */
export function scopeKeyFor(fileIds) {
  return [...new Set(fileIds)].sort().join(",");
}

export async function getOrCreateConversation(fileIds) {
  const scopeKey = scopeKeyFor(fileIds);

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from("conversations")
    .select("*")
    .eq("scope_key", scopeKey)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (existing) return existing;

  const ids = scopeKey.split(",");
  const { data, error } = await supabaseAdmin
    .from("conversations")
    .insert({ file_ids: ids, scope_key: scopeKey, file_id: ids.length === 1 ? ids[0] : null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getConversationById(conversationId) {
  const { data, error } = await supabaseAdmin.from("conversations").select("*").eq("id", conversationId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * The most recent `limit` messages, oldest first.
 * (Sorting newest-first and THEN limiting matters: sorting oldest-first and
 * limiting would keep the first 20 messages forever and drop recent context.)
 */
export async function getConversationMessages(conversationId, limit = 20) {
  const { data, error } = await supabaseAdmin
    .from("chat_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).reverse();
}

export async function saveMessage(conversationId, role, content) {
  const { data, error } = await supabaseAdmin
    .from("chat_messages")
    .insert({ conversation_id: conversationId, role, content })
    .select()
    .single();
  if (error) throw error;

  await supabaseAdmin.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
  return data;
}
