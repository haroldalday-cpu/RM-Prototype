-- Milestone 7: progress analytics (F8).
-- Each prediction records which sessions it was based on, so it can be
-- compared later with the next session's actual % correct (section 11), and
-- why the ML method was not used when it was not.

alter table public.prediction
  add column last_session_id uuid references public.session (id) on delete set null,
  add column sessions_used   int check (sessions_used >= 0),
  add column training_rows   int check (training_rows >= 0),
  add column fallback_reason text;

-- One prediction per child, sound and latest session: generating again for
-- the same data is a no-op.
create unique index prediction_once_per_session_idx
  on public.prediction (child_id, target_sound_id, last_session_id);

-- The session a prediction is based on must be the same child's.
create function public.prediction_check_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.last_session_id is not null and not exists (
    select 1 from public.session s
     where s.id = new.last_session_id
       and s.child_id = new.child_id
       and s.target_sound_id = new.target_sound_id
       and s.status = 'ended'
  ) then
    raise exception 'A prediction must be based on an ended session of the same child and sound'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger prediction_check_session
  before insert on public.prediction
  for each row execute function public.prediction_check_session();
