<p align="center">
  <img src="docs/assets/videomaker-hero.svg" width="100%" alt="Videomaker · Kontrakurs Studio — Recherche, Skript, Aufnahme und Schnitt">
</p>

<h1 align="center">Videomaker</h1>

<p align="center"><strong>Vom ersten Recherchefund bis zum fertigen Videoausschnitt.</strong><br>
Kontrakurs Studio ist das Web-Dashboard. KontraPrompter ist die zugehörige Android-App.</p>

<p align="center">
  <a href="https://videomaker.dorfspy.de"><strong>Studio öffnen</strong></a>
  · <a href="#schnellstart">Lokal starten</a>
  · <a href="#was-schon-funktioniert">Funktionen</a>
  · <a href="#obs-studio-auf-ubuntu">OBS auf Ubuntu</a>
  · <a href="ARCHITECTURE.md">Architektur</a>
  · <a href="https://github.com/meinzeug/kontraprompter">Android-App</a>
</p>

## Was schon funktioniert

| Bereich | Was du damit machst |
| :--- | :--- |
| **Recherche** | Ein Thema recherchieren, Quellen und offene Fragen prüfen und Ergebnisse als News-Paket wieder aufnehmen. |
| **Skripte & Chat** | Texte selbst schreiben, aus einer Datei laden oder mit KI entwerfen. Der Chat ist an ein News-Paket oder Skript gebunden und kann Webseiten suchen und abrufen. Beim Skript stehen hinterlegte Quellen und Kanalvorgaben als Kontext bereit. |
| **Bilder & Thumbnails** | Bildideen und Prompts erstellen oder Motive für YouTube (16:9) und TikTok (9:16) rendern lassen. |
| **Teleprompter & Aufnahme** | Text per Tempo oder Stimme führen, spiegeln und dabei im Browser aufnehmen. Der geführte Dreh startet nach einem Countdown und zeigt „Jetzt sprechen“. Aufnahmen werden dem Skript zugeordnet. Mit KontraPrompter lassen sich Skripte auf Android öffnen. |
| **Videoeditor** | Mehrspur-Timeline im Studio: Aufnahme übernehmen, schneiden und als neue Datei beim Skript speichern. Die Originalaufnahme bleibt erhalten. |
| **Kanäle & Finanzen** | Skripte mehreren Kanälen zuweisen sowie Einnahmen, Ausgaben, Belege und Journalbuchungen erfassen. |

> [!NOTE]
> **Status:** Keine automatische Veröffentlichung, kein Mehrspur- oder KI-Schnitt. Die OBS-Anbindung ist für den gekoppelten Ubuntu-Rechner eingerichtet und getestet. Der bestätigungspflichtige Stream-Schalter ist eingerichtet; ein öffentlicher Teststream wurde nicht gesendet. Die Web-Fernsteuerung der Smartphone-Kamera ist nicht für Produktion freigegeben. Die Finanzfunktionen ersetzen keinen Jahresabschluss und belegen keine GoBD-Konformität.

## Vom Thema zum Clip

1. **Recherchieren.** Ein Thema oder eigene Quellen als News-Paket anlegen. Den Recherchebericht prüfen und fragliche Aussagen nachlesen.
2. **Schreiben.** Einen Entwurf erstellen oder eigenen Text einfügen. Kanal, Bildideen und Thumbnail festlegen.
3. **Aufnehmen.** Das Skript im Teleprompter öffnen und Kamera sowie Mikrofon im Browser freigeben. Beim Sprachmodus folgt der Text dem gesprochenen Skript, sofern der Browser Spracherkennung unterstützt.
4. **Schneiden.** Die gespeicherte Aufnahme öffnen, den gewünschten Bereich als MP4 exportieren und das Original behalten.

## Die Werkzeuge im Detail

### Redaktion und Quellenarbeit

- **News-Pakete** bündeln Thema, Links und Rechercheergebnis. Du kannst Themen recherchieren oder ein Paket mit eigenen Quellen manuell anlegen und später weiterbearbeiten.
- Die **vertiefte Recherche** liegt getrennt vom Skript vor. Sie sammelt Quellen, Befunde und offene Fragen. Gegenpositionen und Hypothesen bleiben vom bestätigten Stand unterscheidbar.
- Der **KI-Chat** bleibt beim jeweiligen News-Paket oder Skript. Beim Drehbuch kann er Kanalvorgaben und hinterlegte Quellen berücksichtigen. Dein eigener Skripttext lässt sich auch ohne KI importieren oder schreiben.
- **Kanalvorgaben** halten Dramaturgie und Stil je Kanal fest. Ein Skript kann mehreren Kanälen zugeordnet werden, ohne dass dadurch ein Plattformkonto verbunden oder etwas veröffentlicht wird.

### Teleprompter, Aufnahme und Schnitt

| Aufgabe | So geht es |
| :--- | :--- |
| **Text führen** | Skript öffnen und „Teleprompter öffnen“ wählen. Die Leertaste startet oder pausiert den Textlauf, wenn kein Bedienelement fokussiert ist. Im manuellen Modus ändern Pfeil links und rechts das Tempo. |
| **Natürlich sprechen** | Im Sprachmodus folgt der Text dem gesprochenen Skript und bleibt bei Sprechpausen stehen. Das hängt von der Browser-Unterstützung ab. |
| **Kamera und Mikrofon** | Berechtigungen im Browser erteilen, „Geführte Aufnahme“ wählen oder direkt starten und danach kontrollieren. Die Vorschau bleibt stumm, der Mikrofonton wird mitgespeichert. |
| **Material wiederfinden** | Jedes Skript kann mehrere Aufnahmen enthalten. Nach erfolgreichem Upload stehen sie im Skript zum Abspielen und Herunterladen bereit. |
| **Ausschnitt erzeugen** | Einen Bereich von 0,1 Sekunden bis zehn Minuten markieren und als MP4 exportieren. Wahlweise Originalformat, 1080 × 1920 oder 1920 × 1080. Das Bild wird ohne Zuschnitt eingepasst und die Audiospur übernommen. |
| **Android nutzen** | KontraPrompter kann ein Skript als lokale Kopie öffnen. Die Teleprompter-Fernsteuerung setzt eine Anmeldung und die ausdrückliche Aktivierung am Gerät voraus. |

### Bildmaterial und Buchungsjournal

- Bei **Bildideen** entscheidest du, ob nur Beschreibungen und Prompts gespeichert oder Motive für Quer- und Hochformat gerendert werden. Fehlgeschlagene Bilder lassen sich später erneut anstoßen.
- Unter **Finanzen** lassen sich Einnahmen, Ausgaben und Belege erfassen. Das separate **Buchungsjournal** unterstützt ausgeglichene Buchungen, Storno, CSV-Export und eine [Zeitraumauswertung](docs/ug-ledger-period.md). Es übernimmt die separaten Finanzvorgänge nicht automatisch. Das ist keine DATEV-Schnittstelle und kein Ersatz für ein Backup.

## OBS Studio auf Ubuntu

Im angemeldeten Videomaker links **OBS** öffnen, oder direkt [zur OBS-Seite](https://videomaker.dorfspy.de/#obs). Auf Ubuntu zeigt ein kleines Symbol im KDE-Infobereich nur die Verbindung an; gesteuert wird im Web.

**Verifiziert:** Videomaker auf DorfSpy steuert OBS Studio auf Beagle 100. Über die produktive Dashboard-Schnittstelle wurden Szenenwechsel, Aufnahme-Start und Aufnahme-Stopp bestätigt. Eine kurze Testaufnahme in einer leeren Szene ergab eine lesbare H.264-Videodatei. Die ursprüngliche Programmszene, Audioeinstellungen und der Aufnahmeordner wurden danach wiederhergestellt.

| Funktion | Stand |
| :--- | :--- |
| **Verbindungsstatus & Szenen** | Das Dashboard zeigt den Ubuntu-Agenten, OBS, aktive Szene, Szenenliste sowie Aufnahme- und Streamstatus. |
| **OBS steuern** | Szenenwechsel und Aufnahme Start/Stopp sind verfügbar. Livestream-Start/Stopp ist optional im angemeldeten Dashboard verfügbar; der Start verlangt die Bestätigung der aktiven Szene und Szenensammlung. Ohne Freigabe am Server und Agenten bleibt der Schalter aus. Kein Stream über den allgemeinen Automationszugang. |
| **Layouts erzeugen** | Videomaker erstellt eigene OBS-Profile und Szenensammlungen in 9:16 und 16:9 mit Moderation, Intro und Outro. Kanalname, Titel und Namenszeile steuern die Einblendungen. Die Vorlage nutzt einen neutralen Hintergrund; eine Kameraquelle wird dabei nicht automatisch aktiviert. |
| **Eigene Szenen und Text-Overlays** | Im aktivierten Szeneneditor lassen sich eigene Szenen anlegen und deren Text-Overlays ändern. Eine neue Szene geht nicht automatisch auf Sendung. Kamera- und Bildquellen sind noch nicht Teil des Editors. |
| **Sichere Verbindung** | Der Agent meldet sich ausgehend per HTTPS. Direkte Zugriffe auf OBS-Port 4455 von anderen Geräten werden auf Beagle 100 blockiert. |
| **Aufnahmedateien** | OBS speichert lokal. Über **Vorhandenes Video importieren** kann eine ausgewählte MP4- oder WebM-Datei einem Skript zugeordnet werden. Eine automatische Übernahme aus OBS und direkter MKV-Import sind noch nicht aktiv. |

[Ubuntu-Agent, Einrichtung und Diagnose](deploy/obs-agent/README.md)

## Roadmap: KI-Redaktion bis Veröffentlichung

Ziel ist ein gemeinsamer Produktionsablauf für mehrere Plattformen, etwa YouTube und TikTok. Vor der Kamera sollst du dich auf den Text konzentrieren können.

1. **KI-Redaktion:** relevante Themen sammeln, Quellen prüfen und einen Vorschlag für Kanal und Format vorbereiten.
2. **Geführter Dreh:** fertiges Skript in den Teleprompter laden, klares Startsignal geben und die Aufnahme dem Beitrag zuordnen.
3. **OBS-Szenenlayouts und Overlays:** Die Grundlayouts für Moderation, Intro und Outro sind verfügbar. Offen sind die automatische Auswahl der Bild- und Tonquellen für einen Dreh, visuelle Vorschau, Logo- und Farbvarianten je Kanal und die Zuordnung zum Skript.
4. **Fertiges Video:** die Aufnahme schneiden und je nach Kanal exportieren, ergänzt um Untertitel, Titel, Beschreibung und Cover. Originalmaterial bleibt erhalten.
5. **Veröffentlichung:** Plattformen mit unterstützter Schnittstelle anbinden. Wo ein API-Upload nicht möglich ist, bleiben fertige Datei und Metadaten zum manuellen Upload verfügbar.

Heute verfügbar sind der geführte Browser-Dreh mit Countdown und automatischem Speichern nach dem Stopp sowie der Format-Export im Editor. OBS ist separat steuerbar und speichert weiterhin lokal. Automatische Themenplanung, KI-Schnitt, Untertitel und Veröffentlichung sind noch nicht aktiv.

## Schnellstart

Für die lokale Entwicklung wird **Node.js 22 oder neuer** empfohlen. Für KI-Funktionen ist ein OpenRouter-Schlüssel nötig. Für den MP4-Export müssen FFmpeg, FFprobe, flock sowie H.264/AAC verfügbar sein.

```bash
git clone https://github.com/meinzeug/videomaker.git
cd videomaker
cp .env.example .env
# In .env setzen: OPENROUTER_API_KEY, ADMIN_PASSWORD und SESSION_SECRET
npm ci
npm run dev
```

Dann [http://localhost:3000](http://localhost:3000) öffnen. Für `SESSION_SECRET` einen zufälligen Wert mit mindestens 32 Zeichen verwenden. Zugangsdaten und `.env` nicht einchecken.

```bash
npm test       # Tests
bash deploy/freecut/build.sh  # Editor-Bundle aus festgelegtem Fork-Stand
npm run build  # Produktionsbuild
```

### Konfiguration auf einen Blick

| Variable | Zweck |
| :--- | :--- |
| `ADMIN_PASSWORD` | Anmeldung am Web-Dashboard. |
| `SESSION_SECRET` | Zufälliger Schlüssel für die Anmeldung; ein Wechsel macht bestehende Sitzungen ungültig. |
| `OPENROUTER_API_KEY` | Recherche, Chat, Skript- und Bildfunktionen. |
| `VIDEOMAKER_PUBLIC_ORIGIN` | Externer Origin, den der Server für schreibende Browseranfragen erwartet. In Produktion exakt auf die tatsächliche HTTPS-Adresse setzen. |
| `DATA_DIR` | Persistenter Speicher für SQLite und Aufnahmen. |

### Wie das Projekt aufgebaut ist

```text
app/             Dashboard, Teleprompter, Editor und HTTP-API
lib/             Geschäftslogik, Anmeldung und SQLite-Zugriff
deploy/          Betriebsdateien und Ubuntu-Agent für OBS
docs/            Handbuch, Architekturdetails und technische Übergaben
tests/           Automatisierte Tests
```

## Technik und Betrieb

| Baustein | Umsetzung |
| :--- | :--- |
| Web | Next.js, React und TypeScript |
| Daten | SQLite; Videodateien separat im persistenten Datenverzeichnis |
| KI | OpenRouter für Recherche, Chat, Skript und Bildfunktionen |
| Video | Browser-Aufnahme plus serverseitiger Export mit FFmpeg |
| Betrieb | systemd und Caddy oder Docker Compose hinter einem Reverse Proxy |

> [!IMPORTANT]
> In Produktion HTTPS verwenden. Für ein vollständiges Backup **SQLite und das Aufnahmeverzeichnis** sichern. KI-Aufrufe können Kosten verursachen; Recherche und Skripte vor Veröffentlichung prüfen.

### Betrieb und Datenschutz

- Vor Änderungen am Live-System Build und Tests ausführen, persistente Daten sichern und einen Rückweg vorbereiten. Nicht nur das Repo sichern: Aufnahmen liegen separat von der Datenbank.
- Für Kamera und Mikrofon im Web braucht es HTTPS oder lokale Entwicklung sowie eine ausdrückliche Browserfreigabe. Die Spracherkennung kann je nach Browser einen externen Dienst verwenden.
- Recherche und Bildgenerierung können externe Kosten verursachen. KI-Ergebnisse vor der Veröffentlichung prüfen.

### Weiterführende Dokumentation

- [Funktionen, Konfiguration und Deployment](docs/handbuch.md)
- [Videoeditor: Bedienung, Speicher und Updates](docs/freecut.md)
- [Architektur und Datenhaltung](ARCHITECTURE.md)
- [Kanalvorgaben und KI-Chat](docs/kanal-vorgaben-und-chat.md)
- [KontraPrompter-APK](docs/kontraprompter-apk.md)
- [Ubuntu-Agent für OBS Studio](deploy/obs-agent/README.md)
- [Arbeitsstand, offene Aufgaben und technische Übergabe](docs/arbeitsstand-und-offene-aufgaben.md)

Fehler am besten mit Commit oder Version, Umgebung und den Schritten zum Nachstellen melden. Zugangsdaten und private Aufnahmen gehören nicht in einen Fehlerbericht.
