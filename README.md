# Orbis — Chronik einer Welt (Orbis Chronicles)

Eine sphärische 3D-Planeten-, Ökologie- und Zivilisationssimulation direkt im Browser — ohne Server, komplett mit **Three.js**, **React**, **TypeScript** und einem prozeduralen **Web-Audio-MIDI-Soundtrack**.

> **Live spielen (GitHub Pages):** https://svobi.github.io/orbis-chronicles/

## Was dich erwartet

- **Lebendige 3D-Geodätische Kugel (2.562 6-Ecke) & begehbarer 3D-Mond (642 6-Ecke):**
  Nahtloses 3D-Terrain, animierter Ozean- & Atmosphären-Shader, weiche Schatten, HDR-Bloom, Jahreszeiten, wandernde Wolken und prozedurale 3D-Bewohner, Gebäude, Herden & Weltwunder.
- **Autonome Zivilisationen & echte Sterblichkeit:**
  Bürger altern über Generationen, decken 12 gestaffelte Bedürfnisse (Durst, Hunger, Kleidung, Obdach, Licht, Gesundheit bis Prestige & Bildung), verhungern oder verdursten bei Mangel und gründen eigene Dynastien, Mythen, Helden & Meisterwerke.
- **Ressourcen-Ökologie & nachhaltige Wirtschaft:**
  Pflanzen regenerieren jährlich, Tierherden vermehren sich (`+1` je 2 Elterntiere/Jahr) oder werden überjagt und ausgerottet (ab 55 % Tierhaltung jagen Völker nachhaltig!), Erze liegen mit 10× Vorräten als erschöpfbare Minen vor — plus Viehzucht-Gehege, Imkereien, Baumschulen & 14 „Learning-by-Doing“-Meisterschaften.
- **Multi-Hex-Städte, Bittopfer, Fügungen, Schöpfung & 60 Epochen-Artefakte:**
  - **20 Bauplatz-Punkte pro 6-Eck** mit sichtbaren 3D-Stadtgrenzen & Nachbarbezirken.
  - **Bittopfer-Karten** mit Absender & 3D-leuchtendem **3-Ring-Gebietsradius** (*„Gebet erhört!“*).
  - **✨ Schöpfung:** Weltgeist-Kräfte (Neues Volk, Terraforming, Wahrzeichen, Quelle erneuern, Prüfungen).
  - **📜 20 Fügungen (Auren):** Max. 3 gleichzeitig aktiv (gegen `⚡/J`), Auswahl aus 5.
  - **✨ 60 einzigartige Epochen-Artefakte** (10 je Epoche 1–6), max. 3 pro Epoche einsetzbar, Rest für 1/3 verkaufbar.
- **Raumfahrt & Mond-Kolonien:**
  Raketenstarts vom Raumhafen, Mondkuppeln, Helium-3-Förderung, Mond-Observatorium und Exoplaneten-Entdeckung.
- **Speichern & Laden:** Lokal im Browser (`localStorage`) sowie als `.orbis.json`-Export/Import.

## Steuerung

- **Linke Maustaste ziehen:** Globus drehen (1:1) · **Klick:** Bewohner, Stadt oder 6-Eck inspizieren
- **Rechte Maustaste ziehen:** Kamera neigen & drehen · **`R`:** Neigung zurücksetzen
- **`Strg + Klick`:** 6-Eck direkt auswählen (überspringt Bewohner/Städte)
- **Mausrad:** Zoom (Oberfläche bis Orbit) · **`Leertaste` / `0–3`:** Pause & Tempo · **`ESC`:** Abbrechen / Schließen

## Lokal starten

```bash
npm install
npm run dev
```

Tests & Produktions-Build:

```bash
npm test
npm run build
```

## Lizenz & Hinweise

Copyright © 2026 Svobi. **All Rights Reserved** — siehe [LICENSE](./LICENSE).
Alle verwendeten Open-Source-Bibliotheken und Schriften (Three.js, React, Lucide Icons, Space Grotesk, Plus Jakarta Sans) sind in [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) vollständig dokumentiert.
