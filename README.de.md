<div align="center">

![Mobstacle](client/img/common/mobstacle-share.jpg)

**Ein Mehrspieler-Abenteuer in HTML5, direkt im Browser an PC, Handy und Tablet.**

### ▶ [Jetzt spielen auf mobstacle.rickert.cc](https://mobstacle.rickert.cc)

[![Spieler online](https://img.shields.io/endpoint?url=https%3A%2F%2Fmobstacle.rickert.cc%2Fbadge.json&label=Spieler%20online)](https://mobstacle.rickert.cc)
[![Lizenz: MPL 2.0](https://img.shields.io/badge/Code-MPL%202.0-blue)](LICENSES/MPL-2.0.txt)
[![Inhalte: CC BY-SA 3.0](https://img.shields.io/badge/Inhalte-CC%20BY--SA%203.0-lightgrey)](LICENSES/CC-BY-SA-3.0.txt)

[English](README.md) · **Deutsch**

</div>

> [!NOTE]
> Mobstacle ist ein **Fork von [Mozilla BrowserQuest](https://github.com/mozilla/BrowserQuest)**, 2012 von
> [Little Workshop](http://www.littleworkshop.fr) entwickelt. Die originale Pixelgrafik und der Charakter des
> Spiels bleiben erhalten, das Spiel selbst ist stark überarbeitet und erweitert. Es ist ein privates
> Hobbyprojekt, **keine** offizielle Mozilla-Veröffentlichung und steht in keiner Verbindung zu Mozilla oder
> Little Workshop.

## Bilder

| Dorf am Tag | Dorf bei Nacht |
|---|---|
| ![Dorf am Tag](docs/screenshots/village.png) | ![Dorf bei Nacht](docs/screenshots/night.png) |

<details>
<summary>Startseite</summary>

![Startseite](docs/screenshots/title.png)

</details>

## Neu gegenüber BrowserQuest

- **HD-2D-Grafik:** Licht, Schatten, Wasser, Wind, Tag/Nacht und Wetter, alles abschaltbar
- **Größere Welt:** neue Gegenden, Dorfhäuser, Steg und Schiff in neue Länder, beim Bauen neu gemischte Karten
- **Mehr zu tun:** Aufgaben mit Journal, Bosskämpfe, Siegesfest, Errungenschaften, Gold
- **Magie und Ausrüstung:** Spruchrollen, Mana, Ringe, Amulette, neue Rüstungen
- **Taverne und Tischspiele:** Black Jack, Schach, Memory
- **Überall spielbar:** Tastatur, Maus und Touch; Deutsch und Englisch, je Spieler wählbar
- **Moderner Code:** Server und Client in TypeScript, der Server entscheidet über das Spielgeschehen, strenge
  Content Security Policy, PostgreSQL und Redis
- **Selbst betreiben:** Docker-Setup mit täglicher Sicherung, Warteschlange, Verwaltung mit Story-Editor,
  Welt-Editor und Sprite-Import

## Steuerung

| | PC | Handy / Tablet |
|---|---|---|
| Bewegen | `WASD` oder Pfeiltasten | auf dem Spielfeld ziehen |
| Angreifen / ansprechen | Linksklick | Knopf `ATK`, Antippen |
| Zaubern | Rechtsklick | Antippen |
| Chat | `Enter` | Chat-Knopf |
| Aufgabenjournal | `J` | Journal-Knopf |

## Eigenen Server betreiben

### Mit Docker (empfohlen)

Benötigt [Docker](https://docs.docker.com/get-docker/) mit Compose ab Version 2.24.

```bash
git clone https://github.com/r1ckst3/MOBstacle.git mobstacle
cd mobstacle
cp example.env .env      # danach .env bearbeiten und eigene Passwörter setzen
docker compose -p browserquest -f portainer-stack.yml -f compose.local.yml up -d --build
```

<http://localhost:8765> öffnen. Die Verwaltung liegt unter `/admin` (Benutzer `admin`).

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `DB_PASSWORD` | ja | Passwort für PostgreSQL |
| `ADMIN_PASSWORD` | empfohlen | Passwort des Kontos `admin`, mindestens 10 Zeichen. Fehlt es oder ist es kürzer, wird eines erzeugt und ins Server-Log geschrieben. |
| `REDIS_PASSWORD` | nein | Passwort für Redis (nur im Docker-Netz erreichbar) |
| `ANTHROPIC_API_KEY` | nein | die Claude-API schreibt neue Tagesaufgaben. **Die Nutzung rechnet Anthropic ab.** |
| `BQ_BIND` | nein | `127.0.0.1` beschränkt das Spiel auf diesen Rechner; sonst ist es im Heimnetz erreichbar |

- **Aktualisieren:** `git pull`, dann den Befehl `docker compose ... up -d --build` erneut ausführen. Spielstände
  liegen in Docker-Volumes und bleiben erhalten.
- **Sicherung:** der Dienst `backup` sichert Datenbank und Spielstände täglich in das Volume `bqbackup` und
  bewahrt 14 Tage auf.
- **Nie** `docker compose down -v` ausführen, außer alle Spielstände sollen gelöscht werden.
- **Internet / HTTPS:** siehe [docs/https.md](docs/https.md). Den reinen HTTP-Port nicht ins Internet stellen.
- `BQ_NIGHTLY`, Zeitzone und Speichergrenzen stehen in [portainer-stack.yml](portainer-stack.yml).

### Ohne Docker

Benötigt Node.js ab 22.18 (unter 27), PostgreSQL und Redis.

```bash
npm ci
npm run build
npm start
```

<http://localhost:8000> öffnen. Beim ersten Start fragt die Einrichtungsseite den sechsstelligen Code aus dem
Server-Log ab.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `client/` | Spiel im Browser (TypeScript als ES-Module, Build mit esbuild) |
| `server/` | Spielserver, Einrichtungsseite und Verwaltung |
| `shared/` | Protokoll und Typen für beide |
| `tools/map/` | baut die Karten bei jedem Serverstart |
| `docs/` | Notizen: [Verwaltung](docs/admin.md), [HTTPS](docs/https.md) |

Manche internen Namen heißen noch `browserquest` (Docker-Projekt, Datenbank, Variablen `BROWSERQUEST_*`), damit
bestehende Installationen ihre Spielstände behalten.

## Rückmeldungen

Fehlerberichte und Ideen sind als Issues willkommen, auf Deutsch oder Englisch. Sicherheitsprobleme vertraulich
melden, wie in [SECURITY.md](SECURITY.md) beschrieben.

## Mitwirkende

- **Originalspiel:** [BrowserQuest](https://github.com/mozilla/BrowserQuest) von
  [Little Workshop](http://www.littleworkshop.fr) (Franck Lecollinet, Guillaume Lecollinet) für Mozilla
- **Musik (CC0):** *Town Theme RPG* von cynicmusic, *Minstrel Dance* von RandomMind, *Happy Ukelele Island Surfing Theme* von Tarush Singhal, Brandung von moto_harmony
- **Klavier in der Taverne:** gespielt von Jan Rickert, nur für dieses Spiel
- **Musik beim Skelettkönig:** [Klaus Obermaier](https://www.youtube.com/watch?v=kNMqcd-H2gs), mit seiner Freigabe
  nur für dieses Spiel
- **Klänge (CC0):** Pakete von [OpenGameArt](https://opengameart.org), aufgeführt in [THIRD_PARTY.md](THIRD_PARTY.md)
- **Bibliotheken:** `ws`, `pg`, `node-redis`; `class.js` von John Resig, A* von Andrea Giammarchi
- **Logo:** für dieses Projekt mit KI erzeugt, die Monster stammen aus den Originalgrafiken
- Große Teile der Überarbeitung sind mit Hilfe von KI-Programmieragenten entstanden.

## Lizenz

| Teil | Lizenz |
|---|---|
| Code | [Mozilla Public License 2.0](LICENSES/MPL-2.0.txt) |
| Grafiken, Karten, Sounds des Originals und Änderungen daran | [CC BY-SA 3.0](LICENSES/CC-BY-SA-3.0.txt) |
| Ergänzte Musik und Tonaufnahmen | [CC0 1.0](LICENSES/CC0-1.0.txt) |

Der ursprüngliche Lizenzhinweis steht in [LICENSE](LICENSE).

> [!IMPORTANT]
> Einige aus dem Original übernommene Dateien haben **keine eindeutige freie Lizenz** (zwei Schriften, wenige
> Figuren mit Charakteren oder Marken Dritter), und für das Logo ist keine Lizenz zur Weitergabe angegeben.
> Vor Weitergabe oder kommerzieller Nutzung [THIRD_PARTY.md](THIRD_PARTY.md) lesen. Die Musik beim Skelettkönig
> (`client/audio/music/king.mp3`) und das Klavier in der Taverne (`client/audio/music/taverne.mp3`) sind nicht frei:
> Forks müssen sie entfernen oder anfragen.
