# HTTPS einschalten (Caddy + Let's Encrypt)

Optional. Ohne diesen Schritt läuft das Spiel im Heimnetz über HTTP.

## Voraussetzungen
1. Eine Domain oder ein DynDNS-Name, der auf die öffentliche IP zeigt.
2. Ports 80 und 443 am Router bzw. an der Firewall auf den Server weitergeleitet.
3. `DOMAIN` und `ACME_EMAIL` als Umgebungsvariablen (bei Portainer in den Stack-Variablen).

## Start
    DOMAIN=spiel.example.org ACME_EMAIL=du@example.org \
    docker compose -p browserquest -f portainer-stack.yml -f compose.local.yml -f compose.https.yml up -d --build

Caddy holt und erneuert das Zertifikat selbst. Nach außen sind dann nur 80 und 443 offen, Port 8765 nicht mehr.

## Zurück zu HTTP
Denselben Befehl ohne `-f compose.https.yml` und mit `--remove-orphans`.

## Vor dem Öffnen ins Internet
- Es gibt kein Serverpasswort: Namen sind an ein Geräte-Cookie gebunden, weitere Geräte per `/pin`.
- Admin-Passwort lang und einmalig; `/admin` am besten nur aus dem Heimnetz erlauben.
- `Strict-Transport-Security` im `Caddyfile` erst nach einigen stabilen Wochen erhöhen.
