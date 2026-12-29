import { createClient, SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-role-key';
const supabasePublicKey =
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

export const isServerSupabaseConfigured = Boolean(
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_SERVICE_ROLE_KEY &&
  !process.env.SUPABASE_URL.includes('placeholder') &&
  !process.env.SUPABASE_URL.includes('your-project-ref')
);

// Trusted server-side Supabase client using Service Role key
export const supabaseAdmin: SupabaseClient = createClient(
  supabaseUrl,
  supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Auth token verification calls Supabase Auth with the user's access token.
// Keep that request on the public API key; the service-role client is reserved
// for trusted server-side database operations.
export const supabaseAuth: SupabaseClient | null = supabasePublicKey
  ? createClient(supabaseUrl, supabasePublicKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  : null;
