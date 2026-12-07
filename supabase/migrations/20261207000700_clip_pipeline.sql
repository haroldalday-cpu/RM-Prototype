-- Milestone 8: mascot clip pipeline (F4).

-- ---------------------------------------------------------------------------
-- Pronunciation in IPA for the TTS phoneme tag. Optional: stage 1 items fall
-- back to the target sound's IPA, other items without one are read as text.
-- The characters refused here could break the SSML attribute.
-- ---------------------------------------------------------------------------
alter table public.content_item
  add column ipa text check (ipa is null or (length(trim(ipa)) between 1 and 100 and ipa !~ '[<>&"]'));

grant insert (ipa), update (ipa) on public.content_item to authenticated;

-- A clip models one exact text and pronunciation: changing either unlinks it.
create or replace function public.content_item_unlink_stale_clip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.clip_id is not distinct from old.clip_id
     and (new.text is distinct from old.text
          or new.ipa is distinct from old.ipa
          or new.target_sound_id is distinct from old.target_sound_id) then
    new.clip_id := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The pipeline's one write: a new, unapproved clip linked to its item, in one
-- transaction. The item is "clip pending approval" until a reviewer approves
-- it through review_clip(). Server scripts only (service role).
-- ---------------------------------------------------------------------------
create function public.attach_new_clip(
  p_item_id         uuid,
  p_clip_id         uuid,
  p_ssml            text,
  p_audio_path      text,
  p_mouth_track     jsonb,
  p_tongue_view_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.content_item where id = p_item_id) then
    raise exception 'Content item not found' using errcode = 'P0002';
  end if;
  if p_audio_path like 'placeholder/%' then
    raise exception 'The pipeline must upload real audio' using errcode = '22023';
  end if;

  insert into public.mascot_clip (id, ssml, audio_path, mouth_track, tongue_view_key)
  values (p_clip_id, p_ssml, p_audio_path, p_mouth_track, p_tongue_view_key);

  update public.content_item set clip_id = p_clip_id where id = p_item_id;
  return p_clip_id;
end;
$$;

revoke execute on function public.attach_new_clip(uuid, uuid, text, text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.attach_new_clip(uuid, uuid, text, text, jsonb, text)
  to service_role;

-- Clip audio is written only by the pipeline (service role, which bypasses
-- RLS); nobody signed in may upload or replace it.
