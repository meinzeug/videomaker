# Videomaker OBS für Ubuntu

Das native GTK-3-Fenster ergänzt den [Videomaker-Hintergrunddienst](../README.md); es ersetzt ihn nicht. Es zeigt seinen lokalen Dienststatus und den Zustand der normalen OBS-Installation direkt auf demselben Rechner. Man kann die aktive Szene wechseln sowie eine lokale Aufnahme ausdrücklich starten oder stoppen. Szenenwechsel während eines Streams benötigen eine zusätzliche Bestätigung. Das Fenster startet weder OBS noch einen Stream. Livestream-Start/Stopp, Overlays, Layouts und Projektverwaltung bleiben im Web-Dashboard.

## Pro Benutzer installieren

Voraussetzung ist ein bereits installierter Videomaker-OBS-Agent, Node.js 22 oder neuer und GTK 3 mit PyGObject (Ubuntu-Pakete: \`python3-gi\` und \`gir1.2-gtk-3.0\`). Der Installer installiert keine Systempakete und ändert weder den Agentendienst noch dessen Konfiguration.

\`\`\`bash
./deploy/obs-agent/desktop/install.sh
# Optional: zusätzlich ein Symbol im Desktop-Ordner; bei Bedarf konkrete Node-Version angeben
./deploy/obs-agent/desktop/install.sh --node /absoluter/pfad/zu/node --desktop
\`\`\`

Danach **Videomaker OBS** im Anwendungsmenü öffnen. Wird das Fenstersymbol auf dem Desktop vom Desktop-System ausgeblendet, funktioniert der Menüeintrag unabhängig davon. Die lokale OBS-Steuerung verwendet den Loopback-WebSocket des normalen Agenten. Keine Zugangsdaten werden im Fenster angezeigt oder dort gespeichert. Der Status des laufenden Hintergrunddienstes ist kein Nachweis für eine aktive Verbindung zum Server; diese zeigt das Web-Dashboard.

Zum Diagnosetest, ohne etwas zu starten oder ändern:

\`\`\`bash
"$HOME/.local/share/videomaker-obs/desktop/window.py" --status
\`\`\`

Gewöhnliche OBS-Aufnahmen bleiben in OBS und werden nicht automatisch einem Skript zugeordnet. Diesen Desktop-Client nicht an eine zukünftige exklusive Projekt-Aufnahmeinstanz anschließen. Für einen nicht bestätigten OBS-Befehl gibt es keine automatische Wiederholung.
