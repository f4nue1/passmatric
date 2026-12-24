-- PassMatric database setup.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
--
-- Accounts are handled by Supabase Auth (the built-in auth.users table).
-- This file adds one table: each student's saved progress, one row per student.

create table if not exists public.progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  -- A student's progress is a few kilobytes; this stops anyone storing huge blobs.
  constraint progress_size check (pg_column_size(data) < 500000)
);

comment on table public.progress is
  'One row per student. "data" has the format described in docs/data-format.md (Saved progress).';

-- Let signed-in students use the table through the website (the Data API).
-- Visitors who aren't signed in get no access at all.
grant select, insert, update on public.progress to authenticated;
revoke all on public.progress from anon;

-- Row Level Security: each student can only see and change their own row.
alter table public.progress enable row level security;

drop policy if exists "Students can read their own progress" on public.progress;
create policy "Students can read their own progress"
  on public.progress for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Students can create their own progress" on public.progress;
create policy "Students can create their own progress"
  on public.progress for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Students can update their own progress" on public.progress;
create policy "Students can update their own progress"
  on public.progress for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Password recovery codes (free: no SMS or email needed).
--
-- When a student creates an account they get a one-time recovery code such as
-- K7QM-2XPA-9RTE, which they write down. If they forget their password they enter
-- their email or phone number, the code and a new password. Only a hash of the code
-- is stored. After 5 wrong codes, the reset is locked for 15 minutes.
-- Students can't read or change this table directly; only the functions below can.
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.recovery_codes (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  code_hash       text not null,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

alter table public.recovery_codes enable row level security;
revoke all on public.recovery_codes from anon, authenticated;

-- Counts wrong passwords typed when asking for a new recovery code. Separate from
-- recovery_codes, so wrong passwords here never lock a student's "Forgot password?".
create table if not exists public.recovery_password_checks (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  failed_attempts int not null default 0,
  locked_until    timestamptz
);

alter table public.recovery_password_checks enable row level security;
revoke all on public.recovery_password_checks from anon, authenticated;

-- The first version didn't ask for the password, so anyone holding a signed-in phone
-- could make a code and take over the account. Remove it.
drop function if exists public.new_recovery_code();

-- Makes a new recovery code for the signed-in student and returns it (shown once).
-- Any older code stops working. Needs the student's current password.
-- Returns 'invalid' for a wrong password, or 'locked' for 15 minutes after 5 wrong ones.
-- (It returns a word instead of raising an error so that counting wrong tries is saved.)
create or replace function public.new_recovery_code(current_password text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- no 0/O or 1/I
  bytes    bytea := extensions.gen_random_bytes(12);
  code     text := '';
  pw_hash  text;
  checks   public.recovery_password_checks%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Lock this student's row, so many guesses sent at once are still counted one by one.
  insert into public.recovery_password_checks (user_id) values (uid) on conflict (user_id) do nothing;
  select * into checks from public.recovery_password_checks where user_id = uid for update;
  if checks.locked_until is not null and checks.locked_until > now() then
    return 'locked';
  end if;

  select encrypted_password into pw_hash from auth.users where id = uid;
  if coalesce(extensions.crypt(current_password, pw_hash) = pw_hash, false) is not true then
    update public.recovery_password_checks
      set failed_attempts = case when checks.failed_attempts + 1 >= 5 then 0 else checks.failed_attempts + 1 end,
          locked_until    = case when checks.failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
      where user_id = uid;
    return case when checks.failed_attempts + 1 >= 5 then 'locked' else 'invalid' end;
  end if;
  delete from public.recovery_password_checks where user_id = uid;

  for i in 0..11 loop
    code := code || substr(alphabet, get_byte(bytes, i) % 32 + 1, 1);
  end loop;
  insert into public.recovery_codes (user_id, code_hash)
  values (uid, extensions.crypt(code, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update
    set code_hash = excluded.code_hash, failed_attempts = 0, locked_until = null, created_at = now();
  return substr(code, 1, 4) || '-' || substr(code, 5, 4) || '-' || substr(code, 9, 4);
end;
$$;

-- True if the signed-in student has a recovery code.
create or replace function public.has_recovery_code()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.recovery_codes where user_id = auth.uid());
$$;

-- Sets a new password using a recovery code. Returns 'ok', 'invalid', 'locked' or 'weak'.
-- It returns a word instead of raising an error so that counting wrong tries is saved.
-- On success the code is used up and the student is signed out on other devices.
create or replace function public.reset_password_with_code(login_email text, code text, new_password text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid;
  rec   public.recovery_codes%rowtype;
  clean text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if length(coalesce(new_password, '')) < 6 or length(new_password) > 72 then
    return 'weak';
  end if;

  select id into uid from auth.users where email = lower(trim(coalesce(login_email, ''))) limit 1;
  if uid is null then
    return 'invalid';
  end if;

  select * into rec from public.recovery_codes where user_id = uid for update;
  if not found then
    return 'invalid';
  end if;
  if rec.locked_until is not null and rec.locked_until > now() then
    return 'locked';
  end if;

  if extensions.crypt(clean, rec.code_hash) <> rec.code_hash then
    update public.recovery_codes
      set failed_attempts = case when rec.failed_attempts + 1 >= 5 then 0 else rec.failed_attempts + 1 end,
          locked_until    = case when rec.failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
      where user_id = uid;
    return case when rec.failed_attempts + 1 >= 5 then 'locked' else 'invalid' end;
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10)),
        updated_at = now()
    where id = uid;
  delete from auth.sessions where user_id = uid;
  delete from public.recovery_codes where user_id = uid;
  delete from public.recovery_password_checks where user_id = uid;
  return 'ok';
end;
$$;

revoke all on function public.new_recovery_code(text) from public, anon, authenticated;
revoke all on function public.has_recovery_code() from public, anon, authenticated;
revoke all on function public.reset_password_with_code(text, text, text) from public, anon, authenticated;
grant execute on function public.new_recovery_code(text) to authenticated;
grant execute on function public.has_recovery_code() to authenticated;
grant execute on function public.reset_password_with_code(text, text, text) to anon, authenticated;
