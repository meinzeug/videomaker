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
  · <a href="#roadmap-obs-studio-auf-ubuntu">OBS-Roadmap</a>
  · <a href="ARCHITECTURE.md">Architektur</a>
  · <a href="https://github.com/meinzeug/kontraprompter">Android-App</a>
</p>

## Was schon funktioniert

| Bereich | Was du damit machst |
| :--- | :--- |
| **Recherche** | Ein Thema recherchieren, Quellen und offene Fragen prüfen und Ergebnisse als News-Paket wieder aufnehmen. |
| **Skripte & Chat** | Texte selbst schreiben, aus einer Datei laden oder mit KI entwerfen. Der Chat ist an ein News-Paket oder Skript gebunden und kann Webseiten suchen und abrufen. Beim Skript stehen hinterlegte Quellen und Kanalvorgaben als Kontext bereit. |
| **Bilder & Thumbnails** | Bildideen und Prompts erstellen oder Motive für YouTube (16:9) und TikTok (9:16) rendern lassen. |
| **Teleprompter & Aufnahme** | Text per Tempo oder Stimme führen, spiegeln und dabei im Browser aufnehmen. Aufnahmen werden dem Skript zugeordnet. Mit KontraPrompter lassen sich Skripte auf Android öffnen. |
| **Videoeditor** | Einen Ausschnitt als neue MP4 speichern. Die Originalaufnahme bleibt erhalten. |
| **Kanäle & Finanzen** | Skripte mehreren Kanälen zuweisen sowie Einnahmen, Ausgaben, Belege und Journalbuchungen erfassen. |

> [!NOTE]
> **Status:** Keine automatische Veröffentlichung, kein Mehrspur- oder KI-Schnitt. Die OBS-Anbindung befindet sich in Entwicklung und ist noch nicht für die Produktion freigegeben. Die Web-Fernsteuerung der Smartphone-Kamera ist nicht für Produktion freigegeben. Die Finanzfunktionen ersetzen keinen Jahresabschluss und belegen keine GoBD-Konformität.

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
| **Kamera und Mikrofon** | Berechtigungen im Browser erteilen, Aufnahme starten und danach kontrollieren. Die Vorschau bleibt stumm, der Mikrofonton wird mitgespeichert. |
| **Material wiederfinden** | Jedes Skript kann mehrere Aufnahmen enthalten. Nach erfolgreichem Upload stehen sie im Skript zum Abspielen und Herunterladen bereit. |
| **Ausschnitt erzeugen** | Einen Bereich von 0,1 Sekunden bis zehn Minuten markieren und als neue MP4 exportieren. Die vorhandene Audiospur wird übernommen, das Original nicht verändert. |
| **Android nutzen** | KontraPrompter kann ein Skript als lokale Kopie öffnen. Die Teleprompter-Fernsteuerung setzt eine Anmeldung und die ausdrückliche Aktivierung am Gerät voraus. |

### Bildmaterial und Buchungsjournal

- Bei **Bildideen** entscheidest du, ob nur Beschreibungen und Prompts gespeichert oder Motive für Quer- und Hochformat gerendert werden. Fehlgeschlagene Bilder lassen sich später erneut anstoßen.
- Unter **Finanzen** lassen sich Einnahmen, Ausgaben und Belege erfassen. Das separate **Buchungsjournal** unterstützt ausgeglichene Buchungen, Storno, CSV-Export und eine [Zeitraumauswertung](docs/ug-ledger-period.md). Es übernimmt die separaten Finanzvorgänge nicht automatisch. Das ist keine DATEV-Schnittstelle und kein Ersatz für ein Backup.

## Roadmap: OBS Studio auf Ubuntu

**Status: in Entwicklung, noch nicht als vollständige OBS-Integration freigegeben.** Ein erster Stand liegt im Quellcode. Die tatsächliche Verbindung mit OBS auf dem Ubuntu-Rechner sowie die Freigabe am laufenden Studio müssen noch bestätigt werden.

| Schritt | Ziel | Stand |
| :--- | :--- | :--- |
| **1. Ubuntu-Agent** | Ein kleiner Hintergrunddienst verbindet den Rechner ausgehend über HTTPS mit Videomaker und spricht OBS lokal an. | Implementiert; Protokolltest mit simuliertem OBS bestanden. |
| **2. Dashboard & Server-API** | Aktive Szene, Aufnahme- und Streamstatus anzeigen; Szenen wechseln und Aufnahmen gezielt starten oder stoppen. | Implementiert und mit simuliertem OBS getestet. |
| **3. Einrichtung & Praxistest** | Agent und OBS Studio auf dem Ubuntu-Gerät einrichten und eine echte OBS-Verbindung prüfen. | Noch nicht vollständig abgenommen. |
| **4. Freigabe** | Die Fernsteuerung nach erfolgreichem Praxistest freigeben. Livestream-Befehle bleiben separat abzuschalten bzw. ausdrücklich zu aktivieren. | Offen. |

Der OBS-Port wird nicht im Internet freigegeben. Ein Agenten-Token schaltet die OBS-Anbindung am Server ein; ohne Token ist sie aus. Bei unklarer Rückmeldung wird ein Startbefehl nicht automatisch wiederholt. Mehr Details: [Ubuntu-Agent und Protokolltest](deploy/obs-agent/README.md).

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
- [Architektur und Datenhaltung](ARCHITECTURE.md)
- [Kanalvorgaben und KI-Chat](docs/kanal-vorgaben-und-chat.md)
- [KontraPrompter-APK](docs/kontraprompter-apk.md)
- [Ubuntu-Agent für OBS Studio](deploy/obs-agent/README.md)
- [Arbeitsstand, offene Aufgaben und technische Übergabe](docs/arbeitsstand-und-offene-aufgaben.md)

Fehler am besten mit Commit oder Version, Umgebung und den Schritten zum Nachstellen melden. Zugangsdaten und private Aufnahmen gehören nicht in einen Fehlerbericht.
