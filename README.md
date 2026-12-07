# TV2K – TV-Launcher für Fire TV

Ein eigener Startbildschirm für den Fire TV Stick 4K Max (Wohnzimmer) und später die Fire TV 4-Serie (Schlafzimmer):
Glas-Design, keine Werbung, eigene Favoriten, Bildschirmschoner – und als Nächstes die Steuerung von Soundbars,
Govee-Lichtern, Sonos und Ambilight.

## Was Version 37.11 ändert (Fernseher + Handy)

- **Neuer Grundriss im Stil der Roborock-Karte**, in den TV2K-Farben:
  - dicke, matte, hohe Wände; jede Seite hat ihren eigenen Ton, als käme das Licht von einer Seite
  - dunkler Boden mit feinem gestricheltem Raster, ein weiches Licht in der Mitte der Wohnung, weiche Schatten, wo Boden und Wand sich treffen
  - flacherer Blickwinkel
- Die Außenwände auf der Seite zum Betrachter sind niedriger (wie bei einem Puppenhaus), damit Roboter, Lautsprecher und alles an diesen Wänden sichtbar bleibt.
- Die Wände werden in kurzen Stücken gezeichnet, deshalb verdecken sie sich nicht mehr falsch (vorher gab es Fehler an Ecken und Kreuzungen). Die Raumnamen stehen über den Wänden.
- Gilt auf dem Fernseher (Wohnung-Seite, Start-Karte, Bildschirmschoner) und am Handy (Zuhause). Der alte Glas-Look ist am Fernseher noch mit `planStyle = glass` erreichbar.

## Was Version 37.10 ändert (Fernseher)

- **Ladestation des S5 Max richtig gezeichnet:** klein und weiß (etwa 15 × 9 × 9 cm) statt groß und schwarz. Auch der Roboter selbst hat jetzt die echte Größe (Ø 35 cm).
- (Vorbereitet, noch nicht einstellbar: Grundriss-Stil „massiv“ mit dicken, matten Wänden, wie in der Roborock-App.)

## Was Version 37.9 ändert (Fernseher + Handy)

- **Saugroboter mit Ladestation auf dem Grundriss.** Er steht im Wohnzimmer an der Fensterwand, unter dem ersten Fenster neben der Fernseherwand: eine weiße runde Scheibe mit Laserturm vor der schwarzen Station. Solange er saugt, leuchtet er grün. Die Station-LED zeigt, ob er dort steht.
  - **Fernseher:** Auf der Wohnung-Seite und in der Geräteliste steht der Roboter mit Zustand und Akku. OK startet oder pausiert ihn. Die Karte bietet Saugen/Pause, Zur Station und Finden.
  - **Handy:** Auf dem Grundriss gibt es ein eigenes Symbol. Einmal tippen holt ihn heran (mit Knöpfen), nochmal tippen saugt oder pausiert. Unter „Mehr …“ lassen sich auch einzelne Räume wählen.

## Was Version 37.8 ändert (Fernseher)

- **Regen als Tropfen auf der Fensterscheibe** statt fallender Striche, auf der Start-Seite und im Bildschirmschoner:
  - Perlen sitzen auf dem Glas, mit Glanzpunkt und Lichtkante.
  - Neue Tropfen landen nach und nach.
  - Einzelne Tropfen laufen ruckweise herunter (halten, sammeln, rutschen) und ziehen eine nasse Spur hinter sich her.
  - Nieselregen hat wenige Tropfen, Starkregen und Gewitter viele (beim Gewitter blitzt es weiter).
- **Flüssiger und sparsamer:** Die Perlen werden einmal gezeichnet, alles Bewegte läuft im Grafikchip (CSS-Transform). Pro Bild muss nichts mehr gerechnet werden, deshalb ruckelt es auch neben dem drehenden Grundriss nicht mehr.

## Was Version 37.7 ändert (Fernseher + Handy)

- **Fehler behoben: Der Fire TV ist beim Musikhören eingeschlafen.** Läuft Spotify, legt sich nach 5 Minuten der TV2K-Bildschirmschoner darüber. Ab dann entschied TV2K, ob der Stick wach bleibt, und nach den „Wach bleiben“-Stunden ohne Tastendruck durfte er schlafen, obwohl Musik lief. Jetzt zählt laufende Musik als Benutzung.
- **Neu: Protokoll** (Handy → Einstellungen → Dieser Fernseher → Fehlersuche). Es zeigt mit Uhrzeit:
  - wann der Bildschirm aus- und angeht, und ob dabei noch Musik lief
  - wann der HDMI-Ton neu verbunden wurde (typischer Grund für kurze Tonlücken)
  - wann Spotify pausiert, puffert (Netz) oder einen Fehler meldet
  - wann der Bildschirmschoner startet, „Wach halten“ wechselt (mit Grund) und der Sleep-Timer abläuft
  - wann der Hisense in den Standby geht
  - wann der Speicher knapp wird
  Es behält die letzten 400 Einträge, auch über Neustarts. „Kopieren“ übernimmt alles für eine Nachricht.

## Was Version 37.6 ändert (Fernseher + Handy)

- **Neue Seite „Ton“** (oben neben Start und Wohnung, am Handy der Reiter „Ton“): eine Karte pro Raum.
  - **Hier:** die Soundbar mit Lautstärke, Stumm, An/Aus, Eingang und Klang, oder die Lautstärke des Fire TV.
  - **Bad:** Sonos.
  - **Schlafzimmer:** der Fire TV dort, solange Spotify dort offen ist.
- **Jede Karte zeigt,** was läuft, mit ⏮ ⏯ ⏭, leiser/lauter und „Spotify hierher“. Die Lautstärke-Tasten der Fernbedienung steuern den Raum, der gerade gewählt ist.
- **„Überall leise“** pausiert alles: Fernseher, Sonos und Spotify.
- Lautsprecher, die sich im WLAN melden, und die Sonos-Favoriten sind von der Wohnung-Seite auf die Ton-Seite umgezogen. Für die Ton-Seite lässt sich am Handy ein eigener Hintergrund-Ordner wählen.

## Was Version 37.5 ändert (Fernseher + Handy)

- **Fotos gelten für alle Fernseher.** Was am Handy hochgeladen, gelöscht, in Ordner sortiert oder zugeschnitten wird und welcher Ordner auf welcher Seite läuft, gleichen die Fernseher selbst untereinander ab. Nach einer Änderung dauert das ein paar Sekunden, sonst alle 15 Minuten und beim Start. Es gibt keinen Ordner pro Fernseher.
- **Einmalig:** Das Handy muss mit beiden Fernsehern schon einmal verbunden gewesen sein (Fernseher oben wechseln). Dann gibt es den Fernsehern einen gemeinsamen Hausschlüssel, und sie vertrauen einander. Beide brauchen 37.5.
- Gelöschte Fotos und Ordner merken sich die Fernseher, damit sie nicht vom anderen Fernseher zurückkommen.

## Was Version 37.4 ändert (Fernseher + Handy)

- **Spotify: wählen, wo die Musik spielt – am Fernseher.** Auf der Karte „Läuft gerade“ steht neben ⏮ ⏯ ⏭ ein Lautsprecher-Symbol: Bad (Sonos), Schlafzimmer (Fire TV, solange Spotify dort offen ist) oder hier. Läuft die Musik in einem anderen Raum, zeigt die Karte sie weiter an („Spotify · Bad“), mit Zurück/Pause/Weiter.
- **Einmal einrichten** am Handy (Spotify Premium nötig): Einstellungen → Geräte & Konten → Spotify.
  1. Auf developer.spotify.com/dashboard eine App anlegen, mit der Redirect URI `https://awon2k.github.io/tvapp/spotify.html` und „Web API“ angekreuzt.
  2. Die Client ID einfügen und „Mit Spotify verbinden“ wählen.
- **Sicherheit:** Anmeldung mit PKCE. Der geheime Teil bleibt auf dem Fernseher. Die kleine Seite auf GitHub Pages reicht nur den Code an den Fernseher im Heimnetz weiter. Die Schlüssel liegen im privaten Speicher der App.

## Was Version 37.3 ändert (Fernseher + Handy)

- **iCloud-Album als Hintergrund entfernt.** Hintergrund-Quellen sind jetzt Aeros-Verläufe und Handy-Fotos. Wer das iCloud-Album eingestellt hatte, bekommt die Aeros-Verläufe. Die Album-Karte mit den Handy-Fotos bleibt.
- **Einstellungen am Fernseher neu sortiert:** Aussehen (Karten-Stil, Farbe, Durchsichtigkeit, Effekte, Wetter-Effekt) · Start-Seite (Raster, Favoriten, ausgeblendete Lichter) · Hintergrund · Bildschirmschoner (Startet nach, Fotos im Bildschirmschoner) · Musik & Ton · Nachrichten · Dieser Fernseher (Raum, Home-Taste, Kontrollzentrum in anderen Apps, Fire TV Einstellungen) · System (Handy, Update, Einrichtung).
- **Einstellungen am Handy in drei Gruppen:**
  - *Am Fernseher sehen:* Aussehen, Start-Seite mit Favoriten, Hintergrund (neu: Abdunkeln), Bildschirmschoner (neu am Handy: Startet nach, Fotos, Jetzt starten).
  - *Inhalte:* Nachrichten, Kalender, Gäste-WLAN (eigener Punkt).
  - *Geräte:* Dieser Fernseher (jetzt mit ☰ in anderen Apps), Geräte & Konten, Lichter (springt zur Licht-Seite).
- Wetter-Effekt lässt sich jetzt auch am Handy an- und ausschalten (Aussehen).
- **Start-Seite-Raster am Fernseher:** flache Karten (eine Zeile hoch) zeigen Symbol und Text nebeneinander – nichts wird mehr abgeschnitten.

## Was Version 37.2 ändert (Fernseher + Handy)

- **Lichter auf einen zweiten Fernseher übernehmen:** am Handy unter Licht → Einrichten → „Von ‚Wohnzimmer' übernehmen“. Kopiert Govee-Schlüssel, Bluetooth-Lichter, Reihenfolge, ausgeblendete Lichter und Stimmungen – ohne neue Einrichtung. Beide Fernseher brauchen dafür 37.2. Bluetooth-Lichter leuchten nur, wenn sie in Reichweite des Fernsehers sind.
- **Alles zum Licht steht jetzt auf der Licht-Seite** am Handy (Govee-Schlüssel, Bluetooth-Suche, Umbenennen, Entfernen), nicht mehr unter Mehr → Geräte.
- **Bluetooth: erst testen, dann hinzufügen.** Gefundene Lichter haben „Testen“ – der Streifen wird hell weiß. Erst wenn er leuchtet, kommt „Ja – Schrank Links / Rechts / anderer Name“.
- **Fernseher → Einstellungen → Start-Seite ist jetzt das Raster selbst:** Karte mit den Pfeilen wählen, OK → Verschieben (Pfeile, OK legt ab), Größe, Ausblenden. „+“ holt ausgeblendete Karten zurück. Keine Liste mit einer Zeile pro Karte mehr.

## Was Version 37.1 ändert (Fernseher + Handy)

- **Effekte: Automatisch / Alle / Sparsam** (Einstellungen → Allgemein, am Handy unter Aussehen). Sparsam: Fotos stehen still und wechseln mit kurzem Überblenden, kein Wetter-Effekt (Frost bleibt), keine Schallwellen, Fokus ohne Zoom und Schatten, Plan im Bildschirmschoner steht. Im Test: im Leerlauf rund 85 % weniger Rechenzeit, beim Navigieren rund 40 % weniger.
- **Automatisch** erkennt langsame Geräte (z. B. Fire TV 4-Series: 4 Kerne bis ~1,7 GHz, 1 Grafikkern) und nimmt dort Sparsam; der Fire TV Stick 4K Max bekommt alle Effekte. Unter der Einstellung steht, was erkannt wurde.

## Was Version 37 ändert (Fernseher + Handy)

- **Saugroboter (Roborock, gebaut für den S5 Max):** einmal am Handy mit dem Roborock-Konto anmelden (Mehr → Geräte & Konten → Saugroboter: E-Mail, Code aus der Mail). Danach spricht TV2K direkt im WLAN mit dem Roboter – ohne Cloud. Anmeldung und Schlüssel bleiben nur auf dem Fernseher.
- **Am Fernseher:** Karte „Saugroboter" auf der Start-Seite (OK: saugen/pausieren, Akku als Ring), im Kontrollzentrum Saugen/Pause und Zur Station, im Bildschirmschoner eine Zeile, solange er saugt oder Hilfe braucht.
- **Am Handy:** auf der Startseite Saugen/Pause, Zur Station, Finden und Räume antippen → nur diese Räume saugen (Räume kommen aus der Karte des Roboters, sobald er die Wohnung kennt).

## Was Version 36.5 ändert (Fernseher)

- **Plan im Bildschirmschoner wieder wie zuvor:** der gezeichnete Plan mit Wänden, der sich langsam dreht und die Farbe des Covers annimmt (das Glasmodell aus 36.3/36.4 zeigte am Fernseher keine Wände). Etwas kleiner, unten links.

## Was Version 36.4 ändert (Fernseher)

- **Glasmodell im Bildschirmschoner gut sichtbar auf jedem Cover:** dunkel getönter Boden, kräftigere Glaswände mit hellen Kanten – vorher verschwanden Boden und Wände auf hellen Covern, nur die Lichter waren zu sehen.

## Was Version 36.3 ändert (Fernseher + Handy)

- **Haustiere entfernt** (Löwe und Glückskatze) – samt Einstellung und Code.
- **Plan im Bildschirmschoner als Glasmodell:** etwas kleiner, dreht sich butterweich (eine Runde in 4 Minuten), weil der Grafikchip das Drehen ganz allein macht – nichts wird mehr neu gezeichnet. Räume mit Licht leuchten in dessen Farbe, das Modell nimmt die Farbe des Covers an. Der Bildschirmschoner braucht damit nur noch einen Bruchteil der Rechenzeit.
- **Cover-Wechsel:** der neue Titel steht sofort da, das alte Cover wird ganz weich, bis das neue da ist, und wird dann scharf. Kein Spotify-Logo mehr zwischendurch.

## Was Version 36.2 ändert (Fernseher)

- **Bildschirmschoner:** der drehende Plan steht jetzt unten links unter Uhr, Wetter und Terminen; „Beliebige Taste weckt" klein oben rechts.

## Was Version 36.1 ändert (Fernseher + Handy)

- **Haustier nur noch im Bildschirmschoner** – auswählbar: Löwe Leo, Glückskatze (Maneki-neko: weißes Porzellan, rote Ohren und Halsband, goldenes Glöckchen, winkt mit der Pfote) oder Aus. Einstellungen → Allgemein bzw. Aussehen am Handy.
- **Frost schlicht und scharf:** ein paar feine Eiskristalle als Vektorzeichnung in den Ecken, ein Hauch Reif – kein Glitzern mehr, kostet keine Rechenzeit.
- **Wieder schneller:** Hintergrund, Wetter und Frost liegen wieder hinter den Karten (eine Ebene weniger zu mischen), der Löwe läuft nicht mehr auf der Start-Seite.
- **Bildschirmschoner aus dem Kontrollzentrum** blieb nicht an: das OK, das ihn startet, beendet ihn nicht mehr sofort.

## Was Version 36 ändert (Fernseher + Handy)

- **Leo der Löwe:** ein Löwenbaby wohnt auf der Start-Seite. Es läuft über die Karten, springt von einer zur nächsten, stupst die Karte an, die du auswählst, sitzt, gähnt, wippt zur Musik und schläft ein, wenn länger nichts passiert. Im Bildschirmschoner schläft es unten in der Mitte. In etwa 6 Wochen wächst es zum großen Löwen mit Mähne. Ein/aus: Einstellungen → Allgemein (Fernseher) bzw. Aussehen (Handy).
- **Wetter-Effekte für jedes Wetter:** neu Frost (Eiskristalle glitzern an den Rändern, feines Eis am Bildrand) bei 0 °C und darunter oder gefrierendem Regen, Wind-Schlieren ab 30 km/h, Hagel. Nebel etwas sichtbarer und ruhiger. Die Effekte laufen jetzt auch im Bildschirmschoner.
- **Bildschirmschoner schlichter:** beim Wetter nur noch die obere Zeile, ohne Vorhersage und Details.
- **Plan dreht sich langsamer und ruhiger:** eine Runde in 4 Minuten, in sehr kleinen Schritten.

## Was Version 35.8 ändert (Fernseher)

- **Bildschirmschoner auch über Spotify und dem Amazon-Startbildschirm:** nach der eingestellten Zeit ohne Tastendruck startet TV2K seinen eigenen – vor dem Ambient-Bild von Fire OS. Eine Taste führt zurück zu Spotify. Nicht über Video-Apps (Netflix & Co.).
- **Musik-Cover immersiv:** groß über die rechte Hälfte, weich in den Hintergrund auslaufend, Titel und Interpret darauf mit tanzenden EQ-Balken.
- **Plan im Bildschirmschoner:** dreht sich langsam (eine Runde in ~100 s) in einem Ring wie auf einem Dashboard und nimmt die Farbe des Covers an. Schallwellen nur, wenn sie sich bewegen.
- **Offeneres Layout:** Datum und Uhr oben, Wetter ohne Kästen (feine Linien), Termine unten.
- **„Läuft gerade"-Karte:** statt blauem „App öffnen" das kleine Symbol der App selbst.

## Was Version 35.7 ändert (Fernseher)

- **Bildschirmschoner mit großem Cover:** bei Musik steht das Cover groß rechts unter dem Plan (schärfer geladen als bisher), dahinter füllt die weich gezeichnete Kopie den Bildschirm.
- **Kontrollzentrum:** eingeschaltete Lichter ebenfalls in der Kartenfarbe.

## Was Version 35.6 ändert (Handy)

- **Start-Seite am TV direkt im Bild bearbeiten:** Karte antippen (oder ⋯) → Größe, früher/später, ausblenden. Halten und ziehen verschiebt sie. Die Karte „+ Hinzufügen" holt ausgeblendete Karten zurück. Die Listen darunter sind weg.

## Was Version 35.5 ändert (Fernseher)

- **Bildschirmschoner:** der Plan klein oben rechts, ohne grauen Kasten. Unter der Uhr das ganze Wetter: jetzt (mit Gefühlt, Wind, Feuchte, Regen, Sonne, UV, Hinweis „Regen ab …"), die nächsten 8 Stunden und die nächsten 4 Tage.
- **Musik als Hintergrund:** läuft Spotify auf diesem Fernseher oder Sonos, ist das Cover groß und weich gezeichnet der Hintergrund, klein daneben beim Titel. Ohne Musik wie bisher die Fotos.
- **Licht-Karten in der Kartenfarbe:** eingeschaltete Lichter nehmen die gewählte Kartenfarbe an, mit einem sanften Schein in der Farbe des Lichts.

## Was Version 35.4 ändert (Fernseher)

- **⏪ ⏩ wechseln den Titel:** in Spotify (braucht den Medien-Zugriff, wie die Titelanzeige) und in TV2K, solange Musik läuft. Sonst bleiben sie wie bisher.
- **Licht-Karten ohne Schalter:** das Symbol ist der Schalter – aus: dunkel, an: in der Farbe des Lichts mit einem Ring, der die Helligkeit zeigt.

## Was Version 35.3 ändert (Fernseher + Handy)

- **Kartenfarbe:** Einstellungen → Allgemein (Fernseher) bzw. Aussehen (Handy): Nacht, Graphit, Beige, Sepia, Mokka, Salbei, Petrol, Bordeaux, Lavendel – für Glas und Deckend.
- **Wetter-Effekt auch über Fotos:** Regen, Schnee & Co. lagen bisher unter den Hintergrundbildern. Jetzt liegen sie (und die Abdunklung) darüber – auf jeder Seite, durchgehend.

## Was Version 35.2 ändert (Fernseher)

- **Einstellungen:** ▲▼ bleiben im Menü bzw. in der Seite daneben – kein Sprung in die Leiste oben, kein Kontrollzentrum.
- **Nachrichten-Karte:** OK zeigt die nächste Meldung (kein QR-Code mehr).

## Was Version 35.1 ändert (Fernseher)

- **Wohnung-Seite:** ▲ ganz oben öffnet das Kontrollzentrum nicht mehr (auf der Startseite weiterhin).
- **Schrank-Licht doppelt so breit** im Plan (Fernseher und Handy), beide Hälften.
- **Schrank-Lichter mit LED-Streifen-Symbol** statt Lampe – auf den Karten, im Kontrollzentrum und auf dem Handy.

## Was Version 35 ändert (Fernseher – nur Tempo)

- **Kontrollzentrum über anderen Apps bleibt geladen:** es wird einmal im Hintergrund vorbereitet, während TV2K ruhig dasteht, und danach nur noch ein- und ausgeblendet. Auch der allererste Start ist rund 2½-mal schneller, weil es nur noch Lichter, Musik und Eingänge lädt (keine App-Liste, kein Wetter, keine Nachrichten, kein Hintergrund).
- **Fokus zuerst:** solange die Fernbedienung den Fokus bewegt, ruhen Wetter-Effekt und Schallwellen – jeder Frame gehört dem Fokus.
- **Wetter-Effekt sparsamer:** 20 statt 30 Bilder pro Sekunde, Bewegung gleich schnell; spart im Leerlauf etwa ein Drittel Rechenzeit.
- **Nichts läuft unsichtbar:** Schallwellen im Plan und das Album wechseln nicht, wenn sie aus dem Bild gescrollt sind.
- **Stabiler:** wenn Fire OS bei knappem Speicher (z. B. hinter Netflix) den Zeichenprozess beendet, baut TV2K die Seite neu auf statt abzustürzen.

## Was Version 34 ändert (Fernseher)

- **Kontrollzentrum als schmales Dock vom rechten Rand:** über die volle Höhe, gleitet herein, eine Spalte – Wiedergabe, Lichter (2 Spalten), Eingänge, Schnellknöpfe. Der kleine Plan ist raus.
- **Schneller über anderen Apps:** das Kontrollzentrum über Netflix & Co. baut den Plan gar nicht mehr auf und startet dadurch deutlich schneller.

## Was Version 33.3 ändert (Fernseher)

- **Apps starten wieder (Netflix sprang zurück zu TV2K):** Neuere Fire-OS-Versionen zeigen beim Start einer App kurz den Amazon-Startbildschirm. TV2K hielt das für „Home“ und holte sich sofort zurück. Jetzt ignoriert TV2K diesen kurzen Moment nach einem App-Start und kommt nur noch, wenn der Amazon-Startbildschirm wirklich stehen bleibt. Die Home-Taste führt weiterhin sofort zu TV2K.

## Was Version 33.2 ändert (Fernseher)

- **Schallwellen im Plan** wachsen jetzt nach gefühlter Lautstärke: schon bei 10 halb so weit wie maximal, bei 20 drei Viertel, ab 30 fast ganz – vorher erst bei 100.

## Was Version 33.1 ändert (Fernseher)

- **Nach oben scrollen zeigt wieder alles:** Wer mit ▲ zur obersten Reihe einer Seite zurückkommt (oder hoch ins Menü), sieht die Seite wieder ganz von oben – Überschriften und alles darüber. Schnelles mehrfaches Drücken summiert sich jetzt richtig, auch während die Seite noch gleitet.

## Was Version 33 ändert (Handy-App)

- **Plan ohne Kasten, über die ganze Breite** und größer.
- **Antippen holt ein Gerät heran:** der Plan zoomt auf das Gerät, darunter erscheinen seine Schnell-Einstellungen (Licht: Schalter, Helligkeit, Farben; Sonos: Abspielen, Lautstärke; Fernseher: Eingänge; Soundbar: Lautstärke). **Nochmal antippen** schaltet es (Licht an/aus, Sonos Play/Pause, Xbox an). Daneben tippen oder × zoomt wieder heraus; „Mehr …“ öffnet alle Einstellungen.
- **Kippen:** mit zwei Fingern hoch/runter wischen oder der Kipp-Knopf (steil · mittel · flach); seitlich wischen dreht weiterhin.

## Was Version 32.1 ändert (Handy-App)

- **Start-Seite am TV einrichten** zeigt die Seite jetzt als kleines Bild des Fernsehers: Karte antippen → Größe (Klein/Mittel/Groß), „← Früher“/„Später →“ oder Ausblenden. Ausgeblendete Karten stehen darunter und kommen mit einem Tippen zurück.

## Was Version 32 ändert (Handy-App)

- **Der Plan auf „Zuhause“ ist jetzt 3D:** schräg von oben, mit stehenden Wänden (vorne niedriger, damit man hineinsieht), Glasfenstern, einer Bodenplatte und Geräten auf kleinen Stielen mit Schatten; Licht färbt den Boden des Raums.
- **Drehen:** seitlich über den Plan wischen dreht ihn frei, der Knopf ↻ dreht um eine Vierteldrehung. Der Winkel bleibt gespeichert.

## Was Version 31.3 ändert

- **Handy-App: das Dock unten bleibt stehen** – beim Tab-Wechsel scrollt nur noch das Dock zur Seite, nie die Seite; die Seite federt am Ende nicht mehr nach; solange die Tastatur offen ist, ist das Dock ausgeblendet (iOS schiebt es sonst mitten ins Bild).

## Was Version 31.2 ändert

- **Einstellungen am Handy:** jede Zeile der Liste zeigt jetzt, was drin ist – z. B. „Geräte & Konten: Hisense, Govee, Bluetooth-Lichter, Soundbar“.

## Was Version 31.1 ändert

- **Fernseher wechseln bleibt in der App:** Die Handy-App bleibt auf der Adresse, von der sie auf den Home-Bildschirm gelegt wurde, und spricht den anderen Fernseher direkt an – kein Safari-Fenster mehr. Beim ersten Wechsel fragt sie einmal nach der PIN des anderen Fernsehers; „Zurück zum ersten Fernseher“ gibt es immer. Beide Fernseher brauchen dafür diese Version.
- **Laser- und Zeigerpunkt verschwinden sofort,** wenn man am Handy auf „Wischen“ umschaltet oder die Fernbedienung verlässt (bisher blieb er bis zu 8 Sekunden, die Kalibrier-Ringe sogar dauerhaft).

## Was Version 31 ändert (Handy-App)

- **Zuhause als Startbildschirm der Handy-App:** Begrüßung, Wetter, nächster Termin und Xbox oben; darunter der Grundriss der Wohnung von oben – leuchtende Räume in der Farbe ihrer Lichter. Licht antippen schaltet es, Halten öffnet Helligkeit, Farben und Timer; Fernseher, Soundbar, Rears, Xbox und Sonos antippen öffnet ihre Steuerung (Eingänge, Lautstärke, Spielen, Wiedergabe).
- **Szenen** (die Stimmungen) als Karten, **Läuft gerade** mit Wiedergabe, und **Schnell**-Kacheln: Fernbedienung, Alles aus/an, Xbox, Musik.
- **Navigation:** ein schwebendes Dock unten, das seitlich scrollt – Zuhause · Fernbedienung · Licht · Musik · Fotos · Einstellungen. Die App öffnet immer auf Zuhause.
- **Einstellungen** als Liste mit farbigen Symbolen wie beim Handy; jeder Bereich öffnet sich einzeln mit „‹ Einstellungen“ zurück.
- Der Fernseher selbst sieht aus wie bisher – er liefert dem Handy nur zusätzlich den Plan, das Wetter, den nächsten Termin und den Xbox-Status.

## Was Version 30.1 ändert

- Der TV sieht wieder aus wie in Version 29 (Start-Seite, Wohnung, Navigation oben) – die Neugestaltung aus Version 30 war für die Handy-App gedacht und kommt dort hin. Die Tempo-Verbesserungen aus Version 29 bleiben.

## Was Version 29 ändert

- **Flüssiger:** keine Live-Unschärfe („Milchglas“) mehr hinter Karten, Leisten, Kontrollzentrum, Plan-Punkten und Bildschirmschoner – die musste der Fire TV bei jedem Bild neu rechnen, weil der Hintergrund darunter wandert. Flächen sind jetzt etwas deckender und sehen fast gleich aus. „Milchglas“ heißt jetzt einfach „Glas“.
- **Plan sparsamer:** wird nur noch dort neu gezeichnet, wo sich etwas geändert hat; das gewählte Gerät leuchtet ruhig statt zu „atmen“; in den kleinen Plänen (Start, Kontrollzentrum, Bildschirmschoner) stehen die Ton-Ringe still, der Plan im Bildschirmschoner schwebt nicht mehr.
- **Läuft eine andere App** (Netflix, Xbox-Eingang über eine App …), fragt TV2K Hisense und „Läuft gerade“ nur noch alle 15 Sekunden ab (außer das Handy schaut gerade hin), und der Bildschirmschoner startet dahinter nicht mehr.
- **Govee-Schlüssel und Kalender-Links** nur noch am Handy (Mehr → Geräte bzw. Mehr → Kalender) – die beiden Seiten in den TV-Einstellungen sind weg.

## Was Version 28 ändert

- **Neuer Bildschirmschoner:** links die große Uhr mit drei ruhigen Zeilen – Wetter (mit Höchst-/Tiefstwert), nächster Termin, was gerade läuft (Fernseher, Sonos oder Xbox). Rechts schwebt der Plan der Wohnung, live: Lichter leuchten, die Xbox glimmt, darunter eine Zeile („3 Lichter an · Xbox an“). Über Fotos sitzt der Plan auf Milchglas. Alles verschiebt sich alle paar Minuten um ein paar Pixel – schont den Bildschirm.
- **Xbox Series S in Weiß:** Bild auf der Karte und Modell im Plan entsprechen jetzt der echten Konsole (weißes Gehäuse, großes rundes Lüftergitter, liegt flach vor der TV-Wand; leuchtet, solange sie an ist).

## Was Version 27.3 ändert

- **Xbox-Karte auf der Start-Seite** (S/M/L): zeigt, ob die Xbox an ist, schläft oder gerade am Fernseher läuft. OK = **Spielen**: Xbox wecken, Hisense auf HDMI 4, Soundbar auf „Spiel“. TV2K findet die Xbox ohne Konto im Heimnetz und merkt sie sich, damit es sie auch aus dem Ruhemodus wecken kann.
- **Xbox im Plan:** steht im Wohnzimmer vor der TV-Wand, ihr Lüfter oben leuchtet grün, solange sie an ist; in der Geräteliste direkt unter dem Fernseher (☰: Spielen / Nur wecken).
- **Wach bleiben** (Handy: Einstellungen → Fernseher): TV2K hält den Fire TV wach – Stunden ab dem letzten Tastendruck, und immer, solange der Hisense etwas anderes zeigt (z. B. die Xbox). Steht der Hisense auf Standby, darf er schlafen.

## Was Version 27 ändert

- **TV2K steuert jetzt den Hisense selbst** – so wie Hisenses eigene Handy-App (über das Heimnetz, mit PIN-Kopplung):
  - **Eingänge:** im Kontrollzentrum (Abschnitt „Fernseher“) und am Handy unter Fernbedienung → **Quelle**: Fire TV, Xbox, HDMI 2, Fernsehen – der laufende ist markiert.
  - **Xbox-Kachel** im Dock: schaltet auf HDMI 4 und die Soundbar auf „Spiel“. Zurück mit Home (Fire-TV-Fernbedienung oder Handy) – dann kommt auch der alte Klangmodus zurück. Am Handy zeigt eine Leiste „Xbox läuft · Zurück zu Fire TV“.
  - **Lautstärke über den Fernseher:** ist die Soundbar übers WLAN nicht erreichbar, gehen −, + und Stumm an den Hisense, der sie über HDMI an die Soundbar weitergibt.
  - **Ein/Aus:** aus dem Schnellstart-Standby per Taste, sonst per „Wake on LAN“ (am Hisense einschalten).
- **Einrichtung einmalig am Handy:** Einstellungen → Geräte → Hisense-Fernseher. Der Hisense spricht nur mit Apps, die Hisenses Zugangs-Zertifikat haben; dafür die Android-App „VIDAA“ als Datei (APK) wählen – TV2K nimmt nur das Zertifikat heraus und behält es privat auf dem Fire TV. Dann „PIN am Fernseher zeigen“ und die PIN eintippen. Welcher HDMI-Eingang Xbox und Fire TV ist, lässt sich dort ändern.

## Was Version 26 ändert

- **Neuer Name: TV2K.** App-Name, Fire-TV-Symbol und -Banner, Handy-App (Titel, Symbol auf dem Home-Bildschirm) und alle Texte heißen jetzt TV2K – im Stil von studio AI2K: fast schwarz, Wortmarke in Outfit Black wie auf ai2k.dev, „2K“ im Studio-Grün #00ffaa. Updates kommen weiter wie gewohnt (gleiche App, nur neuer Name).
- **Handy-App: neue obere Leiste** ohne Balken – TV2K-Zeichen, Fernseher-Wahl als Glas-Pille, sanft ausgeblendet.
- **Lautstärke auf der Handy-Fernbedienung geht jetzt:** −, + und Stumm gehen an die Samsung-Soundbar über WLAN (wenn sie an ist), sonst an die gewählte Tonquelle. Vorher gingen sie an die Lautstärke des Fire TV, die bei Ton über HDMI ARC nichts bewirkt.

## Was Version 25 ändert

- **Handy-Fernbedienung im Stil der Fire-TV-App, in Aero-Glas:** oben Sleep-Timer (Mond), Wischen/Zeiger/Laser und Ein/Aus; darunter die großen runden Knöpfe ☰ und Kontrollzentrum; das große Feld mit runden Aussparungen für Tastatur und Stumm (oben) sowie Zurück und Home (unten, Home leuchtend blau); darunter „Medien“ (⏪ ⏯ ⏩) und „Ton“ (− 🔇 +) zum Umschalten. Alle Funktionen von vorher sind geblieben.

## Was Version 24.1 ändert

- **Kontrollzentrum rechts:** es fällt jetzt am rechten Rand unter der Uhr herunter, in klarem Aero-Glas (durchscheinend, weichgezeichnet, helle Kanten).

## Was Version 24 ändert

- **Kontrollzentrum fällt von oben herunter:** schmal (etwa ein Drittel der Breite), mittig am oberen Rand, aus Milchglas – der Rest des Bildschirms bleibt sichtbar.
- **Lautstärke-Karte entfernt** (sie konnte die Soundbar während der Wiedergabe nicht zuverlässig lesen) und **die Stimmungs-Knöpfe im Licht-Teil entfernt**.
- **Der Grundriss im Licht-Teil:** oben im Licht-Teil der kleine Glas-Plan, live mit den Lichtern, darunter die Lichter einzeln und „Alle aus“.
- **Update-Knopf:** sucht nach einer neuen Version von Zuhause und installiert sie; die anderen Schalter (Sleep-Timer, Timer, Dunkler, Schoner, Hintergrund, Einstellungen) sind jetzt runde Knöpfe in einer Reihe.
- **Gäste-WLAN im Dock:** ausgewählt zeigt die Kachel statt des WLAN-Zeichens gleich den QR-Code; OK öffnet ihn groß.

## Was Version 23.3 ändert

- **Gäste-WLAN im App-Dock statt auf der Wohnung-Karte:** am Ende des Docks steht ein WLAN-Symbol. OK darauf zeigt den QR-Code groß in einem eigenen Fenster, mit kurzer Anleitung für iPhone und Android; Zurück oder „Schließen“ schließt es. Das Symbol erscheint nur, wenn ein Gäste-WLAN eingetragen ist (Handy-App → Mehr → Start-Seite → Gäste-WLAN).

## Was Version 23.2 ändert

- **Bluetooth-Suche gründlicher:** 20 Sekunden statt 10, erkennt Govee-Lichter auch an ihren Herstellerdaten (nicht nur am Namen), zeigt nur Govee-Geräte (andere auf Wunsch) und sagt, wie viele neue gefunden wurden. Android liefert bei zu häufigem Suchen stillschweigend nichts – Zuhause wartet jetzt 30 s zwischen zwei Suchen und sagt das.
- Findet sie nichts Neues, steht in der Handy-App, was hilft: ein Streifen, der gerade mit einem Handy verbunden ist, ist für andere unsichtbar.
- „Testen“ meldet das Ergebnis auch in der Handy-App.

## Was Version 23.1 ändert

- **Gäste-WLAN als QR-Code** unten links auf der Wohnung-Karte der Startseite, mit WLAN-Zeichen: Gäste halten die Handy-Kamera drauf und sind im WLAN. Eintragen in der Handy-App → Mehr → Start-Seite → Gäste-WLAN (Name und Passwort). Das Passwort bleibt auf dem Fernseher, die Handy-App zeigt es nicht wieder an.

## Was Version 23 ändert

- **Govee-Lichter über Bluetooth** (z. B. die H6125-Streifen „Schrank Links/Rechts“, die kein WLAN haben): der Fire TV spricht direkt mit ihnen – an/aus, Helligkeit (auch mit CH +/−), Farbe und Weißtöne, Stimmungen und Timer. Sie erscheinen wie alle anderen Lichter in der Liste, im Plan und in den Stimmungen.
- **Einrichten:** Handy-App → Mehr → Geräte → Bluetooth-Lichter, mit dem Fernseher, der den Streifen am nächsten steht (Schlafzimmer). „Suchen“ (10 s), dann beim gefundenen Streifen „Schrank Links“ oder „Schrank Rechts“ tippen; „Testen“ lässt ihn weiß leuchten. Android braucht zum Suchen einmal die Erlaubnis „Standort“ (Dialog am Fernseher). Wer nichts findet, kann die Bluetooth-Adresse auch eintippen.
- Die Govee-App auf dem Handy dabei schließen: ein Streifen spricht immer nur mit einem Gerät. Zuhause trennt die Verbindung 25 s nach dem letzten Befehl wieder.
- Für Bluetooth-Lichter merkt sich Zuhause den Zustand selbst (Bluetooth meldet ihn nicht zurück). Szenen aus der Govee-App gehen über Bluetooth nicht.

## Was Version 22.9 ändert

- **Liste: erst Fernseher, dann Ton, dann Licht** – in jedem Raum.
- **Plan dreht sich mit dem Raum des Geräts:** Wohnzimmer und Schlafzimmer haben je ihre eigene Richtung. Wählst du ein Gerät im anderen Fernseh-Raum, dreht sich der Plan in dessen Richtung, damit dort alles gut zu sehen ist. Küche, Flur und Bad lassen die Richtung, wie sie ist.
- **„Drehen · Raum“** dreht die Richtung des Raums, in dem du gerade bist, und merkt sie sich. Beim Öffnen der Seite gilt die Richtung des Raums, in dem dieser Fernseher steht.

## Was Version 22.8 ändert

- **Drehen mit der Fernbedienung erreichbar:** im Plan ▲ bis oben springt auf „Drehen“, von dort ▼ zurück in den Plan, ▲ ins Menü. (Vorher landete ▲ im Menü auf „Start“.)
- **Drehen je Raum gespeichert:** die Richtung gilt für den Raum, in dem der Fernseher steht (Einstellungen → Raum), und bleibt gespeichert. Die Wohnung-Karte auf der Startseite dreht sich mit.
- **Schallwellen:** spielt Musik, gehen von dem Gerät sanfte Ringe über den Boden – je lauter, desto weiter. Der Wohnzimmer-Fernseher über die Soundbar: Wellen an Soundbar und beiden Rears. Sonos im Bad, Fernseher im Schlafzimmer genauso. Die Wellen bleiben in ihrem Raum.

## Was Version 22.7 ändert

- **Karte bleibt klein:** ▶ klappt sie nicht mehr auf. ☰ öffnet die Einstellungen des Geräts – beim Licht Helligkeit, Farbe, Szenen, Timer; bei Fernseher, Soundbar und Sonos ein Menü (Abspielen/Pause, Weiter, Zurück, Stumm, Ton über, Eingang, Klang, Ein/Aus).
- **Dimmen mit CH +/−:** die Tasten gegenüber der Lautstärke dimmen ein gewähltes Licht (aus + CH+ schaltet es ein) und machen Fernseher, Soundbar oder Sonos lauter und leiser. Kommen die Lautstärketasten bei Zuhause an, tun sie dasselbe.
- **Schrank Links und Rechts als Rahmen an der Wand:** hinter dem Schrank zwei Quadrate nebeneinander; jeder Streifen leuchtet oben, außen und unten um seine Hälfte, in der Mitte, wo sie sich treffen, bleibt es dunkel. Links ist die linke Hälfte vom Zimmer aus gesehen.

## Was Version 22.6 ändert

- **Geräteliste nach Räumen:** jeder Raum steht einmal da, mit seinen Lichtern und danach Fernseher und Musik – der Fernseher Schlafzimmer steht jetzt im Abschnitt Schlafzimmer.
- **Innenwände in einer Linie:** die beiden Wände, die sich in der Mitte kreuzen (Wohnzimmer/Schlafzimmer und Küche/Flur), laufen jetzt gerade durch.

## Was Version 22.5 ändert

- **Plan dreht sich nicht mehr von allein.** Nur „Drehen“ dreht ihn, und jeder Fernseher merkt sich seine Richtung.
- **Kein Gerät vorgewählt:** beim Öffnen der Wohnung-Seite bleibt der Fokus oben im Menü, keine Karte ist offen. Erst ▼ in die Liste (oder auf ein Gerät) wählt etwas aus; wer den Plan verlässt, schließt die Karte.
- **Fernseher Schlafzimmer** ist jetzt ein eigenes Gerät (Liste: Musik → Schlafzimmer). Das TV-Hintergrundlicht lässt die Kanten dieses Fernsehers leuchten, in seiner Farbe.
- **Kleine Karte, ▶ öffnet sie:** auf einem Gerät zeigt die Karte nur Bild, Name und an/aus. ▶ klappt sie auf (Helligkeit, Farben, Einstellungen bzw. Wiedergabe, Lautstärke); ◀ am Rand oder Zurück klappt sie wieder zu.
- **Keine Kreise mehr über den Geräten:** das gewählte Gerät leuchtet an seiner Kontur in Aero-Blau und atmet langsam – auch wenn es hinter einer Wand steht. Die Karte verdeckt es nicht.

## Was Version 22.4 ändert

- **Ein/Aus auf der Handy-Fernbedienung:** neuer Knopf oben links in der Tastenreihe. Rot gefüllt = Fernseher an; Tippen schickt den Fire TV schlafen (pausiert vorher), Fernseher und Soundbar gehen über HDMI-CEC mit aus – wie beim Sleep-Timer. Im Schlaf ist der Knopf nur rot umrandet; Tippen weckt den Fire TV, der Fernseher geht mit an.
- Einschalten klappt nur, solange der Fire TV noch im WLAN erreichbar ist. Ist er im Tiefschlaf, sagt die App das, und es braucht einmal die echte Fernbedienung.

## Was Version 22.3 ändert

- **Wohnung-Karte auf der Startseite** in drei Größen (S, M, L): der Glas-Grundriss im Kleinen, mit allen Lichtern so, wie sie gerade leuchten, und darüber eine Zeile wie „3 Lichter an · Sonos spielt“. Gedreht ist sie immer so, wie man vor diesem Fernseher sitzt (nach dem Raum unter Einstellungen). OK öffnet die Wohnung-Seite.
- **Kurze Linien:** die Gerätekarte steht jetzt direkt neben dem gewählten Gerät; sie darf andere Punkte kurz überdecken, damit die gestrichelte Linie kurz bleibt.
- **☰ öffnet die Einstellungen** eines Lichts – im Plan, in der Liste und in der Karte: Helligkeit, Farbe, Szenen, Timer.
- **Kein Seiten-Dock auf der Wohnung-Seite:** die Leiste mit den Apps (links oder rechts) verschwindet dort, der Platz gehört dem Plan. Beim Öffnen der Seite steht der Fokus in der Geräteliste.

## Was Version 22.2 ändert

- **Rear-Lautsprecher an der richtigen Stelle:** beide stehen jetzt an der Wand hinter der Couch; der linke in einer Linie mit der linken Kante des Fernsehers (von der Couch aus gesehen).
- **Plan dreht sich mit:** wer in der Liste links ein Gerät aus dem Schlafzimmer wählt, sieht den Plan vom Bett aus; ein Gerät aus dem Wohnzimmer dreht ihn zurück zur Sicht von der Couch. Die neue Ansicht blendet sanft ein. Im Plan selbst dreht sich nichts von allein, „Drehen“ geht wie bisher.

## Was Version 22.1 ändert

- **Geräteliste neben dem Plan:** links stehen jetzt alle Geräte, nach Art (Licht, Musik) und Raum sortiert, jeweils mit Zustand. Ein Eintrag wählt das Gerät genauso wie ein Punkt im Plan – Karte, OK schaltet, OK halten dimmt. Die Stimmungen stehen jetzt unter dem Plan.
- **Rear-Lautsprecher der Soundbar:** links und rechts von der Couch im Wohnzimmer, auf Ständern. Sie öffnen die Soundbar-Karte.

## Was Version 22 ändert

- **Eine Seite „Wohnung“ statt Licht und Musik:** der Grundriss zeigt alle Geräte zusammen – Lichter (runde Punkte) und Musik (Rauten: Fernseher, Soundbar, Sonos). Links die Stimmungen, darunter beim Scrollen die Lautsprecher und Sonos-Favoriten. Alte Verknüpfungen auf „Musik“ landen hier.
- **Produktbild in der Gerätekarte:** oben in der Karte ist das Gerät zu sehen, wie es aussieht – Glühbirne, TV-Hintergrundlicht mit Kamera, Neon Rope, LED-Streifen mit Steuerbox, Fernseher, Soundbar mit Subwoofer, Sonos Roam – und leuchtet in seiner Farbe, wenn es an ist. Die Sonos zeigt ihr eigenes Bild, wenn sie eins liefert (nach „Neu suchen“).
- Die Karte verdeckt keine anderen Geräte mehr.

## Was Version 21.3 ändert

- **Grundriss im Aero-Stil:** ein Modell aus blau durchscheinendem Glas – Glaswände mit hellen Kanten, Fenster als helleres Glas, die Wohnung steht auf einer Glasplatte. Die Geräte sind realistisch gezeichnet: Fernseher mit Bildschirm, Soundbar mit Stoffbespannung und Status-Licht, Sonos Roam, Lampen als Pendel mit Glasbirne, die in ihrer Farbe leuchtet.
- **Viel größer:** der Plan nutzt jetzt fast den ganzen Bildschirm, ohne Rahmen. Die Gerätekarte schwebt in der freiesten Ecke und ist mit einer feinen Linie mit dem Gerät verbunden.
- **Drehen:** oben rechts dreht der Knopf den Plan um 90°. Jeder Fernseher merkt sich seine Richtung; ohne Einstellung schaut der Wohnzimmer-Fernseher von der Couch auf seine Wand, der im Schlafzimmer vom Bett.
- ◀▶ in Richtung der Karte springt hinein, aus der Karte zurück zum Gerät.

## Was Version 21.2 ändert

- **Grundriss als Mittelpunkt:** Licht- und Musik-Seite zeigen jetzt den Grundriss groß in der Mitte. Die Stimmungen stehen als schlanke Leiste links daneben.
- **Musik-Geräte im Grundriss:** Auf der Musik-Seite erscheinen Fernseher Wohnzimmer, Soundbar, Fernseher Schlafzimmer und die Sonos im Bad direkt im Plan. Lichter werden dort ausgeblendet.
- **Kompakte Gerätekarte:** Statt der großen Spalte rechts schwebt eine kleine Glaskarte neben dem Plan, mit einer feinen Linie zum gewählten Gerät verbunden – Licht: An/Aus, Helligkeit, Farben; Musik: Titel, ◀◀ ▶ ▶▶, Lautstärke, Eingang.
- Mit ▶ geht es vom Gerät in die Karte, mit ◀ zurück in den Plan.

## Was Version 21.1 ändert

- **Grundriss neu gestaltet**: wie ein Architekturmodell im Anschnitt – weiße Wände mit Höhe und Schatten, Eiche in
  Wohn- und Schlafzimmer, Stein in Küche und Flur, Fliesen im Bad, Fenster als Glas in der Wand. Keine Möbel mehr,
  nur die echten Geräte. Lichter sind schlichte Ringe (gefüllt in ihrer Farbe, wenn an); der Name erscheint beim
  Auswählen. Räume ohne Licht liegen im Dunkeln.
- Der TV-Hintergrund gehört zum **Schlafzimmer-Fernseher (55")** und lässt die Wand um ihn leuchten; der
  Wohnzimmer-Fernseher (85") nimmt fast die ganze Wand ein, mit der Soundbar davor.
- ▲▼ springen im Grundriss von Licht zu Licht.

## Was Version 21 neu kann

- **Grundriss auf der Licht-Seite**: die Wohnung von oben wie ein kleines Architekturmodell – Wohnzimmer (rot), Küche
  (blau), Schlafzimmer (grün), Flur (weiß), Bad (orange), mit Wänden, Türen, Fenstern und Möbeln. Jedes Licht sitzt
  an seinem Platz und **scheint, wenn es an ist, in seiner Farbe und Helligkeit in den Raum**; Räume ohne Licht
  bleiben dunkler. Der TV-Hintergrund (Ambilight) lässt die Wand um den Fernseher leuchten, die Neon-Rope leuchtet an
  der Wand neben der Tür, die Streifen hinter dem Schrank strahlen die Wand an. Soundbars an beiden Fernsehern und der
  Sonos im Bad sind eingezeichnet (spielt der Sonos, zeigt er Schallwellen).
- **Steuern direkt im Plan**: Licht auswählen, OK schaltet, OK halten und ▲▼ dimmt. Daneben: an/aus, Helligkeit,
  Farben und „Szenen, Timer und mehr …“. Lichter, die der Plan nicht kennt, stehen darunter.
- Die Lichter werden über ihre Namen zugeordnet (Küche Licht, Schlafzimmer Licht, Neon Rope, TV Backlight, Schrank
  Links/Rechts). Schrank Links/Rechts (H6125) sind reine Bluetooth-Streifen – sie erscheinen im Plan und werden mit
  dem nächsten Update über Bluetooth steuerbar.

## Was Version 20.5 verbessert

- **Laser-Punkt** sieht jetzt aus wie der Zeiger vom Touchpad (weißer Kreis mit Ring), nur in Rot mit leichtem
  Schein – und etwas größer. Reagiert schneller (weniger Glättung).
- **Handy → Mehr** ist jetzt eine richtige Einstellungsseite mit Reitern: Fernseher, Start-Seite, Aussehen,
  Hintergrund, Nachrichten, Kalender, Geräte (Govee, Soundbar). Der zuletzt offene Reiter bleibt gemerkt.
- Behoben: die sichere Handy-Seite (Laser) startete nicht, wenn das WLAN beim Einschalten des Fernsehers noch nicht
  da war, und passte nach einer neuen IP-Adresse nicht mehr zum Zertifikat. Jetzt wird das Zertifikat pro Verbindung
  für die aktuelle Adresse gewählt.
- Kleine Schalter in den Einstellungen sind größer (besser zu treffen).

## Was Version 20.4 verbessert

- **Laser mit 5 Kalibrierpunkten**: Mitte und die vier Ecken (Ringe nacheinander, jeweils darauf zeigen und tippen).
  Aus den fünf Punkten berechnet Zuhause die genaue perspektivische Abbildung (Homographie) zwischen Zeigerichtung
  und Bildschirm – auch wenn der Fernseher seitlich, höher oder leicht schräg hängt, landet der Punkt dort, wohin
  das Handy zeigt. Ein Fehlklick (Ecke auf der falschen Seite) wird erkannt und abgefragt; passen die Punkte nicht
  zusammen, startet die Kalibrierung neu. **Neu ausrichten** (nur die Mitte) behält die Ecken.

## Was Version 20.3 verbessert

- **Laser trifft, wohin man zeigt**: statt Drehgeschwindigkeiten aufzusummieren, nutzt Zuhause jetzt die fertige
  Lage des iPhones (Gyroskop und Beschleunigungssensor zusammen) und rechnet die Zeigerichtung perspektivisch auf
  die Bildfläche um. Kalibrierung in zwei Schritten: auf die Ringe in der Mitte zeigen und tippen, dann auf die Ringe
  oben rechts. Daraus weiß Zuhause, wie groß der Fernseher vom Sofa aus ist – Ruhig/Normal/Schnell braucht es nicht
  mehr. Hoch/runter bleibt dank Schwerkraft genau; links/rechts kann langsam wandern: **Neu ausrichten** (nur die
  Mitte) – **Neu kalibrieren** macht beide Schritte neu. Die Kalibrierung bleibt pro Fernseher gespeichert.
- Handy wie eine Fernbedienung halten (Oberkante zum Fernseher); hochkant wie beim Fotografieren geht auch.

## Was Version 20.2 verbessert

- **Zeiger und Laser flüssig**: Der Punkt wird jetzt vom Fernseher selbst gezeichnet, im Takt des Bildschirms
  (jedes Bild, 60 pro Sekunde). Ankommende Positionen werden nicht mehr einzeln an die Seite geschickt; der Punkt
  gleitet zur jeweils neuesten Position – so verschwinden Ruckler durch das WLAN. Über anderen Apps liegt eine
  einzige durchsichtige Ebene, in der nur der Punkt verschoben wird (vorher wurde für jede Bewegung ein Fenster
  neu angeordnet). Die Seite erfährt die Position nur noch etwa 14-mal pro Sekunde (fürs Markieren und Scrollen).
- **Laser genauer**: Drehung nach „Player Space“ (GyroWiki): die Richtung kommt aus der Schwerkraft, die Stärke aus
  Drehen und Kippen zusammen – egal wie das Handy gehalten wird. Ein 1€-Filter glättet nur, wenn die Hand fast
  stillhält; schnelle Bewegungen kommen ohne Verzögerung durch. Jede Sensor-Messung geht sofort raus.
- **Rand-Scrollen auch seitlich**: oben/unten scrollt die Seite, ganz links/rechts eine Reihe (z. B. Kacheln) – im
  Zeiger- und Laser-Modus, in Zuhause und in anderen Apps. Unter der Fernbedienung steht, ob die Live-Verbindung steht.

## Was Version 20 neu kann

- **Laser-Zeiger**: Handy-App → Fernbedienung → **Laser**. Wie bei Netflix: in der Mitte des Fernsehers erscheinen
  Ringe – mit dem Handy darauf zeigen und auf die Fläche tippen. Ab dann ist der rote Punkt dort, wohin das Handy
  zeigt (ohne Festhalten); tippen klickt. Zeigt man über den Rand hinaus, wartet der Punkt am Rand. Driftet er mit
  der Zeit, **Neu ausrichten** tippen. Drei Stufen: Ruhig, Normal, Schnell. Funktioniert in Zuhause und – mit der
  Einrichtung ohne Computer – in allen anderen Apps.
  - Einmalig nötig: das iPhone gibt Bewegungssensoren nur sicheren Seiten. Die Handy-App zeigt die drei Schritte
    (Zertifikat des Fernsehers laden, Profil installieren, unter Allgemein → Info → Zertifikatsvertrauens­einstellungen
    einschalten) und öffnet dann `https://<Fernseher>:8771`. Jeder Fernseher hat sein eigenes Zertifikat; der
    Schlüssel bleibt auf dem Fernseher.
- **Rand-Scrollen**: Bleibt der Zeiger (Zeiger oder Laser) kurz am oberen oder unteren Rand, scrollt die Seite –
  je näher am Rand, desto schneller. In Zuhause und in anderen Apps.
- **Flüssiger**: Zeiger-Bewegungen laufen über eine offene Verbindung (bis zu 60 pro Sekunde statt einer Anfrage je
  Bewegung). Gedrückt gehaltene Pfeiltasten springen höchstens einmal pro Bild weiter, statt sich zu stauen.
- **Leistung anzeigen** (Handy → Mehr → Fernseher): Bilder pro Sekunde und längster Frame in der Ecke des Fernsehers –
  damit lassen sich Ruckler auf dem Stick messen.

## Was Version 19.3 behebt

- Samsung-Soundbar: „SSLHandshakeException: connection closed“ behoben – Zuhause hält jetzt eine Verbindung offen,
  schickt einen Befehl nach dem anderen und versucht es bei einem verworfenen Verbindungsaufbau noch einmal. Weniger
  Abfragen im Hintergrund; ist die Soundbar aus, steht das da statt einer Fehlermeldung.
- Kontrollzentrum: deckt den Hintergrund jetzt richtig ab (kein Durchscheinen bei hellen Bildern) und öffnet sich
  nie doppelt, wenn Zuhause schon vorne ist.
- Handy-App: Fernseher heißen wie der Fire TV selbst (Einstellungen → Mein Fire TV → Info → Gerätename), mit Raum
  und Adresse darunter. Fernseher mit einer älteren Zuhause-Version erscheinen mit „bitte aktualisieren“.

## Was Version 19.1 neu kann

- **Samsung-Soundbar direkt im WLAN** – ohne Samsung-Konto, ohne Token, ohne Cloud. Einmal in der SmartThings-App
  bei der Soundbar in den Einstellungen **IP-Steuerung** (IP control) einschalten, dann am Handy unter *Mehr →
  Samsung-Soundbar* auf **Suchen** tippen (oder die IP-Adresse eintragen). Danach: Lautstärke, Ton an/aus, Ein/Aus,
  Eingang (TV, HDMI, Optisch, Bluetooth) und Klangmodus – unter *Musik*, in der Leiste oben und im Kontrollzentrum.
  Geht mit Samsung-Soundbars ab 2024. Im Standby ist die Soundbar nicht erreichbar; sie geht mit dem Fernseher an.
  (Der Weg über das SmartThings-Konto ist entfernt: Samsung verlangt dafür inzwischen ein kostenpflichtiges
  Entwickler-Abo.)
- **Alle Apps** öffnet keine eigene Seite mehr: das Dock bleibt, wie es ist (gleiche Symbole, gleiche Größe), wird nur
  höher und lässt sich darin scrollen – Favoriten oben, darunter nach einer feinen Linie alle anderen Apps. Am unteren
  Rand wird es weich unscharf, bis die letzte Reihe erreicht ist. Der Name der markierten App schwebt daneben.
  Zurück oder ▲ aus der obersten Reihe schließt es wieder. Gilt für die Leiste links/rechts, das Dock unten und Banner.
- Handy-App, *Mehr*: Textfelder (Soundbar-Adresse, Govee-Schlüssel, Kalender) bleiben beim Tippen und Einfügen
  aktiv; Getipptes geht beim Aktualisieren nicht mehr verloren.

## Was Version 19 neu kann

- **Neue Handy-App** (QR-Code unter Einstellungen → System, dann „Zum Home-Bildschirm“): unten fünf Tabs wie in einer
  richtigen App – *Fernbedienung*, *Licht*, *Musik*, *Fotos*, *Mehr*.
  - *Fernbedienung* wie in Amazons Fire-TV-App: großes Wischfeld (wischen = Pfeiltasten, tippen = OK, langer Wisch
    springt weiter), umschaltbar auf *Zeiger* (Touchpad wie bisher). Darunter Zurück, Home, ☰, Spulen, Wiedergabe,
    Leiser/Stumm/Lauter und das Kontrollzentrum. Tastatur oben rechts.
  - **Fernseher wechseln**: oben auf den Raumnamen tippen – Zuhause sucht die anderen Fernseher im WLAN.
    Beim ersten Wechsel fragt der andere Fernseher einmal nach seiner PIN.
  - *Licht*: Stimmungen, alle an/aus, jedes Licht schalten, dimmen, Farbe und Timer („Aus in 30 Min“).
  - *Musik*: was auf dem Fernseher läuft, jeder Sonos mit Lautstärke, Sonos-Favoriten auf einem Lautsprecher
    starten, Ton-Gerät wählen, Samsung-Soundbar (Ein/Aus, Lautstärke, Stumm, Eingang, Klangmodus).
  - *Mehr*: fast alle Einstellungen vom Sofa aus – Raum, Karten auf der Start-Seite (an/aus, Größe, Reihenfolge),
    Aussehen, Hintergrund, Nachrichtenquellen und -themen, Kalender-Links, Govee-Schlüssel, Samsung-Soundbar.
    Der Fernseher übernimmt Änderungen sofort (er lädt dafür kurz neu).
- Die Handy-Seite antwortet jetzt auch, während Netflix & Co. laufen.

## Was Version 18 neu kann

- **Kontrollzentrum überall**: ☰ in Netflix, YouTube & Co. öffnet das Kontrollzentrum *über* der App (sie läuft dahinter
  weiter; abschaltbar unter Allgemein). Neu darin: was gerade läuft (Fernseher und Sonos) mit Zurück/Pause/Weiter, jedes
  Licht einzeln (OK schaltet, OK halten + ▲▼ dimmt), Stimmungen, Sleep-Timer und Timer.
- **Licht dimmen auf der Kachel**: OK halten, dann ▲▼ – OK oder Zurück beendet.
- **Licht-Fenster wie in der Govee-App**: Weißton-Stufen, Schalter (DreamView/Ambilight, Farbverlauf, Nachtlicht …),
  Govee-Szenen, eigene Szenen und Schnappschüsse, Musik-Modus und **Timer** („Aus in 30 Min“, „An in 1 Std“ – laufen auch
  in anderen Apps).
- **Stimmungen bearbeiten**: zeigt pro Licht, was die Stimmung macht (an/aus, Helligkeit, Farbe oder Szene), alles
  änderbar, „Jetziges Licht übernehmen“ und Zurücksetzen.
- **Musik-Seite**: große „Läuft gerade“-Karte mit Cover, Fortschritt, Zufall, Zurück/Pause/Weiter, Wiederholen,
  Lautstärke, Stumm, Raumwahl, „Als Nächstes“ aus der Sonos-Warteschlange und „Musikvideo auf YouTube“.
- **Seitenleiste**: „Alle Apps“ klappt die Leiste auf – Favoriten oben, dünne Linie, darunter alle Apps.
- **Neuer Auswahl-Effekt** ohne blaue Linie (anheben, heller Glanz, Schatten), Einstellungs-Navigation als weiße Pille,
  kleinere Ränder, Start-Seiten-Vorschau bleibt beim Scrollen oben stehen.

## Was Version 17 neu kann

- **Home-Taste führt immer zur Start-Seite** (oben, nichts geöffnet) – nicht mehr zur zuletzt benutzten Seite.
- **Navigation mit der Fernbedienung neu**: wählt das nächste Element wie Android TV selbst (in Linie zuerst, sonst das
  nächstgelegene). Dadurch werden keine Karten mehr übersprungen (z. B. „Einrichtung ohne Computer“), ▲▼ bleiben in den
  Einstellungen in ihrer Spalte, und ◀▶ springt am Zeilenende nicht mehr in eine weit entfernte Zeile.
- **Textfelder**: Der Cursor steht beim Betreten am Ende – ▶ geht direkt zum Speichern-Knopf. Nach dem Tippen speichert OK.
- Diagnose der Home-Taste steht jetzt direkt unter „Home-Taste öffnet Zuhause“ (Allgemein); unten in jeder
  Einstellungsseite ist Platz, damit nichts am Bildschirmrand klebt.
- Geprüft mit einem automatischen Durchlauf: jedes Element auf allen Seiten, Einstellungen, Licht-Fenster und
  Kontrollzentrum ist mit den Pfeiltasten erreichbar, OK und Zurück verlieren nirgends die Markierung.

## Was Version 16.3 neu kann

- **Home-Taste**: Zuhause reagiert jetzt auch direkt auf die Home-Taste (nicht nur auf den Amazon-Startbildschirm) und
  erkennt den Startbildschirm auch, wenn Fire OS ihn ohne „Home“ im Namen meldet.
- Einstellungen zeigen, ob der Dienst wirklich läuft, und unten in System die letzten erkannten Bildschirme.

## Was Version 16.2 neu kann

- **Die beiden Fire TVs richten sich gegenseitig ein.** Seit Fire OS 8.1 lässt Amazon keine ADB-Verbindung eines Fire TV
  zu sich selbst zu (daher „Broken pipe“). Verbindungen von einem anderen Gerät im WLAN gehen weiter – also verbindet sich
  Zuhause auf dem einen Fire TV mit dem anderen: dort ADB-Debugging an, hier „Fire TVs suchen“ → den anderen wählen,
  dort „Immer zulassen“. Prüft vorher, ob Zuhause dort installiert ist.

## Was Version 16.1 neu kann

- Einrichtung ohne Computer: verbindet sich bis zu viermal neu, wenn der Fire TV die Verbindung trennt (z. B. „Broken pipe“ direkt nach „Zulassen“), und zeigt bei Fehlern, in welchem Schritt es hing, samt Ablauf.

## Was Version 16 neu kann

- **Einrichtung ohne Computer** (Einstellungen → System): Zuhause verbindet sich mit dem eigenen ADB-Anschluss des
  Fire TV (127.0.0.1:5555) und schaltet ein, wofür es sonst einen Computer brauchte – Home-Taste öffnet Zuhause,
  „Läuft gerade“, Handy-Fernbedienung in allen Apps, Sleep-Timer schaltet den Fernseher aus, Updates ohne Nachfrage.
  1. Fire TV Einstellungen → Mein Fire TV → Info → 7× OK auf den Gerätenamen (Entwickleroptionen erscheinen).
  2. Entwickleroptionen → ADB-Debugging an.
  3. In Zuhause „Jetzt einrichten“ → am Fernseher „USB-Debugging zulassen?“ mit „Immer zulassen“ bestätigen.
  Danach schaltet Zuhause ADB-Debugging wieder aus (abwählbar). Der Schlüssel dafür bleibt nur in Zuhause gespeichert.

## Was Version 15 neu kann

- **Neue Karten für die Start-Seite** (an/aus und Größe unter Einstellungen → Start-Seite):
  - *Sleep-Timer*: OK einmal 30 Min, zweimal 60, dann 90, 120, aus. Danach wird die Wiedergabe angehalten, das Licht
    geht aus (☰ auf der Karte) und mit dem Bedienungshilfe-Schalter schläft der Fire TV ein – der Fernseher folgt über HDMI-CEC.
  - *Timer*: 5 → 10 → 15 → 30 → 60 Min; läuft auch, wenn eine andere App offen ist, danach Hinweis mit Ton.
  - *Dunkler*, *Bildschirmschoner*, *Nächstes Bild* (☰: Übergang wählen).
  - *Album*: Fotos aus einem Handy-Ordner wechseln von selbst (☰: Ordner wählen).
- **Neue Übergänge** für den Hintergrund: Zoom, Kreis, Wischen und *Gemischt* (jedes Mal ein anderer).
- **Langsam schwenken**: Gefüllte Fotos gleiten ganz langsam von Rand zu Rand – mit der Zeit sieht man das ganze Bild.
  *Füllen* ist jetzt auch für Hochformat-Fotos die Voreinstellung.
- **Licht-Seite**: Stimmungen für alle Lichter auf einen Druck (Hell, Gemütlich, Lesen, Kino, Nachtlicht, Bunt, Alles aus);
  im Licht-Fenster (☰) die **Govee-Szenen** des Lichts und der **Musik-Modus**.
- **Musik-Seite**: **Sonos-Favoriten** (Radio, Playlists, Alben aus „Meine Sonos“) zum Abspielen auf einem wählbaren Lautsprecher.
- TikTok ist nicht mehr in der oberen Leiste.

## Was Version 14 neu kann

- **Handy als Fernbedienung** (Einstellungen → System → QR-Code scannen; auf der Handy-Seite unten „Fernbedienung“):
  Touchpad mit Zeiger (ziehen bewegt, tippen klickt, zwei Finger oder der Streifen rechts scrollen), Pfeile und OK
  (gedrückt halten wiederholt), Zurück, Home, ☰, Wiedergabe, Lauter/Leiser/Stumm und ein Textfeld, das live in das
  markierte Feld am Fernseher tippt (z. B. Govee-Schlüssel oder Kalender-Link einfügen).
- **In Zuhause** funktioniert alles ohne Computer; der Zeiger markiert, worüber er fährt.
- **In anderen Apps** (Netflix, YouTube, Einstellungen) über denselben Bedienungshilfe-Schalter wie „Home-Taste öffnet
  Zuhause“ (einmalig „Einrichtung mit Computer“): Zeiger über allem, Tippen und Scrollen als Touch-Gesten, Zurück/Home,
  Pfeile bewegen die Markierung, Text ins markierte Feld. Ohne den Schalter gehen dort nur Ton und Wiedergabe –
  die Handy-Seite zeigt oben, was gerade geht.

## Was Version 13 neu kann

- **Bildausschnitt für Hintergrund-Fotos**: Auf der Handy-Seite ein Foto antippen – es erscheint sofort auf dem
  Fernseher und in einem TV-Rahmen am Handy. Ziehen verschiebt den Ausschnitt, dazu *Füllen*, *Ganz zeigen* oder
  *Automatisch* und *Mitte*. Gedrückt halten wählt Fotos zum Löschen aus.
- **Hochformat-Fotos** werden ohne Einstellung ganz gezeigt, auf einer unscharfen Kopie von sich selbst; oder sie füllen
  den Bildschirm mit dem oberen Teil im Bild, wo meist die Gesichter sind (Einstellungen → Hintergrund → Hochformat-Fotos).

## Was Version 12 neu kann

- **Start-Seite ohne Lücken**: Die Karten werden selbst angeordnet; bleibt Platz frei, wird die schmalste Karte daneben
  breiter (höchstens doppelt so breit) oder die Karte darüber höher. Mehr Breite: der Rand ist schmaler (3 statt 5 %).
- **Wetter**: OK schaltet zwischen *Stunden* und *Tage* um – die Karte bleibt gleich groß (aktualisieren über ☰).
- **Nachrichten schlanker**: Mittel ist jetzt eine flache Zeile (Bild, Quelle, Schlagzeile). OK zeigt die Kurzfassung
  direkt in der Karte, dazu einen QR-Code für den ganzen Artikel am Handy; OK oder Weitergehen schaltet zurück.
  Der ganze tagesschau-Artikel öffnet über ☰ als schmale Seitenleiste statt als großes Fenster.
- **„Weiter mit“** klein ist jetzt eine einzeilige Karte.
- **Favoriten als feste Leiste links oder rechts**: Einstellungen → Allgemein → Favoriten: Dock unten, Leiste links,
  Leiste rechts oder Banner. Die Leiste bleibt beim Scrollen und auf den Seiten Licht und Musik stehen.

## Was Version 11 neu kann

- **Kontrollzentrum** wie am iPhone: in der oberen Leiste ▲ drücken. Licht (alle an/aus), Ton mit Gerätewahl
  (dieser Fernseher oder z. B. Soundbar/TV im Wohnzimmer) und − / + / stumm, Sonos, „Dunkler“ (Bildschirm abdunkeln),
  Bildschirmschoner, nächster Hintergrund, Einstellungen. Zurück schließt.
- **Favoriten als Dock**: nur die App-Symbole in einer Glasleiste, das markierte wird größer und zeigt den Namen
  (Einstellungen → Allgemein → Favoriten: Dock oder Banner).
- **Apps** nicht mehr in der Leiste (über das Raster-Symbol am Ende der Favoriten); Apps lassen sich mit ☰ ausblenden.
- **Nachrichten aus mehreren Quellen**: tagesschau, SPIEGEL, ZEIT, Süddeutsche, FAZ, Tagesspiegel, rbb24, heise, BBC,
  Guardian. Große Nachrichten-Karte als hohe Liste mit Vorschaubildern; bei RSS-Quellen QR-Code zum Weiterlesen am Handy.

## Was Version 10 neu kann

- **Nachrichten-Karte** (tagesschau.de): Themen unter Einstellungen → Nachrichten (Startseite, Inland, Ausland,
  Wirtschaft, Sport, Wissen, Investigativ, Berlin). OK öffnet den Artikel auf dem Fernseher: ▲▼ scrollen, ◀▶ nächste Meldung.
- **Wetter wie am iPhone**: Stunden mit Symbol und Temperatur; Größe „Groß“ ist eine hohe Karte mit 7-Tage-Vorhersage.
- **Durchsichtigkeit der Glas-Karten** als Regler (Einstellungen → Allgemein).
- **TikTok** in der Leiste öffnet die TikTok-App für Fire TV.
- „Weiter mit“ ist dezenter; Ton-Anzeige schlank in der Statuszeile. „Automatisch“ zeigt den Ton dieses Fire TV,
  andere Lautsprecher nur, wenn man sie dort auswählt.

## Was Version 9 neu kann

- **Lautstärke und Tonausgabe oben in der Leiste**: Zahl, Gerät (z. B. Soundbar Wohnzimmer) und Ausgang (HDMI ARC/eARC,
  Bluetooth …); stumm in Koralle. Quelle wählbar unter Einstellungen → Musik (Automatisch nimmt die Soundbar aus dem WLAN).
- Ausgeschaltete Lichter zeigen die Markierung jetzt genauso deutlich.
- Einstellungen: ▶ aus der Tab-Liste springt immer an den Anfang der Seite; seitwärts findet immer ein Ziel.

## Was Version 8 neu kann

- **Handy-Fotos statt iCloud**: Einstellungen → Hintergrund → Quelle „Handy-Fotos“ → QR-Code mit dem iPhone scannen.
  Auf der Handy-Seite Ordner anlegen, Fotos hochladen (werden auf 2560 px verkleinert), löschen und für jede Seite
  (Start, Licht, Musik, Apps, Einstellungen, Bildschirmschoner) einen Ordner wählen. Die Fotos bleiben auf dem Fernseher.
  Die Seite läuft im WLAN unter `http://<IP des Fernsehers>:8770` und ist mit einer 6-stelligen PIN geschützt.
- **Keine abgeschnittenen Reihen mehr**: Licht, Favoriten und Musik bekommen so viele Zeilen, wie sie brauchen.
- **Fernbedienung zuverlässiger**: seitwärts nur innerhalb derselben Zeile; nach oben in die Leiste landet man auf der
  aktuellen Seite (bzw. ⚙), in die Tabs auf dem aktuellen Tab. In den Einstellungen wechselt die Leiste die Seite erst mit OK.

## Was Version 7 neu kann

- **Leiste oben wie bei Fire TV**: Start · Licht · Musik · Apps, rechts Raum, Status, Uhr und ⚙ Einstellungen.
  Seiten wechseln, sobald die Fernbedienung auf dem Eintrag steht; Zurück springt in die Leiste.
- **Start-Seite als Widget-Raster** (12 Spalten): Läuft gerade/Weiter mit, Wetter, Kalender, Licht-Schalter,
  Favoriten, Musik. Jedes Widget in Klein/Mittel/Groß.
- **Verschieben wie am iPhone**: ☰ auf einem Widget → „Verschieben“ → mit den Pfeilen platzieren, die anderen
  rücken weich nach, OK fertig.
- **Einstellungen → Start-Seite** mit Live-Vorschau des Rasters (▲▼, Größe, An/Aus).
- **Glas zurück**: Karten-Stil Deckend / Glas (durchscheinend, schnell) / Milchglas (mit Unschärfe, mehr Leistung).
- **Kalender**: Tag · Woche · Monat (OK wechselt) – auch ohne Termine mit Tagen bzw. großem Datum.
- **Musik-Seite** mit weiteren Lautsprechern und Fernsehern aus dem WLAN (DLNA/UPnP, z. B. Samsung-Soundbar,
  Hisense): Lautstärke und Stumm.
- „Willkommen“-Karte entfernt; „Weiter mit“ erscheint nur, wenn es etwas fortzusetzen gibt.
- Einstellungen/Alle Apps sind keine großen Kacheln mehr (⚙ oben, Apps-Seite und kleine Kachel am Ende der Favoriten).
- **Einrichtung mit Computer** (System): zeigt die IP des Fernsehers und die nötigen ADB-Befehle.
- iCloud: Alben im neuen iOS-27-Format werden erkannt und erklärt (dafür gibt es keine öffentliche Website mehr).

## Was Version 6 neu kann

- **Neues Design „Aeros“**: tiefes Mitternachtsblau, dünne große Zahlen (Outfit), technische Beschriftungen
  (IBM Plex Mono), Blau für alles Aktive und Koralle nur für Hinweise. Kopfzeile ohne Karten: Raum, Status, Uhr.
- **Obere Reihe**: Läuft gerade / Weiter mit · Wetter · Kalender.
- **Kalender**: OK auf der Karte wechselt zwischen **Tag** (die nächsten Termine) und **Woche** (die nächsten 7 Tage).
- **Wetter**: Regenwahrscheinlichkeit der nächsten 12 Stunden als Balken; Hinweis in Koralle, wenn Regen oder Schnee kommt.
- **Lichter** mit Schalter, Licht-Detail mit großer Prozentanzeige und Balken-Regler.
- **Einstellungen** bildschirmfüllend mit Tabs links.
- **Hintergrund** (neuer Tab): eingebaute Aeros-Verläufe oder **Fotos aus einem geteilten iCloud-Album**;
  einzelne Bilder aus dem Wechsel nehmen, wechseln beim Öffnen / jede 1, 5, 15 Min oder stündlich,
  zufällig oder der Reihe nach, Übergang Überblenden / langsamer Zoom / Schieben / sofort, Abdunkeln
  in drei Stufen, Wetter-Effekt darüber, Fotos auch im Bildschirmschoner.
  Das Album braucht „Öffentliche Website“ (Fotos → geteiltes Album → Personen → Öffentliche Website) –
  jeder mit dem Link kann es ansehen. Der Link bleibt auf dem Fernseher.
- **Schneller**: kein Milchglas mehr (keine Unschärfe-Berechnung), nur Bewegung und Einblenden werden animiert,
  Fotos werden fertig geladen, bevor sie erscheinen, und nur zwei Bilder liegen im Speicher.

## Was Version 5 neu kann

- **☰ Menü-Taste = Optionen** für das, was gerade markiert ist:
  - Favorit: öffnen, nach links/rechts verschieben, entfernen
  - App in „Alle Apps“: öffnen, zu Favoriten
  - Licht: Helligkeit, Farbe, **nach links/rechts verschieben**, ausblenden
  - jede andere Karte: Bereich nach oben/unten, ausblenden, Aktualisieren
- **Lautstärketasten je nach Auswahl**: Licht markiert → Helligkeit, Sonos-Karte markiert → Sonos-Lautstärke,
  sonst wie immer TV/Soundbar. Geht die Fernbedienung per IR/HDMI direkt an TV oder Soundbar, kommen die Tasten
  nicht bei der App an – dann tun es ◀◀ / ▶▶ genauso.
- **Einstellungen mit Tabs**: Allgemein · Karten · Licht · Musik · Kalender · System.
  Im Tab **Karten** lassen sich Bereiche ein-/ausblenden und umsortieren; ausgeblendete Lichter kommen hier zurück.
- **Wetter-Karte** für Berlin-Kreuzberg (Open-Meteo, ohne Konto) mit den nächsten Stunden –
  und das **Wetter im Hintergrund**: Sonne, Wolken, Nebel, Regen, Schnee, Gewitter oder Sterne (abschaltbar).
- **Kalender-Karte im iOS-Stil**: Monat mit heutigem Tag und Terminpunkten, daneben die nächsten Termine.
  Apple-Kalender per Abo-Link (Einstellungen → Kalender), auch wiederkehrende Termine.
- **Neue Icons**: einheitlich aus dem Lucide-Icon-Set.
- **Reihen bis an den Bildschirmrand**: Lichter und Favoriten laufen randlos aus dem Bild statt abgeschnitten zu werden.
- **App aktualisieren** (Einstellungen → System, oder ☰ auf der Zahnrad-Kachel): lädt die neueste Version von GitHub
  und installiert sie – kein Downloader mehr nötig. Ein roter Punkt auf dem Zahnrad zeigt ein verfügbares Update.
  Beim ersten Mal fragt Fire OS, ob „Zuhause“ Apps installieren darf → einschalten, zurück, nochmal drücken.

## Was Version 4 neu kann

- **Sicherer Bildrand**: alles bleibt 5 % vom Rand entfernt – Fernseher schneiden die Ränder ab.
- **Oben fest**: Kopfzeile und die beiden großen Karten bleiben stehen, darunter scrollt der Rest.
- **Läuft gerade**: Titel, Interpret und Cover der App, die gerade spielt (z. B. Spotify, YouTube), mit
  Zurück / Pause / Weiter und „App öffnen“. Einmalig in den Einstellungen → „Zugriff erlauben“.
  Fehlt „Zuhause“ in der Liste, geht es per ADB:
  `adb shell cmd notification allow_listener de.awon2k.tvapp/de.awon2k.tvapp.MediaListener`
- **Sonos** (direkt im WLAN, ohne Konto): Einstellungen → „Im WLAN suchen“. Karte mit Cover, Titel,
  Zurück / Pause / Weiter, Lautstärke und – bei Roam/Move – Akkustand. Unter 10 % erscheint eine Erinnerung
  (höchstens einmal pro Stunde), und oben ein roter Hinweis. Ein Roam im Akkubetrieb schläft nach einer Weile
  und ist dann nicht erreichbar.
- **Glas-Effekt** (Einstellungen, standardmäßig aus): echtes Milchglas und ein unscharfer Hintergrund aus dem
  aktuellen Cover. Kostet etwas Leistung – auf beiden Fernsehern ausprobieren.

## Was Version 3 neu kann

- Nicht erreichbare Lichter (z. B. am Wandschalter aus) werden gedimmt am Ende gezeigt und nicht mehr als „an“ gezählt.
- Govee-Gruppen aus der App („Basic Group Control“) werden ausgeblendet – sie haben keinen eigenen Zustand.
- ☰ auf einem Licht → **Ausblenden**: Lichter, die auf diesem TV nicht gebraucht werden, verschwinden.
  In den Einstellungen lassen sie sich wieder einblenden.
- **Raum dieses Fernsehers** in den Einstellungen wählbar (Wohnzimmer, Schlafzimmer, Küche, Bad).
- Seitwärts-Navigation bleibt in derselben Zeile, wenn dort etwas ist.
- Favoriten ohne Namen darunter – nur die Banner.
- Einstellung **„Alle Apps zeigen“**: Aus blendet die Liste aus; ein „Alle Apps“-Knopf bei den Favoriten klappt sie bei Bedarf auf.

## Was Version 2 neu kann

- **Govee-Licht**: alle Govee-Lichter als Kacheln (an = hell, aus = dunkles Glas). **OK** schaltet, **☰** öffnet
  Helligkeit (◀ ▶ in 10-%-Schritten) und Farbe (Warm-/Neutral-/Kaltweiß und 8 Farben).
- **„Gerade an“**-Karte oben rechts: wie viele Lichter an sind, welche, und „Alle aus / Alle an“.
- Status-Chips oben (Online, Lichter an) und der Licht-Status im Bildschirmschoner.
- Schrift ist jetzt eingebaut (Inter Tight) – sieht auch ohne Internet gleich aus.
- Schneller: App-Bilder werden im Hintergrund und als WebP geladen, die Oberfläche wird nur neu gezeichnet,
  wenn sich etwas geändert hat, und im Hintergrund laufen keine Timer.
- Home-Taste-Ersatz lässt sich in den Einstellungen pausieren.

### Govee einrichten

1. Govee Home App → Profil → Einstellungen (Zahnrad) → **API-Schlüssel beantragen**. Der Schlüssel kommt per E-Mail.
2. In Zuhause: ☰ Menü-Taste → **Einstellungen** → „API-Schlüssel“ auswählen, OK, Schlüssel eingeben → **Speichern**.
   Am bequemsten mit der **Fire TV App am iPhone**: Dort lässt sich Text aus der E-Mail einfügen.
3. Zuhause findet alle Govee-Lichter des Kontos und zeigt sie mit den Namen aus der Govee App.

Govee erlaubt 10.000 Anfragen am Tag. Zuhause liest den Zustand beim Start, beim Zurückkehren (höchstens
einmal pro Minute) und alle 5 Minuten, solange der Startbildschirm zu sehen ist – das bleibt weit darunter.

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
  WebBridge.java           Funktionen für die Oberfläche: Apps, Netzwerk (nur erlaubte Adressen), Einstellungen, Speicher
  HomeOverrideService.java optionaler Home-Taste-Ersatz und Handy-Fernbedienung in anderen Apps (Bedienungshilfe)
  AlarmReceiver.java       Sleep-Timer und Timer (System-Wecker, laufen auch in anderen Apps)
  SelfSetup.java           Einrichtung ohne Computer: kleiner ADB-Client zum eigenen Fire TV
  OverlayActivity.java     Kontrollzentrum über anderen Apps (durchsichtiges Fenster)
  Remote.java              Handy-Fernbedienung: verteilt Zeiger, Tasten und Text an Zuhause oder die laufende App
  MediaListener.java       Zugang zu „Läuft gerade“ (Medien-Sitzungen anderer Apps)
  LocalDevices.java        Gerätesuche im Heimnetz (SSDP)
app/src/main/assets/web/
  index.html, style.css           Oberfläche (Aeros-Design)
  app.js                          Kern: Apps, Fernbedienungs-Navigation, Einstellungen, Bildschirmschoner
  govee.js                        Govee-Lichter (Cloud-API v2)
  sonos.js                        Sonos im Heimnetz (UPnP)
  weather.js                      Wetter (Open-Meteo) und Wetter-Hintergrund
  calendar.js                     Apple-/ICS-Kalender
  icons.js                        Lucide-Icons (ISC-Lizenz)
  update.js                       App-Update aus den GitHub-Releases
  background.js                   Hintergrund: Verläufe, iCloud-Album, Wechsel und Übergänge
  renderers.js                    weitere Lautsprecher/TVs im WLAN (DLNA/UPnP), Ton-Anzeige in der Leiste
  news.js                         Nachrichten (tagesschau-API und RSS-Quellen) und Leseansicht
  control.js                      Kontrollzentrum (▲ aus der oberen Leiste)
  cards.js                        kleine Karten: Sleep-Timer, Timer, Dunkler, Bildschirmschoner, Nächstes Bild, Album
  setup.js                        Einstellungen → System → Einrichtung ohne Computer
  soundbar.js                     Samsung-Soundbar im WLAN (IP-Steuerung, Port 1516)
  phoneapi.js                     Handy-App: Zustand des Fernsehers fürs Handy, Aktionen und Einstellungen vom Handy
  perf.js                         Bildrate-Anzeige (zum Messen von Rucklern)
  floorplan.js                    Grundriss der Wohnung auf der Licht-Seite (Lichter, Ambilight, Soundbars, Sonos)
  pointer.js                      Zeiger und Texteingabe vom Handy in Zuhause, QR-Code für die Fernbedienung
  qrcode.js                       QR-Code-Generator (Kazuhiko Arase, MIT-Lizenz)
assets/phone/index.html           Handy-App: Fernbedienung, Licht, Musik, Fotos, Einstellungen, Fernseher wechseln
PhoneServer.java                  kleiner Webserver für die Handy-App (Port 8770, PIN; findet andere Fernseher)
PointerLayer.java                 Zeiger/Laser-Punkt, im Bildtakt gezeichnet (über Zuhause und über anderen Apps)
Cert.java                         eigenes Zertifikat des Fernsehers für die sichere Handy-Seite (Laser)
Soundbar.java                     Samsung-Soundbar: Suche im WLAN und JSON-RPC über HTTPS (nur Port 1516, nur eigenes Netz)
  fonts/                          Outfit, IBM Plex Mono (SIL Open Font License)
.github/workflows/build.yml       baut die APK und veröffentlicht sie
keystore/tvapp.jks                fester Signierschlüssel, damit Updates sich über die alte Version installieren
```

Die Oberfläche lässt sich auch im Browser ansehen: `app/src/main/assets/web/index.html?demo` öffnen (mit Beispiel-Apps
und Beispiel-Lichtern, Pfeiltasten zum Navigieren, Enter = OK, `m` = Menü-Taste, `Esc` = Zurück).

## Nächste Schritte

1. Govee-Lichter über Bluetooth (NEON, Schrank) mit dem Fire TV als Bluetooth-Steuerung
2. Von unterwegs: Tailscale auf dem Fire TV (Anleitung in der Handy-App)
3. Flüssiger: Milchglas ohne teure Live-Unschärfe (nach Messung mit „Leistung anzeigen“)
4. Govee-Szenen und Lichtgruppen pro Raum
5. Philips/WiZ Sync Box, Xbox einschalten, Musik folgt von Raum zu Raum
