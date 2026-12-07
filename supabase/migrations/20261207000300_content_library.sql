-- Content library (PRD F3).

-- ---------------------------------------------------------------------------
-- One definition of "usable in a session": active, with an SLP-approved clip.
-- Session setup reads this view; trial_check_item() enforces the same rule.
-- security_invoker: callers see only what RLS lets them see.
-- ---------------------------------------------------------------------------
create view public.usable_content_item
with (security_invoker = true) as
  select ci.*
  from public.content_item ci
  join public.mascot_clip mc on mc.id = ci.clip_id
  where ci.active and mc.slp_approved;

revoke all on public.usable_content_item from anon;
grant select on public.usable_content_item to authenticated;

create or replace function public.trial_check_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_sound    uuid;
  v_session_sound uuid;
begin
  select target_sound_id into v_item_sound
    from public.usable_content_item
   where id = new.content_item_id;

  if v_item_sound is null then
    raise exception 'Content item is inactive or its clip is pending approval'
      using errcode = '23514';
  end if;

  select target_sound_id into v_session_sound from public.session where id = new.session_id;

  if v_session_sound is distinct from v_item_sound then
    raise exception 'Content item is not for this session''s target sound'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- A clip models one exact text. If an item's text or sound changes, its clip
-- no longer matches, so the item goes back to "clip pending approval".
-- ---------------------------------------------------------------------------
create function public.content_item_unlink_stale_clip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.clip_id is not distinct from old.clip_id
     and (new.text is distinct from old.text
          or new.target_sound_id is distinct from old.target_sound_id) then
    new.clip_id := null;
  end if;
  return new;
end;
$$;

create trigger content_item_unlink_stale_clip
  before update on public.content_item
  for each row execute function public.content_item_unlink_stale_clip();

-- SLPs may not attach clips themselves; clips are linked by the clip pipeline
-- (server scripts) and approved through review_clip().
revoke update on public.content_item from authenticated;
grant update (stage, text, word_position, picture_path, active, sort_order)
  on public.content_item to authenticated;
revoke insert on public.content_item from authenticated;
grant insert (target_sound_id, stage, text, word_position, picture_path, active, sort_order)
  on public.content_item to authenticated;

-- ---------------------------------------------------------------------------
-- Pictures for stage 3+ items. Public bucket: pictures show objects (a pig, a
-- cup), never children, and the child device loads them without signing in.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('content-pictures', 'content-pictures', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy content_pictures_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'content-pictures');
create policy content_pictures_update on storage.objects
  for update to authenticated
  using (bucket_id = 'content-pictures') with check (bucket_id = 'content-pictures');
create policy content_pictures_select on storage.objects
  for select to authenticated using (bucket_id = 'content-pictures');
