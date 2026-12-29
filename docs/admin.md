# Verwaltung / Administration

## Story Editor

Open:

```text
/admin/story-editor
```

The editor can create and publish campaign definitions containing:

- stories and chapters;
- missions;
- NPC mission givers;
- introductory and completion dialogue;
- objectives: talk, kill, collect, visit, interact or custom;
- quantities and target IDs;
- rewards: item, achievement, story flag or custom;
- linear next-mission links;
- player choices and branching narrative conditions;
- draft and published states.

Story definitions are stored privately under `var/` and are not committed to Git.

Published stories are consumed by the story runtime (`server/story/`).

## World Editor

Open:

```text
/admin/world-editor
```

The World Editor includes:

- visual logical map canvas with zoom and optional grid;
- collision painting/removal;
- placement and removal of NPCs and mobs;
- creation and editing of rectangular mob spawn areas;
- reusable custom NPC profiles with name, existing base sprite, custom dialogue and Story Editor hooks;
- reusable custom mob profiles with existing base sprite, HP, armor, attack, respawn time, chase distance and configurable drops;
- Brain System configuration for NPCs and mobs;
- draft workflow before publication;
- preservation of the original map as the protected base;
- previous published server-map snapshots under the private `var/` configuration directory;
- synchronized generation of server and browser client map data;
- automatic loading of the published server world after the Node.js project is restarted.

A custom NPC can therefore reuse an original sprite such as `guard`, receive a unique name/dialogue, be linked to story/mission IDs and receive its own behavior preset. A custom mob can reuse a sprite such as `rat` while having independent combat statistics, respawn configuration, loot table and behavior.

Publishing generates private runtime map files rather than modifying the original repository map files. The browser receives the corresponding published client map automatically, keeping collision, doors and checkpoints synchronized with the server.

### Tile layers

A map cell holds one tile ID or a list of IDs, drawn from bottom to top. IDs count from 1, as in the game (0 is an
empty layer, -1 an empty cell). "Edited layer" selects what pencil, eraser, rectangle and fill change: one layer,
a new layer on top, or the whole cell. The other layers stay as they are.

Publishing copies everything that was not edited verbatim from the map the draft is based on, including fields the
editor does not show.

### Published maps and `tools/map/apply.js`

At every start `apply.js` rebuilds `client/maps` and `server/maps` from `tools/map/original` (map of the day, random
cave, longer zones, so the height changes too). The editor writes only to the config directory
(`BROWSERQUEST_CONFIG_DIR`), which `apply.js` never touches:

| File | Content |
| --- | --- |
| `world-editor.json` | draft, with `baseId` = the map it is based on |
| `world-editor-bases/<id>.{server,client}.json` | that map, kept because the next start replaces it |
| `world_server_published.json`, `world_client_published.json` / `.js` | the published world |
| `world-versions/` | published versions |

- **A published map wins.** While these files exist, server and browser use them and the freshly built map is ignored:
  no daily variation, and a voyage to a new island resets progress but shows the same map (with the old world number).
- **Back to the daily map:** stop the server, move the three `world_*_published.*` files out of the config directory
  and start it again. There is no button for this.
- Drafts and versions keep their own base map, so they stay complete after a restart. The editor says so when a draft
  is based on an earlier map; "Restore original map" starts over from today's map. An untouched draft follows
  today's map by itself.
- The base files (about 1 MB each) are not cleaned up. Delete none that a draft or version still names.
- Drafts from the old editor (no `baseId`) stored every stacked cell as -1. If they fit today's map, those cells are
  restored from it; stacked cells that were erased on purpose come back as well. Otherwise only profiles and settings
  are kept, and the old file is saved as `world-editor.json.editor-antigo`. Versions published by the old editor are
  damaged and cannot be restored.

## Sprite Importer — Phase 6 foundation

Administrators can open `/admin/sprite-importer` from the World Editor to import
PNG sprite sheets, inspect grid frames, and store the assets privately.

- Accepted: PNG 8-bit RGB, RGBA, grayscale or indexed, non-interlaced.
- Maximum uploaded file: 2 MiB; maximum image area: 4 megapixels.
- Frame dimensions are configurable (1–1024 px per axis) and must divide
  the full sheet dimensions exactly; at most 4,096 frames per import.
- Imported assets are stored under the installation's private
  `var/sprite-imports` equivalent (the same `configDir` used by the admin panel),
  outside the public `client/img` assets. Existing game sprites are unchanged.
- The PNG preview URL requires a current admin session. Invalid PNG chunks,
  CRCs, oversized compressed payloads and invalid frame geometry are rejected.
- **Import does not yet publish or bind a sprite to an NPC/mob.**
  The next Phase 6 delivery maps animation directions and integrates
  an explicitly published asset into the existing client sprite registry.
  Do not reference an imported ID as a sprite kind until integration ships.

## Brain System

Version **0.4.0** introduces a lightweight behavior engine shared by NPCs and mobs. It is deliberately **not a neural network**: decisions are deterministic game logic using perception, short memory, priorities and small behavior states, so it remains inexpensive enough for a browser multiplayer game.

The server is authoritative. Clients only receive normal Mobstacle movement/combat messages, so different players see the same NPC and mob behavior.

NPC behavior currently supports:

- wandering inside a configurable radius;
- patrol routes;
- following nearby players;
- fleeing from nearby mobs;
- configurable vision range and thinking interval;
- short memory of recently seen players and threats.

Mob behavior currently supports:

- wandering;
- proactively detecting and acquiring players;
- chasing an active target;
- fleeing below a configurable health percentage;
- territorial/leash limits;
- abandoning combat and returning toward the spawn/home position;
- configurable vision, movement radius and thinking interval.

The World Editor exposes presets so common entities can be configured quickly:

- NPC: **Villager**, **Merchant**, **Guard** and **Companion**;
- mob: **Aggressive**, **Coward**, **Territorial** and **Passive**.

NPCs and mobs receive a brain by default. A legacy NPC sprite that has no walking animation can still move: the client safely falls back to an available idle frame rather than failing. A complete imported walking spritesheet can later provide the full visual animation without changing the server behavior.

The current movement solver intentionally remains small and inexpensive, choosing valid neighboring tiles while respecting map collision and occupied positions. More advanced route planning can be added later without changing the Brain System profile format.

## Inaktive Spieler

Wer 30 Tage nicht gespielt hat, wird einmal am Tag gelöscht (Gäste samt Name, Gold und Fortschritt; Spielerkonten samt Held). Gesperrte Konten und Admins bleiben. Die Frist für vorhandene Gäste beginnt mit der Einführung. `BQ_INACTIVE_DAYS` ändert die Tage, `0` schaltet ab (`server/js/inactive.cts`).
