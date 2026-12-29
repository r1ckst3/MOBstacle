import {start as startLanguage} from './i18n/i18n.js';
// Startpunkt der Seite. Die klassischen Skripte davor (gametypes, util ...) sind schon geladen.
var css = document.createElement('link'),
    script = document.createElement('script');

css.rel = 'stylesheet';
css.href = 'css/auth.css';
document.head.appendChild(css);

// Sprachumschalter (Deutsch | English) auf der Startseite
startLanguage();

function startClassicClient() {
    import('./storyui.js').then(function() {
        return import('./main.js');
    }).catch(function(error: Error) {
        console.error('Could not load the game client: ' + (error && error.message ? error.message : error));
    });
}

script.src = 'js/auth-ui.js';
script.onload = function() {
    Promise.resolve(window.BQAuthReady).catch(function(error: Error) {
        console.error('Player authentication initialization failed: ' + (error && error.message ? error.message : error));
    }).then(startClassicClient);
};
script.onerror = function() {
    console.error('Could not load player authentication UI. Falling back to the classic client.');
    startClassicClient();
};
document.head.appendChild(script);
