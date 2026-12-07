-- Row Level Security and grants (PRD principle 5, section 7, F9).
--
-- Rules:
--   * Every table has RLS enabled. A table with no policy for a role is closed to it.
--   * An SLP reads and writes only rows linked to their own slp_id.
--   * The anon role (child device, signed-out visitors) gets no table access at all.
--     The child view reads the current prompt through a server route (milestone 5).
--   * service_role (server scripts) bypasses RLS; it is never used in the browser.

-- ---------------------------------------------------------------------------
-- Ownership helpers. Security definer so policies do not recurse through RLS.
-- ---------------------------------------------------------------------------
create function public.owns_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.child where id = p_child_id and slp_id = (select auth.uid())
  );
$$;

create function public.owns_session(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.session where id = p_session_id and slp_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere.
-- ---------------------------------------------------------------------------
alter table public.slp            enable row level security;
alter table public.child          enable row level security;
alter table public.target_sound   enable row level security;
alter table public.mascot_clip    enable row level security;
alter table public.clip_review    enable row level security;
alter table public.content_item   enable row level security;
alter table public.session        enable row level security;
alter table public.trial          enable row level security;
alter table public.stage_progress enable row level security;
alter table public.prediction     enable row level security;
alter table public.report         enable row level security;
alter table public.event_log      enable row level security;

-- ---------------------------------------------------------------------------
-- slp: own row only. Rows are created by the sign-up trigger.
-- ---------------------------------------------------------------------------
create policy slp_select_own on public.slp
  for select to authenticated using (id = (select auth.uid()));
create policy slp_update_own on public.slp
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- child: own children only. Archive instead of delete.
-- ---------------------------------------------------------------------------
create policy child_select_own on public.child
  for select to authenticated using (slp_id = (select auth.uid()));
create policy child_insert_own on public.child
  for insert to authenticated with check (slp_id = (select auth.uid()));
create policy child_update_own on public.child
  for update to authenticated
  using (slp_id = (select auth.uid())) with check (slp_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Content library: readable by every SLP. Items are editable by any SLP (F3).
-- Sounds and clips are written by server scripts; clip approval goes through
-- review_clip().
-- ---------------------------------------------------------------------------
create policy target_sound_select on public.target_sound
  for select to authenticated using (true);

create policy mascot_clip_select on public.mascot_clip
  for select to authenticated using (true);

create policy clip_review_select on public.clip_review
  for select to authenticated using (true);

create policy content_item_select on public.content_item
  for select to authenticated using (true);
create policy content_item_insert on public.content_item
  for insert to authenticated with check (true);
create policy content_item_update on public.content_item
  for update to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- session: own sessions. The composite foreign key keeps child and SLP in step.
-- ---------------------------------------------------------------------------
create policy session_select_own on public.session
  for select to authenticated using (slp_id = (select auth.uid()));
create policy session_insert_own on public.session
  for insert to authenticated with check (slp_id = (select auth.uid()));
create policy session_update_own on public.session
  for update to authenticated
  using (slp_id = (select auth.uid())) with check (slp_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- trial: through the session. Delete is allowed to undo a mis-tap.
-- ---------------------------------------------------------------------------
create policy trial_select_own on public.trial
  for select to authenticated using (public.owns_session(session_id));
create policy trial_insert_own on public.trial
  for insert to authenticated with check (public.owns_session(session_id));
create policy trial_update_own on public.trial
  for update to authenticated
  using (public.owns_session(session_id)) with check (public.owns_session(session_id));
create policy trial_delete_own on public.trial
  for delete to authenticated using (public.owns_session(session_id));

-- ---------------------------------------------------------------------------
-- stage_progress: through the child, and stamped with the acting SLP.
-- ---------------------------------------------------------------------------
create policy stage_progress_select_own on public.stage_progress
  for select to authenticated using (public.owns_child(child_id));
create policy stage_progress_insert_own on public.stage_progress
  for insert to authenticated
  with check (public.owns_child(child_id) and advanced_by = (select auth.uid()));
create policy stage_progress_update_own on public.stage_progress
  for update to authenticated
  using (public.owns_child(child_id))
  with check (public.owns_child(child_id) and advanced_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- prediction: through the child. Only seen_by_slp_at can be updated (grants below).
-- ---------------------------------------------------------------------------
create policy prediction_select_own on public.prediction
  for select to authenticated using (public.owns_child(child_id));
create policy prediction_insert_own on public.prediction
  for insert to authenticated with check (public.owns_child(child_id));
create policy prediction_update_own on public.prediction
  for update to authenticated
  using (public.owns_child(child_id)) with check (public.owns_child(child_id));

-- ---------------------------------------------------------------------------
-- report: through the session. report_guard() enforces the draft/approve rules.
-- ---------------------------------------------------------------------------
create policy report_select_own on public.report
  for select to authenticated using (public.owns_session(session_id));
create policy report_insert_own on public.report
  for insert to authenticated with check (public.owns_session(session_id));
create policy report_update_own on public.report
  for update to authenticated
  using (public.owns_session(session_id)) with check (public.owns_session(session_id));

-- ---------------------------------------------------------------------------
-- event_log: append-only, own entries.
-- ---------------------------------------------------------------------------
create policy event_log_select_own on public.event_log
  for select to authenticated using (slp_id = (select auth.uid()));
create policy event_log_insert_own on public.event_log
  for insert to authenticated
  with check (
    slp_id = (select auth.uid())
    and (session_id is null or public.owns_session(session_id))
  );

-- ---------------------------------------------------------------------------
-- Grants. Supabase grants everything to anon and authenticated by default;
-- narrow that so the grants match the policies above.
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- Tables written only by server scripts or definer functions.
revoke insert, update, delete, truncate on public.target_sound, public.mascot_clip, public.clip_review
  from authenticated;

-- No deletes except trial (undo). Append-only log.
revoke delete, truncate on public.slp, public.child, public.content_item, public.session,
  public.stage_progress, public.prediction, public.report, public.event_log
  from authenticated;
revoke update on public.event_log from authenticated;

-- Column-level updates: an SLP cannot grant themselves reviewer rights or
-- rewrite a prediction.
revoke update on public.slp from authenticated;
grant update (full_name, license_no) on public.slp to authenticated;

revoke update on public.prediction from authenticated;
grant update (seen_by_slp_at) on public.prediction to authenticated;

revoke all on sequence public.child_alias_seq from authenticated;

-- Functions: closed by default, opened one by one.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.next_alias_code()               to authenticated;
grant execute on function public.review_clip(uuid, text, text)   to authenticated;
grant execute on function public.owns_child(uuid)                to authenticated;
grant execute on function public.owns_session(uuid)              to authenticated;
grant execute on function public.new_pair_code()                 to authenticated;
