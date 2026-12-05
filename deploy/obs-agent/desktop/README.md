# Videomaker OBS für Ubuntu

Die GTK-3-App ergänzt den [Videomaker-Hintergrunddienst](../README.md) mit einem Statussymbol in der KDE-Systemleiste. Das Symbol und sein Tooltip zeigen, ob der Dienst läuft und ob der normale lokale OBS-WebSocket antwortet. Ein Klick öffnet das Statusfenster mit dem Link zum Web-Dashboard. Wenn der Desktop kein kompatibles Statussymbol anbietet, bleibt das Anwendungsmenü der Einstieg.

Die App steuert OBS **nicht**. Szenen, Overlays, Aufnahmen und Livestreams werden ausschließlich im Videomaker-Web-Dashboard bedient. Die App startet weder OBS noch den Hintergrunddienst. Die Serververbindung wird separat aus der frischen Rückmeldung des Agenten angezeigt; veraltete oder fehlende Rückmeldungen erscheinen als unbekannt.

## Pro Benutzer installieren

Voraussetzungen sind ein installierter Videomaker-OBS-Agent, Node.js 22 oder neuer und GTK 3 mit PyGObject (Ubuntu-Pakete: python3-gi und gir1.2-gtk-3.0). Der Installer installiert keine Systempakete und ändert weder den Agentendienst noch dessen Konfiguration.

    ./deploy/obs-agent/desktop/install.sh
    ./deploy/obs-agent/desktop/install.sh --node /absoluter/pfad/zu/node --desktop --autostart

Danach **Videomaker OBS** im Anwendungsmenü öffnen. --desktop legt zusätzlich ein Desktopsymbol an, solange der Desktop-Ordner eindeutig ist. --autostart legt einen Benutzer-Autostarteintrag für das Statussymbol an, ohne beim Anmelden ein Fenster aufzumachen. Der Autostart ist eine Desktop-Anzeige und kein Systemdienst.

Zum Diagnosetest, ohne etwas zu starten oder ändern:

    "$HOME/.local/share/videomaker-obs/desktop/window.py" --status

Die Anzeige fragt den Loopback-WebSocket des normalen Agenten ab. Die OBS-Zugangsdaten werden weder im Fenster gezeigt noch dort gespeichert. Sie sendet keine OBS-Befehle, die etwas ändern.

Das Kontrakurs-K bleibt bei jedem Verbindungszustand sichtbar. Sein kleiner Punkt ist grün, wenn OBS und Videomaker verbunden sind, andernfalls rot. Den genauen Zustand zeigt der Tooltip.
