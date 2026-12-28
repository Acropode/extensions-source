# Contributing

## Useful resources

- [Caye documentation](https://usecaye.com/docs/plugins)
- [Seanime documentation](https://seanime.gitbook.io/seanime-extensions)

## Setup

```bash
git clone https://github.com/Acropode/extensions-source.git
cd extensions-source
npm ci
```

## Building

```bash
# Build all extensions
npm run build

# Build specific extensions
npm run build src/extensions/manga/mangalib src/extensions/onlinestream/french-stream
```

Release assets are written to `dist/`.

## Icons

Requires [Pillow](https://pypi.org/project/pillow) and [pyoxipng](https://pypi.org/project/pyoxipng) (+ [CairoSVG](https://pypi.org/project/CairoSVG) for SVG sources).

```bash
python tools/dev/set-icon.py SOURCE EXTENSION [--force] [--background HEX] [--padding PERCENT]
```

| Argument | Description |
| --- | --- |
| `SOURCE` | Source image path (PNG, JPEG, ICO or SVG) |
| `EXTENSION` | Extension ID or directory path |
| `--force` | Overwrite an existing `icon.png` |
| `--background HEX` | Color to replace transparency (6 hex digits, default `ffffff`) |
| `--padding PERCENT` | Margin percentage per side (0–49, default `0`) |
