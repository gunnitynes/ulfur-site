# ÚLFUR — the site is a Segulharpa

A new version of ulfurhansson.com. Everything from the Cargo site is still here:
the floating harp over the 24-slice kaleidoscope of the quarry photo, the water
ripple over the Segulharpa and Arborescence pages, the parallax Information page,
Karla and Space Mono, the white text, the • marks, *Index / Next*, and the harp
drone recording (its old host, staf.li, had stopped answering, so the drones were
silent on the live site — the file was recovered from the Internet Archive and
now lives in `media/`).

What is new is that **the whole site is one instrument**.

## The instrument

`js/harp.js` is a model of the Segulharpa running in the browser: 25 strings,
each driven by a magnet rather than plucked, so notes swell in and ring on.

- **Pressure climbs the harmonics.** Touch lightly for the fundamental; press
  nearer the centre of the harp, hold longer, or hold Shift, and the string moves
  up its harmonic series — as on the real instrument.
- **The strings feed each other.** Energy flows through the frame between strings
  whose pitches sit at simple ratios, so a chord keeps changing after you let go
  and no two chords decay alike (the "eco-system" from the Segulharpa text).
- **Outside sound goes through the strings.** On the *Resonance* page the drone
  recording, the visitor's microphone, or their own sound file is sent through
  25 resonators; strings near those pitches ring in sympathy.

Visitors play it by touching the floating harp, by typing (z…m, a…l, q…o are
the 25 strings), by brushing menu links and list rows (each page and row has its
own string), and on the *Segulharpa* page with a drawn harp that sits on top of
the real one in the photo.

**Keep this chord** copies a link. Whoever opens it hears the chord you were
holding — a way to leave something in the harp for someone else.

## The fields

Every page has a backdrop drawn by a shader (`js/fields.js`), and every shader
listens to the harp: kaleidoscope wedges light with their strings, the water
gets drops when strings rise, the magnetic field (new: 25 electromagnets, one per
string) blooms with whatever is ringing.

Kinds: `kaleidoscope`, `ripple`, `parallax`, `field`, `shader`, `none`.
`shader` takes your own GLSL in Shadertoy form (`mainImage`), with two extra
inputs: `iLevel` (how loud the harp is) and `iString(i)` (energy of string *i*).

## The studio — `/studio/`

Edit everything while the site plays beside you:

- pages and blocks (text, pictures, players, lists, the playable harp…), drag to
  reorder, click anything in the preview to jump to it
- each page's field, with live sliders (a "surprise me" button too) or your own
  shader with live compile errors
- the harp: tuning (harmonic series, modes, fifths, quarter tones, or your own
  25 values in Hz, ratios or cents), magnet attack, decay, coupling, pressure →
  harmonics, beating, reverb, the drone file
- menu, colours, pictures and sounds (resized in the browser before upload)
- undo, history (open any earlier published version as a draft), export/import

Changes are a draft in your browser until **Publish**, which makes one commit to
GitHub with a fine-grained key (Contents: read and write, this repository only).

## Files

No build step. Open the folder with any static server.

```
index.html           the shell
data/site.json       ALL content: pages, blocks, menu, fields, harp settings
data/media.json      list of pictures and sounds the studio offers
js/harp.js           the instrument
js/fields.js         the shaders (add a field type = add an entry to BACKDROPS)
js/app.js            pages and blocks (add a block type = a function in BLOCKS)
studio/              the editor
404.html             sends old Cargo addresses (/Information …) to the new pages
```

## To check before going public

- Film/TV credits found on IMDb (Joker: Folie à Deux, Knock at the Cabin,
  Candyman, Y: The Last Man) are in *Works* as a **hidden** list — roles not
  confirmed.
- The record list (AUGA 2025 with Gyða, Arborescence 2017, White Mountain 2013,
  Sweaty Psalms 2008 as Klive) and the compositions list come from public
  sources; check years and labels.
- The site carries `noindex` while it is a draft. Remove it from `index.html` at
  launch.
