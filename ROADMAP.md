# Zuhause – Roadmap

Wünsche für kommende Versionen, mit dem, was technisch dahintersteckt.

**Erledigt in Version 5:** Optionsmenü ☰, Lautstärketasten je nach Karte, Einstellungen mit Tabs,
Tab „Karten“, Kalender, Wetter mit Hintergrund-Effekt, Lucide-Icons.

## Karten & Bedienung

- **Menü-Taste ☰ auf jeder Karte** öffnet ein Optionsmenü:
  - Karte nach links / rechts / oben / unten verschieben (Reihenfolge und Position)
  - Karte ausblenden
  - kartenspezifische Optionen (Licht: Helligkeit & Farbe, Player: Lautsprecher wählen …)
- **Lautstärketasten je nach ausgewählter Karte**
  - Licht-Karte markiert → Helligkeit
  - Player-Karte markiert (Sonos, Läuft gerade) → Lautstärke dieses Players
  - nichts Bestimmtes markiert → allgemeine Lautstärke (Soundbar bzw. TV)
  - *Technik:* Die Lautstärketasten der Fire-TV-Fernbedienung gehen je nach „Gerätesteuerung“ per IR/HDMI-CEC
    direkt an TV oder Soundbar und erreichen die App dann nicht. Erst am Gerät testen; Ausweichlösung sind die
    Tasten ◀◀ / ▶▶, die immer bei der App ankommen.

## Einstellungen

- **Tabs nach Art**: Allgemein · Karten · Licht · Musik · TV & Soundbar · System
- **Tab „Karten“**: alle Karten mit Schalter an/aus – hier kommen ausgeblendete Karten (und Lichter) zurück,
  Reihenfolge lässt sich auch hier ändern

## Neue Karten

- **Kalender im iOS-Stil**: Monatsansicht mit heutigem Tag, darunter die nächsten Termine.
  *Datenquelle:* iCloud- oder Google-Kalender über einen privaten ICS-/Abo-Link (nur lesen).
- **Wetter**: aktuelle Temperatur, Tagesverlauf, Symbol – und das **Wetter färbt den Hintergrund**:
  Sonne = warmes Licht, Wolken = weicher Nebel, Regen = Tropfen, Schnee = Flocken, Nacht = dunkles Blau mit Sternen.
  *Datenquelle:* Open-Meteo (kostenlos, kein Konto). Effekte sparsam animiert und angehalten, solange eine
  andere App läuft.

## Design

- **Hochwertige Icons**: ein einheitliches Icon-Set (z. B. Lucide oder Phosphor, MIT-Lizenz) statt der
  bisherigen selbstgezeichneten Symbole.

## Bereits geplant

- Steuerleiste über laufenden Apps
- Soundbars über SmartThings (einmalige OAuth-Einrichtung)
- Philips/WiZ Sync Box
- Xbox (Status, Einschalten)
- iPhone-App: Fernbedienung mit Zeiger, Gast-QR-Code, Lichtwecker, Küchentimer
