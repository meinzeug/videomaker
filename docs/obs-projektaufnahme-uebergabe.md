# Projektgebundene OBS-Aufnahmeübergabe

**Stand:** Geprüfte Bausteine im Quellcode, nicht im Dashboard, Agent oder
Produktivserver aktiviert. Der manuelle Projektimport bleibt verfügbar.

## Was bereits geprüft ist

- `lib/obs-takes.ts` reserviert genau einen verwalteten Take für ein vorhandenes,
  ausgewähltes Skript. Start und Stopp werden höchstens einmal freigegeben.
  Stopp benötigt die gleiche OBS-Beobachtungsgeneration wie Start. Ein unklarer
  Befehl blockiert die Freigabe weiterer Takes, statt den Befehl zu wiederholen.
- `deploy/obs-agent/take-seal.mjs` öffnet nur den genau gemeldeten Ausgabepfad
  im privaten Verzeichnis dieses Takes, prüft Größe und Containerkopf und
  bildet SHA-256 aus dem geöffneten Dateideskriptor. Nach Abbruch kann derselbe
  Deskriptor neu gelesen werden. Keine Suche in Nachbarverzeichnissen, keine
  Änderung des Originals. Die Kopfprüfung ist keine Abspielprüfung.
- Die Zuordnung erlaubt nur dieselbe Aufnahme-ID, dasselbe Projekt und dieselbe
  Prüfsumme, Länge und MIME-Angabe. Eine spätere Upload-Route muss sowohl die
  tatsächlichen Bytes als auch die gespeicherten Bytes prüfen. Aufträge,
  Löschmarkierungen und authentifizierte Schreibfreigabe sind in derselben
  abschließenden Transaktion zu prüfen. Agentenberechtigungen nicht auf den
  normalen Projektimport oder andere Projekte ausweiten.

## Bedingungen vor einer Aktivierung

OBS WebSocket 5 bietet für die normale Anwendung kein atomares
„stoppe nur diese Aufnahme-ID“. Eine Abfrage vor `StopRecord` reicht nicht:
Zwischen beiden Requests kann eine manuelle Aufnahme begonnen worden sein.
Deshalb keine verwalteten Start/Stopp-Aufträge mit den Tasten des normalen
OBS oder dem generischen Web-Aktionskanal mischen. Entweder eine exklusive,
separat eingerichtete Aufnahmesitzung ohne interaktive Stopp-/Start-Quelle
bereitstellen oder die Besitzerprüfung und den Stopp atomar in OBS ausführen.
Die generation ist ein Beleg der kontinuierlichen Beobachtung, kein Ersatz
für diese Isolation. Nach Verbindungs-, Profil- oder Besitzwechsel weder
eine Aufnahme übernehmen noch auf Verdacht stoppen. Erst nach geprüfter
lokaler Leerlaufbestätigung einen blockierten unklaren Take manuell klären.

Den Take-Ordner vor dem Start eindeutig und privat anlegen; keine normalen
Aufnahmeordner umkonfigurieren. Für den ersten Staging-Lauf zwei synthetische
Clips erzeugen, einen davon bewusst nicht mit dem Take verbinden. Nur der
vom bestätigten Stopp gemeldete Clip darf beim vorgewählten Skript landen.
Upload nach Abbruch mit gleicher ID wiederholen; nur eine Aufnahme und ein
passender Beleg dürfen entstehen. Anschließend den Start/Stopp- und
Projektstatus im Dashboard sowie tatsächliches Bild und Ton prüfen.

Beide verwalteten Profile auf Beagle waren auf Hybrid MP4 konfiguriert.
Das beweist noch keine konkrete Datei dieses Pfads. Beim Staging-Lauf
Hybrid MP4 prüfen. MKV nicht unverändert hochladen; ggf. später eine
begrenzte, separat geprüfte Remux-Kopie implementieren.

```sh
node --experimental-strip-types --test tests/obs-take*.test.mjs
```

## Reproduzierbarer Test mit echtem OBS

Die Regression startet eine separate OBS-Instanz mit eigenem Konfigurationsverzeichnis,
virtuellem X11-Display und einer privaten Linux-Netzwerkumgebung mit ausschließlich
Loopback. Sie verwendet ein erzeugtes Farbbild und einen Sinuston, keine Gerätequellen.
Normales OBS, dessen Profile und dessen Aufnahmeordner bleiben außen vor.

Auf Beagle 100 wurden OBS 32.2.0, verifiziertes Start/Stopp, der von Stopp
zurückgelieferte exakte Pfad, ein dekodierbares Hybrid-MP4 mit H.264/AAC
sowie die Prüfsumme über Wiederholungen verifiziert. Der erzeugte Nachbarclip
blieb unverändert.

```sh
bash deploy/obs-agent/check-isolated-obs-take.sh
```

Der optionale Modus `--web` benötigt zuvor `npm ci` und `npm run build`.
Er prüft die Übergabe an ein ausgewähltes Skript, Wiederholung, falsche
Zieldatei, falsches Zielskript und den Hochformat-Schnitt in einer
separaten Videomaker-Testkopie. Das ist weiterhin **kein** freigegebener
automatischer Workflow im Dashboard.

Der Agenten-Upload ist serverseitig getrennt freizuschalten
(`OBS_PROJECT_UPLOAD_ENABLED=1`) und bleibt in Produktion deaktiviert.
Er nimmt nur den bereits versiegelten Take mit exakt passendem Skript,
Aufnahme-ID, Format, Byteanzahl und SHA-256 an und prüft das erneut beim
Schreiben und Quittieren. Der normale Import kann keine reservierte
OBS-Aufnahme-ID beanspruchen. Der synthetische Webtest kann beide Modi
prüfen; beim agentenbasierten Modus muss nur für den Test
`FIXTURE_AGENT_UPLOAD=1` gesetzt werden.

Der separate Projekt-Steuerkanal ist hinter `OBS_PROJECT_CAPTURE_ENABLED=1`
und der Upload-Freigabe verborgen. Er liefert Start/Stopp nur einmal an
eine frische, exklusive Recorder-Generation aus. Verfällt diese Zuordnung,
bleibt der Take gesperrt. Der allgemeine OBS-Kanal wird nicht verwendet.
Der Testmodus `FIXTURE_AGENT_UPLOAD=1` prüft die HTTP-Zustandsfolge mit
synthetischen Nachrichten. Der laufende Beagle-Agent ist noch nicht daran
angeschlossen.

Der Agenten-Baustein `project-take-pump.mjs` kombiniert Statusabfrage,
Bestätigung und Upload. Er bricht einen eigenen Take bei Verlust der
Bestätigung ab und versucht niemals, normalen Desktop-OBS zu übernehmen.
Er ist noch nicht im laufenden Agenten aktiviert. Als Nächstes muss der
echte isolierte Recorder mit expliziter Quellenwahl angeschlossen und der
Ablauf im Teleprompter ausgelöst werden.

Der Teleprompter zeigt bei aktiver Projektaufnahme den eigenen Start/Stopp und
das Sprechsignal erst nach der bestätigten OBS-Aufnahme. Der Standard bleibt aus.
`check-synthetic-recorder.mjs` prüft den echten isolierten OBS-Prozess; im
Teleprompter-Browsertest sind ausschließlich OBS-Aufträge simuliert.
Die echte, absichtlich ausgewählte Kamera- und Tonquelle und die gemeinsame
Freigabe mit dem bestehenden Browser-Recorder bleiben Voraussetzungen für Produktion.
