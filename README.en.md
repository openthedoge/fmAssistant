# CC 攻略包

[简体中文](./README.md) | **English**

An offline companion for HITMAN World of Assassination Freelancer: browse guides and identify suspects, with all data stored locally. No network required.

## About

It turns the guides that used to live in scattered web pages into a single app: a guide library you can freely edit, and a suspect identifier you can feed with your own data.

## Features

### Guide library

Ships with 164 articles across 20 map folders and 8 tags, ready to use.

- Search by title, author, or folder; separate keywords with spaces
- Filter by tag
- Create, edit, and delete articles and folders freely
- Pack your collection into a bundle and share it with other players — they just import it

### Suspect identifier

Narrow down the target by hair color and appearance features.

- Pick one hair color plus three features (earrings, glasses, hat, necklace, tattoo) to list matching suspects instantly
- 144 built-in portraits; tap to grey out a ruled-out suspect, long-press to remove, and add your own image at the end
- Multiple sets supported
- Data can be updated by yourself

### Settings and data

- Dark / light theme
- Tag management
- Recycle bin
- Import / export: single article HTML, guide-pack ZIP, full backup ZIP (all text + images + settings)
- Choose where exports are saved

## Screenshots

| Guides | Suspects | Settings |
| --- | --- | --- |
| ![Guides](docs/screenshots/guide.jpeg) | ![Suspects](docs/screenshots/leader.jpeg) | ![Settings](docs/screenshots/settings.jpeg) |

## Install

Download the APK from [Releases](https://github.com/openthedoge/fmAssistant/releases), or open the web version in a browser (see below).

Requires Android 10 (API 29) or newer.

## Running locally

This repository is the complete site — there is nothing to build. Open `index.html` in a browser directly; if your browser restricts local file access over `file://`, serve it with any static server:

```bash
python -m http.server 8891
# then open http://127.0.0.1:8891
```

## Project layout

```
index.html           Entry page
app.css              Styles
js/                  Router, pages, storage, import/export
seed/                Built-in guide and suspect data
docs/                Screenshots and other documents
```

## Data

The bundled guides and suspect images are a manually assembled offline snapshot and may differ between versions. Suspect data and images come from [trashcan.fr/freelancer](https://trashcan.fr/freelancer).

## Privacy

- No network permission; all data stays on your device
- No analytics, no accounts, no ads
- Export files go wherever you choose to save them

## License

[MIT](LICENSE)

## Credits

- Data curation and early versions: cc
- Suspect data and images: [trashcan.fr](https://trashcan.fr/freelancer)
