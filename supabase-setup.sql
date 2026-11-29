-- CampusFind Supabase setup.
-- Re-runnable setup for Gmail-only CampusFind accounts.
-- IMPORTANT: In Supabase Auth settings, keep Email -> Confirm email enabled.
-- Unverified Auth users may exist as pending rows, but they must not receive app access.

create extension if not exists pgcrypto;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('Lost', 'Found')),
  item_name text not null check (char_length(item_name) between 1 and 70),
  category text not null check (category in ('Electronics', 'Personal Belongings', 'Academic Items', 'University Property', 'Other Items')),
  description text not null check (char_length(description) between 1 and 450),
  location text not null check (char_length(location) between 1 and 90),
  item_date date not null,
  photo_path text,
  reporter_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.report_contacts (
  report_id uuid primary key references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);

alter table public.reports enable row level security;
alter table public.report_contacts enable row level security;

grant select on public.reports to anon, authenticated;
grant insert, update, delete on public.reports to authenticated;
grant select, insert, update on public.report_contacts to authenticated;

-- Check the Auth user table directly so unverified Gmail identities cannot
-- publish, edit, delete, upload photos or read private contact information.
-- This function is SECURITY DEFINER only to read auth.users safely from RLS.
create or replace function public.is_verified_gmail_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and lower(u.email) ~ '^[^@[:space:]]+@gmail[.]com$'
  );
$$;

revoke all on function public.is_verified_gmail_user() from public;
grant execute on function public.is_verified_gmail_user() to authenticated;

-- Public item board. Private contact details live in a separate table.
drop policy if exists "Public can view reports" on public.reports;
create policy "Public can view reports" on public.reports
  for select to anon, authenticated
  using (true);

-- Only verified Gmail users can create reports.
drop policy if exists "Bennett users can create reports" on public.reports;
drop policy if exists "Gmail users can create reports" on public.reports;
drop policy if exists "Verified Gmail users can create reports" on public.reports;
create policy "Verified Gmail users can create reports" on public.reports
  for insert to authenticated
  with check (auth.uid() = user_id and public.is_verified_gmail_user());

-- Owners can edit their own reports, but only while their Gmail is verified.
drop policy if exists "Owners can update their reports" on public.reports;
create policy "Owners can update their reports" on public.reports
  for update to authenticated
  using (auth.uid() = user_id and public.is_verified_gmail_user())
  with check (auth.uid() = user_id and public.is_verified_gmail_user());

drop policy if exists "Owners can delete their reports" on public.reports;
create policy "Owners can delete their reports" on public.reports
  for delete to authenticated
  using (auth.uid() = user_id and public.is_verified_gmail_user());

-- Only verified Gmail users can see reporter contact information.
drop policy if exists "Bennett users can view report contacts" on public.report_contacts;
drop policy if exists "Gmail users can view report contacts" on public.report_contacts;
drop policy if exists "Verified Gmail users can view report contacts" on public.report_contacts;
create policy "Verified Gmail users can view report contacts" on public.report_contacts
  for select to authenticated
  using (public.is_verified_gmail_user());

-- Only the verified report owner can add or change that report's contact row.
drop policy if exists "Report owners can add contact details" on public.report_contacts;
create policy "Report owners can add contact details" on public.report_contacts
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.is_verified_gmail_user()
    and exists (select 1 from public.reports r where r.id = report_id and r.user_id = auth.uid())
  );

drop policy if exists "Owners can update their contact details" on public.report_contacts;
create policy "Owners can update their contact details" on public.report_contacts
  for update to authenticated
  using (auth.uid() = user_id and public.is_verified_gmail_user())
  with check (
    auth.uid() = user_id
    and public.is_verified_gmail_user()
    and exists (select 1 from public.reports r where r.id = report_id and r.user_id = auth.uid())
  );

-- Public-read photos; only verified Gmail users can upload into their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Bennett users upload their own report photos" on storage.objects;
drop policy if exists "Gmail users upload their own report photos" on storage.objects;
drop policy if exists "Verified Gmail users upload their own report photos" on storage.objects;
create policy "Verified Gmail users upload their own report photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'report-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_verified_gmail_user()
  );

drop policy if exists "Owners delete their report photos" on storage.objects;
create policy "Owners delete their report photos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'report-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_verified_gmail_user()
  );
