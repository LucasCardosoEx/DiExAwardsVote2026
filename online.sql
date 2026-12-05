-- =====================================================================
--  QUEM ESTÁ ONLINE — rode uma vez no Supabase → SQL Editor → Run
--
--  Cada pessoa logada avisa a cada 30 s em qual página do site está.
--  Só o admin consegue LER essa lista; cada pessoa só grava a própria linha.
--  Pode rodar de novo sem problema.
-- =====================================================================

create table if not exists public.online (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  pagina   text not null default '',
  visto_em timestamptz not null default now()
);

-- O horário é sempre o do banco (ninguém finge estar online) e a página tem tamanho limitado
create or replace function public.online_carimbo()
returns trigger language plpgsql set search_path = public as $$
begin
  new.visto_em := now();
  new.pagina := left(coalesce(new.pagina, ''), 80);
  return new;
end;
$$;
drop trigger if exists online_carimbo on public.online;
create trigger online_carimbo before insert or update on public.online
  for each row execute function public.online_carimbo();

alter table public.online enable row level security;
drop policy if exists "admin ve online"     on public.online;
drop policy if exists "avisa que esta on"   on public.online;
drop policy if exists "atualiza que esta on" on public.online;

create policy "admin ve online"      on public.online for select to authenticated
  using (public.eh_admin());
create policy "avisa que esta on"    on public.online for insert to authenticated
  with check (auth.uid() = user_id);
-- o upsert precisa "enxergar" a própria linha para atualizar
create policy "atualiza que esta on" on public.online for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "ve a propria linha" on public.online;
create policy "ve a propria linha"   on public.online for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.online from anon;
revoke truncate, references, trigger, delete on public.online from authenticated;
grant select, insert, update on public.online to authenticated;

-- Conferência: deve mostrar 4 regras
select policyname, cmd from pg_policies where tablename = 'online' order by cmd;
