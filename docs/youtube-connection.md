# YouTube read-only connection for Videomaker

A Videomaker installation uses its own Google OAuth web app. Gmail or Calendar access does not authorize this app to connect to YouTube.

## One-time setup by the owner of the Google Cloud project

1. Enable **YouTube Data API v3** in the project used for Videomaker.
2. In Google Auth Platform, configure the app name, audience, required contact information and the single YouTube read scope: https://www.googleapis.com/auth/youtube.readonly. For a test app add the intended Google account as an allowed test user. Google can expire test refresh grants; fulfill the applicable production verification requirements before offering the connection beyond the intended test users.
3. Create an OAuth client of type **Web application**. Register this exact authorized redirect URI for the DorfSpy deployment: https://videomaker.dorfspy.de/api/channels/youtube/callback .
4. Supply YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in the private server configuration. Generate a separate YOUTUBE_CREDENTIAL_KEY using 32 cryptographically random bytes in hex format (for example via openssl rand -hex 32); retain it securely with environment backups. Set VIDEOMAKER_PUBLIC_ORIGIN to https://videomaker.dorfspy.de. Deploy or restart after the configuration is in place. Never commit or send credentials in plaintext.

## Connect a channel

In **Kanäle**, choose a YouTube channel and click **YouTube verbinden**. Select the corresponding Google / YouTube Brand Account. Videomaker checks the Google-owned channel against the @handle or channel ID when supplied. If Google returns several channels, an exact matching saved handle or channel ID is needed. A different connected YouTube channel is never substituted silently.

Videomaker requests only read access. **Verbindung prüfen** uses the stored grant to verify the channel. **Aus Videomaker trennen** removes the encrypted credential locally; the Google account owner can separately revoke the app under Google Account third-party connections. No upload or publication permission is requested.

- [Google OAuth for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server)
- [YouTube API channels.list reference](https://developers.google.com/youtube/data/reference/rest/v3/channels/list)

## Separater Upload aus der Social-Zentrale

Die vorhandene Leseverbindung bleibt unverändert. `VIDEOMAKER_YOUTUBE_UPLOAD=1` schaltet die separate Einwilligung mit `youtube.readonly` und `youtube.upload` frei. Im Google-Projekt muss der Upload-Bereich für die App konfiguriert sein; der Kanalautor muss neu und ausdrücklich freigeben. Nur eine exakt passende, weiterhin verknüpfte YouTube-Kanal-ID darf die MP4 aus einem freigegebenen Social-Beitrag erhalten. Zugriffs- und Upload-Token werden getrennt gespeichert. Ohne Schalter bleiben alle Uploads deaktiviert.

In der Social-Zentrale sind die Bestätigung des konkreten Zielkanals, Sichtbarkeit, Zielgruppe und Kennzeichnung von realistisch synthetischen Inhalten getrennt auswählbar. Kein automatischer Upload, kein geplanter Veröffentlichungslauf. Bei unklarem Resultat bleibt der Beitrag für einen zweiten API-Versuch gesperrt: zuerst in YouTube Studio prüfen. Die manuelle MP4-Übergabe bleibt verfügbar.

Privat ist die Voreinstellung. Der Benutzer kann ausdrücklich „Nicht gelistet“ oder „Öffentlich“ wählen. Seit dem 2. November 2026 verlangt YouTube innerhalb des Standardkontingents kein separates Audit mehr für öffentliche oder nicht gelistete API-Uploads. Google-OAuth-Zustimmung, das Veröffentlichungsstadium des OAuth-Projekts und das Kontingent bleiben davon unabhängig. [Aktuelle YouTube-Dokumentation](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits).
