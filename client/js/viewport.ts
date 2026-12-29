(function() {
    'use strict';

    var safeArea: HTMLElement | null = null;

    function fitGameViewport() {
        var container = document.getElementById('container');
        if(!container || !document.body.classList.contains('game')) { return; }
        var width = container.offsetWidth,
            height = container.offsetHeight;
        if(!width || !height) { return; }

        var viewWidth = window.visualViewport ? window.visualViewport.width : window.innerWidth,
            viewHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        if(safeArea && safeArea.offsetWidth && safeArea.offsetHeight) {
            viewWidth = Math.min(viewWidth, safeArea.offsetWidth);
            viewHeight = Math.min(viewHeight, safeArea.offsetHeight);
        }

        var usableWidth = Math.max(1, viewWidth - 8),
            usableHeight = Math.max(1, viewHeight - 8),
            scale = Math.min(usableWidth / width, usableHeight / height);

        container.style.setProperty('--bq-viewport-scale',
            String(Math.max(0.1, scale)));
        placeButtons();
    }

    // ATK und Zauberknopf stehen ueber der Leiste samt Gold und Traenken: hochkant liegt sie nicht am unteren Rand.
    function placeButtons() {
        if(!document.documentElement) { return; }
        var top = window.innerHeight;
        ['bar-container', 'bq-gold', 'bq-potions'].forEach(function(id) {
            var item = document.getElementById(id), box = item && item.getBoundingClientRect();
            if(box && box.height) { top = Math.min(top, box.top); }
        });
        document.documentElement.style.setProperty('--bq-hud-height', Math.round(window.innerHeight - top) + 'px');
    }

    window.fitGameViewport = fitGameViewport;

    // Schon vom Home-Bildschirm gestartet: kein Vollbildknopf noetig.
    function installedApp() {
        if(window.navigator && window.navigator.standalone) { return true; }
        return Boolean(window.matchMedia &&
            window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
    }

    function installFullscreenButton() {
        if(!document.createElement || !document.documentElement.requestFullscreen || installedApp()) { return; }
        var button = document.createElement('button');
        button.id = 'bq-fullscreen';
        button.type = 'button';
        button.textContent = 'Vollbild';
        button.setAttribute('aria-label', 'Vollbild ein/aus');
        button.addEventListener('click', function() {
            var operation = document.fullscreenElement ? document.exitFullscreen() :
                document.documentElement.requestFullscreen();
            if(operation && operation.catch) { operation.catch(function() {}); }
        });
        document.addEventListener('fullscreenchange', function() {
            button.textContent = document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild';
            button.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
            fitGameViewport();
        });
        document.body.appendChild(button);
    }

    function ready() {
        installFullscreenButton();
        if(document.createElement) {
            safeArea = document.createElement('div');
            safeArea.id = 'bq-safe-area';
            safeArea.setAttribute('aria-hidden', 'true');
            document.body.appendChild(safeArea);
        }
        fitGameViewport();
        window.addEventListener('resize', fitGameViewport);
        window.addEventListener('fullscreenchange', fitGameViewport);
        if(window.visualViewport) { window.visualViewport.addEventListener('resize', fitGameViewport); }
        new MutationObserver(fitGameViewport)
            .observe(document.body, {attributes: true, attributeFilter: ['class']});
    }

    if(document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ready);
    } else {
        ready();
    }
})();
