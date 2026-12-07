-- Milestone 6: session reports (F7).
-- A report is drafted when a session ends, so the database now refuses a
-- report for a session that is still in setup or live, and stamps
-- draft_generated_at itself. The other rules are unchanged: created as a
-- draft, the generated draft is kept as it was, approval is stamped by the
-- database, and an approved report is final.

-- Security definer so the check runs before, and independently of, RLS: an
-- SLP drafting a report for another SLP's session still gets the RLS error.
create function public.session_has_ended(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.session where id = p_session_id and status = 'ended');
$$;

revoke execute on function public.session_has_ended(uuid) from public, anon;
grant execute on function public.session_has_ended(uuid) to authenticated;

create or replace function public.report_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A report is created as a draft' using errcode = '23514';
    end if;
    if not public.session_has_ended(new.session_id) then
      raise exception 'A report can be drafted only after the session has ended'
        using errcode = '23514';
    end if;
    new.approved_at := null;
    new.draft_generated_at := now();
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
