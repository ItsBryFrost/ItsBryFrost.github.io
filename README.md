# Rubber Duck Studio website

A plain website: no build step, no tracking, no outside fonts. Open `index.html` through any local web server to preview it:

```powershell
python -m http.server 8923
```

- **Add an app:** copy a `<section class="app …">` in `index.html`, give it its own colors in the styles, add its texts in Portuguese and Spanish, put its picture and icon in `apps/`, and add it to the footer links. `data-changelog` points at the app site's `changelog.json`, which fills in the "New in version…" line.
- **Every studio website links to:** this site (through the signature), the [Discord](https://discord.gg/ySFtmwKxXp) and [GitHub](https://github.com/ItsBryFrost).
- **Signature for app websites:** `signature.svg`. It goes in the footer and links here.

Fredoka is used under the SIL Open Font License (`fonts/LICENSE.txt`).
