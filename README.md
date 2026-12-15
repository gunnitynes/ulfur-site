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

`js/harp-worklet.js` is a physical model of the Segulharpa running in an
AudioWorklet (about 2 % of one CPU core with all 25 strings sounding):

- **25 steel strings**, each two digital waveguides (the two planes a string
  vibrates in, slightly detuned, so it beats and decays in two stages like real
  steel), with a little stiffness so the partials stretch.
- **A magnet under every string is a sustainer**: it listens to its own string
  through a band-pass tuned to one harmonic and pushes back in phase. Pressure
  chooses the harmonic, so pressing harder makes the 2nd, 3rd, 5th… harmonic
  *bloom* while the fundamental dies away, as on the instrument (and an e-bow).
  The magnets saturate a little (brightness), which adds overtones.
- **One bridge, one wooden body.** Every string feeds the bridge; the body
  resonates and feeds every string back. Strings near each other's partials
  start ringing on their own. Outside sound (the drone, the microphone, a file)
  enters the same bridge, so sympathetic resonance is physics, not an effect.

`js/harp.js` is the hand on it (touch, release, kiss, damp) and `js/play.js`
is what grows around it:

- **Play page** (`instrument` block, `js/instrument.js`): the walnut disc seen
  from above, the 25 copper and silver sensors, many fingers at once. Slide up
  on a sensor to climb harmonics, sideways to glide, tap for a kiss, touch the
  sound hole to brake. **X-ray** shows the strings vibrating in the chosen
  harmonic and the red lights of the drivers under the wood.
- **Leave a phrase**: record what your hands do (up to 90 s) and copy a link;
  whoever opens it hears the harp play it (`?phrase=…`, compressed).
- **Record the sound**: saves the audio as a file.
- **Dreaming**: left alone with sound on for a minute, the harp plays itself,
  choosing strings related by simple ratios to whatever is ringing. Any touch
  wakes it. (Studio → Harp → "Dreams when left alone".)
- **MIDI**: plug in a keyboard. Velocity = pressure, aftertouch and the mod
  wheel climb the harmonics, the sustain pedal holds.
- Keys z…m a…l q…o still play the 25 strings; **Keep this chord** still works.

## The fields

Every page has a backdrop drawn by a shader (`js/fields.js`), and every one
listens to the harp.

- `kaleidoscope`: the Cargo kaleidoscope with its exact settings; sound turns
  the mirrors.
- `ripple`: **liquid**. Cargo's ripple, rebuilt exactly: the picture melted
  ±100 px through a drifting flow map (now generated on the GPU), and the mouse
  steers the current. On top of it, a real wave simulation (your touches make
  waves that travel and reflect), plus **Faraday waves**, the standing
  crystal patterns a liquid makes when sound drives it, one per ringing string,
  with pitch setting the wavelength. The Segulharpa and Arborescence pages use
  their original pictures again (the mirror installation and the album cover).
- `parallax`: Cargo's parallax, rebuilt exactly: the painting tiled in layers,
  each with a triangle knocked out, twisting and drifting at its own depth.
  Sound opens the windows.
- `cymatics` (new): 65,000 grains of sand on a round plate. Every string is a
  figure of the plate; the sand settles on the nodal lines of the chord being
  played. Hands push the sand.
- `field`: 25 electromagnets drawn as field lines.
- `shader`: your own GLSL in Shadertoy form, with `iLevel` and `iString(i)`.

## Redesigning it

Everything about the look can be changed from the studio, at four depths:
**Design** (`site.design` → `js/design.js`), **Free / Blank page layouts** (`pos`
and `mpos` on blocks), **Code** (`site.css`, `site.js`, `page.css`, `page.js`,
with `window.ULFUR` as the handle) and **Files** (every file in this repository).
`studio/sw.js` serves the draft at `studio/preview/`, only for the studio.
`studio/rescue.html` stands alone and puts the whole site back if all else fails.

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
js/harp-worklet.js   the instrument's physics (audio thread)
js/harp.js           the hand on the instrument
js/play.js           phrases, recording, dreaming, MIDI
js/instrument.js     the playable disc (Play page)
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

## Round 3 — the mirrors are the page

- **Home is a lens.** The index is written on two rings that turn around the kaleidoscope's centre (block `lens`). Hovering a word pours that page's picture through the mirrors, refolds them to the page's `lens.slices`, and writes its `blurb` in the middle.
- **The kaleidoscope is Cargo's own maths**, ported line for line: repeating texture, mirrored slices, two rotations, and the mouse offset (0.005 × smoothed px) that makes it lurch.
- **Pages are a glass strip.** `layout: column` text sits in a frosted cut drawn *by the shader* (blur, bevel and chromatic edge), so the field keeps moving around it. Set `glass: false` on a page to switch it off.
- **Pictures feed the field.** With `feed: true`, each picture you scroll past melts into the backdrop.
- **Works is a catalogue.** `layout: index` sets the list in giant type. With `typefeed: true`, hovering a title writes it into the kaleidoscope.
- **Transitions fold.** Leaving a kaleidoscope unfolds it to one slice, and arriving folds it back.
- A hardware readout sits in the corner (page, number, live field state).
- Play is no longer on the menu. It is still there at `#play` and from "◦ play it" on the Segulharpa page. Dream is off by default.

## Round 4 — lenses, not words

- **Navigation is lenses** (`js/orbs.js`). Each menu page is a small glass sphere holding its picture, folded into its own `lens.slices` mirrors. The page's name and `blurb` appear only when you come close.
  - On the home page, the lenses orbit the floating harp on a tilted ring, pulled by the cursor.
  - On other pages, they dock on the left.
  - Clicking a lens swells it into a portal and the page arrives on the other side. On a phone, the first tap names the lens and the second tap enters.
- **Clicking the field makes a singularity**, done in the composite shader in `fields.js`. The picture folds into a 3–9-mirror kaleidoscope that twists out from the click on a chromatic shock front, then heals. It is not used on the sand.
- **The corner readout is gone**, and so is the ring of words.
- **New page layouts:**
  - `orbit` (Segulharpa, Arborescence): a screen-sized title, then text carried in glass lenses. Text wraps inside the circle using `shape-outside`, and each lens is sized to fit its text. Pictures and lenses drift at different depths as you scroll.
  - `manifesto` (Information): a vertical outlined title, giant words that lean away from the cursor like iron filings, and hollow names that fill in as the cursor nears. The picture sits in a tall capsule.
  - `sand` (Resonance): a giant word over the full sand plate, 25 strings standing over it that light up with the harp, and a console of three lenses plus a glowing string slider.
- Works, the kaleidoscopes and the sand are unchanged.

## Round 5 — strings, not spheres

The lens spheres are replaced by **strings** (`js/slits.js`).
- Each menu page is a thin vertical slit, the height of the screen, that looks through to that page's picture. At rest the strings shiver, each at its own period, and they glow when the harp sounds their page's string.
- Pointing at a string opens it like a curtain and names the page. Clicking it sweeps it open to fill the screen, and the page arrives behind it.
- On the home page, the five strings stand across the screen with the harp floating in front.
- On other pages, they gather at the left edge (a row at the top on a phone).
- On a touch screen at home, the first tap opens a string and the second goes through.

## Round 6 — the menu drops down

The strings are replaced by a **dropdown** (`js/drop.js`) under the home dot in the top-left corner.
- The icon is three thin strings. Clicking it turns them into an × and the pages unfurl beneath it, one after another: a narrow column of tall bands that look through to each page's picture, each with the page's name always showing.
- Pointing at a band brightens it, shows its blurb and pours that page into the field behind the site. Choosing it sweeps the band sideways across the width and open to full screen in one unbroken motion. The page is built behind the picture, and only once it has arrived does the picture dissolve (with a slight blur) into it.
- The menu closes when a page is chosen, on a click outside it and on Esc. It is the same on every page.
- On a phone one tap goes through.
- The Twitter and Instagram links now sit in the top-right corner on every page.

## Round 7 — speaker, shards, panes

- **Home harp:** the cursor no longer changes over it. It leans toward the cursor with a light gliding across the wood. A click spins it (the direction alternates), throws three rings out and twists the mirrors behind it. If the sound is on, it strums as it turns.
- **Sound** is a speaker icon (bottom right), off by default. Nothing switches it on by itself: the letter keys stay quiet until it is on. Touching a sensor on the Play instrument, or a resonator button, still turns it on, because asking for sound is the point there. "Keep this chord" is gone (old `?chord=` links still play).
- **Click effects are per backdrop** (`backdrop.click`: `singularity`, `shatter`, `shape` or `none`). The default depends on the type: parallax (Information) shatters into shards that settle back, field (Play) reshapes the ring of magnets, the sand does nothing, and everything else gets the singularity.
- **Orbit text** (Segulharpa, Arborescence) sits on numbered panes of smoked glass with a hairline top, instead of circles. Short lines are just words with a hairline drawn out to them.
- **`play` layout:** the words sit in a header (title, instructions and the instrument's caption), the instrument fills the middle, and every control is in one footer row.

## Versioned files (important)

GitHub Pages lets browsers keep every file for 10 minutes, so after a deploy a visitor could get the new page with an older script. That once hid all the content. Now every script and stylesheet address carries one version (`?v=…`), and **`./tools/stamp.sh` must be run before committing any change to `js/`, `css/`, `index.html` or the studio**. Content edits from the studio (data/site.json, media) need nothing: the site always checks whether site.json changed. Startup also shows the page even if one extra (sound, keys, menu) fails.

## Round 8 — the harp in the quarry

- **Play** sits on the quarry photograph (images/quarry.jpg), scaled so the disc is large and centred. The playable instrument lies exactly over the photographed disc: its face *is* the photo (`images/segulharpa-face.jpg`, cut from quarry.jpg), and its 25 sensors are the photo's 15 copper and 10 silver dots (`FACE` / `DISC` in js/instrument.js). Light is drawn on top: a sounding dot glows, a held one gets a ring and a tick per harmonic, and x-ray shows the strings. The big copper dot in the middle is not a sensor; the teardrop is the brake.
- **Resonance is now the second tab on Play.** The photo sinks back, the sand gathers on a plate centred on the disc, and the three sources and the slider appear. The Resonance page is hidden and off the menu; old `#resonance` links open Play on that tab. Its texts moved to the Play page (a `small` block mentioning outside sound or the microphone shows on the resonance tab).
- **Segulharpa / Arborescence panes** are centred and wider, with centred text and no numbers. A short line (like "play it") is a round button.

## Round 10 — works pages
- **Works hover:** inside one list, one name gives way to the next (`fields.swapText`). The new name opens out of the centre, unwinding, while the old one turns away. The picture only comes back when the pointer leaves the list, for example on the RECORDS → COMPOSITIONS heading.
- **One page per work** (`"work": true`): auga, white-mountain, sweaty-psalms, arborescence-orchestra, weightlessness, innstirni, interwoven, thyd.
  - Their ground is a kaleidoscope of their own name (`backdrop.text` / `backdrop.sub`). Coming from a hovered name, the page arrives without the unfold/fold.
  - In the studio each page has an **ON / OFF** switch at the top. A Works row only links to a page that is ON.
  - Renaming a page's address also updates list links that point to it.

## Round 11
- **Menu bands:** 36rem wide and 7.4rem tall, with 2.7rem titles and 1.3rem subtitles. Note that 1rem is 10px on this site.
- **Information:** the parallax is upright (`base_rotation 0`, `skew -16`), each tile is about one screen tall (`tile 62`), and the knockouts are smaller (`knockout 46`). The whole painting now reads through the layers.
- **Segulharpa:**
  - Its title is a header above the kept front harp (`.orbit.above`, set when a page has `keepFloat`).
  - The two opening panes are merged, and "play it" sits between the two text panes.
  - The three photos are one `gallery` block, a picture section. It can be edited in the studio, and upright pictures span two rows.
- **Play:**
  - The x-ray is gone: there is no slider, and the photographed harp never fades to x-ray.
  - **◦ loop it** plays the recorded phrase round and round on its own length. While it loops, **◦ add a layer** records on top. The layer is placed at its moment in the loop and joins it at the next turn, and the loop's own playback is never recorded into it.
  - "leave it in a link" shares the layered loop.

## Round 14
- An image block with `"under": true` in a manifesto page sits under the moving text (Information's painting).
- Segulharpa ends with the SoundCloud embed, then two small links: listen on soundcloud and play the segulharpa.
- Play shows a small loading mark until the photo and harp face have loaded (8 s cap).
- "Let it dream" is gone. All Play buttons are short pills on one line.
- In resonance with the drone on, holding the sand bends the drone: toward the centre it slows (down to an octave) and feeds the strings more; on release it eases back.

## Round 15
- Music player: songs go in Studio → Site → Music player (`site.music = [{title, src}]`). It sits in the header before the links and is hidden when there are no songs. It keeps playing across pages and moves on to the next song. A name in a track list that matches a song's title plays it (`js/tune.js`).
- Big-title pages: an image block with `"hero": true` placed right after the title fills the rest of the first screen (Arborescence).
- `"fold": false` now works for any backdrop. On a liquid (ripple) page the menu portal shows the picture already melted, through the SVG filter `#melt` in index.html.
- Backdrop `"click": "drop"` on a liquid page: a click drops a stone (one ring, then two small ones).
- On a work page, a click outside the text strip goes back to Works.
- Play: tuning sits at the far right of the bottom line, after the resonance slider.

## Studio improvements (after round 15)
- Field tab: "A click on the background" picks `backdrop.click`. Page tab: "Arrives with its field already moving" (`fold: false`) and "Hide the Twitter / Instagram links" (`hidePin`).
- Music player section: each song says which track name it plays from. Titles suggest the existing track names, and a list shows the names that have no song yet.
- Media: ✕ removes a file at the next publish (a git tree entry with `sha: null`), but only if nothing uses it (`usedBy()`, plus `CODE_FILES`). Audio over 15 MB, or WAV/AIFF/FLAC, asks first.
- GitHub key dialog: step-by-step guide with a direct link. "Save and test" checks the key can write and explains a 401 or 404.
- The studio saves `site.json` with `JSON.stringify(…, null, 1)`, the same format as the repo, so a publish only changes what changed.

## Password sign-in for the studio
- The owner opens Studio → ○ sign in → "Site owner: set up publishing", pastes a fine-grained GitHub key (Contents read/write on this repository only), picks a long password and presses "lock it with the password and publish".
- That commits `studio/key.json`: the key encrypted with AES-GCM, using a key derived by PBKDF2-SHA256 at 600 000 rounds. The password must be 16+ characters or four or more words.
- Úlfur only types the password. His browser unlocks the key and keeps it in localStorage until he signs out.
- When key.json changes, browsers signed in with the old lock are signed out. A 401 while publishing asks for the password again.
- To change the password: make a new key, lock it again, then delete the old key on GitHub. Old copies of key.json stay in the git history.

## Phones
- The kaleidoscope centres on the visible screen, not the canvas. The canvas is 100lvh, i.e. as tall as the screen with the browser bars hidden; `u_cshift` moves the centre up so it sits where the harp is.
- On touch screens (`hover: none`) the kaleidoscope no longer jumps to the finger. A drag slides the picture, it drifts slowly by itself, and it follows the phone's tilt.
  - Tilt also moves the parallax, pours the liquid downhill, and leans the front harp.
  - iOS asks for permission on the first tap (`fields.tiltOn()` from `touchend`).
- Front harp is 60vmin. Play: the buttons sit on one row you can swipe, with tuning and the slider under it. The dark bottom fade is gone on the front page and Play.
- Work pages: no glass strip. The name turns in the mirrors above, and the words sit on a frosted card below; a tap outside the card closes it.

## Round 18 (phones)
- Touch no longer sets off ripples or bursts on any page.
- Front page menu opens around the harp: two links above it, two below.
- Play: no PLAY pill (tap RESONANCE again to go back) and no text over the harp.
- Resonance: the sand lies on the harp, centred and the same size; the harp shows faintly under it.
- Information: the background answers scrolling, swiping and tilt much more strongly (layers spin, twist and open as you move).

## Round 19
- Phones: the front-page menu opens as two lines of name-sized links above the harp.
- Segulharpa: no PLAY pill under the harp on phones (tap the harp, or the link at the bottom); the SoundCloud player is gone (the link stays).
- Arborescence: the album's own player. In the studio, open the page's track list and press "♪ add song…" on a track to upload its song. As soon as one track has a song the list becomes a player (play button, the song that is on, a line to move in it, every track clickable). It keeps playing across pages and shows in the header player.
- Works on phones: an invisible line just above the middle of the screen selects the work crossing it as you scroll.
