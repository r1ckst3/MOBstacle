var Detect = {} as DetectApi;

Detect.userAgentContains = function(string: string) {
    return navigator.userAgent.indexOf(string) != -1;
};

// Fingerbedienung auf breitem Bildschirm (auch iPad, das sich als Mac meldet).
Detect.isTablet = function(screenWidth: number) {
    return screenWidth > 640 && matchMedia('(pointer: coarse)').matches;
};

Detect.isWindows = function() {
    return Detect.userAgentContains('Windows');
}

// Einmal beim Laden pruefen: gesperrte Cookies oder privater Modus lassen schon das Schreiben scheitern.
Detect.hasLocalStorage = (function() {
    try {
        localStorage.setItem('bq-test', 'bq-test');
        localStorage.removeItem('bq-test');
        return true;
    } catch(error) {
        return false;
    }
}());
