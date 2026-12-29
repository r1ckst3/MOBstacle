var parchment = document.getElementById("parchment")!;

document.querySelector('body')!.className += ' upscaled';

if(!Detect.hasLocalStorage) {
    var alert = document.createElement("div");
        alert.className = 'alert';
        var alertMsg = document.createTextNode("Zum Spielen von Mobstacle müssen Cookies und lokaler Speicher aktiviert sein");
        alert.appendChild(alertMsg);

    var target = document.getElementById("intro");
    document.body.insertBefore(alert, target);
} else if(localStorage && localStorage.data) {
    try {
        if(JSON.parse(localStorage.data).hasAlreadyPlayed) { parchment.className = "loadcharacter"; }
    } catch(error) {}   // beschaedigter Stand: wie ein neuer Spieler
}
