import type {ClientMessages} from '../../shared/js/protocol.js';

const LIMITS = {ratCount: 50, skeletonCount: 50, totalKills: 200, totalDmg: 5000, totalRevives: 15};

interface Achievements {
    unlocked: number[];
    ratCount: number;
    skeletonCount: number;
    totalKills: number;
    totalDmg: number;
    totalRevives: number;
}
// Aelterer oder fremder Stand aus dem localStorage: Zahlen koennen Text sein oder fehlen.
type RawAchievements = Partial<Record<keyof typeof LIMITS, number | string>> & {unlocked?: (number | string)[]};

export interface Hero {name: string; weapon: string; armor: string; image: string}
// Weitere Helden neben dem aktuellen; mehr passen nicht auf die Startseite.
const MAX_OTHERS = 4;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

interface SaveData {
    hasAlreadyPlayed: boolean;
    player: Hero;
    heroes?: Hero[];
    achievements: Achievements;
    activeAccountCharacterId: number | string | null;
    guestAchievementsCache: RawAchievements | null;
    accountAchievementCaches: Record<string, RawAchievements>;
    world?: number;
}

export default class Storage {
    progress: Achievements;
    // Aus dem localStorage gelesen und dort nicht geprueft.
    declare data: SaveData;

    constructor() {
        // Stand vom Server; die alten Zahlen im localStorage dienen nur noch der einmaligen Uebernahme.
        this.progress = this.normalizeAchievements({});
        this.resetData();
        this.restore();
        this.ensureDataShape();
    }

    // Kaputter oder fremder Stand darf weder den Start verhindern noch ein fremdes Bild laden.
    restore(): void {
        if(!this.hasLocalStorage() || !localStorage.data) { return; }
        let saved: unknown = null;
        try { saved = JSON.parse(localStorage.data); } catch(error) { return; }
        if(!saved || typeof saved !== 'object' || Array.isArray(saved)) { return; }
        const empty = this.data.player;
        Object.assign(this.data, saved);
        const player = Object.assign(empty, this.data.player);
        if(typeof player.name !== 'string') { player.name = ''; }
        if(typeof player.image !== 'string' || player.image.indexOf('data:image/') !== 0) { player.image = ''; }
        this.data.player = player;
        this.data.heroes = (Array.isArray(this.data.heroes) ? this.data.heroes : [])
            .filter(hero => hero && typeof hero.name === 'string' && hero.name && !same(hero.name, player.name))
            .slice(0, MAX_OTHERS)
            .map(hero => ({name: hero.name, weapon: String(hero.weapon || ''), armor: String(hero.armor || 'clotharmor'),
                image: typeof hero.image === 'string' && hero.image.indexOf('data:image/') === 0 ? hero.image : ''}));
    }

    otherHeroes(): Hero[] { return this.data.heroes || []; }

    // Gemerkter Held mit diesem Namen, aktuell oder nicht.
    hero(name: string): Hero | undefined {
        if(!this.data.hasAlreadyPlayed || !name) { return undefined; }
        return [this.data.player].concat(this.otherHeroes()).find(hero => same(hero.name, name));
    }

    // Diesen Namen zum aktuellen Helden machen; der bisherige bleibt gemerkt.
    switchHero(name: string): void {
        const current = this.data.player;
        if(current.name && !same(current.name, name)) {
            const next = this.hero(name) || {name: name, weapon: '', armor: 'clotharmor', image: ''};
            this.data.heroes = [current].concat(this.otherHeroes().filter(hero => !same(hero.name, name))).slice(0, MAX_OTHERS);
            this.data.player = next;
            // Alte Zahlen gehoeren zum bisherigen Helden und duerfen nicht zum naechsten wandern.
            this.data.achievements = this.normalizeAchievements({});
            this.data.guestAchievementsCache = null;
        }
        this.setPlayerName(name);
    }

    // Aktuellen Helden von diesem Geraet nehmen. false: es war der letzte.
    removeHero(): boolean {
        const next = this.otherHeroes()[0];
        if(!next) { this.clear(); return false; }
        this.data.heroes = this.otherHeroes().slice(1);
        this.data.player = next;
        this.data.achievements = this.normalizeAchievements({});
        this.data.guestAchievementsCache = null;
        this.save();
        return true;
    }

    resetData(): void {
        this.data = {
            hasAlreadyPlayed: false,
            player: {
                name: "",
                weapon: "",
                armor: "",
                image: ""
            },
            achievements: {
                unlocked: [],
                ratCount: 0,
                skeletonCount: 0,
                totalKills: 0,
                totalDmg: 0,
                totalRevives: 0
            },
            activeAccountCharacterId: null,
            guestAchievementsCache: null,
            accountAchievementCaches: {}
        };
    }

    // Neue Welt: Ausruestung und Erfolge dieses Geraets beginnen von vorn, der Name bleibt.
    enterWorld(world: number): void {
        if((this.data.world || 1) === world) { return; }
        const old = this.data, name = old.player && old.player.name;
        this.resetData();
        this.data.hasAlreadyPlayed = old.hasAlreadyPlayed;
        this.data.player.name = name || '';
        this.data.player.armor = 'clotharmor';
        this.data.player.weapon = '';
        this.data.heroes = (old.heroes || []).map(hero => ({name: hero.name, weapon: '', armor: 'clotharmor', image: ''}));
        this.data.activeAccountCharacterId = old.activeAccountCharacterId || null;
        this.data.world = world;
        this.save();
    }

    ensureDataShape(): void {
        if(!this.data.achievements) {
            this.data.achievements = this.normalizeAchievements({});
        }
    }

    normalizeAchievements(value: RawAchievements | null | undefined): Achievements {
        const raw: RawAchievements = value || {};
        const seen: Record<number, boolean> = {},
            // Object.values: auch ein beschaedigter Speicherstand (Objekt statt Liste) bleibt lesbar
            unlocked = Object.values(raw.unlocked || []).map(function(id) {
                return parseInt(String(id), 10);
            }).filter(function(id) {
                if(isNaN(id) || id < 1 || id > 33 || seen[id]) {
                    return false;
                }
                seen[id] = true;
                return true;
            });
        unlocked.sort(function(a, b) { return a - b; });

        const clamp = function(input: number | string | undefined, max: number): number {
            let number = parseInt(String(input), 10);
            if(isNaN(number) || number < 0) { number = 0; }
            return Math.min(number, max);
        };

        return {
            unlocked: unlocked,
            ratCount: clamp(raw.ratCount, LIMITS.ratCount),
            skeletonCount: clamp(raw.skeletonCount, LIMITS.skeletonCount),
            totalKills: clamp(raw.totalKills, LIMITS.totalKills),
            totalDmg: clamp(raw.totalDmg, LIMITS.totalDmg),
            totalRevives: clamp(raw.totalRevives, LIMITS.totalRevives)
        };
    }

    setProgress(counters: number[], unlocked: number[]): void {
        this.progress = this.normalizeAchievements({
            unlocked: unlocked, ratCount: counters[0]!, skeletonCount: counters[1]!,
            totalKills: counters[2]!, totalDmg: counters[3]!, totalRevives: counters[4]!
        });
    }

    // Alter Browser-Stand fuer die einmalige Uebernahme, als Zahlenliste.
    getLegacyProgress(): ClientMessages['PROGRESS'] {
        const state = window.BQAuthState, session = state && state.session,
            data = this.data, caches = data.accountAchievementCaches || {};
        let source: RawAchievements | null = data.achievements;
        if(session && session.loggedIn && session.character) {
            source = caches[String(session.character.id)] || source;
        } else if(data.activeAccountCharacterId) {
            source = data.guestAchievementsCache;
        }
        const old = this.normalizeAchievements(source);
        return [old.ratCount, old.skeletonCount, old.totalKills, old.totalDmg, old.totalRevives].concat(old.unlocked) as ClientMessages['PROGRESS'];
    }

    hasLocalStorage(): boolean {
        return Detect.hasLocalStorage;
    }

    saveLocalOnly(): void {
        if(this.hasLocalStorage()) {
            localStorage.data = JSON.stringify(this.data);
        }
    }

    save(): void {
        this.saveLocalOnly();
    }

    clear(): void {
        if(this.hasLocalStorage()) {
            localStorage.data = "";
            this.resetData();
        }
    }

    hasAlreadyPlayed(): boolean {
        return this.data.hasAlreadyPlayed;
    }

    initPlayer(name: string): void {
        this.data.hasAlreadyPlayed = true;
        this.setPlayerName(name);
    }

    setPlayerName(name: string): void {
        this.data.player.name = name;
        this.save();
    }

    setPlayerImage(img: string): void {
        this.data.player.image = img;
        this.save();
    }

    setPlayerArmor(armor: string): void {
        this.data.player.armor = armor;
        this.save();
    }

    setPlayerWeapon(weapon: string): void {
        this.data.player.weapon = weapon;
        this.save();
    }

    savePlayer(img: string, armor: string, weapon: string): void {
        this.setPlayerImage(img);
        this.setPlayerArmor(armor);
        this.setPlayerWeapon(weapon);
    }

    getAchievementCount(): number {
        return this.progress.unlocked.length;
    }
}
