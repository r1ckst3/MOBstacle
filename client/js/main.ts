import App from './app.js';
import Controls from './controls.js';
import Reconnect from './reconnect.js';
import Chess from './chessui.js';
import Memory from './memoryui.js';
import Blackjack from './bjui.js';
import Poker from './pokerui.js';
import Arena from './arenaui.js';
import WakeLock from './wakelock.js';
import Queue from './queue.js';
import Options from './gfx/options.js';
import type {Status} from './gfx/options.js';
import type Layer from './gfx/layer.js';
import type {Game} from './game.js';
import type {App as AppView, PointerPosition} from './app.js';
var DayCycle = window.BQDayCycle;

    var app: AppView, game: Game, introBodyClick: EventListener;
    var TRANSITION_EVENTS = 'transitionend';

    function byId<T extends HTMLElement = HTMLElement>(id: string) { return document.getElementById(id) as T; }
    function hasClass(element: Element, name: string) { return element.classList.contains(name); }

    // Bindet an ein Element oder alle Treffer eines Selektors. Wie frueher bei jQuery
    // verhindert "return false" die Standardaktion und das Weiterreichen.
    function on<E extends Event = Event>(target: string | EventTarget, types: string,
        handler: (this: HTMLElement, event: E) => boolean | void) {
        var elements: {forEach(callback: (element: EventTarget) => void): void} =
            typeof target === 'string' ? document.querySelectorAll(target) : [target];
        function listener(this: HTMLElement, event: Event) {
            if(handler.call(this, event as E) === false) {
                event.preventDefault();
                event.stopPropagation();
            }
        }
        elements.forEach(function(element) {
            types.split(' ').forEach(function(type) { element.addEventListener(type, listener as EventListener); });
        });
        return listener as EventListener;
    }

    function setText(selector: string, value: string | number | null | undefined) {
        document.querySelectorAll(selector).forEach(function(element) { element.textContent = value as string; });
    }

    var initApp = function() {
            app = new App();
            app.center();
            Queue.watch();

            if(Detect.isWindows()) {
                document.body.classList.add('windows');
            }

            introBodyClick = on(document.body, 'click', function() {
                if(hasClass(byId('parchment'), 'credits')) {
                    app.toggleCredits();
                }

                if(hasClass(byId('parchment'), 'about')) {
                    app.toggleAbout();
                }
            });

            on('.barbutton', 'click', function() {
                this.classList.toggle('active');
            });

            on('#chatbutton', 'click', function() {
                if(hasClass(this, 'active')) {
                    app.showChat();
                } else {
                    app.hideChat();
                }
            });

            on('#helpbutton', 'click', function() {
                app.toggleAbout();
            });

            on('#achievementsbutton', 'click', function() {
                app.toggleAchievements();
                if(app.blinkInterval) {
                    clearInterval(app.blinkInterval);
                }
                this.classList.remove('blink');
            });

            on('#instructions', 'click', function() {
                app.hideWindows();
            });

            on('#playercount', 'click', function() {
                app.togglePopulationInfo();
            });

            on('#population', 'click', function() {
                app.togglePopulationInfo();
            });

            on('.clickable', 'click', function(event) {
                event.stopPropagation();
            });

            on('#toggle-credits', 'click', function() {
                app.toggleCredits();
            });

            on('#toggle-about', 'click', function() {
                app.toggleAbout();
            });

            var nameInput = byId<HTMLInputElement>('username'),
                picture = byId('playerimage'), standard = picture.getAttribute('src')!;
            // Ohne oder mit unlesbarem Bild bleibt der Standardheld, nie das Symbol fuer ein kaputtes Bild.
            picture.addEventListener('error', function() {
                if(picture.getAttribute('src') !== standard) { picture.setAttribute('src', standard); }
            });
            // Aktuellen Helden und die uebrigen gemerkten anzeigen.
            var showHeroes = function() {
                var data = app.storage.data, list = byId('hero-list');
                byId('back-to-heroes').hidden = !data.hasAlreadyPlayed;
                byId('playername').textContent = data.hasAlreadyPlayed ? data.player.name : '';
                picture.setAttribute('src', data.player.image || standard);
                list.textContent = '';
                app.storage.otherHeroes().forEach(function(hero) {
                    var entry = document.createElement('button');
                    entry.type = 'button';
                    entry.className = 'hero';
                    entry.setAttribute('data-no-i18n', '');
                    entry.textContent = hero.name;
                    entry.onclick = function() {
                        app.storage.switchHero(hero.name);
                        showHeroes();
                    };
                    list.appendChild(entry);
                });
            };

            on('#create-new span', 'click', function() {
                nameInput.value = '';
                showHeroes();
                app.animateParchment('loadcharacter', 'admin-login');
            });

            on('#back-to-heroes span', 'click', function() {
                nameInput.value = '';
                app.animateParchment('admin-login', 'loadcharacter');
            });

            on('#remove-hero', 'click', function() {
                app.animateParchment('loadcharacter', 'confirmation');
            });

            on('.delete', 'click', function() {
                var left = app.storage.removeHero();
                showHeroes();
                app.animateParchment('confirmation', left ? 'loadcharacter' : 'admin-login');
            });

            on('#cancel span', 'click', function() {
                app.animateParchment('confirmation', 'loadcharacter');
            });

            on('.ribbon', 'click', function() {
                app.toggleAbout();
            });

            on('#username', 'keyup', function() {
                app.toggleButton();
            });

            on('#previous', 'click', function() {
                if(app.currentPage === 1) {
                    return false;
                } else {
                    app.currentPage -= 1;
                    byId('achievements').className = 'active page' + app.currentPage;
                }
            });

            on('#next', 'click', function() {
                var nbPages = document.querySelectorAll('#lists > ul').length;

                if(app.currentPage === nbPages) {
                    return false;
                } else {
                    app.currentPage += 1;
                    byId('achievements').className = 'active page' + app.currentPage;
                }
            });

            on('#notifications div', TRANSITION_EVENTS, app.resetMessagesPosition.bind(app));

            on('.close', 'click', function() {
                app.hideWindows();
            });

            showHeroes();

            app.setPlayHandler(function() {
                var nameFromInput = byId<HTMLInputElement>('username').value,
                    nameFromStorage = byId('playername').textContent,
                    name = nameFromInput || nameFromStorage;

                app.tryStartingGame(name);
            });

            var resumeName = Reconnect.takeName();
            if(resumeName) { app.tryStartingGame(resumeName); }

            document.addEventListener("touchstart", function() {},false);

            var resizeFramePending = false;
            // Seite verlassen heisst Platz freigeben; sonst haelt der Zurueck-Speicher des Browsers die Verbindung offen.
            window.addEventListener('pagehide', function() {
                if(game && game.client && game.client.connection) { game.client.connection.close(); }
            });
            window.addEventListener('resize', function() {
                if(resizeFramePending) { return; }
                resizeFramePending = true;
                requestAnimationFrame(function() {
                    resizeFramePending = false;
                    app.resizeUi();
                });
            });

            initGame();
    };

    // Grafik-Einstellungen schon auf dem Startbildschirm; die Effekte selbst werden erst geladen, wenn sie gebraucht werden.
    var layer: Layer | null = null;
    function loadLayer() { return import('./gfx/layer.js'); }
    function applyGraphics() {
        // Vor dem Beitritt genuegt das Speichern, "Aus" laedt gar nichts.
        if(!game || !game.started || (!layer && options.choice.mode === 0)) { return; }
        if(layer) { layer.apply(options.choice); return; }
        loadLayer().then(function(module) {
            if(!layer) { layer = new module.default(game, function(status: Status) { options.show(status); }); }
            layer.apply(options.choice);
        }).catch(function(error: Error) {
            console.error('Grafik-Ebene nicht geladen: ' + (error && error.message ? error.message : error));
        });
    }
    var options = new Options(function() {
        return loadLayer().then(function(module) { return module.effectNames(); });
    }, applyGraphics);

    var initGame = function() {
        Promise.all([import('./game.js'), import('./nightfx.js'), import('./weather.js'), import('./fog.js')]).then(function(modules) {
            var Game = modules[0].default,
                NightFx = modules[1].default,
                Weather = modules[2].default,
                Fog = modules[3].default;

            var canvas = byId("entities"),
                background = byId("background"),
                foreground = byId("foreground"),
                input = byId("chatinput");

            game = new Game(app);
            game.setup('#bubbles', canvas, background, foreground, input);
            game.controls = new Controls(game);
            var previousPhase: string | null = null;
            function updateWorldLight() {
                var phase = DayCycle.phase(Date.now(), game.map && game.map.dayNight),
                    body = document.body;
                if(previousPhase === phase) { return; }
                previousPhase = phase;
                body.classList.remove('bq-night', 'bq-dusk', 'bq-dawn');
                if(phase === 'night' || phase === 'dusk' || phase === 'dawn') {
                    body.classList.add('bq-' + phase);
                }
            }
            updateWorldLight();
            NightFx.start(game);
                Weather.start(game);
                Fog.start(game);
            setInterval(updateWorldLight, 5000);
            game.setStorage(app.storage);
            app.setGame(game);
            app.initEquipmentPanel();

            if(app.isDesktop && app.supportsWorkers) {
                game.loadMap();
            }

            game.onGameStart(function() {
                app.initEquipmentIcons();
                WakeLock.enable();
                if(!layer) { applyGraphics(); }
            });

            // Zurueck aus dem Hintergrund: pruefen, ob die Verbindung noch lebt.
            document.addEventListener('visibilitychange', function() {
                if(!document.hidden && game.started && game.client && game.player && !game.player.isDead) {
                    game.client.probe(game.playerId);
                }
            });

            var connectionLost = false;

            game.onDisconnect(function(message, canResume) {
                WakeLock.disable();
                // Der Countdown der Schiffsreise laeuft: dieser Abbruch ist der angekuendigte Neustart.
                var sailing = Boolean(game.reloadTimer),
                    automatic = (sailing || canResume) && Reconnect.start(game.username, sailing);
                connectionLost = true;
                byId('respawn').style.display = sailing ? 'none' : '';
                var hint = document.createElement('em');
                hint.textContent = automatic ? 'Verbinde automatisch neu ...' :
                    'Zum Neuverbinden den Knopf tippen.';
                document.querySelectorAll('#death p').forEach(function(paragraph) {
                    paragraph.textContent = sailing ? 'Neues Land wird geladen …' : message || 'Verbindung unterbrochen.';
                    if(!sailing) { paragraph.appendChild(hint.cloneNode(true)); }
                });
                document.body.classList.add('death');
            });

            game.onPlayerDeath(function() {
                if(!connectionLost) {
                    var sayings = ['Du bist tot.', 'Du hast den Löffel abgegeben.', 'Du bist von uns gegangen.',
                        'Öch nö, nicht schon wieder!', '... und noch einmal.', 'Das war wohl nix.',
                        'Die Ratten lassen grüßen.', 'Kurz mal die Radieschen von unten ansehen.',
                        'Heldentum will geübt sein.', 'Autsch. Das hat bestimmt gezwickt.'];
                    var pick = Math.floor(Math.random() * sayings.length);
                    if(sayings[pick] === app.lastSaying) { pick = (pick + 1) % sayings.length; }
                    app.lastSaying = sayings[pick]!;
                    setText('#death p', app.lastSaying);
                    byId('respawn').style.display = '';
                }
                document.body.classList.remove('credits');
                document.body.classList.add('death');
            });

            game.onPlayerEquipmentChange(function() {
                app.initEquipmentIcons();
            });

            game.onPlayerInvincible(function() {
                byId('hitpoints').classList.toggle('invincible');
            });

            game.onNbPlayersChange(function(worldPlayers, totalPlayers) {
                var setWorldPlayersString = function(string: string) {
                        setText('#instance-population span:nth-child(2)', string);
                        setText('#playercount span:nth-child(2)', string);
                    },
                    setTotalPlayersString = function(string: string) {
                        setText('#world-population span:nth-child(2)', string);
                    };

                setText('#playercount span.count', worldPlayers);

                setText('#instance-population span', worldPlayers);
                if(worldPlayers == 1) {
                    setWorldPlayersString("Spieler");
                } else {
                    setWorldPlayersString("Spieler");
                }

                setText('#world-population span', totalPlayers);
                if(totalPlayers == 1) {
                    setTotalPlayersString("Spieler");
                } else {
                    setTotalPlayersString("Spieler");
                }
            });

            game.onAchievementUnlock(function(id, name, description) {
                app.unlockAchievement(id, name);
            });

            game.onNotification(function(message) {
                app.showMessage(message);
            });

            app.initHealthBar();

            function interactAtPointer(event: PointerPosition) {
                app.setMouseCoordinates(event);
                if(Memory.tap(game) || Chess.tap(game) || Poker.tap(game) || Blackjack.tap(game) || Arena.tap(game)) { return; }
                if(!game.castAtTap()) { game.click(); }
            }
            if(window.PointerEvent) {
                game.controls.attachTouchSurface(foreground, interactAtPointer);
            } else if(game.renderer.mobile || game.renderer.tablet) {
                on<TouchEvent>(foreground, 'touchend', function(event) {
                    var changed = event.changedTouches;
                    if(changed && changed.length) { interactAtPointer(changed[0]!); }
                });
            }
            var lastPointer = '';
            foreground.addEventListener('pointerdown', function(event: PointerEvent) { lastPointer = event.pointerType; });
            {
                on<MouseEvent & {pointerType?: string; sourceCapabilities?: {firesTouchEvents?: boolean} | null}>(
                    foreground, 'click', function(event) {
                    if(event.pointerType === 'touch' || lastPointer === 'touch' ||
                       (event.sourceCapabilities &&
                        event.sourceCapabilities.firesTouchEvents)) { return; }
                    app.setMouseCoordinates(event);
                    if(Memory.tap(game) || Chess.tap(game) || Poker.tap(game) || Blackjack.tap(game) || Arena.tap(game)) { return; }
                    if(!game.attackAtCursor()) { game.click(); }
                });
            }
            foreground.addEventListener('contextmenu', function(event: MouseEvent & {pointerType?: string}) {
                if(!game.started) { return; }
                event.preventDefault();
                // Am PC: Rechtsklick wirft den Feuerball zum Mauszeiger.
                if(!game.renderer.mobile && !game.renderer.tablet && event.pointerType !== 'touch') {
                    app.setMouseCoordinates(event);
                    game.controls.cast(true);
                }
            });

            document.body.removeEventListener('click', introBodyClick);
            on(document.body, 'click', function() {
                if(hasClass(byId('parchment'), 'credits')) {
                    if(game.started) {
                        app.closeInGameCredits();
                    } else {
                        app.toggleCredits();
                    }
                }

                if(hasClass(byId('parchment'), 'about')) {
                    if(game.started) {
                        app.closeInGameAbout();
                    } else {
                        app.toggleAbout();
                    }
                }
            });

            on('#respawn', 'click', function(event) {
                event.stopPropagation();
                if(connectionLost ||
                    !game.client || !game.client.connection ||
                    game.client.connection.readyState !== WebSocket.OPEN) {
                    window.location.reload();
                    return;
                }
                if(game.player) { return; }
                connectionLost = false;
                game.audioManager.playSound("revive");
                game.restart();
                document.body.classList.remove('death');
            });

            on<MouseEvent>(document, 'mousemove', function(event) {
                app.setMouseCoordinates(event);
                if(game.started) {
                    game.movecursor();
                }
            });

            on<KeyboardEvent>(document, 'keydown', function(e) {
                if(e.key === 'Enter') {
                    if(hasClass(byId('chatbox'), 'active')) {
                        app.hideChat();
                    } else {
                        app.showChat();
                    }
                }
            });

            on<KeyboardEvent>('#chatinput', 'keydown', function(e) {
                var chat = byId<HTMLInputElement>('chatinput');

                if(e.key === 'Enter' && !e.isComposing) {
                    if(chat.value !== '') {
                        if(game.player) {
                            game.say(chat.value);
                        }
                        chat.value = '';
                        app.hideChat();
                        foreground.focus();
                        return false;
                    } else {
                        app.hideChat();
                        return false;
                    }
                }

                if(e.key === 'Escape') {
                    app.hideChat();
                    return false;
                }
            });

            on<KeyboardEvent>('#username', 'keypress', function(event) {
                var input = byId<HTMLInputElement>('username'),
                    name = input.value;

                if(event.key === 'Enter') {
                    if(name !== '') {
                        app.tryStartingGame(name, function() {
                            input.blur();
                        });
                        return false;
                    } else {
                        return false;
                    }
                }
            });

            on('#mutebutton', 'click', function() {
                if(game && game.audioManager) { game.audioManager.toggle(); }
            });

            on<KeyboardEvent>(document, 'keydown', function(e) {
                var key = e.key,
                    chat = byId('chatinput');

                var el = document.activeElement;
                if(el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el !== chat && el !== byId('username')) { return; }

                if(document.activeElement !== chat && document.activeElement !== byId('username')) {
                    if(key === 'Enter') {
                        if(game.ready) {
                            chat.focus();
                            return false;
                        }
                    }
                    if(key === ' ') {
                        return false;
                    }
                    if(key.toLowerCase() === 'f') {
                        return false;
                    }
                    if(key === 'Escape') {
                        app.hideWindows();
                        if(game.player) {
                            const attackers = game.player.attackers;
                            for(const id in attackers) {
                                attackers[id]!.stop();
                            }
                        }
                        return false;
                    }
                } else {
                    if(key === 'Enter' && game.ready) {
                        chat.focus();
                        return false;
                    }
                }
            });

            if(game.renderer.tablet) {
                document.body.classList.add('tablet');
            }
        }).catch(function(error: Error) {
            console.error('Could not start the game: ' + (error && error.message ? error.message : error));
        });
    };

    initApp();
