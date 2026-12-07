-- Core schema for the articulation therapy tool (PRD section 7).
-- Row Level Security policies are in the next migration.
--
-- Additions to the PRD data model, recorded in PRD section 7:
--   target_sound.tongue_view_key, target_sound.is_placeholder, target_sound.sort_order
--   child.archived_at                      (F2 archive)
--   session.target_sound_id                (one target sound per session, F6 setup)
--   content_item.sort_order
--   clip_review                            (approval and rejection notes, section 11)

-- ---------------------------------------------------------------------------
-- SLP accounts. One row per Supabase auth user, created by a trigger on sign-up.
-- ---------------------------------------------------------------------------
create table public.slp (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text not null check (length(trim(full_name)) > 0),
  email              text not null,
  license_no         text not null check (length(trim(license_no)) > 0),
  can_review_content boolean not null default false,
  created_at         timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- can_review_content is never taken from sign-up data.
  insert into public.slp (id, full_name, email, license_no)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.email,
    new.raw_user_meta_data ->> 'license_no'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Children. Alias code only, never a real name (principle 5).
-- ---------------------------------------------------------------------------
create sequence public.child_alias_seq;

create table public.child (
  id                  uuid primary key default gen_random_uuid(),
  slp_id              uuid not null default auth.uid() references public.slp (id) on delete cascade,
  -- Fixed format so a real name cannot be typed in as an alias.
  alias_code          text not null unique check (alias_code ~ '^C-[0-9]{4,}$'),
  age_years           int not null check (age_years between 3 and 7),
  repair_date         date,
  notes               text,
  exclusion_confirmed boolean not null check (exclusion_confirmed),
  consent_on_file     boolean not null check (consent_on_file),
  archived_at         timestamptz,
  created_at          timestamptz not null default now(),
  unique (id, slp_id) -- target of session's composite foreign key
);

create index child_slp_id_idx on public.child (slp_id);

-- Suggests the next alias code (C-0001, C-0002, ...). Runs as definer because
-- an SLP cannot see other SLPs' children, and codes are unique across all SLPs.
create function public.next_alias_code()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'C-' || lpad(nextval('public.child_alias_seq')::text, 4, '0');
$$;

-- ---------------------------------------------------------------------------
-- Content library (shared by all SLPs, no child data).
-- ---------------------------------------------------------------------------
create table public.target_sound (
  id              uuid primary key default gen_random_uuid(),
  ipa             text not null unique,
  label           text not null,
  description     text,
  -- Cutaway sprite set for this sound's place of articulation; copied to its clips.
  tongue_view_key text not null,
  -- True until the SLP consultant confirms the sound list (PRD section 12).
  is_placeholder  boolean not null default true,
  sort_order      int not null default 0
);

create table public.mascot_clip (
  id              uuid primary key default gen_random_uuid(),
  ssml            text not null,
  audio_path      text not null,
  -- [{ "t": seconds, "shape": "A".."H" | "X" }]
  mouth_track     jsonb not null default '[]'::jsonb check (jsonb_typeof(mouth_track) = 'array'),
  tongue_view_key text not null,
  slp_approved    boolean not null default false,
  approved_by     uuid references public.slp (id) on delete set null,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  constraint mascot_clip_approval_consistent check (slp_approved = (approved_at is not null))
);

-- A clip whose audio, mouth track or cutaway changes must be approved again.
create function public.mascot_clip_reset_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.ssml, new.audio_path, new.mouth_track, new.tongue_view_key)
     is distinct from (old.ssml, old.audio_path, old.mouth_track, old.tongue_view_key) then
    new.slp_approved := false;
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;

create trigger mascot_clip_reset_approval
  before update on public.mascot_clip
  for each row execute function public.mascot_clip_reset_approval();

-- Every review decision, kept for the modeling-accuracy evaluation (section 11).
create table public.clip_review (
  id          uuid primary key default gen_random_uuid(),
  clip_id     uuid not null references public.mascot_clip (id) on delete cascade,
  reviewer_id uuid references public.slp (id) on delete set null,
  decision    text not null check (decision in ('approved', 'rejected')),
  note        text,
  reviewed_at timestamptz not null default now()
);

create index clip_review_clip_id_idx on public.clip_review (clip_id);

-- The only way to approve or reject a clip. Caller must have can_review_content.
create function public.review_clip(p_clip_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.slp where id = v_uid and can_review_content
  ) then
    raise exception 'Only content reviewers can review clips' using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;

  if p_decision = 'rejected' and coalesce(trim(p_note), '') = '' then
    raise exception 'A rejection needs a note' using errcode = '22023';
  end if;

  update public.mascot_clip
     set slp_approved = (p_decision = 'approved'),
         approved_by  = case when p_decision = 'approved' then v_uid end,
         approved_at  = case when p_decision = 'approved' then now() end
   where id = p_clip_id;

  if not found then
    raise exception 'Clip not found' using errcode = 'P0002';
  end if;

  insert into public.clip_review (clip_id, reviewer_id, decision, note)
  values (p_clip_id, v_uid, p_decision, nullif(trim(p_note), ''));
end;
$$;

create table public.content_item (
  id              uuid primary key default gen_random_uuid(),
  target_sound_id uuid not null references public.target_sound (id) on delete cascade,
  stage           smallint not null check (stage between 1 and 4),
  text            text not null check (length(trim(text)) > 0),
  word_position   text check (word_position in ('initial', 'medial', 'final')),
  picture_path    text,
  clip_id         uuid references public.mascot_clip (id) on delete set null,
  active          boolean not null default true,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  -- Stage 3 (words) needs a word position; stages 1 and 2 never have one.
  constraint content_item_word_position_by_stage check (
    case stage
      when 3 then word_position is not null
      when 4 then true
      else word_position is null
    end
  )
);

create index content_item_sound_stage_idx on public.content_item (target_sound_id, stage, sort_order);

-- ---------------------------------------------------------------------------
-- Sessions and trials.
-- ---------------------------------------------------------------------------

-- 6 characters, no look-alikes (no I, O, 0, 1), for reading aloud or typing on a tablet.
create function public.new_pair_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6);
$$;

create table public.session (
  id              uuid primary key default gen_random_uuid(),
  slp_id          uuid not null default auth.uid() references public.slp (id) on delete cascade,
  child_id        uuid not null,
  target_sound_id uuid not null references public.target_sound (id),
  pair_code       text not null default public.new_pair_code()
                  check (pair_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  status          text not null default 'setup' check (status in ('setup', 'live', 'ended')),
  started_at      timestamptz,
  ended_at        timestamptz,
  remarks         text,
  created_at      timestamptz not null default now(),
  -- The child must belong to the same SLP as the session.
  foreign key (child_id, slp_id) references public.child (id, slp_id) on delete cascade
);

create index session_slp_id_idx on public.session (slp_id);
create index session_child_id_idx on public.session (child_id);
-- A pair code identifies one open session at a time.
create unique index session_open_pair_code_idx on public.session (pair_code) where status <> 'ended';

create table public.trial (
  -- The SLP device may generate the id, so offline ratings sync without duplicates.
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.session (id) on delete cascade,
  content_item_id uuid not null references public.content_item (id),
  stage           smallint not null check (stage between 1 and 4),
  -- Must match src/config/rating-scale.ts.
  rating          text not null check (
    rating in ('correct', 'distortion', 'compensatory', 'substitution', 'omission')
  ),
  rated_at        timestamptz not null default now()
);

create index trial_session_id_idx on public.trial (session_id, rated_at);

-- Only active items with an SLP-approved clip, for the session's target sound,
-- can be rated (principle 3, F3).
create function public.trial_check_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_sound    uuid;
  v_usable        boolean;
  v_session_sound uuid;
begin
  select ci.target_sound_id, ci.active and coalesce(mc.slp_approved, false)
    into v_item_sound, v_usable
    from public.content_item ci
    left join public.mascot_clip mc on mc.id = ci.clip_id
   where ci.id = new.content_item_id;

  if not coalesce(v_usable, false) then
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

create trigger trial_check_item
  before insert or update of content_item_id, session_id on public.trial
  for each row execute function public.trial_check_item();

-- Current stage per child and sound. Only ever changed by an SLP action (principle 4).
create table public.stage_progress (
  child_id        uuid not null references public.child (id) on delete cascade,
  target_sound_id uuid not null references public.target_sound (id),
  current_stage   smallint not null default 1 check (current_stage between 1 and 4),
  advanced_at     timestamptz not null default now(),
  advanced_by     uuid default auth.uid() references public.slp (id) on delete set null,
  primary key (child_id, target_sound_id)
);

-- ---------------------------------------------------------------------------
-- AI outputs, each behind an SLP gate.
-- ---------------------------------------------------------------------------
create table public.prediction (
  id              uuid primary key default gen_random_uuid(),
  child_id        uuid not null references public.child (id) on delete cascade,
  target_sound_id uuid not null references public.target_sound (id),
  generated_at    timestamptz not null default now(),
  method          text not null check (method in ('trend', 'ml')),
  trend_slope     numeric,
  -- Predicted % correct for the next session, compared later with the actual (section 11).
  predicted_next  numeric check (predicted_next between 0 and 100),
  plateau_flag    boolean not null default false,
  confidence      text,
  seen_by_slp_at  timestamptz
);

create index prediction_child_sound_idx on public.prediction (child_id, target_sound_id, generated_at desc);

create table public.report (
  id                 uuid primary key default gen_random_uuid(),
  session_id         uuid not null unique references public.session (id) on delete cascade,
  draft_text         text not null,
  final_text         text,
  status             text not null default 'draft' check (status in ('draft', 'approved')),
  draft_generated_at timestamptz not null default now(),
  approved_at        timestamptz,
  edit_seconds       int check (edit_seconds >= 0),
  constraint report_approved_complete check (
    status = 'draft' or (final_text is not null and approved_at is not null)
  )
);

-- A report starts as a draft, the AI draft is kept as generated, approval is
-- stamped by the database, and an approved report is final (principle 3, F7).
create function public.report_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A report is created as a draft' using errcode = '23514';
    end if;
    new.approved_at := null;
    return new;
  end if;

  if old.status = 'approved' then
    raise exception 'An approved report cannot be changed' using errcode = '23514';
  end if;

  if new.draft_text is distinct from old.draft_text
     or new.draft_generated_at is distinct from old.draft_generated_at
     or new.session_id is distinct from old.session_id then
    raise exception 'The generated draft cannot be changed; edit final_text' using errcode = '23514';
  end if;

  new.approved_at := case when new.status = 'approved' then now() end;
  return new;
end;
$$;

create trigger report_guard
  before insert or update on public.report
  for each row execute function public.report_guard();

-- ---------------------------------------------------------------------------
-- Evaluation log (section 11). Append-only.
-- ---------------------------------------------------------------------------
create table public.event_log (
  id         bigint generated always as identity primary key,
  slp_id     uuid not null default auth.uid() references public.slp (id) on delete cascade,
  session_id uuid references public.session (id) on delete set null,
  type       text not null check (type in (
               'session_started', 'session_ended', 'trial_rated', 'stage_advanced',
               'prediction_viewed', 'report_generated', 'report_approved'
             )),
  payload    jsonb not null default '{}'::jsonb,
  at         timestamptz not null default now()
);

create index event_log_slp_at_idx on public.event_log (slp_id, at);
create index event_log_session_idx on public.event_log (session_id);
