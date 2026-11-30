-- =====================================================================
--  CORREÇÕES DE SEGURANÇA — DiEx Awards
--  Supabase → SQL Editor → New query → cole TUDO → Run (de uma vez só).
--
--  O que faz:
--   1) Nick e foto passam a vir SEMPRE do Discord (o banco ignora o que o
--      navegador mandar). Foto só é aceita se for do servidor do Discord.
--   2) Só aceita votos (e vencedores) em categorias/indicados que existem.
--   3) Tira a permissão de TRUNCATE (apagar tabela inteira) de todo mundo.
--   4) Garante que o único admin é você, pelo seu ID (não pelo nick).
--
--  Não apaga nenhum voto, perfil ou vencedor. Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Nick e foto direto do Discord
-- ---------------------------------------------------------------------
-- Mesma ordem que o site usa, pulando campos vazios.
create or replace function public.preencher_perfil_do_discord()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
  foto text;
begin
  select raw_user_meta_data into m from auth.users where id = new.id;
  m := coalesce(m, '{}'::jsonb);

  new.nick := left(coalesce(
    nullif(trim(m->'custom_claims'->>'global_name'), ''),
    nullif(trim(m->>'full_name'), ''),
    nullif(trim(m->>'name'), ''),
    nullif(trim(m->>'user_name'), ''),
    'Sem nome'), 40);

  foto := nullif(trim(m->>'avatar_url'), '');
  new.avatar := case when foto like 'https://cdn.discordapp.com/%' then foto else null end;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists perfil_do_discord on public.perfis;
create trigger perfil_do_discord
  before insert or update on public.perfis
  for each row execute function public.preencher_perfil_do_discord();

-- Ressincroniza quem já está cadastrado
update public.perfis set atualizado_em = now();

-- ---------------------------------------------------------------------
-- 2) Só votos válidos
-- ---------------------------------------------------------------------
create table if not exists public.indicados_validos (
  categoria text not null,
  indicado  text not null,
  primary key (categoria, indicado)
);
alter table public.indicados_validos enable row level security;
drop policy if exists "indicados visiveis" on public.indicados_validos;
create policy "indicados visiveis" on public.indicados_validos for select using (true);
grant select on public.indicados_validos to anon, authenticated;

-- Lista igual à do js/config.js (30 categorias)
insert into public.indicados_validos (categoria, indicado) values
  ('goty', '007-first-light'),
  ('goty', 'control-resonant'),
  ('goty', 'gta6'),
  ('goty', 'phantom-blade-zero'),
  ('goty', 're-requiem'),
  ('goty', 'zelda-oot'),
  ('direcao', 'control-resonant'),
  ('direcao', 'gta6'),
  ('direcao', 'phantom-blade-zero'),
  ('direcao', 'pragmata'),
  ('direcao', 're-requiem'),
  ('narrativa', '007-first-light'),
  ('narrativa', 'control-resonant'),
  ('narrativa', 'gta6'),
  ('narrativa', 're-requiem'),
  ('narrativa', 'blood-of-dawnwalker'),
  ('arte', 'control-resonant'),
  ('arte', 'gta6'),
  ('arte', 'mouse-pi-for-hire'),
  ('arte', 'phantom-blade-zero'),
  ('arte', 'zelda-oot'),
  ('trilha', 'ace-combat-8'),
  ('trilha', 'gta6'),
  ('trilha', 'mixtape'),
  ('trilha', 'phantom-blade-zero'),
  ('trilha', 'zelda-oot'),
  ('audio', 'ace-combat-8'),
  ('audio', 'control-resonant'),
  ('audio', 'gta6'),
  ('audio', 're-requiem'),
  ('audio', 'star-wars-galactic-racer'),
  ('performance', 'angela-santalbano'),
  ('performance', 'liam-mcintyre'),
  ('performance', 'manni-perez'),
  ('performance', 'patrick-gibson'),
  ('performance', 'rahul-kohli'),
  ('impacto', 'big-walk'),
  ('impacto', 'cairn'),
  ('impacto', 'forever-ago'),
  ('impacto', 'lis-reunion'),
  ('impacto', 'lilys-world-xd'),
  ('impacto', 'mixtape'),
  ('acessibilidade', 'ac-black-flag-resynced'),
  ('acessibilidade', 'forza-horizon-6'),
  ('acessibilidade', 'gears-e-day'),
  ('acessibilidade', 'wolverine'),
  ('acessibilidade', 'rhythm-heaven-groove'),
  ('continuo', 'arc-raiders'),
  ('continuo', 'ffxiv'),
  ('continuo', 'fortnite'),
  ('continuo', 'no-mans-sky'),
  ('continuo', 'witcher-3'),
  ('comunidade', 'crimson-desert'),
  ('comunidade', 'helldivers-2'),
  ('comunidade', 'no-mans-sky'),
  ('comunidade', 'witcher-3'),
  ('comunidade', 'warframe'),
  ('independente', 'big-walk'),
  ('independente', 'cairn'),
  ('independente', 'denshattack'),
  ('independente', 'mewgenics'),
  ('independente', 'mina-the-hollower'),
  ('indie-estreia', 'dressmaker'),
  ('indie-estreia', 'esoteric-ebb'),
  ('indie-estreia', 'orbitals'),
  ('indie-estreia', 'replaced'),
  ('indie-estreia', 'silver-pines'),
  ('mobile', 'arknights-endfield'),
  ('mobile', 'mh-outlanders'),
  ('mobile', 'neverness-to-everness'),
  ('mobile', 'pokemon-champions'),
  ('mobile', 'where-winds-meet'),
  ('vr-ar', 'forefront'),
  ('vr-ar', 'into-the-radius-2'),
  ('vr-ar', 'little-nightmares-vr'),
  ('vr-ar', 'tmnt-empire-city'),
  ('vr-ar', 'thief-vr'),
  ('acao', 'ace-combat-8'),
  ('acao', 'gears-e-day'),
  ('acao', 'onimusha'),
  ('acao', 'phantom-blade-zero'),
  ('acao', 'saros'),
  ('acao-aventura', '007-first-light'),
  ('acao-aventura', 'control-resonant'),
  ('acao-aventura', 'gta6'),
  ('acao-aventura', 'pragmata'),
  ('acao-aventura', 're-requiem'),
  ('acao-aventura', 'zelda-oot'),
  ('rpg', 'ff-resonance'),
  ('rpg', 'fire-emblem-fortunes-weave'),
  ('rpg', 'mh-stories-3'),
  ('rpg', 'blood-of-dawnwalker'),
  ('rpg', 'trails-in-the-sky-2nd'),
  ('luta', '2xko'),
  ('luta', 'avatar-fighting'),
  ('luta', 'invincible-vs'),
  ('luta', 'marvel-tokon'),
  ('luta', 'mha-alls-justice'),
  ('familia', 'big-walk'),
  ('familia', 'lego-batman'),
  ('familia', 'switch-sports-resort'),
  ('familia', 'pokemon-pokopia'),
  ('familia', 'yoshi-mysterious-book'),
  ('simulacao', 'mewgenics'),
  ('simulacao', 'planet-zoo-2'),
  ('simulacao', 'pokemon-pokopia'),
  ('simulacao', 'slay-the-spire-2'),
  ('simulacao', 'star-wars-zero-company'),
  ('esportes-corrida', 'ea-fc-27'),
  ('esportes-corrida', 'forza-horizon-6'),
  ('esportes-corrida', 'switch-sports-resort'),
  ('esportes-corrida', 'screamer'),
  ('esportes-corrida', 'star-wars-galactic-racer'),
  ('multiplayer', 'big-walk'),
  ('multiplayer', 'cod-mw4'),
  ('multiplayer', 'gears-e-day'),
  ('multiplayer', 'marathon'),
  ('multiplayer', 'meccha-chameleon'),
  ('multiplayer', 'orbitals'),
  ('adaptacao', 'cyberpunk-edgerunners-2'),
  ('adaptacao', 'fallout-s2'),
  ('adaptacao', 'mortal-kombat-2'),
  ('adaptacao', 'resident-evil-filme'),
  ('adaptacao', 'super-mario-galaxy-movie'),
  ('criacao-usuario', 'dream-of-silence'),
  ('criacao-usuario', 'create-aeronautics'),
  ('criacao-usuario', 'nopixel-v'),
  ('criacao-usuario', 'star-wars-droid-tycoon'),
  ('criacao-usuario', 'ttk'),
  ('criador', 'cdawg'),
  ('criador', 'cellbit'),
  ('criador', 'ishowspeed'),
  ('criador', 'lilsimsie'),
  ('criador', 'ohnepixel'),
  ('atleta', 'chovy'),
  ('atleta', 'donk'),
  ('atleta', 'erde'),
  ('atleta', 'yatoro'),
  ('atleta', 'zywoo'),
  ('jogo-esports', 'cs2'),
  ('jogo-esports', 'dota2'),
  ('jogo-esports', 'lol'),
  ('jogo-esports', 'mlbb'),
  ('jogo-esports', 'valorant'),
  ('esports', 'geng'),
  ('esports', 'loud'),
  ('esports', 'falcs2'),
  ('esports', 'falrl'),
  ('esports', 'spirit'),
  ('esports', 'vitality'),
  ('aguardado', 'fable'),
  ('aguardado', 'ff7r3'),
  ('aguardado', 'gowl'),
  ('aguardado', 'rev'),
  ('aguardado', 'tw4')
on conflict do nothing;

alter table public.votos drop constraint if exists votos_indicado_valido;
alter table public.votos add constraint votos_indicado_valido
  foreign key (categoria, indicado) references public.indicados_validos (categoria, indicado);

alter table public.vencedores drop constraint if exists vencedores_indicado_valido;
alter table public.vencedores add constraint vencedores_indicado_valido
  foreign key (categoria, indicado) references public.indicados_validos (categoria, indicado);

-- ---------------------------------------------------------------------
-- 3) Ninguém pelo site pode apagar uma tabela inteira, e visitantes sem login não gravam nada
-- ---------------------------------------------------------------------
revoke truncate, references, trigger
  on public.perfis, public.votos, public.admins, public.controle,
     public.vencedores, public.indicados_validos
  from anon, authenticated;

-- Quem não está logado nunca precisa gravar nada
revoke insert, update, delete
  on public.perfis, public.votos, public.admins, public.controle,
     public.vencedores, public.indicados_validos
  from anon;

-- ---------------------------------------------------------------------
-- 4) Admin preso ao seu ID
-- ---------------------------------------------------------------------
delete from public.admins where user_id <> 'dbd6c159-67ab-4a8a-9227-2ac25bc2997c';
insert into public.admins (user_id) values ('dbd6c159-67ab-4a8a-9227-2ac25bc2997c') on conflict do nothing;

-- ---------------------------------------------------------------------
-- Conferência (aparece no resultado). O certo é:
--   admins = 1 | indicados_validos = 155 | perfis_fora_do_discord = 0 | truncate_sobrando = 0
-- ---------------------------------------------------------------------
select
  (select count(*) from public.admins) as admins,
  (select count(*) from public.indicados_validos) as indicados_validos,
  (select count(*) from public.perfis where avatar is not null and avatar not like 'https://cdn.discordapp.com/%') as perfis_fora_do_discord,
  (select count(*) from information_schema.role_table_grants
     where grantee in ('anon','authenticated') and table_schema = 'public'
       and privilege_type = 'TRUNCATE') as truncate_sobrando;
