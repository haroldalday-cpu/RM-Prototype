-- Offline rating queue (PRD section 6, milestone 10).
-- A rating made offline is sent later with the time the SLP tapped it, so
-- trial.rated_at and the trial_rated event keep the real time. The device
-- clock is not trusted beyond reason: times are kept between the session's
-- start and now.

create function public.trial_clamp_rated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
begin
  -- Data loaded with past start times (seed, imports) has created_at later than started_at.
  select least(created_at, coalesce(started_at, created_at)) into v_start
    from public.session where id = new.session_id;
  new.rated_at := least(greatest(coalesce(new.rated_at, now()), coalesce(v_start, now())), now());
  return new;
end;
$$;

create trigger trial_clamp_rated_at
  before insert on public.trial
  for each row execute function public.trial_clamp_rated_at();

create function public.event_log_clamp_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
begin
  new.at := least(coalesce(new.at, now()), now());
  if new.session_id is not null then
    select least(created_at, coalesce(started_at, created_at)) into v_start
      from public.session where id = new.session_id;
    new.at := greatest(new.at, coalesce(v_start, new.at));
  end if;
  return new;
end;
$$;

create trigger event_log_clamp_at
  before insert on public.event_log
  for each row execute function public.event_log_clamp_at();
