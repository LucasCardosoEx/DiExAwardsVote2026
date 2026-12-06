-- =====================================================================
--  DiEx Awards → avisos no Discord (webhook)
--
--  O que faz:
--   • Anuncia no canal cada vencedor que você define no Admin
--     (quem acertou, mais votado no DiEx e placar de acertos)
--   • Lembrete todo dia ao meio-dia: dias que faltam e quem ainda não votou em tudo
--   • Aviso de "última hora" 1h antes da votação fechar
--   • BinGEx: cada casa marcada, cada linha fechada e cartela completa
--   • BinGEx: contador (+1) — junta cliques seguidos numa mensagem só
--   • Votação encerrada, show começando e resumo final (pódio)
--   • Zebra: vencedor em que ninguém do DiEx votou
--   • Relatórios em imagem postados pelo site (com trava anti-spam)
--
--  Postagens de relatório:
--    Pausar para todo mundo (menos você):  update diex_bot.ajustes set postagem_aberta = false;
--    Liberar de novo:                       update diex_bot.ajustes set postagem_aberta = true;
--    Bloquear uma pessoa:  insert into diex_bot.bloqueados (user_id) select id from public.perfis where nick = 'NICK';
--    Desbloquear:          delete from diex_bot.bloqueados where user_id = (select id from public.perfis where nick = 'NICK');
--
--  Pode rodar de novo quantas vezes quiser (não apaga nada).
--
--  O LINK DO WEBHOOK NÃO FICA NESTE ARQUIVO. Depois de rodar este SQL,
--  rode SEPARADO, numa query nova (e não salve essa query):
--
--    select vault.create_secret('COLE_O_LINK_DO_WEBHOOK_AQUI', 'diex_discord_webhook');
--
--  Para trocar o link depois:
--    select vault.update_secret(
--      (select id from vault.secrets where name = 'diex_discord_webhook'),
--      'NOVO_LINK');
--
--  Testar (manda uma mensagem de teste no canal):
--    select diex_bot.testar();
--
--  Desligar tudo sem apagar:   update diex_bot.ajustes set ligado = false;
--  Religar:                    update diex_bot.ajustes set ligado = true;
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- schema privado: não aparece na API do site e ninguém de fora consegue chamar
create schema if not exists diex_bot;
revoke all on schema diex_bot from public;
do $$ begin
  revoke all on schema diex_bot from anon, authenticated;
exception when undefined_object then null; end $$;

create table if not exists diex_bot.ajustes (
  id            int primary key default 1 check (id = 1),
  site          text not null,
  evento_inicio timestamptz not null,
  ligado        boolean not null default true
);
alter table diex_bot.ajustes add column if not exists evento_link text;
alter table diex_bot.ajustes add column if not exists storage_url text;
alter table diex_bot.ajustes add column if not exists postagem_aberta boolean not null default true;
insert into diex_bot.ajustes (id, site, evento_inicio, evento_link, storage_url)
values (1, 'https://lucascardosoex.github.io/DiExAwardsVote2026/', '2026-12-10T21:30:00-03:00', 'https://discord.gg/3CuZ8WCjx?event=1573434513621651496', 'https://cdytztyfuyrztnokltrt.supabase.co/storage/v1/object/public/diex-relatorios/')
on conflict (id) do update set site = excluded.site, evento_inicio = excluded.evento_inicio,
  evento_link = excluded.evento_link, storage_url = excluded.storage_url;

-- nomes bonitos das categorias e indicados (copiados do config.js)
create table if not exists diex_bot.categorias (
  id    text primary key,
  nome  text not null,
  ordem int not null
);
create table if not exists diex_bot.indicados (
  categoria text not null,
  indicado  text not null,
  titulo    text not null,
  imagem    text,
  primary key (categoria, indicado)
);
delete from diex_bot.categorias;
delete from diex_bot.indicados;
insert into diex_bot.categorias (id, nome, ordem) values
  ('goty', 'Jogo do Ano', 1),
  ('direcao', 'Melhor Direção', 2),
  ('narrativa', 'Melhor Narrativa', 3),
  ('arte', 'Melhor Direção de Arte', 4),
  ('trilha', 'Melhor Trilha Sonora e Música', 5),
  ('audio', 'Melhor Design de Áudio', 6),
  ('performance', 'Melhor Performance', 7),
  ('impacto', 'Jogos de Impacto', 8),
  ('acessibilidade', 'Inovação em Acessibilidade', 9),
  ('continuo', 'Melhor Jogo Contínuo', 10),
  ('comunidade', 'Melhor Suporte à Comunidade', 11),
  ('independente', 'Melhor Jogo Independente', 12),
  ('indie-estreia', 'Melhor Jogo Independente de Estreia', 13),
  ('mobile', 'Melhor Jogo Mobile', 14),
  ('vr-ar', 'Melhor Jogo VR / AR', 15),
  ('acao', 'Melhor Jogo de Ação', 16),
  ('acao-aventura', 'Melhor Jogo de Ação / Aventura', 17),
  ('rpg', 'Melhor RPG', 18),
  ('luta', 'Melhor Jogo de Luta', 19),
  ('familia', 'Melhor Jogo para a Família', 20),
  ('simulacao', 'Melhor Jogo de Simulação / Estratégia', 21),
  ('esportes-corrida', 'Melhor Jogo de Esportes / Corrida', 22),
  ('multiplayer', 'Melhor Jogo Multiplayer', 23),
  ('adaptacao', 'Melhor Adaptação', 24),
  ('criacao-usuario', 'Melhor Criação de Usuário', 25),
  ('criador', 'Criador de Conteúdo do Ano', 26),
  ('atleta', 'Melhor Atleta de Esports', 27),
  ('jogo-esports', 'Melhor Jogo de Esports', 28),
  ('esports', 'Melhor Time de Esports', 29),
  ('aguardado', 'Jogo Mais Aguardado', 30);
insert into diex_bot.indicados (categoria, indicado, titulo, imagem) values
  ('goty', '007-first-light', '007 First Light', 'img/007-first-light.webp'),
  ('goty', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('goty', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('goty', 'phantom-blade-zero', 'Phantom Blade Zero', 'img/phantom-blade-zero.webp'),
  ('goty', 're-requiem', 'Resident Evil Requiem', 'img/re-requiem.webp'),
  ('goty', 'zelda-oot', 'The Legend of Zelda: Ocarina of Time', 'img/zelda-oot.webp'),
  ('direcao', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('direcao', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('direcao', 'phantom-blade-zero', 'Phantom Blade Zero', 'img/phantom-blade-zero.webp'),
  ('direcao', 'pragmata', 'Pragmata', 'img/pragmata.webp'),
  ('direcao', 're-requiem', 'Resident Evil Requiem', 'img/re-requiem.webp'),
  ('narrativa', '007-first-light', '007 First Light', 'img/007-first-light.webp'),
  ('narrativa', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('narrativa', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('narrativa', 're-requiem', 'Resident Evil Requiem', 'img/re-requiem.webp'),
  ('narrativa', 'blood-of-dawnwalker', 'The Blood of Dawnwalker', 'img/blood-of-dawnwalker.webp'),
  ('arte', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('arte', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('arte', 'mouse-pi-for-hire', 'Mouse: P.I. for Hire', 'img/mouse-pi-for-hire.webp'),
  ('arte', 'phantom-blade-zero', 'Phantom Blade Zero', 'img/phantom-blade-zero.webp'),
  ('arte', 'zelda-oot', 'The Legend of Zelda: Ocarina of Time', 'img/zelda-oot.webp'),
  ('trilha', 'ace-combat-8', 'Ace Combat 8: Wings of Theve', 'img/ace-combat-8.webp'),
  ('trilha', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('trilha', 'mixtape', 'Mixtape', 'img/mixtape.webp'),
  ('trilha', 'phantom-blade-zero', 'Phantom Blade Zero', 'img/phantom-blade-zero.webp'),
  ('trilha', 'zelda-oot', 'The Legend of Zelda: Ocarina of Time', 'img/zelda-oot.webp'),
  ('audio', 'ace-combat-8', 'Ace Combat 8: Wings of Theve', 'img/ace-combat-8.webp'),
  ('audio', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('audio', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('audio', 're-requiem', 'Resident Evil Requiem', 'img/re-requiem.webp'),
  ('audio', 'star-wars-galactic-racer', 'Star Wars: Galactic Racer', 'img/star-wars-galactic-racer.webp'),
  ('performance', 'angela-santalbano', 'Angela Sant''Albano', 'img/angela-santalbano.webp'),
  ('performance', 'liam-mcintyre', 'Liam McIntyre', 'img/liam-mcintyre.webp'),
  ('performance', 'manni-perez', 'Manni L. Perez', 'img/manni-perez.webp'),
  ('performance', 'patrick-gibson', 'Patrick Gibson', 'img/patrick-gibson.webp'),
  ('performance', 'rahul-kohli', 'Rahul Kohli', 'img/rahul-kohli.webp'),
  ('impacto', 'big-walk', 'Big Walk', 'img/big-walk.webp'),
  ('impacto', 'cairn', 'Cairn', 'img/cairn.webp'),
  ('impacto', 'forever-ago', 'Forever Ago', 'img/forever-ago.webp'),
  ('impacto', 'lis-reunion', 'Life is Strange: Reunion', 'img/lis-reunion.webp'),
  ('impacto', 'lilys-world-xd', 'Lily''s World XD', 'img/lilys-world-xd.webp'),
  ('impacto', 'mixtape', 'Mixtape', 'img/mixtape.webp'),
  ('acessibilidade', 'ac-black-flag-resynced', 'Assassin''s Creed Black Flag Resynced', 'img/ac-black-flag-resynced.webp'),
  ('acessibilidade', 'forza-horizon-6', 'Forza Horizon 6', 'img/forza-horizon-6.webp'),
  ('acessibilidade', 'gears-e-day', 'Gears of War: E-Day', 'img/gears-e-day.webp'),
  ('acessibilidade', 'wolverine', 'Marvel''s Wolverine', 'img/wolverine.webp'),
  ('acessibilidade', 'rhythm-heaven-groove', 'Rhythm Heaven Groove', 'img/rhythm-heaven-groove.webp'),
  ('continuo', 'arc-raiders', 'Arc Raiders', 'img/arc-raiders.webp'),
  ('continuo', 'ffxiv', 'Final Fantasy XIV', 'img/ffxiv.webp'),
  ('continuo', 'fortnite', 'Fortnite', 'img/fortnite.webp'),
  ('continuo', 'no-mans-sky', 'No Man''s Sky', 'img/no-mans-sky.webp'),
  ('continuo', 'witcher-3', 'The Witcher 3: Wild Hunt', 'img/witcher-3.webp'),
  ('comunidade', 'crimson-desert', 'Crimson Desert', 'img/crimson-desert.webp'),
  ('comunidade', 'helldivers-2', 'Helldivers 2', 'img/helldivers-2.webp'),
  ('comunidade', 'no-mans-sky', 'No Man''s Sky', 'img/no-mans-sky.webp'),
  ('comunidade', 'witcher-3', 'The Witcher 3: Wild Hunt', 'img/witcher-3.webp'),
  ('comunidade', 'warframe', 'Warframe', 'img/warframe.webp'),
  ('independente', 'big-walk', 'Big Walk', 'img/big-walk.webp'),
  ('independente', 'cairn', 'Cairn', 'img/cairn.webp'),
  ('independente', 'denshattack', 'Denshattack!', 'img/denshattack.webp'),
  ('independente', 'mewgenics', 'Mewgenics', 'img/mewgenics.webp'),
  ('independente', 'mina-the-hollower', 'Mina the Hollower', 'img/mina-the-hollower.webp'),
  ('indie-estreia', 'dressmaker', 'Dressmaker', 'img/dressmaker.webp'),
  ('indie-estreia', 'esoteric-ebb', 'Esoteric Ebb', 'img/esoteric-ebb.webp'),
  ('indie-estreia', 'orbitals', 'Orbitals', 'img/orbitals.webp'),
  ('indie-estreia', 'replaced', 'Replaced', 'img/replaced.webp'),
  ('indie-estreia', 'silver-pines', 'Silver Pines', 'img/silver-pines.webp'),
  ('mobile', 'arknights-endfield', 'Arknights: Endfield', 'img/arknights-endfield.webp'),
  ('mobile', 'mh-outlanders', 'Monster Hunter Outlanders', 'img/mh-outlanders.webp'),
  ('mobile', 'neverness-to-everness', 'Neverness to Everness', 'img/neverness-to-everness.webp'),
  ('mobile', 'pokemon-champions', 'Pokémon Champions', 'img/pokemon-champions.webp'),
  ('mobile', 'where-winds-meet', 'Where Winds Meet', 'img/where-winds-meet.webp'),
  ('vr-ar', 'forefront', 'Forefront', 'img/forefront.webp'),
  ('vr-ar', 'into-the-radius-2', 'Into the Radius 2', 'img/into-the-radius-2.webp'),
  ('vr-ar', 'little-nightmares-vr', 'Little Nightmares VR: Altered Echoes', 'img/little-nightmares-vr.webp'),
  ('vr-ar', 'tmnt-empire-city', 'Teenage Mutant Ninja Turtles: Empire City', 'img/tmnt-empire-city.webp'),
  ('vr-ar', 'thief-vr', 'Thief VR: Legacy of Shadow', 'img/thief-vr.webp'),
  ('acao', 'ace-combat-8', 'Ace Combat 8: Wings of Theve', 'img/ace-combat-8.webp'),
  ('acao', 'gears-e-day', 'Gears of War: E-Day', 'img/gears-e-day.webp'),
  ('acao', 'onimusha', 'Onimusha: Way of the Sword', 'img/onimusha.webp'),
  ('acao', 'phantom-blade-zero', 'Phantom Blade Zero', 'img/phantom-blade-zero.webp'),
  ('acao', 'saros', 'Saros', 'img/saros.webp'),
  ('acao-aventura', '007-first-light', '007 First Light', 'img/007-first-light.webp'),
  ('acao-aventura', 'control-resonant', 'Control Resonant', 'img/control-resonant.webp'),
  ('acao-aventura', 'gta6', 'Grand Theft Auto VI', 'img/gta6.webp'),
  ('acao-aventura', 'pragmata', 'Pragmata', 'img/pragmata.webp'),
  ('acao-aventura', 're-requiem', 'Resident Evil Requiem', 'img/re-requiem.webp'),
  ('acao-aventura', 'zelda-oot', 'The Legend of Zelda: Ocarina of Time', 'img/zelda-oot.webp'),
  ('rpg', 'ff-resonance', 'Final Fantasy Resonance', 'img/ff-resonance.webp'),
  ('rpg', 'fire-emblem-fortunes-weave', 'Fire Emblem Fortune''s Weave', 'img/fire-emblem-fortunes-weave.webp'),
  ('rpg', 'mh-stories-3', 'Monster Hunter Stories 3: Twisted Reflection', 'img/mh-stories-3.webp'),
  ('rpg', 'blood-of-dawnwalker', 'The Blood of Dawnwalker', 'img/blood-of-dawnwalker.webp'),
  ('rpg', 'trails-in-the-sky-2nd', 'Trails in the Sky 2nd Chapter', 'img/trails-in-the-sky-2nd.webp'),
  ('luta', '2xko', '2XKO', 'img/2xko.webp'),
  ('luta', 'avatar-fighting', 'Avatar Legends: The Fighting Game', 'img/avatar-fighting.webp'),
  ('luta', 'invincible-vs', 'Invincible VS', 'img/invincible-vs.webp'),
  ('luta', 'marvel-tokon', 'Marvel Tōkon: Fighting Souls', 'img/marvel-tokon.webp'),
  ('luta', 'mha-alls-justice', 'My Hero Academia: All''s Justice', 'img/mha-alls-justice.webp'),
  ('familia', 'big-walk', 'Big Walk', 'img/big-walk.webp'),
  ('familia', 'lego-batman', 'LEGO Batman: Legacy of the Dark Knight', 'img/lego-batman.webp'),
  ('familia', 'switch-sports-resort', 'Nintendo Switch Sports Resort', 'img/switch-sports-resort.webp'),
  ('familia', 'pokemon-pokopia', 'Pokémon Pokopia', 'img/pokemon-pokopia.webp'),
  ('familia', 'yoshi-mysterious-book', 'Yoshi and the Mysterious Book', 'img/yoshi-mysterious-book.webp'),
  ('simulacao', 'mewgenics', 'Mewgenics', 'img/mewgenics.webp'),
  ('simulacao', 'planet-zoo-2', 'Planet Zoo 2', 'img/planet-zoo-2.webp'),
  ('simulacao', 'pokemon-pokopia', 'Pokémon Pokopia', 'img/pokemon-pokopia.webp'),
  ('simulacao', 'slay-the-spire-2', 'Slay the Spire 2', 'img/slay-the-spire-2.webp'),
  ('simulacao', 'star-wars-zero-company', 'Star Wars Zero Company', 'img/star-wars-zero-company.webp'),
  ('esportes-corrida', 'ea-fc-27', 'EA Sports FC 27', 'img/ea-fc-27.webp'),
  ('esportes-corrida', 'forza-horizon-6', 'Forza Horizon 6', 'img/forza-horizon-6.webp'),
  ('esportes-corrida', 'switch-sports-resort', 'Nintendo Switch Sports Resort', 'img/switch-sports-resort.webp'),
  ('esportes-corrida', 'screamer', 'Screamer', 'img/screamer.webp'),
  ('esportes-corrida', 'star-wars-galactic-racer', 'Star Wars: Galactic Racer', 'img/star-wars-galactic-racer.webp'),
  ('multiplayer', 'big-walk', 'Big Walk', 'img/big-walk.webp'),
  ('multiplayer', 'cod-mw4', 'Call of Duty: Modern Warfare 4', 'img/cod-mw4.webp'),
  ('multiplayer', 'gears-e-day', 'Gears of War: E-Day', 'img/gears-e-day.webp'),
  ('multiplayer', 'marathon', 'Marathon', 'img/marathon.webp'),
  ('multiplayer', 'meccha-chameleon', 'Meccha Chameleon', 'img/meccha-chameleon.webp'),
  ('multiplayer', 'orbitals', 'Orbitals', 'img/orbitals.webp'),
  ('adaptacao', 'cyberpunk-edgerunners-2', 'Cyberpunk: Edgerunners 2', 'img/cyberpunk-edgerunners-2.webp'),
  ('adaptacao', 'fallout-s2', 'Fallout (Season 2)', 'img/fallout-s2.webp'),
  ('adaptacao', 'mortal-kombat-2', 'Mortal Kombat II', 'img/mortal-kombat-2.webp'),
  ('adaptacao', 'resident-evil-filme', 'Resident Evil', 'img/resident-evil-filme.webp'),
  ('adaptacao', 'super-mario-galaxy-movie', 'The Super Mario Galaxy Movie', 'img/super-mario-galaxy-movie.webp'),
  ('criacao-usuario', 'dream-of-silence', 'A Dream of Silence: Revamped', 'img/dream-of-silence.webp'),
  ('criacao-usuario', 'create-aeronautics', 'Create Aeronautics', 'img/create-aeronautics.webp'),
  ('criacao-usuario', 'nopixel-v', 'NoPixel V', 'img/nopixel-v.webp'),
  ('criacao-usuario', 'star-wars-droid-tycoon', 'Star Wars Droid Tycoon', 'img/star-wars-droid-tycoon.webp'),
  ('criacao-usuario', 'ttk', 'TTK', 'img/ttk.webp'),
  ('criador', 'cdawg', 'CDawg', 'img/cdawg.webp'),
  ('criador', 'cellbit', 'Cellbit', 'img/cellbit.webp'),
  ('criador', 'ishowspeed', 'IShowSpeed', 'img/ishowspeed.webp'),
  ('criador', 'lilsimsie', 'LilSimsie', 'img/lilsimsie.webp'),
  ('criador', 'ohnepixel', 'OhnePixel', 'img/ohnepixel.webp'),
  ('atleta', 'chovy', 'Chovy', 'img/chovy.webp'),
  ('atleta', 'donk', 'donk', 'img/donk.webp'),
  ('atleta', 'erde', 'ERDE', 'img/erde.webp'),
  ('atleta', 'yatoro', 'Yatoro', 'img/yatoro.webp'),
  ('atleta', 'zywoo', 'ZywOo', 'img/zywoo.webp'),
  ('jogo-esports', 'cs2', 'Counter-Strike 2', 'img/cs2.webp'),
  ('jogo-esports', 'dota2', 'Dota 2', 'img/dota2.webp'),
  ('jogo-esports', 'lol', 'League of Legends', 'img/lol.webp'),
  ('jogo-esports', 'mlbb', 'Mobile Legends: Bang Bang', 'img/mlbb.webp'),
  ('jogo-esports', 'valorant', 'Valorant', 'img/valorant.webp'),
  ('esports', 'geng', 'Gen.G', 'img/geng.webp'),
  ('esports', 'loud', 'LOUD', 'img/loud.webp'),
  ('esports', 'falcs2', 'Team Falcons', 'img/falcs2.webp'),
  ('esports', 'falrl', 'Team Falcons', 'img/falrl.webp'),
  ('esports', 'spirit', 'Team Spirit', 'img/spirit.webp'),
  ('esports', 'vitality', 'Team Vitality', 'img/vitality.webp'),
  ('aguardado', 'fable', 'Fable', 'img/fable.webp'),
  ('aguardado', 'ff7r3', 'Final Fantasy VII Revelation', 'img/ff7r3.webp'),
  ('aguardado', 'gowl', 'God of War Laufey', 'img/gowl.webp'),
  ('aguardado', 'rev', 'Resident Evil Veronica', 'img/rev.webp'),
  ('aguardado', 'tw4', 'The Witcher 4', 'img/tw4.webp');

-- contador do BinGEx: guarda os cliques e manda uma mensagem só depois que você para de clicar
create table if not exists diex_bot.contador_pendente (
  item_id bigint primary key,
  de      int not null,
  para    int not null,
  em      timestamptz not null default now()
);

-- relatórios postados pelo site (trava anti-spam) e quem não pode postar
create table if not exists diex_bot.postagens (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  tipo    text not null,
  admin   boolean not null default false,
  em      timestamptz not null default now()
);
create index if not exists postagens_user_em on diex_bot.postagens (user_id, em desc);
create table if not exists diex_bot.bloqueados (
  user_id uuid primary key
);

-- lembretes já enviados (para não repetir)
create table if not exists diex_bot.enviados (
  chave text primary key,
  em    timestamptz not null default now()
);

-- RLS ligado e sem regras: ninguém de fora lê nada (as funções do bot rodam como dono)
alter table diex_bot.ajustes    enable row level security;
alter table diex_bot.categorias enable row level security;
alter table diex_bot.indicados  enable row level security;
alter table diex_bot.enviados   enable row level security;
alter table diex_bot.contador_pendente enable row level security;
alter table diex_bot.postagens  enable row level security;
alter table diex_bot.bloqueados enable row level security;

-- ---------------------------------------------------------------------
--  Envia uma mensagem pelo webhook
-- ---------------------------------------------------------------------
create or replace function diex_bot.enviar(corpo jsonb) returns void
language plpgsql security definer set search_path = public, diex_bot, extensions as $$
declare
  url text;
  aj  diex_bot.ajustes;
begin
  if corpo is null then return; end if;
  select * into aj from diex_bot.ajustes where id = 1;
  if aj is null or not aj.ligado then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets
   where name = 'diex_discord_webhook' limit 1;
  if url is null
     or not (url like 'https://discord.com/api/webhooks/%'
          or url like 'https://discordapp.com/api/webhooks/%'
          or url like 'https://ptb.discord.com/api/webhooks/%'
          or url like 'https://canary.discord.com/api/webhooks/%') then
    raise notice 'Webhook do Discord não configurado (veja o topo do discord.sql)';
    return;
  end if;
  perform net.http_post(
    url     := url,
    body    := corpo || jsonb_build_object(
                 'username', 'DiEx Awards',
                 'avatar_url', aj.site || 'img/icone-180.png',
                 -- nunca marca ninguém (nem @everyone), mesmo se um nick tiver @
                 'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb)),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end $$;

-- foto e nick do Discord da pessoa no topo do aviso, quando a mensagem é sobre
-- uma pessoa só (igual ao Amigo Oculto). Só aceita foto do servidor do Discord.
create or replace function diex_bot.com_autor(msg jsonb, p uuid) returns jsonb
language plpgsql stable security definer set search_path = public, diex_bot as $$
declare
  quem text;
  foto text;
begin
  if msg is null or p is null then return msg; end if;
  select nick, avatar into quem, foto from public.perfis where id = p;
  if quem is null then return msg; end if;
  return jsonb_set(msg, '{embeds,0,author}', jsonb_strip_nulls(jsonb_build_object(
    'name', left(quem, 100),
    'icon_url', case when foto like 'https://cdn.discordapp.com/%' then foto end)));
end $$;

-- ---------------------------------------------------------------------
--  Mensagem de vencedor
-- ---------------------------------------------------------------------
create or replace function diex_bot.msg_vencedor(cat text) returns jsonb
language plpgsql stable security definer set search_path = public, diex_bot as $$
declare
  aj         diex_bot.ajustes;
  ind        text;
  nome_cat   text;
  tit        text;
  img        text;
  total      int;
  nacertos   int;
  acertos    text;
  maisvot    text;
  placar     text;
  anunciadas int;
  totalcat   int;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  select indicado into ind from public.vencedores where categoria = cat;
  if ind is null then return null; end if;
  select nome into nome_cat from diex_bot.categorias where id = cat;
  select titulo, imagem into tit, img from diex_bot.indicados
   where categoria = cat and indicado = ind;

  select count(*) into total from public.votos where categoria = cat;
  select count(*), string_agg(p.nick, ', ' order by lower(p.nick))
    into nacertos, acertos
    from public.votos v join public.perfis p on p.id = v.user_id
   where v.categoria = cat and v.indicado = ind;

  select string_agg(format('%s (%s %s)', coalesce(i.titulo, x.indicado), x.n,
                           case when x.n = 1 then 'voto' else 'votos' end), ' · ')
    into maisvot
    from (select indicado, count(*) n, rank() over (order by count(*) desc) r
            from public.votos where categoria = cat group by indicado) x
    left join diex_bot.indicados i on i.categoria = cat and i.indicado = x.indicado
   where x.r = 1;

  with pts as (
    select p.nick, count(*) n
      from public.votos v
      join public.vencedores w on w.categoria = v.categoria and w.indicado = v.indicado
      join public.perfis p on p.id = v.user_id
     group by p.nick),
  r as (select nick, n, dense_rank() over (order by n desc) pos from pts)
  select string_agg(format('%s %s: %s',
           case pos when 1 then '🥇' when 2 then '🥈' else '🥉' end, nick, n),
           E'\n' order by pos, lower(nick))
    into placar from r where pos <= 3;

  select count(*) into anunciadas from public.vencedores;
  select count(*) into totalcat from diex_bot.categorias;

  return jsonb_build_object('embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'title', left('🏆 ' || coalesce(nome_cat, cat) || ': ' || coalesce(tit, ind), 250),
    'url', aj.site || 'resultados',
    'color', 15250508,
    'description', case when total > 0 and nacertos = 0
                        then '😱 **ZEBRA!** Ninguém do DiEx apostou nisso.'
                        else 'O vencedor da categoria saiu!' end,
    'thumbnail', case when img is not null then jsonb_build_object('url', aj.site || img) end,
    'fields', jsonb_build_array(
      jsonb_build_object('name', format('✅ Acertaram (%s/%s)', nacertos, total),
        'value', left(coalesce(acertos, 'Ninguém acertou 😬'), 1000), 'inline', true),
      jsonb_build_object('name', '🗳️ Mais votado no DiEx',
        'value', left(coalesce(maisvot, 'Ninguém votou'), 1000), 'inline', true),
      jsonb_build_object('name', '📊 Placar de acertos',
        'value', left(coalesce(placar, '—'), 1000), 'inline', true),
      jsonb_build_object('name', 'Categorias',
        'value', format('%s de %s anunciadas', anunciadas, totalcat), 'inline', true),
      jsonb_build_object('name', chr(8203),
        'value', format('[Ver resultados no site →](%sresultados)', aj.site), 'inline', false))
  ))));
end $$;

-- resumo final: quando a última categoria é anunciada
create or replace function diex_bot.msg_resumo() returns jsonb
language plpgsql stable security definer set search_path = public, diex_bot as $$
declare
  aj       diex_bot.ajustes;
  podio    text;
  pior     record;
  goty_ind text;
  goty_tit text;
  goty_quem text;
begin
  select * into aj from diex_bot.ajustes where id = 1;

  with pts as (
    select p.nick, count(w.categoria) n
      from public.perfis p
      join public.votos v on v.user_id = p.id
      left join public.vencedores w on w.categoria = v.categoria and w.indicado = v.indicado
     group by p.nick),
  r as (select nick, n, dense_rank() over (order by n desc) pos from pts)
  select string_agg(format('%s **%s**: %s %s',
           case pos when 1 then '🥇' when 2 then '🥈' else '🥉' end, nick, n,
           case when n = 1 then 'acerto' else 'acertos' end),
           E'\n' order by pos, lower(nick))
    into podio from r where pos <= 3;

  -- categoria em que o DiEx mais errou (menor % de acerto, com pelo menos 1 voto)
  select c.nome, x.acertos, x.total into pior
    from (select v.categoria, count(*) total,
                 count(*) filter (where v.indicado = w.indicado) acertos
            from public.votos v join public.vencedores w on w.categoria = v.categoria
           group by v.categoria) x
    join diex_bot.categorias c on c.id = x.categoria
   order by x.acertos::numeric / x.total, x.total desc, c.ordem
   limit 1;

  select w.indicado into goty_ind from public.vencedores w where w.categoria = 'goty';
  select titulo into goty_tit from diex_bot.indicados where categoria = 'goty' and indicado = goty_ind;
  select string_agg(p.nick, ', ' order by lower(p.nick)) into goty_quem
    from public.votos v join public.perfis p on p.id = v.user_id
   where v.categoria = 'goty' and v.indicado = goty_ind;

  return jsonb_build_object('embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'title', '🏁 Fim do The Game Awards DiEx Edition!',
    'url', aj.site || 'resultados',
    'color', 15250508,
    'description', 'Todas as categorias foram anunciadas. Obrigado por votar!',
    'fields', jsonb_build_array(
      jsonb_build_object('name', '🏆 Pódio de acertos', 'value', left(coalesce(podio, '—'), 1000), 'inline', false),
      jsonb_build_object('name', '🎮 Acertaram o Jogo do Ano'
          || case when goty_tit is not null then ' (' || goty_tit || ')' else '' end,
        'value', left(coalesce(goty_quem, 'Ninguém 😬'), 1000), 'inline', false),
      jsonb_build_object('name', '🤡 Onde o DiEx mais errou',
        'value', case when pior is null then '—'
                      else format('%s: só %s de %s acertaram', pior.nome, pior.acertos, pior.total) end,
        'inline', false),
      jsonb_build_object('name', chr(8203),
        'value', format('[Ver todos os resultados →](%sresultados)', aj.site), 'inline', false))
  ))));
end $$;

-- dispara quando o admin define (ou troca) um vencedor
create or replace function diex_bot.ao_definir_vencedor() returns trigger
language plpgsql security definer set search_path = public, diex_bot as $$
begin
  if tg_op = 'INSERT' or old.indicado is distinct from new.indicado then
    begin
      perform diex_bot.enviar(diex_bot.msg_vencedor(new.categoria));
      -- última categoria anunciada → resumo final (uma vez)
      if (select count(*) from public.vencedores) >= (select count(*) from diex_bot.categorias) then
        insert into diex_bot.enviados (chave) values ('resumo-final') on conflict do nothing;
        if found then perform diex_bot.enviar(diex_bot.msg_resumo()); end if;
      end if;
    exception when others then
      -- aviso no Discord nunca impede de salvar o vencedor
      raise warning 'Discord: %', sqlerrm;
    end;
  end if;
  return null;
end $$;

drop trigger if exists diex_avisa_discord on public.vencedores;
create trigger diex_avisa_discord
  after insert or update of indicado on public.vencedores
  for each row execute function diex_bot.ao_definir_vencedor();

-- ---------------------------------------------------------------------
--  BinGEx: casa marcada e linha fechada
-- ---------------------------------------------------------------------
create or replace function diex_bot.bingo_linhas()
returns table (idx int, nome text, casas int[])
language sql immutable as $$
  select r, 'Linha ' || (r + 1), array[r*5, r*5+1, r*5+2, r*5+3, r*5+4] from generate_series(0, 4) r
  union all
  select 5 + c, 'Coluna ' || (c + 1), array[c, c+5, c+10, c+15, c+20] from generate_series(0, 4) c
  union all select 10, 'Diagonal ↘', array[0, 6, 12, 18, 24]
  union all select 11, 'Diagonal ↙', array[4, 8, 12, 16, 20];
$$;

create or replace function diex_bot.msg_bingo(item_id bigint) returns jsonb
language plpgsql security definer set search_path = public, diex_bot as $$
declare
  aj      diex_bot.ajustes;
  b       record;
  autor   text;
  marc    int;
  embeds  jsonb := '[]'::jsonb;
  l       record;
  itens   text;
  nlinhas int;
  casa_nova boolean := false;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  select * into b from public.bingo where id = item_id;
  if b is null or not b.marcada or b.status <> 'aprovada' then return null; end if;

  select nick into autor from public.perfis where id = b.autor;
  select count(*) into marc from public.bingo where status = 'aprovada' and marcada;

  -- casa marcada (uma vez por casa)
  insert into diex_bot.enviados (chave) values ('bingo-casa-' || b.id) on conflict do nothing;
  if found then
    casa_nova := true;
    embeds := embeds || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'title', '🎯 BinGEx: aconteceu!',
      'url', aj.site || 'bingo',
      'color', 16732043,
      'description', case when b.oculta then '**❓ Casa surpresa**'
                          else '**' || b.texto || '**' end
        || case when autor is not null and not b.oculta then E'\nsugerido por ' || autor else '' end
        || format(E'\n\n%s de 25 casas já aconteceram.', marc))));
  end if;

  -- linhas que esta casa acabou de fechar (uma vez por linha)
  for l in
    select x.idx, x.nome, x.casas from diex_bot.bingo_linhas() x
     where b.posicao = any (x.casas)
       and (select count(*) from public.bingo
             where status = 'aprovada' and marcada and posicao = any (x.casas)) = 5
     order by x.idx
  loop
    insert into diex_bot.enviados (chave) values ('bingo-linha-' || l.idx) on conflict do nothing;
    continue when not found;
    select string_agg(case when g.oculta then '❓' else g.texto end, ' · ' order by array_position(l.casas, g.posicao))
      into itens from public.bingo g
     where g.status = 'aprovada' and g.posicao = any (l.casas);
    embeds := embeds || jsonb_build_array(jsonb_build_object(
      'title', '🎉 BINGO! ' || l.nome || ' fechada!',
      'url', aj.site || 'bingo',
      'color', 15250508,
      'description', left(itens, 3500)));
  end loop;

  -- cartela completa
  if marc = 25 then
    insert into diex_bot.enviados (chave) values ('bingo-cartela') on conflict do nothing;
    if found then
      embeds := embeds || jsonb_build_array(jsonb_build_object(
        'title', '🏆 CARTELA COMPLETA! Aconteceu tudo!',
        'url', aj.site || 'bingo',
        'color', 15250508,
        'description', 'As 25 casas do BinGEx aconteceram.'));
    end if;
  end if;

  if jsonb_array_length(embeds) = 0 then return null; end if;
  select count(*) into nlinhas from diex_bot.bingo_linhas() x
   where (select count(*) from public.bingo
           where status = 'aprovada' and marcada and posicao = any (x.casas)) = 5;
  embeds := jsonb_set(embeds, array[(jsonb_array_length(embeds) - 1)::text, 'footer'],
    jsonb_build_object('text', format('BinGEx DiEx · %s de 25 casas · %s %s fechada%s',
      marc, nlinhas, case when nlinhas = 1 then 'linha' else 'linhas' end,
      case when nlinhas = 1 then '' else 's' end)));
  -- casa marcada é sobre uma pessoa (quem sugeriu): mostra o perfil dela
  if casa_nova and not b.oculta then
    return diex_bot.com_autor(jsonb_build_object('embeds', embeds), b.autor);
  end if;
  return jsonb_build_object('embeds', embeds);
end $$;

create or replace function diex_bot.ao_marcar_bingo() returns trigger
language plpgsql security definer set search_path = public, diex_bot as $$
begin
  if new.marcada and not old.marcada then
    begin
      perform diex_bot.enviar(diex_bot.msg_bingo(new.id));
    exception when others then
      raise warning 'Discord: %', sqlerrm;
    end;
  end if;
  return null;
end $$;

do $$ begin
  if to_regclass('public.bingo') is not null then
    drop trigger if exists diex_avisa_discord on public.bingo;
    create trigger diex_avisa_discord
      after update of marcada on public.bingo
      for each row execute function diex_bot.ao_marcar_bingo();
  end if;
end $$;

-- contador (+1): anota e o agendador manda quando você parar de clicar
create or replace function diex_bot.ao_contar_bingo() returns trigger
language plpgsql security definer set search_path = public, diex_bot as $$
begin
  if new.contador is distinct from old.contador then
    insert into diex_bot.contador_pendente (item_id, de, para, em)
    values (new.id, coalesce(old.contador, 0), new.contador, now())
    on conflict (item_id) do update set para = excluded.para, em = now();
  end if;
  return null;
end $$;

do $$ begin
  if to_regclass('public.bingo') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'bingo' and column_name = 'contador') then
    drop trigger if exists diex_conta_discord on public.bingo;
    create trigger diex_conta_discord
      after update of contador on public.bingo
      for each row execute function diex_bot.ao_contar_bingo();
  end if;
end $$;

create or replace function diex_bot.enviar_contadores(espera interval default interval '8 seconds')
returns void language plpgsql security definer set search_path = public, diex_bot as $$
declare
  aj diex_bot.ajustes;
  p  record;
  b  record;
  linhas jsonb := '[]'::jsonb;
  so_um uuid;      -- quem sugeriu, quando é uma casa só (e não oculta)
  n int := 0;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  for p in delete from diex_bot.contador_pendente where em <= now() - espera returning * loop
    continue when p.para <= p.de;   -- só avisa quando subiu
    select * into b from public.bingo where id = p.item_id;
    continue when b is null or b.status <> 'aprovada';
    linhas := linhas || to_jsonb(format('%s **%s** %s (×%s)',
      '🔁', case when b.oculta then '❓ Casa surpresa' else b.texto end,
      case when b.contador = 1 then 'aconteceu!' else 'aconteceu de novo!' end, b.contador));
    n := n + 1;
    so_um := case when b.oculta then null else b.autor end;
  end loop;
  if jsonb_array_length(linhas) = 0 then return; end if;
  perform diex_bot.enviar(diex_bot.com_autor(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
    'title', '🔢 BinGEx: contador',
    'url', aj.site || 'bingo',
    'color', 16732043,
    'description', left((select string_agg(x, E'\n') from jsonb_array_elements_text(linhas) x), 3500)))),
    case when n = 1 then so_um end));
end $$;

-- ---------------------------------------------------------------------
--  Votação encerrada e show começando (conferido a cada minuto)
-- ---------------------------------------------------------------------
create or replace function diex_bot.conferir_eventos() returns void
language plpgsql security definer set search_path = public, diex_bot as $$
declare
  aj      diex_bot.ajustes;
  pessoas int;
  votos   int;
  completos int;
  totalcat int;
begin
  select * into aj from diex_bot.ajustes where id = 1;

  -- votação encerrada (prazo ou botão do Admin). Se reabrir, pode avisar de novo depois.
  if public.votacao_liberada() then
    delete from diex_bot.enviados where chave = 'votacao-encerrada';
  else
    insert into diex_bot.enviados (chave) values ('votacao-encerrada') on conflict do nothing;
    if found then
      select count(*) into totalcat from diex_bot.categorias;
      select count(distinct user_id), count(*) into pessoas, votos from public.votos;
      select count(*) into completos from (select user_id from public.votos group by user_id
                                           having count(*) >= totalcat) x;
      perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
        'title', '🔒 Votação encerrada!',
        'url', aj.site || 'resultados',
        'color', 15548997,
        'description', format(E'**%s %s** votaram (%s em todas as categorias), **%s votos** no total.\nAgora é torcer! 🍿\n\n[Ver os votos da galera →](%sresultados)',
          pessoas, case when pessoas = 1 then 'pessoa' else 'pessoas' end, completos, votos, aj.site)))));
    end if;
  end if;

  -- show começando (manda uma vez, até 1h depois do início)
  if now() >= aj.evento_inicio and now() < aj.evento_inicio + interval '1 hour' then
    insert into diex_bot.enviados (chave) values ('show-comecou') on conflict do nothing;
    if found then
      perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
        'title', '🔴 Começou o The Game Awards!',
        'url', coalesce(aj.evento_link, aj.site),
        'color', 15548997,
        'description', 'Bora pra call assistir junto!'
          || case when aj.evento_link is not null
                  then format(E'\n\n[Entrar no evento do Discord →](%s)', aj.evento_link) else '' end
          || format(E'\n[Abrir a cartela do BinGEx →](%sbingo) · [Resultados →](%sresultados)', aj.site, aj.site)))));
    end if;
  end if;

  -- marcos de participação (enquanto a votação está aberta)
  if public.votacao_liberada() then
    select count(*) into totalcat from diex_bot.categorias;
    select count(*), count(*) filter (where n >= totalcat) into pessoas, completos
      from (select p.id, count(v.categoria) n from public.perfis p
              left join public.votos v on v.user_id = p.id group by p.id) x;
    if pessoas >= 4 and completos * 2 >= pessoas then
      insert into diex_bot.enviados (chave) values ('marco-metade') on conflict do nothing;
      if found and completos < pessoas then
        perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
          'title', '📈 Metade da galera já votou em tudo!',
          'url', aj.site, 'color', 5793266,
          'description', format(E'**%s de %s** já completaram as %s categorias. Falta você?\n\n[Votar agora →](%s)',
            completos, pessoas, totalcat, aj.site)))));
      end if;
    end if;
    if pessoas >= 2 and completos = pessoas then
      insert into diex_bot.enviados (chave) values ('marco-todos') on conflict do nothing;
      if found then
        perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
          'title', '🎉 Todo mundo já votou em tudo!',
          'url', aj.site, 'color', 15250508,
          'description', format('Os **%s** participantes completaram as %s categorias. Agora é esperar o show!',
            pessoas, totalcat)))));
      end if;
    end if;
  end if;
end $$;

-- fechar/reabrir no Admin avisa na hora (sem esperar o agendador)
create or replace function diex_bot.ao_mudar_controle() returns trigger
language plpgsql security definer set search_path = public, diex_bot as $$
begin
  begin
    perform diex_bot.conferir_eventos();
  exception when others then
    raise warning 'Discord: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists diex_avisa_discord on public.controle;
create trigger diex_avisa_discord
  after update on public.controle
  for each row execute function diex_bot.ao_mudar_controle();

-- ---------------------------------------------------------------------
--  Lembrete diário (meio-dia)
-- ---------------------------------------------------------------------
create or replace function diex_bot.msg_lembrete() returns jsonb
language plpgsql stable security definer set search_path = public, diex_bot as $$
declare
  aj        diex_bot.ajustes;
  ctl       public.controle;
  hoje      date := (now() at time zone 'America/Sao_Paulo')::date;
  dias      int;
  totalcat  int;
  pessoas   int;
  completos int;
  faltam    text;
  titulo    text;
  texto     text;
  fecha     timestamp;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  select * into ctl from public.controle where id = 1;
  dias := (aj.evento_inicio at time zone 'America/Sao_Paulo')::date - hoje;
  if dias < 0 then return null; end if;

  select count(*) into totalcat from diex_bot.categorias;
  select count(*),
         count(*) filter (where n >= totalcat),
         string_agg(nick, ', ' order by lower(nick)) filter (where n < totalcat)
    into pessoas, completos, faltam
    from (select p.nick, count(v.categoria) n
            from public.perfis p left join public.votos v on v.user_id = p.id
           group by p.id, p.nick) x;

  titulo := case
    when dias = 0 then '🎮 Hoje é dia de The Game Awards!'
    when dias = 1 then '⏳ Falta 1 dia para o The Game Awards!'
    else format('⏳ Faltam %s dias para o The Game Awards!', dias) end;

  if ctl.encerra_em is not null then
    fecha := ctl.encerra_em at time zone 'America/Sao_Paulo';
    texto := format('A votação do DiEx fecha **%s às %s**.',
      to_char(fecha, 'DD/MM'),
      case when extract(minute from fecha) = 0 then to_char(fecha, 'FMHH24') || 'h'
           else to_char(fecha, 'FMHH24') || 'h' || to_char(fecha, 'MI') end);
  else
    texto := 'A votação do DiEx está aberta.';
  end if;
  texto := texto || format(' Já votaram em tudo: **%s de %s**.', completos, pessoas);
  if faltam is not null then
    texto := texto || E'\nAinda faltam categorias para: ' || left(faltam, 1500) || '.';
  end if;
  texto := texto || format(E'\n\n[Votar agora →](%s) · [Jogar o BinGEx →](%sbingo)', aj.site, aj.site);

  return jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
    'title', titulo, 'url', aj.site, 'color', 5793266, 'description', texto)));
end $$;

create or replace function diex_bot.lembrete_diario() returns void
language plpgsql security definer set search_path = public, diex_bot as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- só lembra enquanto a votação estiver aberta
  if not public.votacao_liberada() then return; end if;
  insert into diex_bot.enviados (chave) values ('lembrete-' || hoje) on conflict do nothing;
  if not found then return; end if;
  perform diex_bot.enviar(diex_bot.msg_lembrete());
end $$;

-- ---------------------------------------------------------------------
--  Última hora (confere de hora em hora; manda 1 vez, ~1h antes de fechar)
-- ---------------------------------------------------------------------
create or replace function diex_bot.aviso_ultima_hora() returns void
language plpgsql security definer set search_path = public, diex_bot as $$
declare
  aj  diex_bot.ajustes;
  ctl public.controle;
  fecha timestamp;
  show  timestamp;
  hora  text;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  select * into ctl from public.controle where id = 1;
  if ctl is null or not ctl.votacao_aberta or ctl.encerra_em is null then return; end if;
  if ctl.encerra_em - now() not between interval '30 minutes' and interval '90 minutes' then return; end if;
  insert into diex_bot.enviados (chave) values ('ultima-hora-' || ctl.encerra_em) on conflict do nothing;
  if not found then return; end if;

  fecha := ctl.encerra_em at time zone 'America/Sao_Paulo';
  show  := aj.evento_inicio at time zone 'America/Sao_Paulo';
  hora  := to_char(fecha, 'FMHH24') || 'h' || case when extract(minute from fecha) = 0 then '' else to_char(fecha, 'MI') end;
  perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
    'title', '🚨 Última hora de votação!',
    'url', aj.site,
    'color', 15548997,
    'description', format('A votação fecha às **%s**%s. Quem ainda não votou, corre!',
        hora,
        case when show::date = fecha::date and show > fecha
             then format(' e o show começa às **%s**',
                  to_char(show, 'FMHH24') || 'h' || case when extract(minute from show) = 0 then '' else to_char(show, 'MI') end)
             else '' end)
      || format(E'\n\n[Votar agora →](%s)', aj.site)))));
end $$;

-- ---------------------------------------------------------------------
--  Relatórios em imagem postados pelo site
--  O site desenha a imagem, guarda na pasta pública "diex-relatorios"
--  (cada pessoa só na própria pasta) e pede para o banco postar.
--  O banco confere quem pode postar o quê e segura o spam:
--    • qualquer participante: só os próprios votos, 1 vez a cada 10 min, até 3 por dia
--    • todo mundo junto: no máximo 15 postagens por hora
--    • admin: votos de todos e cartela do BinGEx (espera 20 s entre postagens)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diex-relatorios', 'diex-relatorios', true, 6291456, array['image/png', 'image/jpeg'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- pode guardar este arquivo? (só na própria pasta, nome no formato certo, até 30 arquivos)
create or replace function public.diex_pode_enviar_relatorio(nome text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and nome ~ ('^' || auth.uid()::text || '/(votos|geral|bingo)-[0-9]{10,16}\.(png|jpg)$')
     and (nome ~ ('^' || auth.uid()::text || '/votos-') or public.eh_admin())
     and (select count(*) from storage.objects
           where bucket_id = 'diex-relatorios' and name like auth.uid()::text || '/%') < 30;
$$;
revoke all on function public.diex_pode_enviar_relatorio(text) from public, anon;
grant execute on function public.diex_pode_enviar_relatorio(text) to authenticated;

drop policy if exists "diex relatorio envia" on storage.objects;
drop policy if exists "diex relatorio ve"    on storage.objects;
drop policy if exists "diex relatorio apaga" on storage.objects;
create policy "diex relatorio envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'diex-relatorios' and public.diex_pode_enviar_relatorio(name));
-- a imagem abre pelo link público; listar a pasta, só a própria (ou o admin)
create policy "diex relatorio ve" on storage.objects for select to authenticated
  using (bucket_id = 'diex-relatorios'
         and (name like auth.uid()::text || '/%' or public.eh_admin()));
create policy "diex relatorio apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'diex-relatorios'
         and (name like auth.uid()::text || '/%' or public.eh_admin()));

create or replace function public.diex_postar_relatorio(p_tipo text, p_caminho text)
returns text language plpgsql security definer set search_path = public, diex_bot as $$
declare
  uid    uuid := auth.uid();
  adm    boolean := public.eh_admin();
  aj     diex_bot.ajustes;
  quem   text;
  ultimo timestamptz;
  hoje   int;
  geral  int;
  nv     int;
  ac     int;
  ndec    int;
  marc   int;
  titulo text;
  texto  text;
  cor    int;
  url    text;
begin
  if uid is null then raise exception 'Entre com o Discord para postar.'; end if;
  if p_tipo is null or p_tipo not in ('votos', 'geral', 'bingo') then
    raise exception 'Tipo de relatório inválido.';
  end if;
  if p_tipo <> 'votos' and not adm then
    raise exception 'Só o admin pode postar esse relatório.';
  end if;
  if p_caminho !~ ('^' || uid::text || '/' || p_tipo || '-[0-9]{10,16}\.(png|jpg)$')
     or not exists (select 1 from storage.objects
                     where bucket_id = 'diex-relatorios' and name = p_caminho) then
    raise exception 'Imagem não encontrada. Tente de novo.';
  end if;

  select * into aj from diex_bot.ajustes where id = 1;
  if aj is null or not aj.ligado then raise exception 'Os avisos do Discord estão desligados.'; end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'diex_discord_webhook') then
    raise exception 'O Discord ainda não foi configurado.';
  end if;

  -- trava anti-spam
  if adm then
    if exists (select 1 from diex_bot.postagens
                where user_id = uid and em > now() - interval '20 seconds') then
      raise exception 'Espere alguns segundos para postar de novo.';
    end if;
  else
    if not aj.postagem_aberta then raise exception 'O admin pausou as postagens no Discord.'; end if;
    if exists (select 1 from diex_bot.bloqueados where user_id = uid) then
      raise exception 'Você não pode postar no Discord.';
    end if;
    if not exists (select 1 from public.votos where user_id = uid) then
      raise exception 'Vote em pelo menos uma categoria antes de postar.';
    end if;
    select max(em), count(*) filter (where em > now() - interval '24 hours')
      into ultimo, hoje from diex_bot.postagens where user_id = uid;
    if ultimo > now() - interval '10 minutes' then
      raise exception 'Espere % min para postar de novo.',
        greatest(1, ceil(extract(epoch from (ultimo + interval '10 minutes' - now())) / 60));
    end if;
    if hoje >= 3 then raise exception 'Você já postou 3 vezes hoje. Amanhã libera de novo.'; end if;
    select count(*) into geral from diex_bot.postagens
     where not admin and em > now() - interval '1 hour';
    if geral >= 15 then raise exception 'Muita gente postando agora. Tente daqui a pouco.'; end if;
  end if;

  insert into diex_bot.postagens (user_id, tipo, admin) values (uid, p_tipo, adm);
  select nick into quem from public.perfis where id = uid;
  url := aj.storage_url || p_caminho;

  if p_tipo = 'votos' then
    -- os números da mensagem vêm do banco (não da imagem)
    select count(*) into nv from public.votos where user_id = uid;
    select count(*) into ndec from public.vencedores;
    select count(*) into ac from public.votos v
      join public.vencedores w on w.categoria = v.categoria and w.indicado = v.indicado
     where v.user_id = uid;
    titulo := '🗳️ Os votos de ' || coalesce(quem, 'alguém');
    texto := format('%s de %s categorias votadas', nv, (select count(*) from diex_bot.categorias))
          || case when ndec > 0 then format(' · %s de %s acertos', ac, ndec) else '' end;
    cor := 5793266;
  elsif p_tipo = 'geral' then
    select count(distinct user_id) into nv from public.votos;
    select count(*) into ndec from public.vencedores;
    titulo := '📊 Os votos de todo mundo';
    texto := format('%s participantes', nv)
          || case when ndec > 0 then format(' · %s de %s categorias anunciadas', ndec,
                                    (select count(*) from diex_bot.categorias)) else '' end;
    cor := 15250508;
  else
    select count(*) into marc from public.bingo where status = 'aprovada' and marcada;
    titulo := '🎯 Cartela do BinGEx';
    texto := format('%s de 25 casas já aconteceram', marc);
    cor := 16732043;
  end if;

  perform diex_bot.enviar(diex_bot.com_autor(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
    'title', titulo,
    'url', aj.site || case p_tipo when 'bingo' then 'bingo' else 'resultados' end,
    'color', cor,
    'description', texto,
    'image', jsonb_build_object('url', url),
    'footer', jsonb_build_object('text', 'postado por ' || coalesce(quem, '?') || ' pelo site')))),
    -- os votos de uma pessoa: perfil dela no topo
    case when p_tipo = 'votos' then uid end));
  return 'Postado no Discord! 📣';
end $$;
revoke all on function public.diex_postar_relatorio(text, text) from public, anon;
grant execute on function public.diex_postar_relatorio(text, text) to authenticated;

-- arrumação: funções de gatilho não precisam ser chamadas pela API do site
do $$ begin
  revoke execute on function public.preencher_perfil_do_discord() from public, anon, authenticated;
  revoke execute on function public.online_carimbo() from public, anon, authenticated;
  revoke execute on function public.bingo_nova_sugestao() from public, anon, authenticated;
exception when undefined_function or undefined_object then null; end $$;

-- ---------------------------------------------------------------------
--  Mensagem de teste
-- ---------------------------------------------------------------------
create or replace function diex_bot.testar() returns text
language plpgsql security definer set search_path = public, diex_bot as $$
declare aj diex_bot.ajustes;
begin
  select * into aj from diex_bot.ajustes where id = 1;
  perform diex_bot.enviar(jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
    'title', '👋 DiEx Awards conectado!',
    'url', aj.site,
    'color', 15250508,
    'description', 'Os avisos de vencedores e os lembretes vão aparecer aqui.'))));
  return 'Mensagem de teste enviada (se não aparecer em alguns segundos, confira o link do webhook).';
end $$;

-- ninguém além do próprio banco chama essas funções
revoke all on all functions in schema diex_bot from public;
revoke all on all tables in schema diex_bot from public;
do $$ begin
  revoke all on all functions in schema diex_bot from anon, authenticated;
  revoke all on all tables in schema diex_bot from anon, authenticated;
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------------
--  Agendamentos (horário do servidor é UTC: 15h UTC = 12h de Brasília)
-- ---------------------------------------------------------------------
select cron.schedule('diex-lembrete-diario', '0 15 * * *', 'select diex_bot.lembrete_diario()');
select cron.schedule('diex-ultima-hora', '0 * * * *', 'select diex_bot.aviso_ultima_hora()');
select cron.schedule('diex-eventos', '* * * * *', 'select diex_bot.conferir_eventos()');
-- contador do BinGEx: confere a cada 10 s (se o Supabase não aceitar segundos, a cada minuto)
do $$ begin
  perform cron.schedule('diex-contador', '10 seconds', 'select diex_bot.enviar_contadores()');
exception when others then
  perform cron.schedule('diex-contador', '* * * * *', 'select diex_bot.enviar_contadores()');
end $$;

-- Conferência
select
  (select count(*) from diex_bot.categorias) as categorias,
  (select count(*) from diex_bot.indicados)  as indicados,
  (select count(*) from vault.secrets where name = 'diex_discord_webhook') as webhook_configurado,
  (select count(*) from cron.job where jobname like 'diex-%') as agendamentos,
  (select count(*) from storage.buckets where id = 'diex-relatorios' and public) as pasta_relatorios;
