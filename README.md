<div align="center">

![Mobstacle](client/img/common/mobstacle-share.jpg)

**A multiplayer HTML5 adventure in your browser, on PC, phone and tablet.**

### ▶ [Play now at mobstacle.rickert.cc](https://mobstacle.rickert.cc)

[![Players online](https://img.shields.io/endpoint?url=https%3A%2F%2Fmobstacle.rickert.cc%2Fbadge.json&label=players%20online)](https://mobstacle.rickert.cc)
[![License: MPL 2.0](https://img.shields.io/badge/code-MPL%202.0-blue)](LICENSES/MPL-2.0.txt)
[![Content: CC BY-SA 3.0](https://img.shields.io/badge/content-CC%20BY--SA%203.0-lightgrey)](LICENSES/CC-BY-SA-3.0.txt)

**English** · [Deutsch](README.de.md)

</div>

> [!NOTE]
> Mobstacle is a **fork of [Mozilla BrowserQuest](https://github.com/mozilla/BrowserQuest)**, created in
> 2012 by [Little Workshop](http://www.littleworkshop.fr). It keeps the original pixel art and spirit,
> and heavily reworks and extends the game. It is a private hobby project, **not** an official Mozilla
> release, and it is not affiliated with Mozilla or Little Workshop.

## Screenshots

| Village by day | Village at night |
|---|---|
| ![Village by day](docs/screenshots/village.png) | ![Village at night](docs/screenshots/night.png) |

<details>
<summary>Title screen</summary>

![Title screen](docs/screenshots/title.png)

</details>

## What is new compared to BrowserQuest

- **HD-2D graphics:** light, shadows, water, wind, day/night and weather, all switchable
- **A bigger world:** new areas, village houses, harbour and ship to new lands, maps that are rearranged at build time
- **More to do:** quests with a journal, boss fights, victory feasts, achievements, gold
- **Magic and gear:** spell scrolls, mana, rings, amulets, new armour
- **Tavern and table games:** Black Jack, chess, memory
- **Play anywhere:** keyboard, mouse and touch controls; German and English, chosen per player
- **Modern code:** server and client in TypeScript, server-authoritative gameplay, strict Content Security Policy,
  PostgreSQL and Redis
- **Self-hosting:** Docker setup with daily backups, player queue, admin area with story editor, world editor and
  sprite importer

## Controls

| | PC | Phone / tablet |
|---|---|---|
| Move | `WASD` or arrow keys | drag on the play field |
| Attack / talk | left click | `ATK` button, tap |
| Cast a spell | right click | tap |
| Chat | `Enter` | chat button |
| Quest journal | `J` | journal button |

## Run your own server

### Docker (recommended)

You need [Docker](https://docs.docker.com/get-docker/) with Compose v2.24 or newer.

```bash
git clone https://github.com/r1ckst3/MOBstacle.git mobstacle
cd mobstacle
cp example.env .env      # then edit .env and set your own passwords
docker compose -p browserquest -f portainer-stack.yml -f compose.local.yml up -d --build
```

Open <http://localhost:8765>. The admin area is at `/admin` (user `admin`).

| Variable | Required | Meaning |
|---|---|---|
| `DB_PASSWORD` | yes | PostgreSQL password |
| `ADMIN_PASSWORD` | recommended | password of the `admin` account, at least 10 characters. If missing or shorter, one is generated and printed to the server log. |
| `REDIS_PASSWORD` | no | password for Redis (only reachable inside the Docker network) |
| `BQ_BIND` | no | `127.0.0.1` limits the game to this computer; by default it is reachable in your local network |

- **Update:** `git pull`, then run the `docker compose ... up -d --build` command again. Player progress lives in
  Docker volumes and is kept.
- **Backups:** the `backup` service saves database and save games daily to the `bqbackup` volume and keeps 14 days.
- **Never** run `docker compose down -v` unless you want to delete all player progress.
- **Internet access / HTTPS:** follow [docs/https.md](docs/https.md) (German). Do not expose the plain HTTP port.
- `BQ_NIGHTLY`, time zone and memory limits are set in [portainer-stack.yml](portainer-stack.yml).

### Without Docker

Needs Node.js 22.18 or newer (below 27), PostgreSQL and Redis.

```bash
npm ci
npm run build
npm start
```

Open <http://localhost:8000>. On first start the setup page asks for the six-digit code printed in the server log.

## Project layout

| Folder | Content |
|---|---|
| `client/` | game client (TypeScript ES modules, built with esbuild) |
| `server/` | game server, setup page and admin area |
| `shared/` | protocol and types used by both |
| `tools/map/` | builds the maps at every server start |
| `docs/` | notes (mostly German): [admin](docs/admin.md), [HTTPS](docs/https.md) |

Code comments and some internal names are German or still say `browserquest` (Docker project, database,
`BROWSERQUEST_*` variables). They are kept so existing installations keep their save games.

## Feedback

Bug reports and ideas are welcome as issues, in English or German. Report security problems privately as
described in [SECURITY.md](SECURITY.md).

## Credits

- **Original game:** [BrowserQuest](https://github.com/mozilla/BrowserQuest) by
  [Little Workshop](http://www.littleworkshop.fr) (Franck Lecollinet, Guillaume Lecollinet) for Mozilla
- **Music (CC0):** *Town Theme RPG* by cynicmusic, *Minstrel Dance* by RandomMind, *Happy Ukelele Island Surfing Theme* by Tarush Singhal, surf sounds by moto_harmony, desert wind by Sassaby, forest drums built from strokes by hadescolossus, crickets by LukaCafuka, owl by TheKingOfGeeks360, volcano by morganpurkis, lava by Fission9, cave drips by Sclolex
- **Tavern piano:** played by Jan Rickert, for this game only
- **Skeleton King music:** [Klaus Obermaier](https://www.youtube.com/watch?v=kNMqcd-H2gs), with his permission for
  this game only
- **Sounds (CC0):** packs from [OpenGameArt](https://opengameart.org), listed in [THIRD_PARTY.md](THIRD_PARTY.md)
- **Libraries:** `ws`, `pg`, `node-redis`; `class.js` by John Resig, A* by Andrea Giammarchi
- **Logo:** AI-generated for this project, with monsters from the original artwork
- Much of the Mobstacle rework was written with the help of AI coding agents.

## License

| Part | License |
|---|---|
| Code | [Mozilla Public License 2.0](LICENSES/MPL-2.0.txt) |
| Graphics, maps, sounds of the original and changes to them | [CC BY-SA 3.0](LICENSES/CC-BY-SA-3.0.txt) |
| Added music and sound recordings | [CC0 1.0](LICENSES/CC0-1.0.txt) |

The original license notice is in [LICENSE](LICENSE).

> [!IMPORTANT]
> A few assets inherited from the original have **no clear free license** (two fonts, a few figures showing
> third-party characters or trademarks), and no redistribution license is stated for the logo. Read
> [THIRD_PARTY.md](THIRD_PARTY.md) before you redistribute or use the project commercially. The Skeleton King
> music (`client/audio/music/king.mp3`) and the tavern piano (`client/audio/music/taverne.mp3`) are not free: forks
> must remove them or ask.
