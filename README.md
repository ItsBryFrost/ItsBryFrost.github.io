# Rubber Duck Studio website

A 3D bath you scroll through. Plain files: no build step, no tracking, nothing loaded from outside except each app's own patch notes. Preview it through any local web server (opening the file directly won't load the 3D scene):

```powershell
python -m http.server 8923
```

- `index.html`: the words, in English, Portuguese and Spanish, and the layout.
- `scene.js`: the 3D scene. The ducks, rafts, water, foam and camera are all made in code.
- `three.js`: the 3D library (three.js 0.187, only the parts used here).

**Add an app**

1. Put its window picture in `apps/`.
2. In `scene.js`, copy the Satellite block: a `raft(...)` with the app's colors, a `rider(...)` duck dressed for it, and a `float(...)` with its place on the water. Raise `waiting` by one, since it counts the pictures to load, and add the duck to the list inside `poke`.
3. Add a camera stop for it to both `wide` and `tall`, in the same order as the sections on the page.
4. In `index.html`, copy a `<section class="stop app">`, add its texts to `pt` and `es`, and add its duck button in `#pokes`. `data-changelog` points at the app site's `changelog.json`, which fills in the "New in…" line.

**Motion:** people who turned animations off in their system get a still version, with a "Make waves" button. Without 3D support, the page shows the same words with plain pictures.

**Every studio website links to** this site (through the signature), the [Discord](https://discord.gg/ySFtmwKxXp) and [GitHub](https://github.com/ItsBryFrost). `signature.svg` goes in the footer of app websites and links here.

Fredoka is used under the SIL Open Font License (`fonts/LICENSE.txt`), three.js under the MIT License (`three-LICENSE.txt`).
