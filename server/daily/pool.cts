'use strict';
// Nebenaufgaben, die die Dorfbewohner je Spieler anbieten; wohin es zurueckgeht, haengt quests.cts an.
// icon: Bild des Sammelstuecks (client/js/renderer.js, QUEST_ART); 0 = nur Funkeln.
type Quest = {id: string; type: 'gather' | 'kill' | 'deliver' | 'visit'; title: string; ask: string; potions: number; need: number;
    thanks: string; done?: string; icon?: number; area?: string; mob?: string; to?: string; place?: string; scroll?: number};
const gather = (id: string, icon: number, area: string, need: number, title: string, ask: string, potions: number): Quest => ({id, type: 'gather', icon, area, need, title, ask, potions,
    done: 'Alles beisammen!', thanks: 'Genau das habe ich gebraucht. Danke!'});
const kill = (id: string, mob: string, need: number, title: string, ask: string, potions: number): Quest => ({id, type: 'kill', mob, need, title, ask, potions,
    thanks: 'Gut gekämpft! Jetzt ist es wieder sicherer.'});
const deliver = (id: string, to: string, title: string, ask: string, done: string, potions: number): Quest => ({id, type: 'deliver', to, need: 1, title, ask, done, potions,
    thanks: 'Du bist ein treuer Bote.'});
const visit = (id: string, place: string, title: string, ask: string, potions: number): Quest => ({id, type: 'visit', place, need: 1, title, ask, potions,
    done: 'Gesehen!', thanks: 'Gut zu wissen. Danke fürs Nachsehen!'});

const pool: Quest[] = [
    gather('mushroom', 1, 'forest', 3, 'Pilzsammler', 'Bring mir drei Pilze! Pilze wachsen im Wald.', 2),
    gather('gold', 2, 'gold', 1, 'Beutel voll Gold', 'Bring mir einen Beutel Gold! Es glänzt an der Wand einer runden Höhle. Der Eingang ist der Felsbogen im Norden.', 4),
    gather('herb', 3, 'forest', 4, 'Heilkräuter', 'Sammle vier Heilkräuter im Wald.', 3),
    gather('flower', 4, 'meadow', 5, 'Blumenstrauß', 'Pflücke fünf Blumen auf den Wiesen am Dorf.', 2),
    gather('shell', 5, 'beach', 4, 'Muscheln', 'Such vier Muscheln am Südstrand.', 2),
    gather('fish', 6, 'pier', 3, 'Frischer Fisch', 'Hol drei Fische vorne am Steg im Süden.', 2),
    gather('wood', 7, 'forest', 4, 'Feuerholz', 'Mein Herd wird kalt. Bring vier Bündel Holz aus dem Wald.', 2),
    gather('egg', 8, 'meadow', 3, 'Verlegte Eier', 'Die Hühner legen überallhin. Finde drei Eier rund ums Dorf.', 2),
    gather('ring', 9, 'meadow', 1, 'Verlorener Ring', 'Jemand hat beim Dorf seinen Ring verloren. Finde ihn!', 2),
    gather('bottle', 11, 'beach', 1, 'Flaschenpost', 'Am Südstrand soll eine Flaschenpost liegen. Bring sie mir.', 2),
    gather('crystal', 10, 'desert', 3, 'Sandkristalle', 'In der Wüste im Norden liegen Kristalle. Bring mir drei. Sei auf der Hut!', 4),
    kill('rats', 'rat', 6, 'Rattenplage', 'Die Ratten werden frech. Erlege sechs.', 2),
    kill('crabs', 'crab', 5, 'Krabbenjagd', 'Erlege fünf Krabben.', 2),
    kill('bats', 'bat', 4, 'Flattertiere', 'Verscheuche vier Fledermäuse.', 3),
    kill('goblins', 'goblin', 4, 'Goblinbande', 'Vertreibe vier Goblins.', 3),
    kill('skeletons', 'skeleton', 5, 'Klappernde Knochen', 'Bring fünf Skelette zur Ruhe.', 3),
    deliver('bread', 'PRIEST', 'Brot für den Priester', 'Bring dem Priester im Dorf dieses Brot.', 'Frisches Brot! Richte meinen Dank aus.', 1),
    deliver('parcel', 'BEACHNPC', 'Päckchen zum Strand', 'Bring dieses Päckchen zur Gestalt am Strand im Südosten.', 'Für mich? Danke! Grüß das Dorf.', 2),
    deliver('toy', 'AGENT', 'Holzpferd', 'Bring dem Kind im Dorf dieses Holzpferd.', 'Ein Pferdchen! Danke!', 1),
    visit('pier', 'pier', 'Schiff in Sicht', 'Geh vorne auf den Steg und sieh nach dem Schiff.', 1),
    visit('woods', 'woods', 'Waldwache', 'Sieh an den funkelnden Stellen im Wald nach dem Rechten.', 2),
    visit('cave', 'cave', 'Dunkler Bogen', 'Wirf einen Blick auf den Felsbogen der Höhle im Norden.', 2),
    visit('witch', 'witch', 'Die Hexe', 'Schau vorsichtig vor die Tür des Hexenhauses im Wald.', 3)
];
module.exports = pool;
export type Api = typeof pool;
export type {Quest};
