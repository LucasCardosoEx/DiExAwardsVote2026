-- =====================================================================
--  VERIFICAÇÃO DE SEGURANÇA — DiEx Awards (SÓ LEITURA: não altera nada)
--  Supabase → SQL Editor → New query → cole tudo.
--  O editor só mostra o resultado da ÚLTIMA consulta, então rode um bloco
--  por vez: selecione o bloco com o mouse e aperte Run (ou Ctrl+Enter).
--  Me mande um print de cada resultado.
-- =====================================================================

-- 1) Por onde as contas entraram. O certo é aparecer só "discord".
--    Se aparecer "email", "phone" ou "anonymous", alguém criou conta sem Discord.
select coalesce(raw_app_meta_data->>'provider', '?') as login_por, count(*) as contas
from auth.users group by 1 order by 2 desc;

-- 2) Quem é admin. O certo é UMA linha só, com o seu nick.
select a.user_id, p.nick, u.raw_user_meta_data->>'full_name' as nome_no_discord
from public.admins a
left join public.perfis p on p.id = a.user_id
left join auth.users u on u.id = a.user_id;

-- 3) Nick ou foto diferentes do Discord (alguém editou o próprio perfil por fora do site).
--    O certo é voltar vazio. (Depois do seguranca.sql, isso nem é mais possível.)
with d as (
  select u.id,
         coalesce(nullif(trim(u.raw_user_meta_data->'custom_claims'->>'global_name'), ''),
                  nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
                  nullif(trim(u.raw_user_meta_data->>'name'), ''),
                  nullif(trim(u.raw_user_meta_data->>'user_name'), ''), 'Sem nome') as nick_no_discord
  from auth.users u
)
select p.id, p.nick as nick_no_site, d.nick_no_discord, p.avatar
from public.perfis p join d on d.id = p.id
where p.nick is distinct from left(d.nick_no_discord, 40)
   or (p.avatar is not null and p.avatar not like 'https://cdn.discordapp.com/%');

-- 4) Nicks repetidos (possível perfil se passando por outro). O certo é voltar vazio.
select lower(nick) as nick, count(*) from public.perfis group by 1 having count(*) > 1;

-- 5) Votos inválidos (categoria ou indicado que não existe no site). O certo é voltar vazio.
with validos(categoria, indicado) as (values
  ('goty','007-first-light'),
  ('goty','control-resonant'),
  ('goty','gta6'),
  ('goty','phantom-blade-zero'),
  ('goty','re-requiem'),
  ('goty','zelda-oot'),
  ('direcao','control-resonant'),
  ('direcao','gta6'),
  ('direcao','phantom-blade-zero'),
  ('direcao','pragmata'),
  ('direcao','re-requiem'),
  ('narrativa','007-first-light'),
  ('narrativa','control-resonant'),
  ('narrativa','gta6'),
  ('narrativa','re-requiem'),
  ('narrativa','blood-of-dawnwalker'),
  ('arte','control-resonant'),
  ('arte','gta6'),
  ('arte','mouse-pi-for-hire'),
  ('arte','phantom-blade-zero'),
  ('arte','zelda-oot'),
  ('trilha','ace-combat-8'),
  ('trilha','gta6'),
  ('trilha','mixtape'),
  ('trilha','phantom-blade-zero'),
  ('trilha','zelda-oot'),
  ('audio','ace-combat-8'),
  ('audio','control-resonant'),
  ('audio','gta6'),
  ('audio','re-requiem'),
  ('audio','star-wars-galactic-racer'),
  ('performance','angela-santalbano'),
  ('performance','liam-mcintyre'),
  ('performance','manni-perez'),
  ('performance','patrick-gibson'),
  ('performance','rahul-kohli'),
  ('impacto','big-walk'),
  ('impacto','cairn'),
  ('impacto','forever-ago'),
  ('impacto','lis-reunion'),
  ('impacto','lilys-world-xd'),
  ('impacto','mixtape'),
  ('acessibilidade','ac-black-flag-resynced'),
  ('acessibilidade','forza-horizon-6'),
  ('acessibilidade','gears-e-day'),
  ('acessibilidade','wolverine'),
  ('acessibilidade','rhythm-heaven-groove'),
  ('continuo','arc-raiders'),
  ('continuo','ffxiv'),
  ('continuo','fortnite'),
  ('continuo','no-mans-sky'),
  ('continuo','witcher-3'),
  ('comunidade','crimson-desert'),
  ('comunidade','helldivers-2'),
  ('comunidade','no-mans-sky'),
  ('comunidade','witcher-3'),
  ('comunidade','warframe'),
  ('independente','big-walk'),
  ('independente','cairn'),
  ('independente','denshattack'),
  ('independente','mewgenics'),
  ('independente','mina-the-hollower'),
  ('indie-estreia','dressmaker'),
  ('indie-estreia','esoteric-ebb'),
  ('indie-estreia','orbitals'),
  ('indie-estreia','replaced'),
  ('indie-estreia','silver-pines'),
  ('mobile','arknights-endfield'),
  ('mobile','mh-outlanders'),
  ('mobile','neverness-to-everness'),
  ('mobile','pokemon-champions'),
  ('mobile','where-winds-meet'),
  ('vr-ar','forefront'),
  ('vr-ar','into-the-radius-2'),
  ('vr-ar','little-nightmares-vr'),
  ('vr-ar','tmnt-empire-city'),
  ('vr-ar','thief-vr'),
  ('acao','ace-combat-8'),
  ('acao','gears-e-day'),
  ('acao','onimusha'),
  ('acao','phantom-blade-zero'),
  ('acao','saros'),
  ('acao-aventura','007-first-light'),
  ('acao-aventura','control-resonant'),
  ('acao-aventura','gta6'),
  ('acao-aventura','pragmata'),
  ('acao-aventura','re-requiem'),
  ('acao-aventura','zelda-oot'),
  ('rpg','ff-resonance'),
  ('rpg','fire-emblem-fortunes-weave'),
  ('rpg','mh-stories-3'),
  ('rpg','blood-of-dawnwalker'),
  ('rpg','trails-in-the-sky-2nd'),
  ('luta','2xko'),
  ('luta','avatar-fighting'),
  ('luta','invincible-vs'),
  ('luta','marvel-tokon'),
  ('luta','mha-alls-justice'),
  ('familia','big-walk'),
  ('familia','lego-batman'),
  ('familia','switch-sports-resort'),
  ('familia','pokemon-pokopia'),
  ('familia','yoshi-mysterious-book'),
  ('simulacao','mewgenics'),
  ('simulacao','planet-zoo-2'),
  ('simulacao','pokemon-pokopia'),
  ('simulacao','slay-the-spire-2'),
  ('simulacao','star-wars-zero-company'),
  ('esportes-corrida','ea-fc-27'),
  ('esportes-corrida','forza-horizon-6'),
  ('esportes-corrida','switch-sports-resort'),
  ('esportes-corrida','screamer'),
  ('esportes-corrida','star-wars-galactic-racer'),
  ('multiplayer','big-walk'),
  ('multiplayer','cod-mw4'),
  ('multiplayer','gears-e-day'),
  ('multiplayer','marathon'),
  ('multiplayer','meccha-chameleon'),
  ('multiplayer','orbitals'),
  ('adaptacao','cyberpunk-edgerunners-2'),
  ('adaptacao','fallout-s2'),
  ('adaptacao','mortal-kombat-2'),
  ('adaptacao','resident-evil-filme'),
  ('adaptacao','super-mario-galaxy-movie'),
  ('criacao-usuario','dream-of-silence'),
  ('criacao-usuario','create-aeronautics'),
  ('criacao-usuario','nopixel-v'),
  ('criacao-usuario','star-wars-droid-tycoon'),
  ('criacao-usuario','ttk'),
  ('criador','cdawg'),
  ('criador','cellbit'),
  ('criador','ishowspeed'),
  ('criador','lilsimsie'),
  ('criador','ohnepixel'),
  ('atleta','chovy'),
  ('atleta','donk'),
  ('atleta','erde'),
  ('atleta','yatoro'),
  ('atleta','zywoo'),
  ('jogo-esports','cs2'),
  ('jogo-esports','dota2'),
  ('jogo-esports','lol'),
  ('jogo-esports','mlbb'),
  ('jogo-esports','valorant'),
  ('esports','geng'),
  ('esports','loud'),
  ('esports','falcs2'),
  ('esports','falrl'),
  ('esports','spirit'),
  ('esports','vitality'),
  ('aguardado','fable'),
  ('aguardado','ff7r3'),
  ('aguardado','gowl'),
  ('aguardado','rev'),
  ('aguardado','tw4')
)
select v.* from public.votos v
left join validos x on x.categoria = v.categoria and x.indicado = v.indicado
where x.categoria is null;

-- 6) Tabelas com a segurança (RLS) DESLIGADA. O certo é voltar vazio.
select tablename from pg_tables
where schemaname = 'public'
  and tablename in ('perfis','votos','admins','controle','vencedores')
  and not rowsecurity;

-- 7) Todas as regras de acesso, para conferência.
select tablename as tabela, policyname as regra, cmd as acao, roles as quem,
       qual as condicao, with_check as condicao_escrita
from pg_policies where schemaname = 'public' order by tablename, cmd;

-- 8) Permissões perigosas para quem usa o site (anon e logados). O certo é voltar vazio.
select grantee, table_name, privilege_type from information_schema.role_table_grants
where grantee in ('anon','authenticated') and table_schema = 'public'
  and (grantee = 'anon' or privilege_type = 'TRUNCATE')
  and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');

-- 9) Estado atual da votação.
select votacao_aberta, encerra_em, now() as agora, public.votacao_liberada() as liberada
from public.controle;
