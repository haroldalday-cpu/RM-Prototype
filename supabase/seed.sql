-- Seed data for local development and tests.
--
-- PLACEHOLDER until the SLP consultant confirms the target sound list, stage
-- criteria and practice items (PRD section 12). Every sound is marked
-- is_placeholder = true.
--
-- Every seeded item gets a PLACEHOLDER mascot clip marked approved, so sessions
-- can run before the clip pipeline (milestone 8) exists. Placeholder clips have
-- audio_path 'placeholder/...' (no audio file) and a generic mouth track. Each
-- approval is logged in clip_review with a note saying it came from seed data.

insert into public.target_sound (id, ipa, label, description, tongue_view_key, is_placeholder, sort_order)
values
  ('10000000-0000-4000-8000-000000000001', 'p', 'p as in pig',   'Voiceless bilabial plosive. Placeholder until SLP consultant confirms.',   'bilabial-stop',      true, 1),
  ('10000000-0000-4000-8000-000000000002', 'b', 'b as in ball',  'Voiced bilabial plosive. Placeholder until SLP consultant confirms.',      'bilabial-stop',      true, 2),
  ('10000000-0000-4000-8000-000000000003', 't', 't as in top',   'Voiceless alveolar plosive. Placeholder until SLP consultant confirms.',   'alveolar-stop',      true, 3),
  ('10000000-0000-4000-8000-000000000004', 'd', 'd as in dog',   'Voiced alveolar plosive. Placeholder until SLP consultant confirms.',      'alveolar-stop',      true, 4),
  ('10000000-0000-4000-8000-000000000005', 'k', 'k as in cat',   'Voiceless velar plosive. Placeholder until SLP consultant confirms.',      'velar-stop',         true, 5),
  ('10000000-0000-4000-8000-000000000006', 'ɡ', 'g as in goat',  'Voiced velar plosive. Placeholder until SLP consultant confirms.',         'velar-stop',         true, 6),
  ('10000000-0000-4000-8000-000000000007', 's', 's as in sun',   'Voiceless alveolar fricative. Placeholder until SLP consultant confirms.', 'alveolar-fricative', true, 7);

-- Stage 1: isolated sound. Stage 2: CV and VC syllables.
-- Stage 3: words by position (picture_path added with the picture set).
-- Stage 4: phrases and sentences.
insert into public.content_item (target_sound_id, stage, text, word_position, sort_order)
select ts.id, v.stage, v.text, v.word_position, v.sort_order
from (values
  -- /p/
  ('p', 1, 'p',              null,      1),
  ('p', 2, 'pa',             null,      1), ('p', 2, 'pee', null, 2), ('p', 2, 'poo', null, 3),
  ('p', 2, 'ap',             null,      4), ('p', 2, 'eep', null, 5), ('p', 2, 'oop', null, 6),
  ('p', 3, 'pig',            'initial', 1), ('p', 3, 'pan',    'initial', 2),
  ('p', 3, 'apple',          'medial',  3), ('p', 3, 'hippo',  'medial',  4),
  ('p', 3, 'cup',            'final',   5), ('p', 3, 'mop',    'final',   6),
  ('p', 4, 'Pick up the cup.', null,    1), ('p', 4, 'Pat the puppy.', null, 2),
  -- /b/
  ('b', 1, 'b',              null,      1),
  ('b', 2, 'ba',             null,      1), ('b', 2, 'bee', null, 2), ('b', 2, 'boo', null, 3),
  ('b', 2, 'ab',             null,      4), ('b', 2, 'eeb', null, 5), ('b', 2, 'oob', null, 6),
  ('b', 3, 'ball',           'initial', 1), ('b', 3, 'bed',    'initial', 2),
  ('b', 3, 'rabbit',         'medial',  3), ('b', 3, 'robot',  'medial',  4),
  ('b', 3, 'tub',            'final',   5), ('b', 3, 'web',    'final',   6),
  ('b', 4, 'Bounce the ball.', null,    1), ('b', 4, 'A big bubble.', null, 2),
  -- /t/
  ('t', 1, 't',              null,      1),
  ('t', 2, 'ta',             null,      1), ('t', 2, 'tee', null, 2), ('t', 2, 'too', null, 3),
  ('t', 2, 'at',             null,      4), ('t', 2, 'eet', null, 5), ('t', 2, 'oot', null, 6),
  ('t', 3, 'toe',            'initial', 1), ('t', 3, 'top',    'initial', 2),
  ('t', 3, 'water',          'medial',  3), ('t', 3, 'kitten', 'medial',  4),
  ('t', 3, 'hat',            'final',   5), ('t', 3, 'boat',   'final',   6),
  ('t', 4, 'Ten little toes.', null,    1), ('t', 4, 'Touch the top.', null, 2),
  -- /d/
  ('d', 1, 'd',              null,      1),
  ('d', 2, 'da',             null,      1), ('d', 2, 'dee', null, 2), ('d', 2, 'doo', null, 3),
  ('d', 2, 'ad',             null,      4), ('d', 2, 'eed', null, 5), ('d', 2, 'ood', null, 6),
  ('d', 3, 'dog',            'initial', 1), ('d', 3, 'duck',   'initial', 2),
  ('d', 3, 'ladder',         'medial',  3), ('d', 3, 'spider', 'medial',  4),
  ('d', 3, 'bed',            'final',   5), ('d', 3, 'bird',   'final',   6),
  ('d', 4, 'Dig in the dirt.', null,    1), ('d', 4, 'A dog and a duck.', null, 2),
  -- /k/
  ('k', 1, 'k',              null,      1),
  ('k', 2, 'ka',             null,      1), ('k', 2, 'kee', null, 2), ('k', 2, 'koo', null, 3),
  ('k', 2, 'ak',             null,      4), ('k', 2, 'eek', null, 5), ('k', 2, 'ook', null, 6),
  ('k', 3, 'cat',            'initial', 1), ('k', 3, 'cup',    'initial', 2),
  ('k', 3, 'bucket',         'medial',  3), ('k', 3, 'monkey', 'medial',  4),
  ('k', 3, 'book',           'final',   5), ('k', 3, 'duck',   'final',   6),
  ('k', 4, 'Kick the can.',  null,      1), ('k', 4, 'Cut the cake.', null, 2),
  -- /ɡ/
  ('ɡ', 1, 'g',              null,      1),
  ('ɡ', 2, 'ga',             null,      1), ('ɡ', 2, 'gee', null, 2), ('ɡ', 2, 'goo', null, 3),
  ('ɡ', 2, 'ag',             null,      4), ('ɡ', 2, 'eeg', null, 5), ('ɡ', 2, 'oog', null, 6),
  ('ɡ', 3, 'goat',           'initial', 1), ('ɡ', 3, 'girl',   'initial', 2),
  ('ɡ', 3, 'tiger',          'medial',  3), ('ɡ', 3, 'wagon',  'medial',  4),
  ('ɡ', 3, 'bag',            'final',   5), ('ɡ', 3, 'frog',   'final',   6),
  ('ɡ', 4, 'Go get the bag.', null,     1), ('ɡ', 4, 'A big green frog.', null, 2),
  -- /s/
  ('s', 1, 's',              null,      1),
  ('s', 2, 'sa',             null,      1), ('s', 2, 'see', null, 2), ('s', 2, 'soo', null, 3),
  ('s', 2, 'as',             null,      4), ('s', 2, 'ees', null, 5), ('s', 2, 'oos', null, 6),
  ('s', 3, 'sun',            'initial', 1), ('s', 3, 'sock',   'initial', 2),
  ('s', 3, 'pencil',         'medial',  3), ('s', 3, 'messy',  'medial',  4),
  ('s', 3, 'bus',            'final',   5), ('s', 3, 'house',  'final',   6),
  ('s', 4, 'See the sun.',   null,      1), ('s', 4, 'Sit on the bus.', null, 2)
) as v (ipa, stage, text, word_position, sort_order)
join public.target_sound ts on ts.ipa = v.ipa;

-- Pronunciation for the TTS phoneme tag (milestone 8). Stage 1: the sound
-- itself. Stage 2: the syllable spellings map to IPA vowels (a -> ɑ,
-- ee -> i, oo -> u) and g -> ɡ. Words and phrases are read as text.
update public.content_item ci
   set ipa = case
     when ci.stage = 1 then ts.ipa
     else replace(replace(replace(replace(ci.text, 'ee', 'i'), 'oo', 'u'), 'a', 'ɑ'), 'g', 'ɡ')
   end
  from public.target_sound ts
 where ts.id = ci.target_sound_id and ci.stage in (1, 2);

-- Placeholder clips, one per item, approved by seed data.
do $$
declare
  r       record;
  v_clip  uuid;
begin
  for r in
    select ci.id, ci.text, ci.stage, ts.ipa, ts.tongue_view_key
      from public.content_item ci
      join public.target_sound ts on ts.id = ci.target_sound_id
  loop
    insert into public.mascot_clip
      (ssml, audio_path, mouth_track, tongue_view_key, slp_approved, approved_at)
    values (
      case when r.stage = 1
        then format('<speak><phoneme alphabet="ipa" ph="%s">%s</phoneme></speak>', r.ipa, r.text)
        else format('<speak>%s</speak>', r.text)
      end,
      'placeholder/' || r.id || '.mp3',
      '[{"t":0,"shape":"X"},{"t":0.05,"shape":"B"},{"t":0.15,"shape":"D"},{"t":0.35,"shape":"C"},{"t":0.5,"shape":"X"}]'::jsonb,
      r.tongue_view_key,
      true,
      now()
    )
    returning id into v_clip;

    update public.content_item set clip_id = v_clip where id = r.id;

    insert into public.clip_review (clip_id, reviewer_id, decision, note)
    values (v_clip, null, 'approved',
            'Placeholder clip approved by seed data. Replace with a pipeline clip and SLP review (milestone 8).');
  end loop;
end;
$$;
