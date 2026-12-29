# Lizenzen und Fremdanteile

*English summary:* Mobstacle is a fork of Mozilla BrowserQuest by Little Workshop. Code is MPL 2.0, content
CC BY-SA 3.0, added music and recordings CC0. **Exception:** `client/audio/music/king.mp3` by Klaus Obermaier and
`client/audio/music/taverne.mp3` (piano played by Jan Rickert) are used with permission in this game only; forks
and other projects must remove them or ask. **Unclear license:** the fonts AdvoCut and GraphicPixel, the
figures `nyan`, `octocat` and `firefox`, and the AI-generated logo (no redistribution license stated). The
details below are in German.

Mobstacle ist ein Fork. Grundlage ist [Mozilla BrowserQuest](https://github.com/mozilla/BrowserQuest), erstellt von
[Little Workshop](http://www.littleworkshop.fr): Franck Lecollinet und Guillaume Lecollinet.

| Was | Lizenz | Volltext |
|---|---|---|
| Code (Original und Erweiterungen) | MPL 2.0 | [LICENSES/MPL-2.0.txt](LICENSES/MPL-2.0.txt) |
| Inhalte: Grafiken, Karten, Sounds des Originals | CC BY-SA 3.0 | [LICENSES/CC-BY-SA-3.0.txt](LICENSES/CC-BY-SA-3.0.txt) |

Der ursprüngliche Lizenzhinweis steht unverändert in [LICENSE](LICENSE).
Die Musik des Originals ist nicht Teil dieses Repositorys; in `client/audio/music/` liegt nur die unten
genannte Musik (freie Stücke und zwei mit Freigabe für dieses Spiel).

## Änderungen an den Inhalten
Die Originalinhalte wurden bearbeitet und ergänzt (auch umgestellte Karten). Bearbeitungen und neue
Grafiken dieses Projekts stehen ebenfalls unter CC BY-SA 3.0.

Die genannten Erzeugerskripte (`tools/make-*.cts`) gehören zur Entwicklung und liegen nicht in der
veröffentlichten Fassung.

| Dateien in `client/img` | Herkunft |
|---|---|
| geänderte NPC-Figuren (Laufbilder) | `tools/make-npcwalk.cts`, aus den Originalfiguren |
| `chainarmor`, `spikedarmor`, `steelarmor`, `champion` und Symbole dazu | `tools/make-armors.cts`, aus Originalfiguren |
| Ringe, Amulette | `tools/make-jewels.cts` |
| Standardheld `common/hero.png` | `tools/make-hero.cts`, aus Originalfiguren |
| Erfolgsmünzen 21–31 (unterste Zeile in `achievements.png`) | `tools/make-medals.cts`, eigene Motive; Münzform und Farben von den Originalmünzen (CC BY-SA 3.0) |
| Goldmünze `item-gold.png` | `tools/make-gold.cts`, von Grund auf gezeichnet |
| Unsichtbarkeitstrank `item-invispotion.png` | `tools/make-invispotion.cts`, von Grund auf gezeichnet |
| Spruchrollen, Manatrank | `tools/make-scrolls.cts`, `tools/make-manapotion.cts` |
| `witch`, `common/witchhouse.png` | `tools/make-witch.cts`, aus Originalfigur und -kacheln |
| `sheep`, `blacksheep`, `common/fence.png` | `tools/make-sheep.cts` |
| `common/dragon.png`, `common/furniture.png`, `common/pier.png`, `common/ship.png` | `tools/make-dragon.cts`, `make-furniture.cts`, `make-ship.cts` |
| `common/saloon.png` (Theke, Klavier, Pianist, Black-Jack-Tisch, Schild) | `tools/make-saloon.cts`, von Grund auf gezeichnet |
| `3/button-revive.png` | `tools/make-revive-button.cts`, aus der Originalgrafik |
| `icons/*.png` (gekreuzte Schwerter) | im Projekt erstellt, kein Erzeugerskript im Repository |

Die Möbel der Arztstube zeichnet `client/js/sunnyside-art.js` aus eigenen Rechtecken (der Dateiname
ist historisch).

## Neue Tonaufnahmen (CC0 1.0, opengameart.org)
| Dateien in `client/audio/sounds` | Paket |
|---|---|
| `fireball.wav`, `hit1.wav`, `hit2.wav` | 80 CC0 RPG SFX |
| `bolt.wav` (gemischt) | 100 CC0 SFX |
| `icecast.wav`, `ice.wav` | Ice spells |
| `swing.wav` | 20 Sword Sound Effects (StarNinjas) |
| `drink.wav` (Schlucke 2, 3, 5 aneinandergehaengt) | Bottle & drink sounds (qubodup), <https://opengameart.org/content/liquid-bottle-drink-set> |

Volltext: [LICENSES/CC0-1.0.txt](LICENSES/CC0-1.0.txt)

## Musik
| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/village.mp3` | Town Theme RPG | cynicmusic (cynicmusic.com, pixelsphere.org) | CC0 1.0 | <https://opengameart.org/content/town-theme-rpg> |

Angabe auf der Quellseite (abgerufen am 26.12.2026): „License(s): CC0“, „Now CC0 Public Domain License!“.
Bearbeitet: als Schleife geschnitten (97,015 s, Ausklang unter den Neuanfang gelegt), leiser gemacht, neu
als MP3 kodiert. Die Schleifenpunkte stehen in `client/js/audio.ts`.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/party.mp3` | Medieval: Minstrel Dance | RandomMind | CC0 1.0 | <https://opengameart.org/content/medieval-minstrel-dance> |

Angabe auf der Quellseite (abgerufen am 27.12.2026): „License(s): CC0“, „Can be freely used for your projects
(CC0 license). Credits are appreciated but not required!“
Bearbeitet: aus der Schleifenfassung `Loop_Minstrel_Dance.wav` (56,308 s), um 12,9 dB leiser (Lautheit wie die
Dorfmusik), je 0,5 s Schleifenfortsetzung davor und danach, als MP3 (160 kbit/s) kodiert.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/taverne.mp3` | Klavier in der Taverne | gespielt von Jan Rickert | Keine freie Lizenz: Verwendung in Mobstacle | eigene Aufnahme |

Der Projektinhaber hat am 29.12.2026 erklärt, dass die Aufnahme in Mobstacle verwendet werden darf. Die Erlaubnis
gilt nicht für Forks oder andere Projekte; wer das Repository weiterverwendet, muss die Datei entfernen oder selbst
fragen.
Bearbeitet: aus der Aufnahme 34,0 s als Schleife, Nachklang unter den ersten Anschlag gelegt, um etwa 12 dB leiser,
je 0,5 s Schleifenfortsetzung davor und danach, als MP3 (112 kbit/s, mono) kodiert.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/beach.mp3` | Happy Ukelele Island Surfing Theme | Tarush Singhal | CC0 1.0 | <https://opengameart.org/content/happy-ukelele-island-surfing-theme> |

Angabe auf der Quellseite (abgerufen am 28.12.2026): „License(s): CC0“.
Bearbeitet: aus `ukele.mp3` (135,8 s), um 12,9 dB leiser (bewusst leiser als die Dorfmusik), je 0,5 s Schleifenfortsetzung
davor und danach, als MP3 (128 kbit/s) kodiert.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/surf.mp3` | surf waves seagulls australia | moto_harmony | CC0 1.0 | <https://freesound.org/s/201284/> |

Angabe auf der Quellseite (abgerufen am 28.12.2026): „Creative Commons 0“.
Bearbeitet: als Schleife geschnitten (Ende 2 s in den Anfang ueberblendet), Lautheit -26 LUFS, je 0,5 s
Schleifenfortsetzung davor und danach, als MP3 (128 kbit/s) kodiert.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/king.mp3` | Flame FIRE 8 Voice Percussion Synth - morph function (Ausschnitt) | Klaus Obermaier | Keine freie Lizenz: Freigabe für dieses Spiel | <https://www.youtube.com/watch?v=kNMqcd-H2gs> |

Klaus Obermaier hat dem Projektinhaber schriftlich zugestimmt (bestätigt am 28.12.2026): Nutzung im Spiel und
Veröffentlichung der Datei mit dem Repository dieses Spiels. Die Zustimmung gilt nicht
für Forks oder andere Projekte; wer das Repository weiterverwendet, muss die Datei entfernen oder selbst fragen.
Bearbeitet: 37 Takte (71,0 s) ab Sekunde 8,39 als Schleife, erster Schlag überblendet, um 13,9 dB leiser
(Lautheit wie die Dorfmusik), je 0,5 s Schleifenfortsetzung davor und danach, als MP3 (160 kbit/s) kodiert.

| Datei | Titel | Urheber | Lizenz | Quelle |
|---|---|---|---|---|
| `client/audio/music/forest.mp3` | Trommeln im Wald, aus Einzelschlägen von „BASS BENDIR“ | hadescolossus (Schläge), Takt für Mobstacle gesetzt | CC0 1.0 | <https://freesound.org/s/696751/> |
| `client/audio/music/desert.mp3` | Wind in the Mexican Desert (Ausschnitt) | Sassaby | CC0 1.0 | <https://freesound.org/s/827840/> |
| `client/audio/music/forest-night.mp3` | Crickets at night in a forest | LukaCafuka | CC0 1.0 | <https://freesound.org/s/750874/> |
| (in `forest-night.mp3`) | Barred Owl Hooting, Distant | TheKingOfGeeks360 | CC0 1.0 | <https://freesound.org/s/784609/> |
| `client/audio/music/lavaland.mp3` | Volcano | morganpurkis | CC0 1.0 | <https://freesound.org/s/385098/> |
| (in `lavaland.mp3`) | Lava Loop 1 und 2 | Fission9 | CC0 1.0 | <https://freesound.org/s/474849/>, <https://freesound.org/s/474850/> |
| `client/audio/music/cave.mp3` | Water Dripping in Cave | Sclolex | CC0 1.0 | <https://freesound.org/s/177958/> |

Lizenzangabe auf den Quellseiten geprüft am 29.12.2026 (publicdomain/zero). Bearbeitet: Trommeln mit 68 BPM über
16 Takte neu gesetzt, mit Hall, 7 dB leiser als die Dorfmusik; Wind Sekunde 8 bis 66 als Schleife (5 s überblendet),
tiefes Rumpeln gefiltert, 8 dB leiser als die Dorfmusik. Nachts: Grillen mit leiseren Trommeln und drei Eulenrufen.
Lava: Grollen mit Blubbern, das Zischen ist selbst erzeugt. Höhle: Tropfen mit Echo auf leisem Rauschen. Je 0,5 s Schleifenfortsetzung davor und danach.

## Logo und Titelbild „Mobstacle“
Das Bild mit dem Schriftzug „MOBstacle“ wurde im Auftrag des Projektinhabers mit KI erzeugt und von
ihm bereitgestellt. Eine Lizenz zur Weitergabe ist dafür nicht angegeben. Der grüne Schleim des Bildes
wurde entfernt. Daraus entstanden sind `client/img/common/mobstacle-logo.png`,
`client/img/common/mobstacle-share.jpg`, `client/img/common/favicon.png` und `client/img/icons/*.png`.
Die Monsterschar in Logo und Vorschaubild (und der Holzgrund des Vorschaubilds) stammt aus den
Grafiken des Originals (CC BY-SA 3.0).

## Mitgelieferte Bibliotheken
| Datei | Autor | Lizenz |
|---|---|---|
| `client/js/lib/class.js`, `server/js/lib/class.cts` | John Resig | MIT |
| `client/js/astar.ts` | Andrea Giammarchi (nach TypeScript übertragen) | MIT |

Volltexte: [LICENSES/MIT.txt](LICENSES/MIT.txt), [LICENSES/BSD-3-Clause.txt](LICENSES/BSD-3-Clause.txt).
Die `*.d.ts` in `client/js/lib` gehören zum Projektcode (MPL 2.0).

## npm-Pakete
Nicht im Repository enthalten. Laufzeit: `pg`, `redis`, `ws` (alle MIT); Versionen in
`package-lock.json`.

## Offen: Lizenz unklar
Unverändert aus dem Original übernommen, aber ohne eindeutige Freigabe:

| Was | Warum unklar |
|---|---|
| Schrift AdvoCut (`client/fonts/advocut-webfont.*`) | Vermerk in der Datei: „(c) homebrainbox, 2001. All rights reserved.“ Keine freie Lizenz angegeben. |
| Schrift GraphicPixel (`client/fonts/graphicpixel-webfont.*`) | Vermerk „(C) GiorgioCat“. Keine freie Lizenz angegeben. |
| Figuren `nyan`, `octocat` | Zeigen Figuren bzw. Marken Dritter (Nyan Cat, GitHub); CC BY-SA deckt diese Rechte nicht zwingend ab. |
| Figur und Ton `firefox` | Firefox ist eine Marke von Mozilla. |

Die Schriften und Figuren bleiben als Teil des Originals enthalten.

## Name
„BrowserQuest“ und „Mozilla“ sind Bezeichnungen der jeweiligen Rechteinhaber. Mobstacle ist ein
privater Fork und keine offizielle Mozilla-Veröffentlichung.
