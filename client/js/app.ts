import Class from './lib/class.js';
import PlayerList from './playerlist.js';
import Storage from './storage.js';
import type Config from './config.js';

export interface Achievement {name: string; desc: string; hidden?: boolean}
export interface Jewels {rings: string[]; amulet: string | null}
// Maus- oder Zeigerposition; aeltere Ereignisse kennen nur pageX/pageY.
export interface PointerPosition {clientX?: number; clientY?: number; pageX?: number; pageY?: number}

// Was die Oberflaeche vom Spiel braucht (game.js).
export interface AppGame {
    client?: Parameters<typeof PlayerList.toggle>[0];
    started: boolean;
    map: {isLoaded?: boolean} | null;
    player: {frog?: unknown; getWeaponName(): string | null; getSpriteName(): string} | null;
    renderer: {mobile: boolean; tablet: boolean; getWidth(): number; getHeight(): number;
        getScaleFactor(): number; rescale(factor: number): void};
    mouse: {x: number; y: number};
    storage: Storage;
    jewels?: Jewels | null;
    loadMap(): void;
    setServerOptions(host: string, port: number, username: string): void;
    run(started_callback: () => void): void;
    resize(): void;
    updateBars(): void;
    getAchievementById(id: number): Achievement | null | undefined;
    onPlayerHealthChange(callback: (hp: number, maxHp: number) => void): void;
    onPlayerHurt(callback: () => void): void;
}

type ClickHandler = () => void;
type Interval = ReturnType<typeof setInterval>;

export interface App {
    currentPage: number;
    blinkInterval: Interval | null;
    announcementTimeout: Interval | null;
    previousState: string | null;
    isParchmentReady: boolean;
    ready: boolean;
    storage: Storage;
    watchNameInputInterval: Interval;
    playButtons: NodeListOf<Element>;
    playDivs: NodeListOf<HTMLElement>;
    game: AppGame;
    isMobile: boolean;
    isTablet: boolean;
    isDesktop: boolean;
    supportsWorkers: boolean;
    // Setzt Game beim Erzeugen.
    config: typeof Config;
    pageReset?: () => void;
    messageTimer?: Interval;
    lastSaying?: string;

    setPlayHandler(handler: ClickHandler | null): void;
    setGame(game: AppGame): void;
    center(): void;
    canStartGame(): unknown;
    tryStartingGame(username: string | null, starting_callback?: () => void): void;
    startGame(username: string, starting_callback?: () => void): void;
    start(username: string): void;
    setMouseCoordinates(event: PointerPosition): void;
    initHealthBar(): void;
    blinkHealthBar(): void;
    toggleButton(): void;
    hideIntro(hidden_callback: () => void): void;
    showChat(): void;
    hideChat(): void;
    toggleInstructions(): void;
    toggleAchievements(): void;
    resetPage(): void;
    initEquipmentIcons(): void;
    initEquipmentPanel(): void;
    showEquipmentDetails(slot: string | null): void;
    showJewels(visible: boolean): void;
    closeEquipmentPanel(): void;
    hideWindows(): void;
    showAnnouncement(message: unknown): void;
    showAchievementNotification(id: number, name: string): void;
    displayUnlockedAchievement(id: number): void;
    unlockAchievement(id: number, name: string): void;
    initAchievementList(achievements: Record<string, Achievement>): void;
    initUnlockedAchievements(ids: number[]): void;
    setAchievementData(element: Element | null, name: string, desc: string): void;
    toggleCredits(): void;
    toggleAbout(): void;
    closeInGameCredits(): void;
    closeInGameAbout(): void;
    togglePopulationInfo(): void;
    animateParchment(origin: string | null, destination: string | null): void;
    animateMessages(): void;
    resetMessagesPosition(): void;
    showMessage(message: string): void;
    resetMessageTimer(): void;
    resizeUi(): void;
}

    var TRANSITION_EVENTS = ['transitionend'];

    function byId(id: string) { return document.getElementById(id)!; }

    // Wie jQuery: leere Angaben aendern nichts, mehrere Klassen sind durch Leerzeichen getrennt.
    function classNames(value: string | null) { return String(value || '').split(/\s+/).filter(Boolean); }
    function addClass(element: Element, value: string | null) {
        classNames(value).forEach(function(name) { element.classList.add(name); });
    }
    function removeClass(element: Element, value: string | null) {
        classNames(value).forEach(function(name) { element.classList.remove(name); });
    }
    function hasClass(element: Element, name: string) { return element.classList.contains(name); }

    // Breite ohne Innenabstand und Rahmen; 0, solange das Element nicht dargestellt wird.
    function contentWidth(element: HTMLElement) {
        if(!element.offsetWidth) { return 0; }
        var style = window.getComputedStyle(element);
        return element.offsetWidth - (['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'] as const)
            .reduce(function(sum, key) { return sum + (parseFloat(style[key]) || 0); }, 0);
    }

    var App = Class.extend<App>({
        init: function() {
            this.currentPage = 1;
            this.blinkInterval = null;
            this.announcementTimeout = null;
            this.previousState = null;
            this.isParchmentReady = true;
            this.ready = false;
            this.storage = new Storage();
            this.watchNameInputInterval = setInterval(this.toggleButton.bind(this), 100);
            this.playButtons = document.querySelectorAll('.play');
            this.playDivs = document.querySelectorAll<HTMLElement>('.play div');
        },

        setPlayHandler: function(handler) {
            this.playDivs.forEach(function(div) { div.onclick = handler; });
        },

        setGame: function(game) {
            this.game = game;
            this.isMobile = this.game.renderer.mobile;
            this.isTablet = this.game.renderer.tablet;
            this.isDesktop = !(this.isMobile || this.isTablet);
            this.supportsWorkers = !!window.Worker;
            this.ready = true;
        },

        center: function() {
            window.scrollTo(0, 1);
        },

        canStartGame: function() {
            if(this.isDesktop) {
                return (this.game && this.game.map && this.game.map.isLoaded);
            } else {
                return this.game;
            }
        },

        tryStartingGame: function(username, starting_callback) {
            var self = this,
                play = this.playButtons;

            if(username !== '') {
                if(!this.ready || !this.canStartGame()) {
                    if(!this.isMobile) {
                        play.forEach(function(button) { button.classList.add('loading'); });
                    }
                    this.setPlayHandler(null);
                    var watchCanStart = setInterval(function() {
                        if(self.canStartGame()) {
                            setTimeout(function() {
                                if(!self.isMobile) {
                                    play.forEach(function(button) { button.classList.remove('loading'); });
                                }
                            }, 1500);
                            clearInterval(watchCanStart);
                            self.startGame(username!, starting_callback);
                        }
                    }, 100);
                } else {
                    this.setPlayHandler(null);
                    this.startGame(username!, starting_callback);
                }
            }
        },

        startGame: function(username, starting_callback) {
            var self = this;

            if(starting_callback) {
                starting_callback();
            }
            this.hideIntro(function() {
                if(!self.isDesktop) {
                    self.game.loadMap();
                }
                self.start(username);
            });
        },

        start: function(username) {
            var self = this,
                firstTimePlaying = !self.storage.hasAlreadyPlayed();

            if(username && !this.game.started) {
                var optionsSet = false,
                    config = this.config;

                //>>includeStart("devHost", pragmas.devHost);
                if(config.local) {
                    this.game.setServerOptions(config.local.host, config.local.port, username);
                } else {
                    this.game.setServerOptions(config.dev.host, config.dev.port, username);
                }
                optionsSet = true;
                //>>includeEnd("devHost");

                //>>includeStart("prodHost", pragmas.prodHost);
                if(!optionsSet) {
                    this.game.setServerOptions(config.build.host, config.build.port, username);
                }
                //>>includeEnd("prodHost");

                this.center();
                this.game.run(function() {
                    document.body.classList.add('started');
                    if(firstTimePlaying) {
                        self.toggleInstructions();
                    }
                });
            }
        },

        setMouseCoordinates: function(event) {
            var canvas = document.getElementById('foreground'),
                rect = canvas!.getBoundingClientRect(),
                width = this.game.renderer.getWidth(),
                height = this.game.renderer.getHeight(),
                mouse = this.game.mouse,
                clientX = event.clientX !== undefined ? event.clientX : event.pageX! - window.pageXOffset,
                clientY = event.clientY !== undefined ? event.clientY : event.pageY! - window.pageYOffset;

            if(!rect.width || !rect.height) { return; }
            mouse.x = Math.max(0, Math.min(width - 1,
                Math.floor((clientX - rect.left) * width / rect.width)));
            mouse.y = Math.max(0, Math.min(height - 1,
                Math.floor((clientY - rect.top) * height / rect.height)));
        },

        initHealthBar: function() {
            var self = this;

            this.game.onPlayerHealthChange(function(hp, maxHp) {
                var healthbar = byId('healthbar'),
                    fill = byId('hitpoints'),
                    measured = contentWidth(healthbar),
                    fullWidth = measured > 24 ? measured - 24 : 180,
                    maximum = Number(maxHp),
                    current = Number(hp),
                    valid = Number.isFinite(maximum) && maximum > 0 &&
                        Number.isFinite(current),
                    fraction = valid ? Math.max(0, Math.min(1, current / maximum)) : 0,
                    width = Math.max(0, Math.round(fullWidth * fraction));

                fill.style.width = width + 'px';
                healthbar.setAttribute('title', valid ?
                    'Leben: ' + Math.max(0, Math.round(current)) + '/' +
                        Math.round(maximum) : 'Leben: warte auf Server');
                healthbar.setAttribute('data-hp', String(valid ? Math.round(current) : ''));
                healthbar.setAttribute('data-max-hp', String(valid ? Math.round(maximum) : ''));
            });

            this.game.onPlayerHurt(this.blinkHealthBar.bind(this));
        },

        blinkHealthBar: function() {
            var hitpoints = byId('hitpoints');

            hitpoints.classList.add('white');
            setTimeout(function() {
                hitpoints.classList.remove('white');
            }, 500)
        },

        toggleButton: function() {
            var input = document.querySelector<HTMLInputElement>('#parchment input'),
                name = input && input.value,
                empty = !(name && name.length > 0);

            document.querySelectorAll('#admin-login .play').forEach(function(button) {
                button.classList.toggle('disabled', empty);
            });
            byId('character').classList.toggle('disabled', empty);
        },

        hideIntro: function(hidden_callback) {
            clearInterval(this.watchNameInputInterval);
            document.body.classList.remove('intro');
            setTimeout(function() {
                document.body.classList.add('game');
                hidden_callback();
            }, 1000);
        },

        showChat: function() {
            if(this.game && this.game.player && this.game.player.frog) { return; }
            if(this.game.started) {
                byId('chatbox').classList.add('active');
                byId('chatinput').focus();
                byId('chatbutton').classList.add('active');
            }
        },

        hideChat: function() {
            if(this.game.started) {
                byId('chatbox').classList.remove('active');
                byId('chatinput').blur();
                byId('chatbutton').classList.remove('active');
            }
        },

        toggleInstructions: function() {
            if(hasClass(byId('achievements'), 'active')) {
                this.toggleAchievements();
                byId('achievementsbutton').classList.remove('active');
            }
            byId('instructions').classList.toggle('active');
        },

        toggleAchievements: function() {
            if(hasClass(byId('instructions'), 'active')) {
                this.toggleInstructions();
                byId('helpbutton').classList.remove('active');
            }
            this.resetPage();
            byId('achievements').classList.toggle('active');
        },

        resetPage: function() {
            var self = this,
                achievements = byId('achievements');

            function listen(method: 'addEventListener' | 'removeEventListener', handler: () => void) {
                TRANSITION_EVENTS.forEach(function(type) { achievements[method](type, handler); });
            }

            if(hasClass(achievements, 'active')) {
                if(this.pageReset) { listen('removeEventListener', this.pageReset); }
                this.pageReset = function() {
                    achievements.classList.remove('page' + self.currentPage);
                    achievements.classList.add('page1');
                    self.currentPage = 1;
                    listen('removeEventListener', self.pageReset!);
                };
                listen('addEventListener', this.pageReset);
            }
        },

        initEquipmentIcons: function() {
            var scale = this.game.renderer.getScaleFactor();
            var getIconPath = function(spriteName: string | null) {
                    return 'img/'+ scale +'/item-' + spriteName + '.png';
                },
                weapon = this.game.player!.getWeaponName(),
                armor = this.game.player!.getSpriteName(),
                weaponPath = getIconPath(weapon),
                armorPath = getIconPath(armor);

            byId('weapon').style.backgroundImage = weapon ? 'url("' + weaponPath + '")' : 'none';
            byId('weapon').setAttribute('title', 'Waffe: ' + (weapon || 'keine'));
            if(armor !== 'firefox') {
                byId('armor').style.backgroundImage = 'url("' + armorPath + '")';
            }
            byId('armor').setAttribute('title', 'Rüstung: ' + (armor || 'keine'));
            var panel = byId('bq-equipment-panel');
            if(panel && !panel.hidden) {
                this.showEquipmentDetails(panel.getAttribute('data-slot') || 'weapon');
            }
        },

        initEquipmentPanel: function() {
            var self = this;
            function toggle(slot: string) {
                var panel = byId('bq-equipment-panel');
                if(!panel.hidden && panel.getAttribute('data-slot') === slot) {
                    self.closeEquipmentPanel();
                } else {
                    self.showEquipmentDetails(slot);
                }
            }
            byId('weapon').addEventListener('click', function(event) {
                if(event && event.stopPropagation) { event.stopPropagation(); }
                toggle('weapon');
            });
            byId('armor').addEventListener('click', function(event) {
                if(event && event.stopPropagation) { event.stopPropagation(); }
                toggle('armor');
            });
            byId('bq-equipment-close').addEventListener('click', function(event) {
                if(event && event.stopPropagation) { event.stopPropagation(); }
                self.closeEquipmentPanel();
            });
            document.addEventListener('keydown', function(event) {
                if(event.key === 'Escape') { self.closeEquipmentPanel(); }
            });
        },

        showEquipmentDetails: function(slot) {
            if(!this.game || !this.game.player) { return; }
            slot = slot === 'armor' ? 'armor' : 'weapon';
            var name = slot === 'weapon' ? this.game.player.getWeaponName() :
                this.game.player.getSpriteName(),
                kind = name ? Types.getKindFromString(name) : null,
                rank = kind === null || kind === undefined ? -1 :
                    slot === 'weapon' ? Types.getWeaponRank(kind) : Types.getArmorRank(kind),
                displayName = String(name || 'Keine').replace(/([a-z])([0-9])/gi, '$1 $2'),
                level = rank >= 0 ? 'Stufe ' + (rank + 1) :
                    (name === 'firefox' ? 'Vorübergehender Schutz' : 'Keine Stufe'),
                panel = byId('bq-equipment-panel');
            byId('bq-equipment-heading').textContent = slot === 'weapon' ? 'Deine Waffe' : 'Deine Rüstung';
            byId('bq-equipment-name').textContent = displayName;
            byId('bq-equipment-level').textContent = level;
            this.showJewels(slot === 'armor');
            panel.setAttribute('data-slot', slot);
            panel.hidden = false;
            byId('weapon').setAttribute('aria-expanded', slot === 'weapon' ? 'true' : 'false');
            byId('armor').setAttribute('aria-expanded', slot === 'armor' ? 'true' : 'false');
        },

        showJewels: function(visible) {
            var list = document.getElementById && document.getElementById('bq-equipment-jewels');
            if(!list) { return; }
            var worn = this.game.jewels || {rings: [], amulet: null},
                labels: Record<string, string> = {health: 'Heilung', mana: 'Magie', knockback: 'Rückstoß', speed: 'Tempo'},
                all: string[][] = (worn.amulet ? [['amulet', worn.amulet]] : []).concat(worn.rings.map(function(effect) { return ['ring', effect]; }));
            list.textContent = '';
            list.hidden = !visible;
            all.forEach(function(jewel) {
                var item = document.createElement('li'), icon = document.createElement('i');
                icon.style.backgroundImage = "url('img/2/item-" + jewel[0] + '-' + jewel[1] + ".png')";
                item.appendChild(icon);
                item.appendChild(document.createTextNode((jewel[0] === 'amulet' ? 'Amulett: ' : 'Ring: ') + labels[jewel[1]!]));
                list!.appendChild(item);
            });
            if(visible && !all.length) {
                var none = document.createElement('li');
                none.textContent = 'Kein Schmuck';
                list.appendChild(none);
            }
        },

        closeEquipmentPanel: function() {
            byId('bq-equipment-panel').hidden = true;
            byId('weapon').setAttribute('aria-expanded', 'false');
            byId('armor').setAttribute('aria-expanded', 'false');
        },

        hideWindows: function() {
            PlayerList.close();
            if(hasClass(byId('achievements'), 'active')) {
                this.toggleAchievements();
                byId('achievementsbutton').classList.remove('active');
            }
            if(hasClass(byId('instructions'), 'active')) {
                this.toggleInstructions();
                byId('helpbutton').classList.remove('active');
            }
            if(hasClass(document.body, 'credits')) {
                this.closeInGameCredits();
            }
            if(hasClass(document.body, 'about')) {
                this.closeInGameAbout();
            }
        },

        showAnnouncement: function(message) {
            var self = this,
                announcement = byId('admin-announcement');

            if(!announcement) {
                return;
            }
            if(this.announcementTimeout) {
                clearTimeout(this.announcementTimeout);
            }
            announcement.querySelector('.announcement-message')!.textContent = String(message || '');
            announcement.classList.add('active');
            this.announcementTimeout = setTimeout(function() {
                announcement.classList.remove('active');
                self.announcementTimeout = null;
            }, 6500);
        },

        showAchievementNotification: function(id, name) {
            var notification = byId('achievement-notification'),
                button = byId('achievementsbutton');

            notification.className = 'active achievement' + id;
            notification.querySelector('.name')!.textContent = name;
            if(this.game.storage.getAchievementCount() === 1) {
                this.blinkInterval = setInterval(function() {
                    button.classList.toggle('blink');
                }, 500);
            }
            setTimeout(function() {
                notification.classList.remove('active');
                button.classList.remove('blink');
            }, 5000);
        },

        displayUnlockedAchievement: function(id) {
            var element = document.querySelector('#achievements li.achievement' + id);

            var achievement = this.game.getAchievementById(id);
            if(achievement && achievement.hidden) {
                this.setAchievementData(element, achievement.name, achievement.desc);
            }
            if(element) { element.classList.add('unlocked'); }
        },

        unlockAchievement: function(id, name) {
            this.showAchievementNotification(id, name);
            this.displayUnlockedAchievement(id);

            var counter = byId('unlocked-achievements');
            counter.textContent = String(parseInt(counter.textContent, 10) + 1);
        },

        initAchievementList: function(achievements) {
            var self = this,
                lists = byId('lists'),
                pageTemplate = byId('page-tmpl'),
                achievementTemplate = byId('achievement-tmpl'),
                page = 0,
                count = 0,
                list: HTMLElement | null = null;

            Object.values(achievements || {}).forEach(function(achievement) {
                count++;

                var element = achievementTemplate.cloneNode(true) as HTMLElement;
                element.removeAttribute('id');
                element.classList.add('achievement'+count);
                if(!achievement.hidden) {
                    self.setAchievementData(element, achievement.name, achievement.desc);
                }
                element.style.display = '';

                if((count - 1) % 4 === 0) {
                    page++;
                    list = pageTemplate.cloneNode(true) as HTMLElement;
                    list.setAttribute('id', 'page'+page);
                    list.style.display = '';
                    lists.appendChild(list);
                }
                list!.appendChild(element);
            });

            byId('total-achievements').textContent = String(byId('achievements').querySelectorAll('li').length);
        },

        initUnlockedAchievements: function(ids) {
            var self = this;

            ids.forEach(function(id) {
                self.displayUnlockedAchievement(id);
            });
            byId('unlocked-achievements').textContent = String(ids.length);
        },

        setAchievementData: function(element, name, desc) {
            if(!element) { return; }
            element.querySelector('.achievement-name')!.textContent = name;
            element.querySelector('.achievement-description')!.textContent = desc;
        },

        toggleCredits: function() {
            var currentState = byId('parchment').getAttribute('class');

            if(this.game.started) {
                byId('parchment').className = 'credits';

                document.body.classList.toggle('credits');

                if(!this.game.player) {
                    document.body.classList.toggle('death');
                }
                if(hasClass(document.body, 'about')) {
                    this.closeInGameAbout();
                    byId('helpbutton').classList.remove('active');
                }
            } else {
                if(currentState !== 'animate') {
                    if(currentState === 'credits') {
                        this.animateParchment(currentState, this.previousState);
                    } else {
                        this.animateParchment(currentState, 'credits');
                        this.previousState = currentState;
                    }
                }
            }
        },

        toggleAbout: function() {
            var currentState = byId('parchment').getAttribute('class');

            if(this.game.started) {
                byId('parchment').className = 'about';
                document.body.classList.toggle('about');
                if(!this.game.player) {
                    document.body.classList.toggle('death');
                }
                if(hasClass(document.body, 'credits')) {
                    this.closeInGameCredits();
                }
            } else {
                if(currentState !== 'animate') {
                    if(currentState === 'about') {
                        if(localStorage && localStorage.data) {
                            this.animateParchment(currentState, 'loadcharacter');
                        } else {
                            this.animateParchment(currentState, 'admin-login');
                        }
                    } else {
                        this.animateParchment(currentState, 'about');
                        this.previousState = currentState;
                    }
                }
            }
        },

        closeInGameCredits: function() {
            document.body.classList.remove('credits');
            byId('parchment').classList.remove('credits');
            if(!this.game.player) {
                document.body.classList.add('death');
            }
        },

        closeInGameAbout: function() {
            document.body.classList.remove('about');
            byId('parchment').classList.remove('about');
            if(!this.game.player) {
                document.body.classList.add('death');
            }
            byId('helpbutton').classList.remove('active');
        },

        togglePopulationInfo: function() {
            PlayerList.toggle(this.game && this.game.client);
        },

        animateParchment: function(origin, destination) {
            var self = this,
                parchment = byId('parchment'),
                duration = 1;

            if(this.isMobile) {
                removeClass(parchment, origin);
                addClass(parchment, destination);
            } else {
                if(this.isParchmentReady) {
                    if(this.isTablet) {
                        duration = 0;
                    }
                    this.isParchmentReady = !this.isParchmentReady;

                    parchment.classList.toggle('animate');
                    removeClass(parchment, origin);

                    setTimeout(function() {
                        parchment.classList.toggle('animate');
                        addClass(parchment, destination);
                    }, duration * 1000);

                    setTimeout(function() {
                        self.isParchmentReady = !self.isParchmentReady;
                    }, duration * 1000);
                }
            }
        },

        animateMessages: function() {
            document.querySelector('#notifications div')!.classList.add('top');
        },

        resetMessagesPosition: function() {
            var message = byId('message2').textContent;

            document.querySelector('#notifications div')!.classList.remove('top');
            byId('message2').textContent = '';
            byId('message1').textContent = message;
        },

        showMessage: function(message) {
            var wrapper = document.querySelector('#notifications div')!,
                target = byId('message2');

            this.animateMessages();
            target.textContent = message;
            if(this.messageTimer) {
                this.resetMessageTimer();
            }

            this.messageTimer = setTimeout(function() {
                    wrapper.classList.add('top');
            }, 5000);
        },

        resetMessageTimer: function() {
            clearTimeout(this.messageTimer);
        },

        resizeUi: function() {
            if(this.game) {
                if(this.game.started) {
                    this.game.resize();
                    this.initHealthBar();
                    this.game.updateBars();
                } else {
                    var newScale = this.game.renderer.getScaleFactor();
                    this.game.renderer.rescale(newScale);
                }
            }
        }
    });

export default App;
