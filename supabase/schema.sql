create extension if not exists pgcrypto;

create table if not exists public.barber_access (
    user_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.services (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    description text,
    duration_minutes smallint check (duration_minutes between 10 and 480),
    price_cents integer check (price_cents is null or price_cents >= 0),
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists public.business_hours (
    weekday smallint primary key check (weekday between 0 and 6),
    is_open boolean not null default true,
    opens_at time,
    closes_at time,
    constraint business_hours_valid_range check (
        (is_open and opens_at is not null and closes_at is not null and opens_at < closes_at)
        or (not is_open and opens_at is null and closes_at is null)
    )
);

create table if not exists public.appointments (
    id uuid primary key default gen_random_uuid(),
    service_id uuid not null references public.services (id) on delete restrict,
    customer_name text not null check (length(btrim(customer_name)) between 2 and 100),
    customer_phone text not null check (length(btrim(customer_phone)) between 8 and 24),
    starts_at timestamptz not null,
    ends_at timestamptz not null,
    status text not null default 'pending'
        check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
    created_at timestamptz not null default now(),
    constraint appointments_valid_range check (starts_at < ends_at)
);

create index if not exists appointments_starts_at_idx
    on public.appointments (starts_at);

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'appointments_no_overlapping_active'
          and conrelid = 'public.appointments'::regclass
    ) then
        alter table public.appointments
            add constraint appointments_no_overlapping_active
            exclude using gist (
                (tstzrange(starts_at, ends_at, '[)')) with &&
            )
            where (status in ('pending', 'confirmed'));
    end if;
end
$$;

alter table public.barber_access enable row level security;
alter table public.services enable row level security;
alter table public.business_hours enable row level security;
alter table public.appointments enable row level security;

grant select on public.barber_access to authenticated;
grant select, insert, update, delete on public.services to authenticated;
grant select, insert, update, delete on public.business_hours to authenticated;
grant select on public.appointments to authenticated;
revoke update on public.appointments from public, anon, authenticated;
grant update (status) on public.appointments to authenticated;
grant select on public.services, public.business_hours to service_role;
grant insert, select, update on public.appointments to service_role;

drop policy if exists barber_access_read_own on public.barber_access;
create policy barber_access_read_own
    on public.barber_access
    for select
    to authenticated
    using (user_id = auth.uid());

drop policy if exists services_manage_by_barber on public.services;
create policy services_manage_by_barber
    on public.services
    for all
    to authenticated
    using (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ))
    with check (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ));

drop policy if exists business_hours_manage_by_barber on public.business_hours;
create policy business_hours_manage_by_barber
    on public.business_hours
    for all
    to authenticated
    using (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ))
    with check (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ));

drop policy if exists appointments_read_by_barber on public.appointments;
create policy appointments_read_by_barber
    on public.appointments
    for select
    to authenticated
    using (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ));

drop policy if exists appointments_update_by_barber on public.appointments;
create policy appointments_update_by_barber
    on public.appointments
    for update
    to authenticated
    using (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ))
    with check (exists (
        select 1 from public.barber_access where user_id = auth.uid()
    ));

insert into public.services (name, duration_minutes)
values ('Cabelo', null), ('Barba', null)
on conflict (name) do nothing;

insert into public.business_hours (weekday, is_open, opens_at, closes_at)
values
    (0, false, null, null),
    (1, true, '08:00', '19:00'),
    (2, true, '08:00', '19:00'),
    (3, true, '08:00', '19:00'),
    (4, true, '08:00', '19:00'),
    (5, true, '08:00', '19:00'),
    (6, true, '08:00', '19:00')
on conflict (weekday) do nothing;
