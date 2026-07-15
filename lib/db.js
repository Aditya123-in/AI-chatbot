import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.warn(
    "Supabase environment variables are missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
  );
}

export const supabaseAdmin = createClient(supabaseUrl || "", supabaseServiceKey || "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const STORAGE_BUCKET = "pdfs";

export async function getFileById(fileId) {
  const { data, error } = await supabaseAdmin
    .from("files")
    .select("*")
    .eq("id", fileId)
    .single();

  if (error) throw error;
  return data;
}

export async function listFiles() {
  const { data, error } = await supabaseAdmin
    .from("files")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function updateFileStatus(fileId, status, errorMessage = null) {
  const { data, error } = await supabaseAdmin
    .from("files")
    .update({
      status,
      error_message: errorMessage,
      updated_at: new Date().toISOString(),
    })
    .eq("id", fileId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function insertChunks(chunks) {
  const { error } = await supabaseAdmin.from("document_chunks").insert(chunks);
  if (error) throw error;
}

export async function deleteChunksByFileId(fileId) {
  const { error } = await supabaseAdmin
    .from("document_chunks")
    .delete()
    .eq("file_id", fileId);

  if (error) throw error;
}

export async function getOrCreateConversation(fileId) {
  const { data: existing, error: fetchError } = await supabaseAdmin
    .from("conversations")
    .select("*")
    .eq("file_id", fileId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (existing) return existing;

  const { data, error } = await supabaseAdmin
    .from("conversations")
    .insert({ file_id: fileId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getConversationMessages(conversationId, limit = 20) {
  const { data, error } = await supabaseAdmin
    .from("chat_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

export async function saveMessage(conversationId, role, content) {
  const { data, error } = await supabaseAdmin
    .from("chat_messages")
    .insert({ conversation_id: conversationId, role, content })
    .select()
    .single();

  if (error) throw error;

  await supabaseAdmin
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  return data;
}
