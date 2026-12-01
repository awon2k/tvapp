# Zuhause – TV-Launcher für Fire TV

Ein eigener Startbildschirm für den Fire TV Stick 4K Max (Wohnzimmer) und später die Fire TV 4-Serie (Schlafzimmer):
Glas-Design, keine Werbung, eigene Favoriten, Bildschirmschoner – und als Nächstes die Steuerung von Soundbars,
Govee-Lichtern, Sonos und Ambilight.

## Was Version 1 kann

- Startbildschirm im Glas-Design mit Uhr und Datum
- **Weiter mit …**: die zuletzt geöffnete App groß oben
- **Favoriten**: Netflix, Prime Video, YouTube, Disney+, Spotify (falls installiert)
- **Alle Apps** mit den echten App-Bannern des Fire TV
- Menü-Taste **☰** auf einer App: zu Favoriten hinzufügen oder entfernen
- **Bildschirmschoner** ohne Werbung (Uhr und Datum), einstellbar: aus / 2 / 5 / 10 Minuten
- **Einstellungen**: Home-Taste-Ersatz, Bildschirmschoner, Fire TV Einstellungen
- Die Zurück-Taste verlässt den Launcher nie

## Auf den Fire TV installieren

1. Am Fire TV: Einstellungen → Mein Fire TV → Entwickleroptionen → **Apps unbekannter Herkunft** für *Downloader* erlauben.
2. In **Downloader** die Adresse der neuesten APK eingeben:
   `https://github.com/awon2k/tvapp/releases/latest/download/zuhause.apk`
   (funktioniert nur, wenn das Repository öffentlich ist – siehe unten)
3. Installieren und **Zuhause** öffnen.

Jede neue Version wird automatisch gebaut, sobald Änderungen auf `main` landen. Zum Aktualisieren einfach dieselbe Adresse
in Downloader erneut öffnen – die neue Version installiert sich über die alte, Einstellungen bleiben erhalten.

### Privates Repository

Downloader kann Dateien aus einem **privaten** GitHub-Repository nicht laden. Möglichkeiten:
- das Repository öffentlich machen (es enthält keine Passwörter oder Schlüssel – die werden später nur am Gerät eingegeben), oder
- die APK unter *Actions → letzter Lauf → Artifacts* herunterladen und auf anderem Weg auf den Stick bringen.

## Home-Taste auf Zuhause umleiten

Fire OS lässt keinen anderen Standard-Startbildschirm zu. Zwei Wege:

- **Bedienungshilfe von Zuhause** (in den Einstellungen von Zuhause → *Bedienungshilfen öffnen* → „Zuhause – Startbildschirm
  ersetzen“ einschalten). Sobald der Amazon-Startbildschirm erscheint, wird Zuhause nach vorne geholt.
  Falls der Dienst in den Fire-TV-Bedienungshilfen nicht auftaucht, kann er einmalig per ADB eingeschaltet werden:
  `adb shell settings put secure enabled_accessibility_services de.awon2k.tvapp/de.awon2k.tvapp.HomeOverrideService`
  und `adb shell settings put secure accessibility_enabled 1`
- **Launcher Manager** (XDA): Zuhause meldet sich als Startbildschirm-App an und kann dort ausgewählt werden.

Die Einstellungsseite zeigt unter „Zuletzt erkannt“ den Namen des letzten Bildschirms – praktisch, falls Amazon
den Startbildschirm in einem Update umbenennt.

## Aufbau

```
app/src/main/java/de/awon2k/tvapp/
  MainActivity.java        hostet die Oberfläche (WebView), leitet Fernbedienungs-Tasten weiter
  WebBridge.java           Funktionen für die Oberfläche: Apps auflisten/starten, Einstellungen öffnen, Speicher
  HomeOverrideService.java optionaler Home-Taste-Ersatz (Bedienungshilfe)
app/src/main/assets/web/
  index.html, style.css, app.js   die eigentliche Oberfläche
.github/workflows/build.yml       baut die APK und veröffentlicht sie
keystore/tvapp.jks                fester Signierschlüssel, damit Updates sich über die alte Version installieren
```

Die Oberfläche lässt sich auch im Browser ansehen: `app/src/main/assets/web/index.html` öffnen (mit Beispiel-Apps,
Pfeiltasten zum Navigieren, `m` = Menü-Taste, `Esc` = Zurück).

## Nächste Schritte

1. Soundbars über SmartThings (Lautstärke, Klangmodus, Nachtmodus)
2. Govee-Lichter (Neon Rope, LED-Streifen, Glühbirnen, Kamera-Ambilight)
3. Sonos Roam (Wiedergabe, Akku, Erinnerung unter 10 %)
4. Philips/WiZ Sync Box
5. Steuerleiste über laufenden Apps, Handy-App, Gast-Fernbedienung
