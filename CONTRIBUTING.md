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

## Creating an extension

1. Create `src/extensions/<domain>/<id>/`, where `<domain>` is `manga`, `lightnovel` or `onlinestream`.
2. Add `manifest.json`, `payload.ts` and `icon.png` (256 KiB at most, see [Icons](#icons)).
3. In `payload.ts`, export a `Provider` class that extends `MangaSource`, `LightNovelSource`, `AnimeSource` or a template from `src/_shared/templates/`.

```json
{
    "id": "example",
    "name": "Example",
    "author": "Acropode",
    "lang": "en",
    "website": "https://example.com",
    "description": "Example is an English manga platform",
    "tags": [
        "manga",
        "reader"
    ],
    "caye": {
        "version": 0,
        "permissions": [
            "http:*", 
            "cache"
        ],
        "siteUrlSetting": true
    },
    "seanime": {
        "version": 0
    }
}
```

| Field | Rules |
| --- | --- |
| `id` | Same as the directory name |
| `lang` | A canonical language code, or a list of up to 16 |
| `website` | Origin without a trailing slash, or a list of them |
| `tags` | Only the general tags: `manga`, `light-novel`, `anime`, `movies`, `shows`, `reader`, `stream` and `adult`. |
| `template` | Every template imported by `payload.ts` |
| `servers` | Video extractors used by the extension, as named in `src/_shared/onlinestream/registry.json` |
| `seanime` | Required for `manga` and `onlinestream` only |

## Checks

Run both before opening a pull request:

```bash
npm run typecheck
npm run check
```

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
