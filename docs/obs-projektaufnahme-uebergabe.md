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
