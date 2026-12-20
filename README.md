# Moonlit Arcana
![Moonlit Arcana Logo](Moonlit%20Arcana.png)

A lightweight, bilingual (English & Chinese) tarot web application designed for learning, exploring, and practicing tarot readings.

## Features

* **Short Lessons & Quizzes:** Bite-sized interactive tarot lessons paired with knowledge checks to build reading confidence.
* **Complete 78-Card Library:** Browse and study every card in the Major and Minor Arcana with upright and reversed meanings.
* **Interactive Guided Spreads:** Tap the animated deck to shuffle and draw cards for structured spreads.
* **AI Spread Readings:** Powered by Cloudflare Workers AI to synthesize drawn cards together into a cohesive, bilingual tarot interpretation tailored to each spread.
* **Card-Cleansing Ritual:** Interactive visual and audio cleansing stage featuring animated smoke, bell swings, and singing bowl sound effects.
* **Reading History:** Automatically keeps a log of recent readings for later reflection.
* **Adaptive Theme & Bilingual Support:** Supports both English and Chinese, with automatic light/dark mode detection and safe-area viewport support for mobile devices.

## Tech Stack

* **Frontend:** Pure HTML5, CSS3 (custom variables, keyframe animations, responsive flexbox/grid layouts), and Vanilla JavaScript with zero external frameworks.
* **AI Backend:** Cloudflare Workers & Cloudflare Workers AI (`@cf/google/gemma-4-26b-a4b-it`) for serverless, bilingual spread synthesis.

## Project Structure

```text
├── index.html           # Main application (UI, styles, animations, audio, and logic)
├── cards-data.js        # 78-card artwork assets and data
├── worker.js            # Cloudflare Worker handling AI tarot spread readings
├── wrangler.toml        # Cloudflare Worker configuration and AI binding
├── Moonlit Arcana.png   # Brand logo (PNG)
├── Moonlit Arcana.svg   # Brand logo (SVG)
├── Card.png             # Card back artwork (PNG)
├── Card.svg             # Card back artwork (SVG)
└── README.md            # Project documentation
```

## Color Palette

### Dark Mode
* **Container Background:** `#14080a` (Obsidian Noir)
* **Page Background & Card Surface:** `#550000` (Deep Burgundy)
* **Borders & Accents:** `#e4b45a` (Antique Gold)
* **Readable Text:** `#f5ebd9` (Warm Parchment)

### Light Mode
* **Page Background:** `#f5ebd9` (Warm Parchment)
* **Container & Card Surface:** `#fff9ef` (Soft Ivory)
* **Primary Accents & Buttons:** `#550000` (Deep Burgundy)
* **Borders & Secondary Accents:** `#b8862d` (Burnished Gold)
* **Readable Text:** `#231114` (Dark Espresso)


## Deployment

* **Frontend:** Hosted via **GitHub Pages** from the `main` branch (`zihao98-0602.github.io/MoonlitArcana/`) and configured for `moonlitarcana.com`.
* **AI Worker:** Deployed via **Cloudflare Workers** with a Workers AI binding (`AI`).

## License

All rights reserved.
