create or replace function public.get_public_services()
returns table (
    service_id uuid,
    name text,
    description text,
    duration_minutes smallint,
    price_cents integer
)
language sql
stable
security definer
set search_path = ''
as $$
    select s.id, s.name, s.description, s.duration_minutes, s.price_cents
    from public.services as s
    where s.is_active
      and s.duration_minutes is not null
    order by s.name;
$$;

create or replace function public.get_available_slots(
    p_service_id uuid,
    p_date date
)
returns table (slot_time time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_duration smallint;
    v_is_open boolean;
    v_opens_at time;
    v_closes_at time;
    v_open_minute integer;
    v_close_minute integer;
begin
    if p_service_id is null or p_date is null then
        raise exception 'Serviço e data são obrigatórios.' using errcode = '22023';
    end if;

    if p_date < (now() at time zone 'America/Fortaleza')::date then
        return;
    end if;

    select s.duration_minutes
    into v_duration
    from public.services as s
    where s.id = p_service_id
      and s.is_active;

    if not found then
        raise exception 'Serviço indisponível.' using errcode = '22023';
    end if;

    if v_duration is null then
        raise exception 'A duração deste serviço ainda não foi configurada.' using errcode = '22023';
    end if;

    select h.is_open, h.opens_at, h.closes_at
    into v_is_open, v_opens_at, v_closes_at
    from public.business_hours as h
    where h.weekday = extract(dow from p_date)::smallint;

    if not found or v_is_open is distinct from true then
        return;
    end if;

    v_open_minute := extract(hour from v_opens_at)::integer * 60
        + extract(minute from v_opens_at)::integer;
    v_close_minute := extract(hour from v_closes_at)::integer * 60
        + extract(minute from v_closes_at)::integer;

    return query
    select (time '00:00' + make_interval(mins => candidate.minute_of_day))::time
    from generate_series(v_open_minute, v_close_minute - v_duration, 15)
        as candidate(minute_of_day)
    where (
        (
            p_date + (time '00:00' + make_interval(mins => candidate.minute_of_day))::time
        ) at time zone 'America/Fortaleza'
    ) > now()
    and not exists (
        select 1
        from public.appointments as a
        where a.status in ('pending', 'confirmed')
          and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(
              (
                  p_date + (time '00:00' + make_interval(mins => candidate.minute_of_day))::time
              ) at time zone 'America/Fortaleza',
              (
                  (
                      p_date + (time '00:00' + make_interval(mins => candidate.minute_of_day))::time
                  ) at time zone 'America/Fortaleza'
              ) + make_interval(mins => v_duration),
              '[)'
          )
    )
    order by candidate.minute_of_day;
end;
$$;

create or replace function public.create_appointment(
    p_service_id uuid,
    p_customer_name text,
    p_customer_phone text,
    p_date date,
    p_time time
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_duration smallint;
    v_is_open boolean;
    v_opens_at time;
    v_closes_at time;
    v_starts_at timestamptz;
    v_ends_at timestamptz;
    v_appointment_id uuid;
begin
    p_customer_name := btrim(p_customer_name);
    p_customer_phone := btrim(p_customer_phone);

    if p_service_id is null or p_date is null or p_time is null then
        raise exception 'Serviço, data e horário são obrigatórios.' using errcode = '22023';
    end if;

    if p_customer_name is null or length(p_customer_name) not between 2 and 100 then
        raise exception 'Informe um nome entre 2 e 100 caracteres.' using errcode = '22023';
    end if;

    if p_customer_phone is null or length(p_customer_phone) not between 8 and 24 then
        raise exception 'Informe um telefone válido.' using errcode = '22023';
    end if;

    if p_date < (now() at time zone 'America/Fortaleza')::date then
        raise exception 'Escolha uma data futura.' using errcode = '22023';
    end if;

    select s.duration_minutes
    into v_duration
    from public.services as s
    where s.id = p_service_id
      and s.is_active;

    if not found then
        raise exception 'Serviço indisponível.' using errcode = '22023';
    end if;

    if v_duration is null then
        raise exception 'A duração deste serviço ainda não foi configurada.' using errcode = '22023';
    end if;

    select h.is_open, h.opens_at, h.closes_at
    into v_is_open, v_opens_at, v_closes_at
    from public.business_hours as h
    where h.weekday = extract(dow from p_date)::smallint;

    if not found or v_is_open is distinct from true then
        raise exception 'A barbearia não atende nesta data.' using errcode = '22023';
    end if;

    if p_time < v_opens_at
       or p_time >= v_closes_at
       or extract(hour from p_time)::integer * 60
            + extract(minute from p_time)::integer
            + v_duration
            > extract(hour from v_closes_at)::integer * 60
                + extract(minute from v_closes_at)::integer then
        raise exception 'Horário fora do expediente.' using errcode = '22023';
    end if;

    if extract(second from p_time) <> 0 then
        raise exception 'Escolha um horário sem segundos.' using errcode = '22023';
    end if;

    if mod(
        (extract(epoch from (p_time - v_opens_at)) / 60)::integer,
        15
    ) <> 0 then
        raise exception 'Escolha um horário disponível em intervalos de 15 minutos.' using errcode = '22023';
    end if;

    v_starts_at := (p_date + p_time) at time zone 'America/Fortaleza';
    v_ends_at := v_starts_at + make_interval(mins => v_duration);

    if v_starts_at <= now() then
        raise exception 'Escolha um horário futuro.' using errcode = '22023';
    end if;

    insert into public.appointments (
        service_id,
        customer_name,
        customer_phone,
        starts_at,
        ends_at,
        status
    )
    values (
        p_service_id,
        p_customer_name,
        p_customer_phone,
        v_starts_at,
        v_ends_at,
        'pending'
    )
    returning id into v_appointment_id;

    return v_appointment_id;
end;
$$;

revoke all on function public.get_public_services() from public;
revoke all on function public.get_available_slots(uuid, date) from public;
revoke all on function public.create_appointment(uuid, text, text, date, time) from public;

grant execute on function public.get_public_services() to anon, authenticated;
grant execute on function public.get_available_slots(uuid, date) to anon, authenticated;
grant execute on function public.create_appointment(uuid, text, text, date, time) to anon, authenticated;
