# Acropode Extensions

[![License: MIT](https://img.shields.io/github/license/Acropode/extensions-source?labelColor=182a44&color=DEDEDE)](/LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/Acropode/extensions-source/build.yml?labelColor=182a44)](https://github.com/Acropode/extensions-source/actions/workflows/build.yml)

A collection of extensions for [Caye](https://usecaye.com) and [Seanime](https://seanime.app), released on [Acropode/extensions](https://github.com/Acropode/extensions).  
To request a new extension or report a bug, please [open an issue](https://github.com/Acropode/extensions-source/issues/new).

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
| `--padding PERCENT` | Margin percentage per side (0 to <50, default `0`) |

## Contributing

Contributions are welcome! See the [Caye documentation](http://usecaye.com/docs/plugins) and the [Seanime documentation](https://seanime.gitbook.io/seanime-extensions) to get started.

[![Contributors](https://contrib.rocks/image?repo=Acropode/extensions-source)](https://github.com/Acropode/extensions-source/graphs/contributors)
