import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL =
  window.ENV?.SUPABASE_URL || 'https://bnleajzsggvgiewfznqh.supabase.co';
const SUPABASE_ANON_KEY =
  window.ENV?.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJubGVhanpzZ2d2Z2lld2Z6bnFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM5NjI5NTIsImV4cCI6MjA3OTUzODk1Mn0._fXM5qTLyRZ089Yzf2daYYN5DLmdfSf3P2uNF1OAALk';

if (!SUPABASE_URL.startsWith('https://') || SUPABASE_ANON_KEY.includes('anon-key')) {
  console.warn(
    'Update SUPABASE_URL and SUPABASE_ANON_KEY in supabaseClient.js or inject through window.ENV.'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    detectSessionInUrl: true,
    autoRefreshToken: true,
  },
});

