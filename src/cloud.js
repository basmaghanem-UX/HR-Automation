/* ============================================================
   Supabase cloud sync
   Data lives in relational tables (boards, columns, tasks,
   checklist_items, comments, attachments, activity, user_settings),
   every row owned by one user via row-level security. The app keeps
   its in-memory state shape; two database functions translate:
     load_workspace()        -> state object, or null if nothing saved
     save_workspace(payload) -> replaces the user's rows in one transaction
   ============================================================ */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** null when the env vars are missing: the app then runs local-only. */
export const supabase = url && key ? createClient(url, key) : null;

export async function currentUser(){
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

export function onAuthChange(cb){
  if (!supabase) return;
  supabase.auth.onAuthStateChange((event, session) => cb(event, session?.user ?? null));
}

export async function signIn(email, password){
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

/** Returns the user when signed in straight away, or null when the email must be confirmed first. */
export async function signUp(email, password){
  const { data, error } = await supabase.auth.signUp({
    email, password, options: { emailRedirectTo: location.origin }
  });
  if (error) throw error;
  return data.session ? data.user : null;
}

export async function signOut(){
  if (supabase) await supabase.auth.signOut();
}

export async function loadWorkspace(){
  const { data, error } = await supabase.rpc('load_workspace');
  if (error) throw error;
  return data ?? null;
}

export async function saveWorkspace(state){
  const { error } = await supabase.rpc('save_workspace', { payload: state });
  if (error) throw error;
}
