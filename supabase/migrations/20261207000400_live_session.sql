-- Live session state (PRD F5, F6).

-- Where the session is now, so the SLP device can reload and carry on.
-- The SLP device is the source of truth; it broadcasts this to the child device.
alter table public.session
  add column current_stage    smallint check (current_stage between 1 and 4),
  add column current_item_id  uuid references public.content_item (id),
  -- Items the SLP picked at setup (starting stage). Later stages use all usable items.
  add column planned_item_ids uuid[] not null default '{}';

-- Status moves forward only: setup -> live -> ended. Times are stamped here.
create function public.session_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if not (
      (old.status = 'setup' and new.status in ('live', 'ended'))
      or (old.status = 'live' and new.status = 'ended')
    ) then
      raise exception 'Session status cannot go from % to %', old.status, new.status
        using errcode = '23514';
    end if;
    if new.status = 'live' then
      new.started_at := coalesce(old.started_at, now());
    elsif new.status = 'ended' then
      new.ended_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger session_status_guard
  before update on public.session
  for each row execute function public.session_status_guard();

-- An ended session is closed to new ratings.
create or replace function public.trial_check_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_sound    uuid;
  v_session_sound uuid;
  v_status        text;
begin
  select target_sound_id into v_item_sound
    from public.usable_content_item
   where id = new.content_item_id;

  if v_item_sound is null then
    raise exception 'Content item is inactive or its clip is pending approval'
      using errcode = '23514';
  end if;

  select target_sound_id, status into v_session_sound, v_status
    from public.session where id = new.session_id;

  if v_session_sound is distinct from v_item_sound then
    raise exception 'Content item is not for this session''s target sound'
      using errcode = '23514';
  end if;

  if v_status = 'ended' and tg_op = 'INSERT' then
    raise exception 'This session has ended' using errcode = '23514';
  end if;

  return new;
end;
$$;

-- Mascot clip audio (written by the clip pipeline, milestone 8). Public: the
-- child device plays it without signing in, and it holds no personal data.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mascot-clips', 'mascot-clips', true, 5242880,
        array['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm'])
on conflict (id) do nothing;
