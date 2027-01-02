import Class from './lib/class.js';
import Area from './area.js';
import Sfx from './sfx.js';
import MusicLoop from './music-loop.js';
import type {GridPos} from './entity.js';

// Eine MusicLoop mit den Merkern fuer das Ueberblenden.
type Sound = Pick<MusicLoop, 'play' | 'pause' | 'volume' | 'currentTime' | 'readyState' | 'paused' | 'ended' | 'fadingIn' | 'fadingOut'>;
export interface Music {sound: Sound; name: string}
type MusicArea = Area & {musicName: string};
// Musik, die dem Spiel beiliegt: Schleifenpunkte in Sekunden (Herkunft: THIRD_PARTY.md).
const LOOPS = {village: {url: 'audio/music/village.mp3', start: 0.5, end: 97.515011},
    feast: {url: 'audio/music/party.mp3', start: 0.5, end: 56.807710},
    // Klavier in der Taverne (Jan Rickert): nur im Gebiet 'saloon' der Karte
    saloon: {url: 'audio/music/taverne.mp3', start: 0.5, end: 34.492},
    beach: {url: 'audio/music/beach.mp3', start: 0.5, end: 136.310612},
    // Thronsaal des Skelettkoenigs (Gebiet 'boss'): Klaus Obermaier, 37 Takte bei 125 BPM
    boss: {url: 'audio/music/king.mp3', start: 0.5, end: 71.537958},
    // Leise Klangkulisse im Norden: Trommeln im Wald (nachts mit Grillen und Eule), Wind im Oedland,
    // Grollen im Lavagebiet, Tropfen in den Hoehlen. Die nordischen Schleifen sind gegenueber Dorf/Strand
    // deutlich leiser gemischt, daher ein eigener Pegel ueber `boost`.
    forest: {url: 'audio/music/forest.mp3', start: 0.5, end: 56.970590, boost: 4},
    // forestNight bleibt bei 2: der Nachtklang passte so schon.
    forestNight: {url: 'audio/music/forest-night.mp3', start: 0.5, end: 56.970590, boost: 2},
    desert: {url: 'audio/music/desert.mp3', start: 0.5, end: 53.5, boost: 4},
    lavaland: {url: 'audio/music/lavaland.mp3', start: 0.5, end: 46.5},
    cave: {url: 'audio/music/cave.mp3', start: 0.5, end: 57.5}};
// Diese blenden weich ein statt mit voller Lautstaerke zu beginnen.
const SOFT = ['feast', 'forest', 'forestNight', 'desert', 'lavaland', 'cave'];
const GAP = 8;
// Brandung und Moewen am Suedmeer: bis SURF_FULL Felder vor dem Ufer voll, ab SURF_NONE still.
const SURF = {url: 'audio/music/surf.mp3', start: 0.5, end: 54.506531}, SURF_FULL = 4, SURF_NONE = 12, SEA_DEPTH = 14;
type Shore = {row: number; left: number; right: number; off: number[]};

// 0 (fern vom Meer) bis 1 (am Wasser).
function seaNearness(coast: Shore | null | undefined, at: GridPos | null | undefined): number {
    if(!coast || !at || at.gridX < coast.left || at.gridX > coast.right || at.gridY > coast.row + SEA_DEPTH) { return 0; }
    const distance = coast.row + (coast.off[at.gridX * 16 + 8] || 0) / 16 - at.gridY;
    return Math.max(0, Math.min(1, (SURF_NONE - distance) / (SURF_NONE - SURF_FULL)));
}
interface AudioGame {renderer: {mobile: boolean}; nightDark?: number; map?: {coast?: Shore | null} | null; player?: (GridPos & {isDead?: boolean}) | null}

export interface AudioManager {
    enabled: boolean;
    sounds: Record<string, Sound[] | null>;
    game: AudioGame;
    currentMusic: Music | null;
    areas: MusicArea[];
    soundNames: string[];
    feastUntil: number;
    feastTimer: ReturnType<typeof setTimeout> | undefined;
    toggle(): void;
    getSound(name: string): Sound | null;
    start(sound: Sound): void;
    playSound(name: string): void;
    addArea(x: number, y: number, width: number, height: number, musicName: string): void;
    getSurroundingMusic(entity: GridPos | null | undefined): Music | null;
    feast(ms: number): void;
    surf: MusicLoop;
    updateSurf(): void;
    updateMusic(): void;
    isCurrentMusic(music: Music): boolean | null;
    playMusic(music: Music | null, blend?: boolean): void;
    resetMusic(music: Music | null): void;
    fadeOutMusic(music: Music, ended_callback: (music: Music) => void): void;
    fadeInMusic(music: Music): void;
    clearFadeOut(music: Music): void;
    clearFadeIn(music: Music): void;
    fadeOutCurrentMusic(): void;
}

    var AudioManager = Class.extend<AudioManager, [game: AudioGame]>({
        init: function(game) {
            var self = this;

            this.enabled = true;
            this.sounds = {};
            this.game = game;
            this.currentMusic = null;
            this.areas = [];
            this.soundNames = ["loot", "hit1", "hit2", "hurt", "heal", "chat", "revive", "death", "firefox", "achievement", "kill1", "kill2", "noloot", "teleport", "chest", "npc", "npc-end"];

            this.surf = new MusicLoop(SURF);

            Object.entries(LOOPS).forEach(function([name, track]) { self.sounds[name] = [new MusicLoop(track)]; });

            this.soundNames.forEach(function(name) { if(name !== 'hit1' && name !== 'hit2') { Sfx.load(name, 'audio/sounds/' + name + '.mp3'); } });
            // Aufnahmen (CC0) fuer Zauber und Klingen
            ['fireball', 'icecast', 'ice', 'bolt', 'swing', 'hit1', 'hit2', 'drink'].forEach(function(name) { Sfx.load(name, 'audio/sounds/' + name + '.wav'); });
        },

        toggle: function() {
            if(this.enabled) {
                this.enabled = false;

                if(this.currentMusic) {
                    this.resetMusic(this.currentMusic);
                }
                this.surf.pause();
            } else {
                this.enabled = true;

                if(this.currentMusic) {
                    this.currentMusic = null;
                }
                this.updateMusic();
            }
        },

        getSound: function(name) {
            return this.sounds[name]?.[0] ?? null;
        },

        start: function(sound) {
            var started = sound.play();
            if(started && started.catch) { started.catch(function() {}); }
        },

        playSound: function(name) {
            if(this.enabled) { Sfx.play(name); }
        },

        addArea: function(x, y, width, height, musicName) {
            // Ab Spalte 112 liegen Innenraeume und Hoehlen: dort gibt es weder Wind noch Lava.
            if((musicName === 'desert' || musicName === 'lavaland') && x >= 110) { return; }
            var area = new Area(x, y, width, height) as MusicArea;
            area.musicName = musicName;
            this.areas.push(area);
        },

        getSurroundingMusic: function(entity) {
            var music: Music | null = null,
                area = this.areas.find(function(area) {
                    return area.contains(entity);
                });

            // Die gestreckte Karte hat Streifen zwischen den Regionen: dort gilt das naechste Gebiet.
            if(!area && entity && entity.gridX < 110) {
                var best = GAP + 1;
                this.areas.forEach(function(a) {
                    var far = Math.max(a.x - entity.gridX, entity.gridX - (a.x + a.width - 1),
                        a.y - entity.gridY, entity.gridY - (a.y + a.height - 1));
                    if(far < best) { best = far; area = a; }
                });
            }

            if(area) {
                // nightDark setzt nightfx: 0 = Tag, 1 = tiefe Nacht
                var name = area.musicName === 'forest' && (this.game.nightDark || 0) > 0.5 ? 'forestNight' : area.musicName;
                music = { sound: this.getSound(name)!, name: name };
            }
            return music;
        },

        // Siegesfest: noch ms lang Partymusik statt Gebietsmusik (0 = vorbei). Auch stumm gemerkt,
        // damit Einschalten mitten im Fest passt.
        feast: function(ms) {
            var self = this, update = function() {
                if(self.game.player && !self.game.player.isDead) { self.updateMusic(); }
            };
            clearTimeout(this.feastTimer);
            this.feastUntil = ms > 0 ? Date.now() + ms : 0;
            if(ms > 0) {
                this.feastTimer = setTimeout(function() {
                    self.feastUntil = 0;
                    update();
                }, ms);
            }
            update();
        },

        // Am Meer loesen Brandung und Moewen die Strandmusik ab.
        updateSurf: function() {
            var near = seaNearness(this.game.map?.coast, this.game.player),
                beach = this.sounds['beach']?.[0] as MusicLoop | undefined;
            if(beach) { beach.duck = 1 - near; }
            this.surf.volume = near;
            if(near === 0) {
                if(!this.surf.paused) { this.surf.pause(); }
            } else if(this.surf.paused) {
                this.surf.play();
            }
        },

        updateMusic: function() {
            if(this.enabled) {
                this.updateSurf();
                var music: Music | null = Date.now() < this.feastUntil ?
                    { sound: this.getSound('feast')!, name: 'feast' } : this.getSurroundingMusic(this.game.player);

                if(music) {
                    if(!this.isCurrentMusic(music)) {
                        // zum Fest und zurueck sowie in die Klangkulisse weich einblenden
                        var blend = SOFT.includes(music.name) || this.currentMusic?.name === 'feast';
                        if(this.currentMusic) {
                            this.fadeOutCurrentMusic();
                        }
                        this.playMusic(music, blend);
                    }
                } else {
                    this.fadeOutCurrentMusic();
                }
            }
        },

        isCurrentMusic: function(music) {
            return this.currentMusic && (music.name === this.currentMusic.name);
        },

        playMusic: function(music, blend) {
            if(this.enabled && music && music.sound) {
                if(music.sound.fadingOut) {
                    this.fadeInMusic(music);
                } else {
                    music.sound.volume = blend ? 0 : 1;
                    this.start(music.sound);
                    if(blend) { this.fadeInMusic(music); }
                }
                this.currentMusic = music;
            }
        },

        resetMusic: function(music) {
            if(music && music.sound && music.sound.readyState > 0) {
                music.sound.pause();
                music.sound.currentTime = 0;
            }
        },

        fadeOutMusic: function(music, ended_callback) {
            var self = this;
            if(music && !music.sound.fadingOut) {
                this.clearFadeIn(music);
                music.sound.fadingOut = setInterval(function() {
                    var step = 0.02,
                        volume = music.sound.volume - step;

                    if(self.enabled && volume >= step) {
                        music.sound.volume = volume;
                    } else {
                        music.sound.volume = 0;
                        self.clearFadeOut(music);
                        ended_callback(music);
                    }
                }, 50);
            }
        },

        fadeInMusic: function(music) {
            var self = this;
            if(music && !music.sound.fadingIn) {
                this.clearFadeOut(music);
                music.sound.fadingIn = setInterval(function() {
                    var step = 0.01,
                        volume = music.sound.volume + step;

                    if(self.enabled && volume < 1 - step) {
                        music.sound.volume = volume;
                    } else {
                        music.sound.volume = 1;
                        self.clearFadeIn(music);
                    }
                }, 30);
            }
        },

        clearFadeOut: function(music) {
            if(music.sound.fadingOut) {
                clearInterval(music.sound.fadingOut);
                music.sound.fadingOut = null;
            }
        },

        clearFadeIn: function(music) {
            if(music.sound.fadingIn) {
                clearInterval(music.sound.fadingIn);
                music.sound.fadingIn = null;
            }
        },

        fadeOutCurrentMusic : function() {
            var self = this;
            if(this.currentMusic) {
                this.fadeOutMusic(this.currentMusic, function(music) {
                    self.resetMusic(music);
                });
                this.currentMusic = null;
            }
        }
    });

export default AudioManager;
