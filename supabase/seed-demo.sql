-- Demo data for local development and the F8 "done when" check. LOCAL ONLY:
-- it creates a sign-in with a known password. Loaded after seed.sql by
-- `supabase db reset` (see config.jsonc).
--
--   Sign in:  demo-slp@example.test / demo-password-123
--
-- Children (all /p/ unless noted), 20 ratings per session, one session a week:
--   C-9001  8 sessions: 30 40 50 60 65 65 60 65 % correct. Plateau over the last 3.
--   C-9002  /b/, 3 sessions: 40 55 70. Improving, the minimum for a trend.
--   C-9003 to C-9008  /t/, 8 improving sessions each, so the ML method has
--           enough training rows (more than 30 session-to-next-session pairs).
-- Numbers are synthetic, made up for the demo; they are not from any child.
--
-- The demo account is also a content reviewer, and one demo item ("pah",
-- /p/ stage 2) has a clip WAITING FOR REVIEW at /slp/library/review. That clip
-- has no audio file (only the mouth moves); real clips come from
-- `npm run clips:build`.

do $$
declare
  v_slp     uuid := '20000000-0000-4000-8000-000000000001';
  v_email   text := 'demo-slp@example.test';
  v_child   uuid;
  v_session uuid;
  v_item    uuid;
  v_sound   uuid;
  v_pcts    int[];
  v_stages  int[];
  v_correct int;
  v_others  text[] := array['distortion', 'compensatory', 'substitution', 'omission'];
  v_start   timestamptz;
  c         record;
  k         int;
  t         int;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_slp, 'authenticated', 'authenticated', v_email,
    extensions.crypt('demo-password-123', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Demo SLP","license_no":"DEMO-0001"}',
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_slp, v_slp::text,
    jsonb_build_object('sub', v_slp::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );
  -- public.slp is created by the handle_new_user trigger.

  for c in
    select * from (values
      ('C-9001', '10000000-0000-4000-8000-000000000001'::uuid,
        array[30, 40, 50, 60, 65, 65, 60, 65], array[1, 1, 1, 2, 2, 2, 2, 2]),
      ('C-9002', '10000000-0000-4000-8000-000000000002'::uuid,
        array[40, 55, 70], array[1, 1, 1]),
      ('C-9003', '10000000-0000-4000-8000-000000000003'::uuid,
        array[20, 30, 35, 45, 50, 60, 70, 75], array[1, 1, 1, 2, 2, 2, 3, 3]),
      ('C-9004', '10000000-0000-4000-8000-000000000003'::uuid,
        array[35, 40, 50, 50, 60, 65, 75, 80], array[1, 1, 1, 1, 2, 2, 2, 2]),
      ('C-9005', '10000000-0000-4000-8000-000000000003'::uuid,
        array[10, 20, 25, 30, 40, 45, 45, 55], array[1, 1, 1, 1, 1, 2, 2, 2]),
      ('C-9006', '10000000-0000-4000-8000-000000000003'::uuid,
        array[50, 60, 65, 75, 80, 80, 85, 90], array[1, 1, 2, 2, 2, 3, 3, 3]),
      ('C-9007', '10000000-0000-4000-8000-000000000003'::uuid,
        array[25, 25, 30, 40, 45, 55, 60, 60], array[1, 1, 1, 1, 2, 2, 2, 2]),
      ('C-9008', '10000000-0000-4000-8000-000000000003'::uuid,
        array[40, 45, 55, 60, 60, 70, 75, 85], array[1, 1, 2, 2, 2, 2, 3, 3])
    ) as v(alias, sound, pcts, stages)
  loop
    v_sound := c.sound;
    v_pcts := c.pcts;
    v_stages := c.stages;

    insert into public.child (slp_id, alias_code, age_years, exclusion_confirmed, consent_on_file, notes)
    values (v_slp, c.alias, 5, true, true, 'Demo child with synthetic data.')
    returning id into v_child;

    for k in 1 .. array_length(v_pcts, 1) loop
      v_start := date_trunc('day', now()) - make_interval(weeks => array_length(v_pcts, 1) - k + 1)
                 + interval '9 hours';
      select id into v_item
        from public.usable_content_item
       where target_sound_id = v_sound and stage = v_stages[k]
       order by sort_order
       limit 1;

      insert into public.session (slp_id, child_id, target_sound_id, status, started_at,
                                  current_stage, current_item_id, planned_item_ids, created_at)
      values (v_slp, v_child, v_sound, 'live', v_start, v_stages[k], v_item, array[v_item], v_start)
      returning id into v_session;

      v_correct := round(v_pcts[k] * 20 / 100.0);
      for t in 1 .. 20 loop
        insert into public.trial (session_id, content_item_id, stage, rating, rated_at)
        values (
          v_session, v_item, v_stages[k],
          case when t <= v_correct then 'correct' else v_others[1 + (t % 4)] end,
          v_start + make_interval(mins => t)
        );
      end loop;

      update public.session set status = 'ended' where id = v_session;
      -- Status is unchanged here, so the status guard lets the end time be back-dated.
      update public.session set ended_at = v_start + interval '30 minutes' where id = v_session;

      if k > 1 and v_stages[k] > v_stages[k - 1] then
        insert into public.event_log (slp_id, session_id, type, payload, at)
        values (v_slp, v_session, 'stage_advanced',
                jsonb_build_object('from', v_stages[k - 1], 'to', v_stages[k],
                                   'target_sound_id', v_sound),
                v_start);
      end if;
    end loop;

    insert into public.stage_progress (child_id, target_sound_id, current_stage, advanced_by, advanced_at)
    values (v_child, v_sound, v_stages[array_length(v_stages, 1)], v_slp, v_start);
  end loop;
end;
$$;

-- Demo reviewer and one clip waiting for review (see the header).
update public.slp set can_review_content = true
 where id = '20000000-0000-4000-8000-000000000001';

with clip as (
  insert into public.mascot_clip (ssml, audio_path, mouth_track, tongue_view_key)
  values (
    '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><voice name="en-US-AnaNeural"><prosody rate="-20%"><phoneme alphabet="ipa" ph="pɑ">pah</phoneme></prosody></voice></speak>',
    'placeholder/demo-pah.wav',
    '[{"t":0,"shape":"X"},{"t":0.05,"shape":"A"},{"t":0.15,"shape":"D"},{"t":0.5,"shape":"X"}]',
    'bilabial-stop'
  )
  returning id
)
insert into public.content_item (target_sound_id, stage, text, ipa, sort_order, clip_id)
select '10000000-0000-4000-8000-000000000001', 2, 'pah', 'pɑ', 90, id from clip;
