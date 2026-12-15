// Supabase client for the browser. Uses the public anon key: it can only
// upload to the one-time signed upload links that our API creates.
import { createClient } from "@supabase/supabase-js";

let client = null;
export function getBrowserSupabase() {
  if (!client) {
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
  }
  return client;
}
