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
> **Status:** Keine automatische Veröffentlichung, kein Mehrspur- oder KI-Schnitt. Die [Ubuntu-Anbindung für OBS](deploy/obs-agent/README.md) ist optional und ohne Agenten-Token deaktiviert. Die Web-Fernsteuerung der Smartphone-Kamera ist nicht für Produktion freigegeben. Die Finanzfunktionen ersetzen keinen Jahresabschluss und belegen keine GoBD-Konformität.

## Vom Thema zum Clip

1. **Recherchieren.** Ein Thema oder eigene Quellen als News-Paket anlegen. Den Recherchebericht prüfen und fragliche Aussagen nachlesen.
2. **Schreiben.** Einen Entwurf erstellen oder eigenen Text einfügen. Kanal, Bildideen und Thumbnail festlegen.
3. **Aufnehmen.** Das Skript im Teleprompter öffnen und Kamera sowie Mikrofon im Browser freigeben. Beim Sprachmodus folgt der Text dem gesprochenen Skript, sofern der Browser Spracherkennung unterstützt.
4. **Schneiden.** Die gespeicherte Aufnahme öffnen, den gewünschten Bereich als MP4 exportieren und das Original behalten.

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

### Weiterführende Dokumentation

- [Funktionen, Konfiguration und Deployment](docs/handbuch.md)
- [Architektur und Datenhaltung](ARCHITECTURE.md)
- [Kanalvorgaben und KI-Chat](docs/kanal-vorgaben-und-chat.md)
- [KontraPrompter-APK](docs/kontraprompter-apk.md)
- [Ubuntu-Agent für OBS Studio](deploy/obs-agent/README.md)
- [Arbeitsstand, offene Aufgaben und technische Übergabe](docs/arbeitsstand-und-offene-aufgaben.md)

Fehler am besten mit Commit oder Version, Umgebung und den Schritten zum Nachstellen melden. Zugangsdaten und private Aufnahmen gehören nicht in einen Fehlerbericht.
