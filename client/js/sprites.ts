var names = [
    'agent', 'axe', 'bat', 'spider', 'spiderboss', 'beachnpc', 'bluesword',
    'boss', 'chest', 'clotharmor', 'coder', 'crab', 'death',
    'deathknight', 'desertnpc', 'eye', 'firefox', 'forestnpc', 'goblin',
    'witch', 'goldenarmor', 'goldensword', 'guard', 'hand',
    'item-axe', 'item-bluesword', 'item-burger', 'item-cake', 'item-firepotion', 'item-flask', 'item-invispotion', 'item-gold',
    'item-manapotion', 'item-scroll-fire', 'item-scroll-ice', 'item-scroll-bolt', 'item-ring-health', 'item-ring-mana',
    'item-ring-knockback', 'item-ring-speed', 'item-amulet-health', 'item-amulet-mana', 'item-amulet-knockback', 'item-amulet-speed',
    'champion', 'chainarmor', 'steelarmor', 'spikedarmor', 'item-chainarmor', 'item-steelarmor',
    'item-spikedarmor', 'item-goldenarmor', 'item-goldensword', 'item-leatherarmor', 'item-mailarmor', 'item-morningstar',
    'item-platearmor', 'item-redarmor', 'item-redsword', 'item-sword1', 'item-sword2', 'king',
    'lavanpc', 'leatherarmor', 'loot', 'mailarmor', 'morningstar', 'nyan',
    'octocat', 'ogre', 'platearmor', 'priest', 'rat', 'redarmor',
    'redsword', 'rick', 'scientist', 'shadow16', 'skeleton', 'skeleton2',
    'sheep', 'blacksheep', 'lumberjack', 'log', 'wood', 'leo', 'leobeach', 'leosword', 'leoarmor', 'chick', 'hen', 'rooster', 'snake', 'sorcerer', 'sparks', 'spectre', 'sword', 'sword1',
    'sword2', 'talk', 'target', 'villagegirl', 'villager', 'wizard'
];

export interface SpriteAnimation {length: number; row: number; start?: number; fps?: number; flipX?: boolean}
export interface SpriteData {
    id: string;
    width: number;
    height: number;
    offset_x?: number;
    offset_y?: number;
    animations: Record<string, SpriteAnimation>;
    // Nur veroeffentlichte Editor-Sprites.
    custom?: boolean;
    path?: string;
}

// Eine Datei fuer alle Figuren (scripts/build-client.mts).
var response = await fetch(new URL('../sprites-all.json', import.meta.url));
if(!response.ok) { throw new Error('Sprites: HTTP ' + response.status); }
var all: Record<string, SpriteData> = await response.json();
var loaded: SpriteData[] = names.map(function(name) {
    if(!all[name]) { throw new Error('Sprite fehlt: ' + name); }
    return all[name]!;
});

    var sprites: Record<string, SpriteData> = {};

    loaded.forEach(function(sprite) {

        sprites[sprite.id] = sprite;
    });

    var custom=(typeof window !== 'undefined' && window.MobstaclePublishedSprites)||{};
    Object.keys(custom).forEach(function(name){
        if(/^custom_[a-f0-9]{32}$/.test(name) && !Object.prototype.hasOwnProperty.call(sprites,name)) {
            sprites[name]=custom[name]!;
        }
    });
export default sprites;
