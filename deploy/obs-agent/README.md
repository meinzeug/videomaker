# Videomaker OBS-Agent für Ubuntu

Der Hintergrunddienst verbindet **ein** Ubuntu-Gerät mit dem Videomaker-Webdashboard. Er meldet sich ausgehend per HTTPS und nutzt OBS WebSocket 5 lokal. Der OBS-Port darf weder per Router noch per Firewall ins Internet geöffnet werden. OBS muss in der grafischen Sitzung laufen; der Agent startet die OBS-GUI nicht selbst.

1. Auf dem Ubuntu-Rechner OBS Studio und Node.js **22 oder neuer** installieren. In OBS unter **Werkzeuge → WebSocket-Server-Einstellungen** den Server aktivieren und mit einem starken eigenen Passwort absichern. Port 4455 nur lokal bzw. per Firewall gegen externe Zugriffe sperren.
2. Auf dem Videomaker-Server ein eigenes zufälliges `OBS_AGENT_TOKEN` setzen (zum Beispiel aus `openssl rand -hex 32`). Ohne Token bleibt die Funktion deaktiviert. Dieses eine Token ausschließlich mit diesem einen Rechner teilen.
3. `bash deploy/obs-agent/install.sh` als normaler Benutzer ausführen. In `~/.config/videomaker-obs/agent.env` HTTPS-Adresse, Agenten-Token und das OBS-WebSocket-Passwort hinterlegen. Die Installation überschreibt keine vorhandene Konfiguration.
4. `systemctl --user enable --now videomaker-obs.service` ausführen. Mit `journalctl --user -u videomaker-obs.service` lassen sich Verbindungsfehler prüfen. Danach den OBS-Status im Dashboard prüfen.

Das Dashboard zeigt Szenen, aktive Programmszene, Aufnahme und Streamstatus. Es kann Szenen wechseln und Aufnahmen starten/stoppen. Streamsteuerung ist standardmäßig **aus**; erst mit `OBS_ALLOW_STREAM=1` auf **Server und Agent** freischalten. Die Agentenverbindung startet keine Aufnahme und keinen Stream von selbst. Unklare Ausgänge nach Netzverlust werden gemeldet, nicht automatisch wiederholt.

Optional kann der Server die gleichen Befehle mit einem **separaten** zufälligen `OBS_AUTOMATION_TOKEN` per POST an `/api/obs/automation` einreihen. Authentifizierung: `Authorization: Bearer …`; JSON: `{"type":"scene","scene":"Studio"}`, `{"type":"record","active":true}` oder, nach Freigabe, `{"type":"stream","active":false}`. HTTP 202 heißt nur angenommen; nicht ausgeführt. Die letzte Rückmeldung ist im Dashboard sichtbar. Bestehende Aufnahmen bleiben dort, wo OBS sie lokal speichert; sie werden nicht automatisch zu Videomaker übertragen.

Agent anhalten: `systemctl --user disable --now videomaker-obs.service`. Serverseitig deaktivieren: `OBS_AGENT_TOKEN` entfernen, Dienst neu starten. Das berührt die vorhandenen Teleprompter- und Aufnahmefunktionen nicht.

Für einen isolierten Protokolltest im Repo: `npm ci`, `npm run build`, dann `node scripts/check-obs-integration.cjs`. Der Test verwendet nur Loopback, temporäre Daten und eine simulierte OBS-WebSocket-Gegenstelle.

## Automatische Studio-Layouts

Mit aktuellem Agenten zeigt das Dashboard die eigenen Videomaker-Layouts in 9:16 oder 16:9. Es legt separate Profile und Szenensammlungen an und verwaltet Moderation, Intro sowie Outro mit nativen Farb- und Textquellen. Vorhandene nicht registrierte Layouts werden nicht überschrieben; aktive Aufnahme, Stream und virtuelle Kamera blockieren den Layoutwechsel. Das Grundlayout öffnet keine Kamera.

Für einen vorbereitenden lokalen Test, der die alte Programmszene am Ende wieder auswählt: `node ~/.local/share/videomaker-obs/layout-cli.mjs prepare vertical VIDEOMAKER 'Dein Beitrag' Redaktion`. Das ist ein Diagnoseweg, kein notwendiger Bedienungsschritt im Alltag.

### Automatische Aufnahmeübergabe (in Entwicklung)

`take-file.mjs` ist eine noch nicht aktivierte Linux-Dateiprüfung für die spätere Aufnahmeübergabe. Sie akzeptiert nur den exakten, von `StopRecord` gemeldeten Pfad im privaten Verzeichnis des zugehörigen Takes. Sie durchsucht keine anderen Aufnahmen, weist symbolische und harte Links zurück und gibt den bereits geöffneten Dateideskriptor zurück, damit der Pfad für das Lesen nicht erneut geöffnet werden muss. Die Endung ist nur ein erster Filter, keine Prüfung des Videoinhalts.

Vor einer Aktivierung fehlen die bestätigte Zuordnung von Start und Stopp zum selben Skript, der Schutz vor zwischenzeitlich manuell gestarteten Aufnahmen, Medienprüfung bzw. gegebenenfalls MKV-Remux und ein wiederholbarer Upload ohne doppelte Einträge. Bis dahin steht im Projekt der manuelle Import von MP4/WebM zur Verfügung. Die lokale Dateiprüfung lässt sich unter Linux mit `node --test tests/obs-take-file.test.mjs` testen.

### Livestream aus dem Web-Dashboard

Der Stream-Schalter ist aus, solange `OBS_ALLOW_STREAM=1` nicht am Server **und** am lokalen OBS-Agenten gesetzt ist. Die reguläre Automationsschnittstelle kann keinen Stream starten oder stoppen. Im angemeldeten Dashboard zeigt die Startbestätigung Szene und Szenensammlung; der lokale Agent gleicht diese erneut ab. OBS sendet an sein dort konfiguriertes Ziel. Kein Stream-Schlüssel wird im Dashboard angezeigt oder geschrieben. Zum Testen nur eine isolierte Umgebung mit simuliertem OBS bzw. einem eindeutig lokalen Ziel verwenden. Die Freigabe allein startet nichts.

### Eigene Szenen und Text-Overlays

Mit `OBS_SCENE_EDITOR=1` am Agenten und einer aktiven, von Videomaker verwalteten Layout-Sammlung zeigt das angemeldete Dashboard den Szeneneditor. Neue Szenen werden nicht automatisch auf Sendung geschaltet. Texte können nur in den vom Editor selbst angelegten Szenen bearbeitet werden; bestehende OBS-Szenen und gemeinsam verwendete Quellen werden nicht übernommen. Die Szenenbearbeitung ist während Aufnahme, Livestream oder virtueller Kamera gesperrt. Text ist der erste Overlay-Typ; Kamera-, Bild- und weitere Quellen sind noch nicht Teil des Editors.

### Ubuntu-Desktop-App

**Videomaker OBS** zeigt im KDE-Infobereich, ob der lokale Agent, OBS und die Serververbindung erreichbar sind. Das Symbol öffnet eine reine Statusansicht und kann den Webbereich **OBS** öffnen. Szenen, Aufnahme, Overlays und Livestream werden ausschließlich im angemeldeten Web-Dashboard gesteuert. [Statusanzeige installieren](desktop/README.md)
