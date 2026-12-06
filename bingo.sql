-- =====================================================================
--  BinGEx — rode uma vez no Supabase → SQL Editor → Run (pode rodar de novo)
--
--  Regras (valem no banco, não dá para burlar pelo navegador):
--   - qualquer pessoa logada sugere (até 10 pendentes por vez, 60 letras),
--     só enquanto a votação estiver aberta
--   - só o admin aprova, recusa, coloca na cartela e marca o que aconteceu
--   - todo mundo vê a cartela e as sugestões, menos as que o admin ocultar
-- =====================================================================

create table if not exists public.bingo (
  id        bigint generated always as identity primary key,
  texto     text not null,
  autor     uuid references public.perfis(id) on delete set null default auth.uid(),
  status    text not null default 'pendente' check (status in ('pendente','aprovada','recusada')),
  posicao   int check (posicao between 0 and 24),
  marcada   boolean not null default false,
  oculta    boolean not null default false,
  contador  int not null default 0,
  criado_em timestamptz not null default now(),
  -- cada casa da cartela só tem um item; só item aprovado ocupa casa
  constraint bingo_casa_unica unique (posicao),
  constraint bingo_aprovada_tem_casa check ((status = 'aprovada') = (posicao is not null))
);

-- Ocultar: só o admin vê e muda (ajusta quem já tinha a tabela)
alter table public.bingo add column if not exists oculta boolean not null default false;
-- Contador de vezes que o acontecimento rolou (só o admin muda)
alter table public.bingo add column if not exists contador int not null default 0;
alter table public.bingo drop constraint if exists bingo_contador_check;
alter table public.bingo add constraint bingo_contador_check check (contador between 0 and 999);

-- Cartela com 25 casas (sem centro livre). Ajusta quem já tinha rodado a versão antiga.
alter table public.bingo drop constraint if exists bingo_posicao_check;
alter table public.bingo add constraint bingo_posicao_check check (posicao between 0 and 24);

-- Sugestão nova: quem sugeriu é sempre quem está logado, entra como pendente
create or replace function public.bingo_nova_sugestao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.texto := left(regexp_replace(trim(new.texto), '\s+', ' ', 'g'), 60);
  if length(new.texto) < 2 then raise exception 'Sugestão muito curta'; end if;
  if public.eh_admin() then
    -- o admin pode criar já com qualquer status (para ajustes)
    return new;
  end if;
  new.autor := auth.uid();
  new.status := 'pendente';
  new.posicao := null;
  new.marcada := false;
  new.oculta := false;
  new.contador := 0;
  new.criado_em := now();
  if (select count(*) from public.bingo where autor = auth.uid() and status = 'pendente') >= 10 then
    raise exception 'Limite de 10 sugestões esperando o admin';
  end if;
  return new;
end;
$$;
drop trigger if exists bingo_nova_sugestao on public.bingo;
create trigger bingo_nova_sugestao before insert on public.bingo
  for each row execute function public.bingo_nova_sugestao();

alter table public.bingo enable row level security;
drop policy if exists "bingo visivel"      on public.bingo;
drop policy if exists "sugere no bingo"    on public.bingo;
drop policy if exists "admin edita bingo"  on public.bingo;
drop policy if exists "admin apaga bingo"  on public.bingo;

-- o que estiver oculto só o admin enxerga (vale também pela API)
create policy "bingo visivel"     on public.bingo for select using (not oculta or public.eh_admin());
create policy "sugere no bingo"   on public.bingo for insert to authenticated
  with check (public.eh_admin() or (auth.uid() is not null and public.votacao_liberada()));
create policy "admin edita bingo" on public.bingo for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy "admin apaga bingo" on public.bingo for delete to authenticated
  using (public.eh_admin());

revoke all on public.bingo from anon;
grant select on public.bingo to anon, authenticated;
grant insert, update, delete on public.bingo to authenticated;
revoke truncate, references, trigger on public.bingo from authenticated;

-- tempo real (cartela atualiza na hora para todo mundo)
do $$ begin
  alter publication supabase_realtime add table public.bingo;
exception when duplicate_object then null; end $$;

-- quem não é admin vê só ONDE estão os itens ocultos (casa "?" e "Ocultado pelo admin"),
-- nunca o texto nem quem sugeriu
drop function if exists public.bingo_casas_ocultas();
create or replace function public.bingo_ocultas()
returns table (id bigint, status text, posicao int, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id, b.status, b.posicao, b.criado_em from public.bingo b
  where b.oculta and b.status in ('aprovada', 'recusada')
  order by b.criado_em;
$$;
revoke all on function public.bingo_ocultas() from public;
grant execute on function public.bingo_ocultas() to anon, authenticated;

-- avisa a API do Supabase que a tabela ganhou coluna nova
notify pgrst, 'reload schema';

-- Conferência: deve mostrar 4 regras
select policyname, cmd from pg_policies where tablename = 'bingo' order by cmd;
