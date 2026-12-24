// Supabase client. If the env vars are missing we return null and the app
// runs in demo mode (localStorage). See .env.example and the README.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(
  url &&
    anonKey &&
    !url.includes("your-project-ref") &&
    !anonKey.includes("your-anon")
);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  if (!client) client = createClient(url!, anonKey!);
  return client;
}
