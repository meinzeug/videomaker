# Videoeditor im Studio

Videomaker bindet den Mehrspur-Editor aus [meinzeug/freecut](https://github.com/meinzeug/freecut) als JavaScript-Modul auf derselben Videomaker-Domain ein. Die Skriptauswahl bleibt im Dashboard; ein eigener Tab gibt dem Editor die volle Breite. Es gibt weder einen iframe noch eine separate FreeCut-Anmeldung, kein PWA-Setup und keinen FreeCut-Service-Worker.

## Aufnahme und Export

1. Im Videoeditor ein Skript wählen, das Startformat wählen und „Schnitt im neuen Tab öffnen“ anklicken. Das Format gilt für neu angelegte Schnittprojekte.
2. Eine Aufnahme des ausgewählten Skripts in den Medienbereich übernehmen und auf die Timeline ziehen. Die Aufnahme auf dem Server wird nicht verändert.
3. MP4 oder WebM rendern. Mit „Beim Skript speichern“ wird der Export als neue Datei mit separater Aufnahme-ID beim selben Skript abgelegt. Es erfolgt keine Veröffentlichung.

Schnitte und importierte Arbeitskopien speichert FreeCut in der privaten Ablage des jeweiligen Browserprofils (OPFS), getrennt von den auf dem Server gespeicherten Aufnahmen und Exporten. Browserdaten zu löschen kann den lokalen Schnitt löschen. Der lokale Schnittplatz kann pro Browserprofil in einem Tab gleichzeitig geöffnet sein. Die Arbeitskopien werden nicht als Cloud-Projekte synchronisiert.

## Build und Updates

Im freizugebenden Checkout zuerst `npm ci`, dann `bash deploy/freecut/build.sh`, anschließend `npm run build` ausführen. Der Editor wird nur aus dem im Manifest festgelegten Commit des GitHub-Forks gebaut. Der kleine Integrationspatch liegt getrennt vom Fork in `deploy/freecut/studio.patch`. FreeCut steht unter MIT-Lizenz.

Ein Update bedeutet: Fork abgleichen, Commit auswählen, Patch im Test-Build anwenden, Schnitt und Rückexport testen und erst dann die neue Studio-Version bereitstellen. Das Live-Dashboard führt keinen ungeprüften GitHub-Code auf Knopfdruck aus. Eine Updateprüfung in den Einstellungen ist separat vorgesehen.
