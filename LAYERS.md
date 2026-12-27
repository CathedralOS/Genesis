# Genesis Layers

Genesis is an experimental motion graphics editor for people and their choice of model. Edit JPEGs, PNGs and image sequences, WAV recordings, timed captions, multiline titles, Bézier paths, rectangles, and repeated ellipses on a timeline. Save an editable JSON project or export [a video with sound](#export-a-movie), a still, a WAV file, a looping animated PNG or a ZIP of numbered frames.

## Try the editor

Open the standalone `Layers.html` build in a recent desktop browser. It includes the Phase Shift sample, editor, icons, and Omega motion module. Edits stay in memory until you save or turn on local recovery. The page runs without an account, server, or API key. Browsers that block local HTML can use the loopback server below.

- Press Space to play. Click a track to seek. Left and right arrows step one frame.
- Drop a JPEG or PNG on the canvas or choose **Import image** in Layers. Adjust Width, Height and Fit. Use **cover** to [pan and zoom within a fixed frame](#pan-and-zoom-inside-a-frame). **Replace image** keeps the frame, motion and stacking order. Duplicated layers share their original artwork until you replace one.
- Select a layer on the canvas or in Layers. Drag it or use the inspector. A diamond marks a property whose animation overrides its base value.
- Under Motion add a key, move to another frame, and edit that property. Pick the outgoing easing at a key. The toolbar keyframe button records all five transform properties.
- Use Composition to change the canvas, background, duration, frame rate, and title.
- Save a `.genesis.json` document. Undo and redo work in the current session. Export writes the current frame as SVG or PNG. **Animated PNG** exports a loop with an inclusive first and last frame and a full, half or quarter-size canvas. The editor limits the encoded download to 128 MiB. Cancel leaves the document untouched.

### Loop a cut with sound

Set a range on the main timeline or in **Review edits**. Both players repeat the same inclusive frames. If the playhead is outside the range, playback starts at In. You can still scrub and step across the full project. The first-frame button returns to In.

- Press **I** at the start and **O** at the end. On the main timeline, Shift-drag the ruler in either direction to mark both at once. On touch, tap **Loop** and use the In and Out buttons or enter exact frame numbers. Crossing the other mark resets that mark to the corresponding project edge.
- **L** or **±1s** selects one second on each side of the playhead, clipped at the project edges. **Shot** follows the nearest layer start and end boundaries. **Guides** runs from the preceding or current guide to the frame before the next one. Project edges fill any missing boundaries. These buttons take a snapshot of the range.
- **×** or **Loop** clears the range. The marks stay local to this session. They survive applying or undoing edits on the same time grid and clear on project replacement, frame count changes or rate changes. They never enter saved projects, proposals or model briefs.
- **Video · WebM**, **Animated PNG** and **PNG sequence** start with the marked frames. **All frames** overrides them for one export. When a recording is attached, the Export menu also offers a WAV of the marked range. **Audio WAV** still saves the full mix.

Try the [Night Crossing timing reply](docs/models.md#listen-to-a-timing-reply). At frame 20 you can see the ferry appear earlier on the proposed side while the original still shows the title.

### Export a movie

Open `Night-Crossing.genesis.json` from the sample download. Choose **Export → Video · WebM** and press **Save WebM**. For a shorter clip, set **First frame** to 72 and **Last frame** to 143. This gives three seconds at 24 fps. The slider previews individual frames. Change **Sound** to **Silent** to omit the recording. Cancel stops the export without changing the document.

- Both formats use the composition's frame rate and background color, including on a transparent canvas. For transparency use [PNG or APNG](#export-a-transparent-overlay). Caption layers render into the picture.
- Both endpoints are included. Playback starts at zero. Only the selected part of the recording enters the encoder. Placement, mute, gain and fades apply. Isolated layers and groups, muted recordings, zero volume and ranges outside the recording produce a video with no audio track.
- Browser export uses WebCodecs locally with VP8 video and optional 48 kHz Opus. Try a recent desktop Chromium on localhost if unavailable. The download limit is 128 MiB. The audio duration limit is equivalent to 64 MiB of PCM16 at 48 kHz. Use a shorter range or choose Silent for a longer movie.
- CLI MP4 needs the [Prism PNG worker](#omega-and-prism) and FFmpeg with libx264 and AAC on PATH. Genesis sends Prism frames and the selected PCM mix to FFmpeg. The temporary directory needs room for the MP4 and up to 64 MiB of WAV. Odd dimensions gain one pixel of background at the right or bottom for 4:2:0 playback. The completed movie goes to standard output.

```sh
node src/cli.js mp4 samples/Night-Crossing.genesis.json > build/Night-Crossing.mp4
node src/cli.js mp4 samples/Night-Crossing.genesis.json 72 143 --scale 0.5 > build/Excerpt.mp4
node src/cli.js mp4 samples/phase.genesis.json --isolate sun --scale 0.25 > build/Sun.mp4
node src/cli.js mp4 samples/Night-Crossing.genesis.json --silent > build/Silent.mp4
```

After building the editor and worker, run `npm run test:movie` with Chromium, FFmpeg and ffprobe installed. The tests decode the pictures and stereo audio independently, check both cuts, seek in Chromium and exercise cancellation and missing codecs. Set `CHROMIUM` if the executable lives outside `/usr/bin/chromium`.

### Make a series from one design

Open `Field-Notes.genesis.json` from the sample download. Choose **Templates** under Layers, then **Load template** and select `Series.template.json`. **Load variants** reads `Series.variants.json`, a hand-authored example of a model reply. Switch among Ridge, Drift and Beyond. Play the animation, toggle **Master** to compare, change the cover and edit the wording. The Paper control recolors ten properties at once. Check text fit visually, especially with a different font.

- **Duplicate** creates another version of the selected row. **Save variants** writes the whole set of choices. **Save ZIP** exports every version as an editable project or a PNG of the selected frame. The browser limits each ZIP to 128 MiB.
- **Apply variant** commits just the selected version as one undoable edit. Save the master, template and variants separately before applying or changing projects. Template drafts live in memory for the current master and are outside project recovery. Loading another template replaces the draft and resets the rows.
- To make your own template, open a project and choose **Templates → Fields**. Select a property, name it, optionally link all matching properties, and choose **Add field**. Use the image choices section to give approved JPEGs or PNGs short labels before adding a still image field. **Save template** stores the approved images as PNGs. The model brief lists their labels only. **Variants** lets you fill in your own values.
- For [model-assisted batches](docs/models.md#request-variants), share only **Save brief**. It includes the original wording and colors of exposed fields and the approved image labels. Review those before sharing. The field mappings, image files, motion and full project stay local.

To rebuild the sample from source, build the motion module and [Prism worker](#omega-and-prism) first. The source ZIP also includes generated examples under `samples/`.

```sh
node samples/afterglow.js
node samples/pond.js
node samples/vesper.js
node samples/series.js
master=build/Field-Notes.genesis.json
template=build/Series.template.json
batch=build/Series.variants.json
node src/cli.js template "$master" "$template" > build/Request.json
node src/cli.js variants "$master" "$template" "$batch" --pick 2 > build/Drift-cover.genesis.json
node src/cli.js variants "$master" "$template" "$batch" > build/Projects.zip
node src/cli.js variants "$master" "$template" "$batch" --png 36 > build/Covers.zip
node src/cli.js variants "$master" "$template" "$batch" --apng 0 71 > build/Loops.zip
```

Brief generation, project ZIPs and one-based `--pick` work with Node alone. PNG and APNG rendering use the Omega motion module and native Prism worker. Frame numbers start at zero and ranges are inclusive. APNGs have a 128 MiB limit per version. All rows must pass validation before any output. With a streaming export, discard a partial ZIP if rendering fails.

### Edit variants in a spreadsheet

Open the Field Notes master and template above, then choose **Table → Open CSV** and load `Editions.variants.csv`. The six issues use English, French, Spanish and Italian copy. The table shows the artwork for each row at a common frame. Click a poster to jump to its row, or edit a value and see its poster update.

1. **Add row** starts from the master. Duplicate copies the active row with a fresh name. Click the color chip or use the image menu to change an approved choice.
2. Paste a rectangle of spreadsheet cells at the first destination cell, without a header. Values overwrite the corresponding cells. A paste can extend the table to 32 rows. One undo restores the entire block. Tab moves between controls. Enter moves down a row. In a multiline text field, Shift+Enter inserts a line break.
3. A blank cell inherits the master. A single backslash clears a one-line text field. Use two leading backslashes for a literal leading backslash. Check highlighted cells before continuing.
4. **Save CSV** exports a revision-bound sheet of the draft. In your spreadsheet, import all columns as text to preserve dates, leading zeros and punctuation. Copy the last column, **Genesis base**, to any additional rows. Keep the header and include every column when sorting. Use **Load variants** to reopen a saved CSV, TSV or JSON batch.
5. **Use rows** replaces the draft variants. **Cancel** leaves them intact. Check **Proof sheet**, then apply one row or export the whole set. The master stays unchanged until you apply a version.

For a fresh external spreadsheet, use a `Variant name` column and any subset of the exact field keys. Choose **Table → Open CSV** to stage that file, review the values against the current master and choose **Use external rows**. A missing revision is allowed only in this manual workflow. A stale revision in even one row rejects the entire import. See the [table format](docs/format.md#variant-tables) for quoting and escape rules.

From the repository root, generate the Field Notes files first. The following commands create a blank starter, convert between formats and render a proof from CSV. Converting between formats only requires Node. All `variants` outputs accept a revision-bound CSV or TSV in place of JSON.

```sh
node samples/editions.js
master=build/Field-Notes.genesis.json
template=build/Series.template.json
node src/cli.js template "$master" "$template" --csv > build/Starter.csv
node src/cli.js variants "$master" "$template" build/Editions.variants.json --csv > build/Sheet.csv
node src/cli.js variants "$master" "$template" build/Sheet.csv --json > build/Roundtrip.variants.json
node src/cli.js variants "$master" "$template" build/Sheet.csv --proof 36 > build/Editions.png
node src/cli.js variants "$master" "$template" build/Sheet.csv --apng 0 71 > build/Editions-motion.zip
```

### Check a batch before exporting

In **Templates → Variants**, click **Proof sheet**. Every version appears at the same frame. Scrub to compare different moments. Click an image or its row to edit that version at the chosen frame. Closing the proof with Escape keeps the previous selection and playhead.

1. Try loading `Wide-title.variants.json` on the Field Notes master and template. The word MOUNTAINS fits the nine-character limit. In the proof at frame 36, look for a warning on the right edge of the first issue.
2. Choose **Save notes** to record the warning, or click the first tile to focus the title. Change the text to Ridge and reopen the proof. The corrected version matches `Series.variants.json`.
3. Clear the checkboxes next to versions you want to leave out. **Save selection** writes the checked rows as a new variants file, in their original order. Load this file to export just those versions. Selections last until you leave the proof.
4. **Save PNG** exports the entire sheet, including all artwork visible at the frame and numbered version labels. Long names are shortened on the sheet. Checkboxes and warnings stay in the editor.

Text checks measure the browser's line boxes at the selected frame, using animated positions, rotation, groups and alignment. They cover template text fields only. A deliberate crop, mask or entrance may trigger a warning. Inspect the actual output for clipping, different fonts, thick strokes, overlap and contrast. Warnings never block export.

The CLI writes a flattened PNG using Prism. This command uses the same grid as the browser. The interactive warnings depend on browser font measurements.

```sh
node src/cli.js variants build/Field-Notes.genesis.json build/Series.template.json build/Series.variants.json --proof 36 > build/Field-Notes-proof.png
```

### Pan and zoom inside a frame

Open `Last-Light.genesis.json` and press Space. The mountain view moves inside a fixed arch. Select **Ridgeline**, jump to frame 48 and drag the highlighted rectangle in the Crop thumbnail. The canvas shows the result inside the mask. **Replace image** lets you try your own photograph with the same move.

1. For a new shot, import a JPEG, PNG or numbered PNG sequence. Change the image layer’s Width and Height to the size of your frame. Select **Fit → cover**.
2. Set **Zoom ×** between 1 and 10. Drag the thumbnail rectangle or enter **Crop X %** and **Crop Y %**. Zero shows the left or top edge, 100 the right or bottom edge. Increase zoom to make space on an axis that already fits exactly.
3. Choose **Key crop** at the starting frame. Move to a later frame, change the crop, and play. Each animated field records a key when edited. Adjust easing or remove individual keys under **Motion**. **Reset** sets the current crop to centered at 1×. **Undo** reverses a drag in one step.
4. Use **contain** or **stretch** to suspend the crop without losing its keys. **Keyframe** on the timeline still records the layer’s five transform properties separately.

To review the supplied camera move from scratch, open `Ridge.genesis.json`, select **Ridgeline** and load `Ridge.proposal.json` in the selected layer’s model exchange. The proposal contains only crop keys. You can pick the horizontal pan alone. See the [model guide](docs/models.md#direct-a-camera-move) for the equivalent CLI workflow.

Generate [Last Light](samples/last-light.js) from the original Afterglow illustration with the native worker, Omega motion module and FFmpeg. The generator renders a single frame and encodes it as `Ridge.jpg` to exercise the same JPEG import path as a photograph.

```sh
node samples/afterglow.js
node samples/last-light.js
node src/cli.js sheet build/Last-Light.genesis.json 0 24 48 66 84 119 > build/Last-Light-sheet.png
node src/cli.js mp4 build/Last-Light.genesis.json --silent > build/Last-Light.mp4
```

### Animate a PNG sequence

Drag a set of numbered PNGs or a Genesis frame ZIP onto the canvas. You can also use **Import image** in Layers. A single PNG or JPEG imports as a still. Numbered sequences require PNGs. For a sequence use 2–256 equally sized images in one consecutive run, such as `shot9.png`, `shot10.png`, `shot11.png`. Genesis sorts by frame number. The whole project has an 8 MiB stored PNG budget and a 16 megapixel budget. This works best for short clips and loops.

1. Open `Plate.genesis.json` and select **Vanes**. Click **Replace image** and choose `Vanes.zip`. This places a rotating 3D sculpture into an existing frame. Inspect frame 32 or press play in the dialog.
2. **Loop** repeats the sequence. **Hold last** freezes its final image. **Bounce** turns around without repeating the end images. **Reverse** changes the starting end. Click a thumbnail or set **Offset** to choose the first image. The offset counts from zero in the chosen direction. A new layer starts at the playhead by default. **Extend to fit** allows time for one full forward pass.
3. With the original settings, click **Replace media**. You now have `Helix.genesis.json`. Adjust the sequence controls in the inspector or try the [Return proposal](docs/models.md#change-sequence-playback). Replacement preserves the layer span, keys, masks and position. Replacing a sequence with one PNG turns it back into a still.
4. Choose **Export → PNG sequence**. For a short test, export frames 0–9 at quarter size. Unzip to use the files in another tool or drag the ZIP back into Genesis. Exported files contain rendered frames. Isolate a layer or group for a transparent overlay. Long or large exports can exceed the [reimport limits](docs/format.md#png-sequences).

The command line uses the [native Prism worker](#omega-and-prism) for PNG import and rendering. The following commands reproduce the sample and write the entire four-second loop. The last project frame repeats the opening pose. Check the exit status before using a streamed ZIP, since an interrupted export will be incomplete.

```sh
node samples/helix.js
node src/cli.js sequence build/Plate.genesis.json build/Vanes.zip --replace image1 > build/Placed.genesis.json
node src/cli.js frames build/Placed.genesis.json 0 119 > build/Rendered.zip
node src/cli.js frames build/Placed.genesis.json 15 30 --isolate image1 > build/Isolated.zip
```

The source download includes the rendered `samples/Vanes.zip`. To regenerate the original 30 transparent images with Blender 4.3 and Cycles, run the following commands from the repository root. The sample script uses the rendered files in `build/helix/` when present. It normalizes them with Prism, then builds the ZIP and the projects.

```sh
blender --background --factory-startup --python-exit-code 1 --python samples/helix.py
node samples/helix.js
node src/cli.js sequence samples/phase.genesis.json build/helix/vane-*.png --fps 15 --mode loop --start 15 --extend > build/Inserted.genesis.json
```

Import also accepts `--offset N` and `--reverse`. Use `--replace ID` without `--start` or `--extend` to keep existing timing. Genesis ZIPs provide the source fps. Loose PNGs default to the composition fps.

### Cut to a recording

Try **Night Crossing**, a ten-second illustrated reading. The source download includes the examples in `samples/`. Open `Crossing.genesis.json` to start with a rough cut, or `Night-Crossing.genesis.json` to play the finished version.

1. Choose **Guides** on the timeline, then **Detect**. On the supplied recording, four suggested starts appear at frames 17, 77, 149 and 198. Adjust the threshold or quiet gap for a different recording. A higher threshold ignores softer sounds. A longer gap groups nearby sounds. Detection keeps existing guides, so clear the draft before a fresh pass.
2. Listen and drag a numbered pin to refine its position. Type a label or a frame in the list. **M** drops a guide during playback, including on the main timeline. Click a pin on the main ruler to jump back. A recording is optional.
3. **Apply guides** saves the list in one undo step. By default guides stay out of model briefs. Checking **Share** includes that label and frame in future **Timing only** briefs. Review those choices on projects from other people. See [timing proposals](docs/models.md#use-guides-to-direct-a-cut).
4. Choose **Retime → Use cuts → Match guides**. Four existing cuts move to the four guides. Play the result against the recording. **Show original** lets you check the old timing. **Apply timing** commits the proposed timing, leaving the recording and guides fixed.

For a different number of cuts and guides, add or remove marker pairs in Retime until the counts match. Alternatively, drag individual dividers near the amber guides to snap them. Hold Alt for free movement. Frame zero is fixed. The tool retains a guide there for navigation and skips it during matching. **Match guides** uses every guide after zero, including private guides. It accepts up to 32 pairs and rejects edits that would collapse a layer or merge keys on the same track.

The detector looks for sustained sounds after quiet intervals. It runs locally in the Omega motion module. Continuous background noise or a soft onset can produce missed or extra guides. No speech recognition runs. Check by ear before applying. Guides stay at their frame numbers if you move or replace a recording. Move or remove guides beyond the end before shortening a project.

Generate the example after building the motion module, the WAV and PNG workers and [the narration](#line-up-narration-with-motion-and-captions). The CLI can detect, inspect, replace or clear the list. The list file is a plain JSON array. Direct alignment uses existing cuts. Omit `--timing story` to align the entire composition.

```sh
node samples/beacon.js
node src/cli.js guides build/Crossing.genesis.json --detect --threshold -32 --gap 350 > build/Detected.genesis.json
node src/cli.js guides build/Detected.genesis.json
node src/cli.js guides build/Crossing.genesis.json --set build/Crossing.guides.json > build/Named.genesis.json
node src/cli.js align build/Named.genesis.json --timing story > build/Aligned.genesis.json
node src/cli.js guides build/Aligned.genesis.json --clear > build/Without-guides.genesis.json
node src/cli.js mp4 build/Aligned.genesis.json > build/Night-Crossing.mp4
```

### Trim a recording

Open `Window-Lights.genesis.json` from the One by One example. The project holds all four lines of the Ferry reading. The film needs just the third. Three cabin windows, their reflections and the words above them light up at frames 27, 35 and 42.

1. Choose **Audio → Trim source**. Pick **Passage 3** and press **Play selection** to hear “One by one.” Turn on **Loop** to check the edges. This plays the raw source even if the track is muted.
2. Drag either green handle. Drag inside the selection to move both edges together. Escape cancels a drag. You can also type times in seconds or switch to **Samples**. In includes the first sample. Out is the first sample after the selection.
3. Pick **Passage 3** again. **Save selection WAV** exports just that raw sound. **Use selection** returns to the audio draft. The project Start frame stays at 24. Play the timeline to hear it against the animation.
4. Choose **Apply** to commit placement, trim and mix in one undo step. Reopen **Trim source → Full recording** to restore the other lines. Replacing the WAV clears its old source selection.

**Project files still include the full recording.** To share a passage privately, check the selection WAV before sending it. It excludes the unselected samples and bypasses volume, fades and mute. Exporting the timeline WAV instead includes placement, silence and processing.

Omega suggests passages from the full source using sustained sound separated by at least 350 ms of quiet. It keeps 120 ms of room around a passage when available. Noise can join phrases and a pause can split a line. Listen before applying. **Guides → Detect** only analyzes the part of the selection on the timeline.

Run `node samples/one-by-one.js` after [generating Ferry.wav](#line-up-narration-with-motion-and-captions) to create the original and trimmed projects and WAVs. To repeat the edit directly, list the passages and use their one-based numbers. `--trim 134400 160080` is equivalent to `--passage 3` for the supplied recording. Use `--offset` to place the selection at a different frame. Add `--extend` to fit the selected duration.

```sh
node src/cli.js audio build/Window-Lights.genesis.json --passages
node src/cli.js audio build/Window-Lights.genesis.json --passage 3 > build/One-by-One.genesis.json
node src/cli.js wav build/One-by-One.genesis.json --selection > build/One-by-One-selection.wav
node src/cli.js wav build/One-by-One.genesis.json > build/One-by-One.wav
node src/cli.js mp4 build/One-by-One.genesis.json > build/One-by-One.mp4
node src/cli.js audio build/One-by-One.genesis.json --full > build/Restored.genesis.json
```

**Keep just the chosen take in an editable copy.** Save the selection WAV, use **Replace WAV** to load that file into the trimmed project, apply and save under another name. The placement and mix stay the same. Replacing the recording resets the trim, so this copy can recover only the selected samples. The original project and any saved recovery copies can still contain the entire recording.

```sh
node src/cli.js audio build/One-by-One.genesis.json build/One-by-One-selection.wav > build/One-by-One-short.genesis.json
node src/cli.js wav build/One-by-One-short.genesis.json --source | cmp - build/One-by-One-selection.wav
node src/cli.js wav build/One-by-One-short.genesis.json | cmp - build/One-by-One.wav
```

### Fade a recording

Open `Shore.genesis.json` from the Breakwater example. Choose **Audio** and press Play. The recording is six seconds of synthesized stereo surf. The five-second film uses the middle five seconds, starting half a second into the waves.

1. Drag the gold handles in from the ends of the waveform, or type **730** for Fade in and **1450** for Fade out. Both use milliseconds. Set Volume to **85**. The gold line shows the fade level. Dragging the rest of the waveform changes the start frame.
2. Play the draft, seek into the middle and listen through the end. **Save WAV** exports what you have in the dialog. **Apply** commits the edit in one undo step. Enter zero to clear either fade.
3. For the model workflow, open the original `Shore.genesis.json` again. Choose **Audio → Load mix** and pick `Breakwater.mix.json`. Listen, adjust or **Revert mix** before applying. [Save a brief for your own model](docs/models.md#suggest-a-mix-without-sharing-the-recording) to try other timings.

A fade starts at the first audible sample or ends at the last one, including when a negative offset or the film duration trims the source. Changing the trim moves the fade with it. Shorter loops, range exports and seeks play the corresponding part of the full mix. When fades overlap the quieter level applies. The original recording remains available through `wav --source`.

Generate the example after [rolling the cuts](#roll-a-cut) and building the native Prism workers. The following commands also reproduce the project directly from the generated WAV.

```sh
node samples/breakwater.js
node src/cli.js audio build/Longer-Dusk.genesis.json build/Shore.wav --offset -12 > build/Shore.genesis.json
node src/cli.js audio build/Shore.genesis.json --gain 85 --fade-in 730 --fade-out 1450 > build/Breakwater.genesis.json
node src/cli.js wav build/Breakwater.genesis.json > build/Breakwater.wav
node src/cli.js mp4 build/Breakwater.genesis.json > build/Breakwater.mp4
```

### Line up narration with motion and captions

Open `Ferry.genesis.json` from the sample download and press Space. The four lines use a local synthetic reading of the Twilight captions. For a fresh start, open `Twilight.genesis.json` and drop `Ferry.wav` on the canvas.

1. Choose **Audio** below the canvas or click the audio track label. Import one mono or stereo PCM16 WAV at 8–48 kHz. The stored recording and all embedded PNGs share 8 MiB.
2. Drag the waveform or type the start frame. For this sample use **12**. Click the waveform to seek, or use **At playhead** to place the first selected sample there. Negative values skip the beginning. **Extend to fit** adds time when necessary and keeps existing keys in place.
3. Set volume, check for red peaks and play the draft. **Save WAV** renders the entire timeline including silence. **Apply** commits the changes in one undo step. **Export → Audio WAV** writes the committed mix.
4. Select the Captions group and open **Captions**. Scrub the waveform beneath the numbered bars to place a cue against the voice. **Apply & translate** shares just the caption text and timing context. Try `Ferry-ES.proposal.json` on the unchanged sample, or request a new translation from your own model.

**Project files keep the entire source recording**, including muted and trimmed audio. Remove it and save a separate copy before sharing a project without the recording. Model briefs omit audio. Layer extracts omit it too. Changing the timeline length or frame rate keeps the original sample rate and the numeric start frame. Visual retiming leaves the audio speed unchanged.

The browser handles WAV files locally. CLI import uses the [Prism WAV worker](#omega-and-prism). Rendered audio uses the same Omega frame conversion as the editor. Frame ranges include both endpoints. Export up to 64 MiB of WAV at once.

```sh
node samples/afterglow.js
node samples/twilight.js
node samples/ferry.js  # also requires FFmpeg with the flite filter
node src/cli.js audio build/Twilight.genesis.json build/Ferry.wav --offset 12 > build/Narrated.genesis.json
node src/cli.js audio build/Narrated.genesis.json --gain 85 --extend > build/Quieter.genesis.json
node src/cli.js wav build/Narrated.genesis.json 0 239 > build/Voiceover.wav
node src/cli.js wav build/Narrated.genesis.json --source > build/Original.wav
node src/cli.js audio build/Narrated.genesis.json --remove > build/Silent.genesis.json
```

Use `--mute` or `--unmute` with `audio` to change playback and rendered output. Replacing the WAV retains fades, volume, mute and start unless overridden. `wav --source` writes the normalized original without ancillary metadata.

APNG and PNG sequences carry pictures only. The sample movie uses FFmpeg to combine the caption-free animation, ten seconds of audio and selectable subtitles. Frame 240 repeats the opening pose and is excluded from both streams.

```sh
node src/cli.js apng build/Lake.genesis.json 0 239 > build/Lake.apng
ffmpeg -r 24 -i build/Lake.apng -i build/Ferry-mix.wav -i build/Twilight.srt -i build/Twilight-ES.srt \
  -map 0:v -map 1:a -map 2:s -map 3:s -c:v libx264 -pix_fmt yuv420p -crf 16 -c:a aac -b:a 96k \
  -c:s mov_text -metadata:s:a:0 language=eng -metadata:s:s:0 language=eng -metadata:s:s:1 language=spa \
  -disposition:s:0 default -disposition:s:1 0 -movflags +faststart build/Ferry.mp4
```

### Caption an animation

Open `Lake.genesis.json`. Choose **Captions** below the canvas and import `twilight.srt`. Import starts a new track. To write from scratch, move to a gap and click **Add at playhead**.

1. Click a numbered bar to jump to its cue. Edit the words, the first frame and the first frame **off**. The second sample cue ends at 144 and the third starts at 144. Scrub across that cut to check the handoff.
2. Set position, size and color for new cues. Play through the track. Speeds above 20 characters per second turn amber. A warning appears when the current text box extends beyond the preview.
3. **Extend to fit** lengthens a short composition and leaves existing keys in place. The dialog blocks overlapping cues and invalid ranges.
4. **SRT** and **WebVTT** download the draft as plain text and times. **Apply** commits the track in one undo step. **Apply & translate** commits it and selects just its cues in Model exchange. Try the [Spanish example](docs/models.md#translate-a-caption-track).

The track is a group of timed text layers. Reopen **Captions** with the group selected to edit it, or pick its ID in the dropdown. Use the inspector to style existing layers, move the group or animate it. The normal timeline shows the last **visible** frame of each layer. **Export overlay** can isolate the group on transparent pixels for use in another editor.

Generate the sample files and try the same workflow in a terminal. The first imported group normally has ID `captions`. Check the last layer of the saved project if that ID was already taken.

```sh
node samples/afterglow.js
node samples/twilight.js
node src/cli.js captions build/Lake.genesis.json samples/twilight.srt > build/English.genesis.json
node src/cli.js subtitles build/English.genesis.json captions vtt > build/English.vtt
node src/cli.js apng build/English.genesis.json 0 239 --isolate captions > build/Words.apng
```

Import options include `--extend`, `--position top|center|bottom`, `--size 40` and `--fill '#ffffff'`. Use `-` once for standard input. Render frames 0–239 for the ten-second loop. Frame 240 repeats the opening pose. See [timed captions](docs/format.md#timed-captions) for supported file syntax and limits.

### Make vertical, square and wide versions

Open `Sunset-Ridge.genesis.json` and seek to frame 45. Choose **Reframe** below the canvas or **Composition → Reframe artwork**. Load `Story.reframe.json` to see how the landscape fills a vertical frame while the title card stays legible at the bottom. To build that version yourself, start with the original project.

1. Choose **Vertical HD**. With **Canvas default** selected, choose **Fill and crop**. Drag the landscape until the sun is centered, or enter −80 for **Offset X**. Escape cancels a drag.
2. Choose **Pick layer** and click the lettering, or Alt-click it. The whole `wayfinder` group moves together. Choose **Fit entire canvas**, the bottom left anchor, 145% zoom, X 0 and Y −24. **Use default** removes this individual placement.
3. Play the animation and toggle **Show original** to compare at the same frame. **Outside** dims artwork beyond the new edges. Thirds and 5% inset guides appear only in the preview. Check the entire motion since the new canvas can reveal previously hidden artwork.
4. **Save copy** downloads a separate editable project and leaves the source open. **Apply size** changes the current project in one undo step. **Save plan** records the settings so you can load them over `Cresta-del-Sol.genesis.json` or another source with matching IDs. Start each version from the source to avoid applying the transform twice.

Changing canvas coordinates also moves locked and hidden layers. Only visible, unlocked groups and ungrouped layers can have individual placements. Timing, local mask shapes and source PNGs are preserved. See the [plan format](docs/format.md#reframing) for limits.

Run these commands from the repository to generate the two scenes, three plans, six editable versions and a [French translation example](docs/models.md#reuse-placements-across-languages) under `build/`. The last command applies a single placement to all artwork.

```sh
node samples/afterglow.js
node samples/wayfinder.js
node samples/reframe.js
node src/cli.js reframe build/Cresta-del-Sol.genesis.json --plan build/Story.reframe.json > build/Vertical-ES.genesis.json
node src/cli.js reframe build/Afterglow.genesis.json 720 1280 --mode fill --dx -80 > build/Sunrise.genesis.json
```

### Animate a mask

Select an image, shape, text layer or group. Choose **Mask → Add mask** in the inspector. A mask clips the artwork while keeping it editable.

1. Start with **Oval** or **Rectangle**, or choose **Draw** and click at least three points. Drag as you draw to add curve handles. The contour closes when you apply it.
2. Drag inside the outline to move it, or use **−** and **+** to resize it. **Invert** cuts a hole. **Show unmasked** and **Hide guides** let you check the source and the result.
3. At the starting frame, choose **Key outline**. Scrub to another frame and move the outline, or drag individual points. **Onion skin** shows the outline at the surrounding keys of the selected point. **Freeze points** keeps the current shape and removes mask keys so you can change the number of anchors.
4. **Apply mask** commits the edit in one undo step. Removing a mask clears only its own keys. Group masks move with the group and combine with any masks on members. Releasing a member also removes the effect of the group mask on it.

**Try Vesper.** Open `Vesper.genesis.json` from the sample download. Select **Tidal portal** in Layers and choose **Edit mask**. Scrub through the loop to see 76 layers move inside one animated arch. The moon uses a separate inverted mask. Export frames 0–95 for four seconds at 24 fps. Frame 96 repeats the first pose.

Reopen the original project, select **Tidal portal** and choose **Model exchange → Mask only**. Load `Lancet.proposal.json` and preview it. Choose **Frames** to see the silhouette a model can inspect. Choose **Adjust mask** to refine the arch against the full scene. [Try the same exchange from the CLI or MCP](docs/models.md#reshape-an-animated-mask).

```sh
node samples/vesper.js
node src/cli.js apng build/Vesper.genesis.json 0 95 > build/Vesper.apng
```

The generator writes both projects and the example proposal. CLI animation export requires the Prism worker. Masks have hard edges with antialiasing. **Project and SVG files can retain the complete masked artwork.** Share a flattened PNG when you only want someone to see the visible pixels.

### Export a transparent overlay

Open **Composition** and check **Transparent background** to save transparency with the project. The checkerboard shows where underlying footage will be visible. Uncheck it to restore your background color. Quick SVG and PNG exports follow the saved setting.

Use **Export → Export overlay** for a one-off export without changing the project. It starts with your selection or the whole composition. Pick any visible layer, a group, or the whole composition in **Artwork**.

- Isolated artwork exports on transparency at its position in the full canvas. A member keeps its parent motion, timing, mask and opacity. A group includes its visible members in paint order. Hidden artwork stays out. Locked artwork can be exported.
- Scrub or type a frame. Check the edges on a light or dark preview, or switch to checkerboard. These preview choices stay out of your file. A whole composition also supports **Solid** to export with its saved color.
- **SVG frame** saves full-size vectors and embedded image references. **PNG frame** supports full, half or quarter size. **Animated PNG** uses the first and last frame fields for its inclusive range. A moving object can leave fully transparent pixels behind.
- **Contact sheet** includes a checkerboard behind transparent compositions so you can inspect the edges. Scoped sheets retain their usual neutral backgrounds. **Selection as project** saves editable layers and inherits the composition background setting.

The CLI uses the same output options for `svg`, `png` and `apng`. Pass `--transparent` for the whole canvas, or `--isolate ID` for one layer or group. Only the composition background is omitted. An opaque rectangle covering the canvas remains artwork.

### Try the Wayfinder lower third

[Wayfinder](samples/wayfinder.js) is a four-second animated title with a translucent panel, a mountain emblem and an elevation chart. The project starts and ends clear. Try frame 48 to see the finished graphic. These commands generate the overlay and two finished scenes.

```sh
node samples/afterglow.js
node samples/wayfinder.js
node src/cli.js apng build/Sunset-Ridge.genesis.json 0 95 --isolate wayfinder > build/Wayfinder.apng
node src/cli.js svg build/Sunset-Ridge.genesis.json 48 --isolate wayfinder > build/Wayfinder.svg
node src/cli.js png build/Wayfinder.genesis.json 48 > build/Wayfinder.png
```

The source download also includes the generated projects in `samples/`. Open `Sunset-Ridge.genesis.json` and choose the **wayfinder** group for an isolated export, or open `Wayfinder.genesis.json` to work with the overlay alone. For the [Spanish translation](docs/models.md#localize-an-overlay), use the standalone overlay as the source.

### Paint and animate light

1. Select the solar disc in Phase Shift and open **Appearance → Gradient fill**. Shapes, paths and text also offer **Gradient stroke**. A new gradient stroke starts at four pixels when the width was zero.
2. Choose **Linear** or **Radial** and click **Fit to layer**. Drag either endpoint to shape the light, or drag the line to move both. The eye hides the guides. When the layer is outside the current frame, scrub to a visible frame or type local coordinates.
3. Click the ramp to add a stop. **+** uses the widest gap. Select a stop to adjust its hex color, opacity and position. Drag stops to slide them without crossing. **−** removes one. **Reverse** mirrors the ramp.
4. At frame 0 click **Add key**, scrub to frame 90 and drag the light. A new handle position makes a key automatically once animation is enabled. Change easing at a key to affect the interval after it. Colors and stop positions are shared across frames.
5. **Show original** compares at the same frame. **Apply gradient** commits the entire draft in one undo step. **Use solid** immediately replaces the paint and its handle animation with the selected opaque color. Cancel or Escape discards the draft.

Try [Afterglow](samples/afterglow.js), an editable alpine sunset with 205 layers. Run the generator from the repository root, or use the generated projects in the source download.

```sh
node samples/afterglow.js
```

Open `build/Afterglow.genesis.json` and select `glow` to move the halo. Try `shimmer` for the reflection. Export frames 0–95 at 24 fps for a four-second loop. Frame 96 repeats the first pose. To try the alternate lighting, open **Model exchange → Palette only**, search for `gradient`, choose **Select shown (20)**, then load `build/Blue-hour.proposal.json`. Preview the edits and adjust any of the 64 stop colors. The [model guide](docs/models.md#recolor-animated-gradients) explains the scope and CLI equivalent.

### Find a layer

Press `/` outside a text field to search. Try `filament` in [Pelagia](samples/pelagia.genesis.json) to narrow 89 layers to 15. Search matches names, IDs, wording, types and paint values. Each space-separated term must match somewhere on a layer. Use the filter icon to narrow by type, animation, lock or visibility. Animated includes timed layers, entrances, stroke reveals and keyframes.

- Enter selects an exact ID, then an exact name, then the first match in front-to-back order. Escape clears the search and filter. **Reveal selected layer** clears the filter and brings the selection into view.
- Filters change the layer list and timeline. They leave the canvas, stacking order, saved project and exports intact. The inspector still edits your selected layer even if it is outside the current filter.
- Opening **Model exchange** while filtering starts in **Choose layers** unless you selected a group controller. Check each layer you intend to share. No layer is checked automatically.

### Move and scale several animated layers

Use **Arrange layers** (the four arrows beside **Edit text**) to move an illustration or title as a unit. Select layers on the canvas or with checkboxes. **Select shown** adds every visible, unlocked match outside existing groups. Searching again preserves prior checks. **Review** shows the full set, including matches from earlier searches.

- Drag anywhere on the artwork to move the selection. With the preview focused, use the arrow keys to nudge by one pixel or Shift and an arrow for ten. Escape cancels a drag. Enter exact offsets in **Move X** and **Move Y**.
- Enter **Scale %** for a uniform resize. The ring marks the fixed pivot. **Selection** sets it to the selection center before this edit at the displayed frame. **Canvas** sets it to the canvas center. You can also enter exact pivot coordinates. Scaling happens first, then translation.
- **Center** places the selection center on the canvas center. **Fit** also resizes it to fit within 90% of the canvas dimensions, subject to scale limits. Both measure the displayed frame once. The dashed guide approximates geometric bounds, which can include empty space around text or rotated curves and exclude thick strokes. Layers absent at this frame still receive the transform. Scrub to check other poses.
- **Show original** compares the same frame without edits. **Apply layout** changes the base values and every existing position and scale key in one undo step. No parent layer is created. Each layer remains individually editable. Locked and hidden layers stay out of the selection.

To try the [Drift proposal](samples/drift.proposal.json), open the original [Pelagia](samples/pelagia.genesis.json), then **Arrange layers**. Choose the Path filter and click **Select shown**. Clear the Path filter, search for `bead`, and click **Select shown** again. **Review 39** should now list the jellyfish body, filaments and beads. Click **Load proposal**, choose Drift, and scrub to frame 24. This shifts and scales the jellyfish while the halo, sparks and lettering stay put.

**Save brief** exports the layout of the checked layers before your draft transform. Give it to your preferred model, then load its reply in the same window. **Save proposal** exports your current transform. Both use [Layout only](docs/models.md#move-an-animated-selection), which keeps animation tracks out of the brief. Visual previews can show the selected artwork.

### Animate an illustration as a group

1. Open **Arrange layers** in Phase Shift. Check the solar disc, orbital field and aperture. Choose **Selection** to set their common pivot, then **Create group**. Any draft offset and scale become properties of the new controller. Member keys and paint order stay intact.
2. Name the controller and press **Keyframe** at frame 0. Go to frame 90 and change Rotation to 40°. Set it back to 0° at frame 180. Play the result. The orbit still has its own spin.
3. Drag a member with the controller selected to move the group. Alt-click a member to select its group. **Fold members** hides their rows in Layers and the timeline. Search looks inside folded groups. **Select a member** jumps to one part. Transform fields now show local values, and the canvas and pen account for the group pose.
4. **Release from group** drops group motion for one member. **Ungroup** drops it for everyone. Both keep any local edits you made. Undo restores the controller. Release a member before deleting it. Duplicating a member keeps its copy in the group.

Groups have one level. Their opacity and fades apply separately to each member, so overlapping shapes can show through each other during a fade. Locks protect the local properties of each layer independently. A parent transform still moves a locked child.

Try **Undertow** in the downloadable samples or generate it with `node samples/undertow.js`. It adds one controller to the 39 moving parts of Pelagia. Play frames 0–95 for a loop at 24 fps. Frame 96 closes the pose. Try [a model-directed variation](docs/models.md#animate-a-group) with the supplied Tide proposal.

```sh
node src/cli.js group samples/phase.genesis.json rotor sun,orbit,core 833 438 > build/Rotor.genesis.json
node src/cli.js ungroup build/Rotor.genesis.json rotor > build/Released.genesis.json
```

### Reuse artwork across projects

**Export → Selection as project** saves a group or an ungrouped layer as an editable Genesis file. Select the parent first if you are editing a member. The export includes canvas settings, timing, animation and referenced PNGs. It leaves out unrelated layers and unused images. Unhide all the artwork you want to include before exporting.

1. Open **Pond** from the sample download. Choose **Insert from project** beside Open in the header. Pick **Koi**. You can also select an ordinary project with many groups and layers, then choose the artwork in the dialog.
2. Set the start frame or leave it at the playhead. Use **Center origin** and set Scale to 145%. Drag the preview to reposition the copy. The X and Y fields set the base position. Animated offsets continue to move relative to that position. The scale factor also scales the distance traveled.
3. Scrub the preview and check **Solo** to isolate the imported artwork on gray. **Keep seconds** rounds source timestamps to the closest destination frames. **Keep frames** preserves the frame numbers and changes the speed if the frame rates differ.
4. Check the output ID and frame range. **Insert artwork** adds an independent copy above the current layers and extends the project if needed. Existing layers with no explicit end continue through the extension. Undo restores the previous project and playhead. Use **Duplicate** on a group to make another copy within the same document.

Try the finished **Marigold** sample. Filter Layers by **Group** to find the four koi. Each has a shared controller, 31 individual layers and its own swimming motion. Pick **Koi 02** and open **Model exchange** to work on the gold fish alone. The animation loops across frames 0–119. Frame 120 matches frame 0.

Generate the examples locally after building the editor. The source fish uses 24 fps and the pond uses 30 fps. The following example puts one fish in the center of the pond.

```sh
node samples/pond.js
node src/cli.js insert build/Pond.genesis.json build/Koi.genesis.json koi --x 600 --y 400 --scale 1.45 > build/One.genesis.json
node src/cli.js extract build/Marigold.genesis.json koi_2 > build/Gold.genesis.json
```

The CLI starts at frame zero by default. Pass `--start 15` for a later start and `--keep-frames` to skip rate conversion. Negative coordinates can use `--x=-30`. See [transfer rules](docs/format.md#reusing-artwork) and the [palette example](docs/models.md#edit-one-copy).

### Draw and animate a path

Open [High Pass](samples/high-pass.genesis.json), press Space and watch the yellow trail draw itself across the mountains. Pause at frame 92. Select **Switchbacks → Edit path** to reshape the trail, or use the pen icon in Layers to draw your own path.

- Click for a corner. Press and drag to create a curved anchor with two mirrored handles. Select a square anchor to move it or enter X and Y. Drag a round handle to change just one tangent. Hold Shift while dragging it to mirror the opposite handle.
- **Smooth** creates handles from the neighboring anchors. **Corner** removes both handles. **Split after** inserts a point halfway through the selected segment’s parameter range and preserves its geometry. **Delete** removes the selected point. Use **Close path** to connect the last point to the first. Open it again to append points.
- **Fit points** includes off-canvas handles. The pen shows the full path above the rest of the artwork, even on a frame where the layer is hidden or only partly drawn. The blue guide and editing handles are excluded from exports.
- Use the dialog’s undo and redo controls while editing. Escape cancels a drag, or closes the dialog when idle. **Apply path** commits the batch in one undo step. Existing path coordinates are local to the layer. A new path starts in canvas coordinates and Genesis centers its origin on the anchor bounds when you apply.
- Set **Stroke**, **Stroke width** and optionally **Fill** in Appearance. Set **Draw frames** to a positive number to reveal the stroke starting at the layer’s first source frame. For instance, 48 intervals at 24 fps take two seconds. **Draw easing** controls the speed. A value of zero for Draw frames shows the full stroke immediately. Fills stay visible throughout the reveal.

For a model-assisted edit, reopen the original High Pass file, select **Switchbacks**, and choose **Model exchange → Selected layer**. Load [Detour](samples/detour.proposal.json) and preview it at frame 92. **Adjust path** lets you refine the proposal before accepting it. The [model guide](docs/models.md#edit-a-curve) explains the point format. Try the same change with the CLI after building Genesis.

```sh
node src/cli.js brief samples/high-pass.genesis.json route
node src/cli.js apply samples/high-pass.genesis.json samples/detour.proposal.json route > build/Detour.genesis.json
node src/cli.js svg build/Detour.genesis.json 92 > build/Detour.svg
```

### Animate individual points

Open [Pelagia](samples/pelagia.genesis.json) and press Space. Watch the jellyfish contract and the wave travel down its filaments. Frame 96 matches frame 0. Export frames 0 through 95 for a four-second loop without a repeated endpoint. Pause at frame 30, select **Filament 12 → Edit path → Point 5**, then turn on **Onion skin**. The dashed coral and blue contours show the previous and next keyed poses against the current layer transform.

- To animate a static point, select it and click **Key point** at the starting frame. Scrub to another frame, then drag the anchor or a handle. Genesis adds a key for the new pose. You can also enter exact X and Y values. Unkeyed points stay static when edited.
- The pen’s arrows jump between keys for the selected point. Set the outgoing easing at a key, or click **Remove key**. Removing the last key restores the point’s original static position and handles.
- **Apply path** moves the main playhead to the edited frame. Click a timeline diamond to move, copy or delete one point’s key or every key at that frame. The toolbar **Keyframe** button preserves point animation when recording transforms.
- While any point is animated, the number of anchors stays fixed. **Freeze points** keeps the current contour and clears all point keys on the path. You can then add, split and delete anchors again. Layer motion and stroke reveals survive. Use the pen’s Undo button to reverse a freeze.

For a model-assisted variation, open the original Pelagia, select **Filament 12** and choose **Model exchange → Selected layer**. Load [Current](samples/current.proposal.json), preview at frame 24 and choose **Adjust path**. See [Animate one point](docs/models.md#animate-one-point) for the model prompt and CLI steps.

### Animate a multiline title

Open [Open Studios](samples/open-studios.genesis.json) and press Space. The two headline lines arrive seven frames apart. Select **Event title** from Layers and click **Frame 22** in **Line entrance** to see both in place.

- In **Text**, press Shift + Enter to start a line. Press Enter or leave the field to commit. Escape cancels your draft. Breaks are explicit, so switching renderers won’t reflow the title. System fonts can change its width.
- **Align** places each line against the layer’s X coordinate. Y sets the first baseline. **Line height** multiplies the font size. For example, 100 px type at 0.9 advances by 90 px per line.
- Click **Add** beside **Line entrance** to animate a text layer. **Duration** sets how many frame intervals each line takes to fade in. **Stagger** delays each successive line. **Rise px** controls how far it travels up to the baseline. Use zero for a fade or a negative value to move down.
- On an unsplit layer, trimming the start restarts the entrance there. Its handles stop before the trim would cut off the last entrance. The frame button jumps to the end of the effect. Use **Remove** to return to static lines and keep all layer keyframes.

For a second treatment, open the original file and select **Event title**. In **Model exchange** keep the selected layer scope and load [Night Shift](samples/night-shift.proposal.json). Preview at frames 7, 14 and 28. The replacement aligns to the right and slides down. Apply and undo to compare, or discard it. The [model guide](docs/models.md#rewrite-an-animated-headline) includes an equivalent prompt.

### Change wording across a project

Choose **Edit text** next to Layers. Every unlocked text layer with visibility enabled gets a field, even when its animation is outside the current frame. Edit captions, dates and headlines together. Keep each field’s line count intact so every line retains its entrance. Use the Inspector for a layout change.

- Click the frame beside a field to see it after its entrance. Scrub the preview to check the rest of the animation. This leaves the main playhead in place. **Show original** compares the same frame in the full composition.
- The preview warns when a changed text layer’s bounds appear to cross the current frame edge. Check for overlaps and try other frames yourself. Fonts, strokes and rotation can affect the estimate.
- **Apply edits** commits up to 128 changed fields in one undo step. Closing the dialog discards the draft. **Save proposal** downloads a JSON file containing only the changed text, layer IDs and a revision digest. The project stays untouched. Give the reviewer the original document and the list of IDs shown after downloading.

### Try a translation

1. Open [Open Studios](samples/open-studios.genesis.json) and go to frame 22. In **Model exchange** select **Text only**. Click **Select all**, then uncheck `number`. This leaves `title`, `date`, `hours`, `venue` and `series`.
2. Load [Taller Abierto](samples/taller-abierto.proposal.json) and choose **Preview edits**. **Frames** shows the selected lettering on gray. The main canvas shows the whole poster.
3. Choose **Adjust text**, refine a phrase, and apply. This keeps the original artwork, positions, type settings and motion. A single Undo restores the English version. Closing **Adjust text** returns to the proposal without applying your corrections.

To request another translation, use the [text-only model workflow](docs/models.md#translate-selected-text). For a terminal review, use the same comma-separated IDs for both commands. The ID order is flexible.

```sh
node src/cli.js brief samples/open-studios.genesis.json --text series,date,venue,hours,title
node src/cli.js apply samples/open-studios.genesis.json samples/taller-abierto.proposal.json --text series,date,venue,hours,title > build/Taller-Abierto.genesis.json
```

### Recover work after closing a tab

1. Click the clock with the circular arrow next to **Save**, then **Turn on**. This keeps one local snapshot for the open project. Each new or opened document starts with recovery off, even when titles match.
2. Edit as usual. An amber dot means a write is pending. Green means the last edit finished writing. Genesis waits for a short break in editing and also tries to flush pending edits when you switch projects or hide the tab. A sudden interruption can lose recent changes.
3. Reopen Genesis at the same address in the same browser profile. Click the recovery icon to see copies. Some browsers show a blue dot when copies are available. **Restore** resumes updates and restores the selection and frame from the last recorded edit. **Download** saves a project file without changing your open work.
4. **Pause** keeps the last copy. **Resume** updates it from the current project. **Delete** removes that browser copy and stops its updates. You can still save the open project.

A red dot means updates stopped. Use **Save** to download your work. If another tab has changed or deleted your copy, **Turn on** creates a separate one. A storage failure leaves the last successfully written copy intact if the browser retains the data.

Recovery includes applied edits, undo and redo results, hidden layers and full embedded PNGs. The undo history, unfinished drags and proposals under review stay out of the snapshot. Restored projects count as unsaved until you use **Save**.

Copies live in IndexedDB. Other pages on the same origin and people using your browser profile may access them. Clearing site data, closing a private browsing session or browser storage eviction can remove them. Support for local HTML files varies by browser. Use the [loopback server](#build) at a consistent address if needed, and keep downloaded files for long-term storage.

### Retime animation

Open [Form in Motion](samples/form-in-motion.genesis.json). Choose **Retime** beside Keyframe on the timeline. The three shots each last 48 frames. The strip below the preview shows a thumbnail for each interval and its length in frames.

- Drag a green divider to change when a shot begins, or type the original and new frame numbers. Try moving frame 48 to 33 and frame 96 to 78. This gives the final word 66 frames and keeps the running time at six seconds.
- Use **Output frames** or a speed preset to resize the composition. At 24 fps, 96 frames play for four seconds. **1×** restores the original length. **Reset** restores the original markers too.
- Click the strip to seek. **Add marker** uses the playhead when possible, or the midpoint of an available interval. **Use cuts** starts over from layer boundaries. Use the play button and **Show original** to compare. Each version plays at its own length. **Cancel** leaves the project alone. **Apply timing** commits one undo step.

Choose **Retime layer** or **Retime group** under Layer timing to move events within the existing project length. A group includes all its members. For a set of layers, use **Model exchange → Timing only**, check the artwork and choose **Retime selected**. This also works entirely offline. **Save proposal** exports the marker pairs for later review in the same scope. See [Timing only](docs/models.md#retime-an-edit).

Timing changes move existing keys, cuts, fades, line entrances and path reveals. A marker in the middle of a long motion with no intervening keys can have no effect. Add a key at the pose you want to move first. If two keys would collide or a shot would disappear, give the interval more frames. Composition edits include hidden artwork and stop if they would change locked timing data. Check [timing rules](docs/format.md#retiming-an-animation) for rounding details.

```sh
node src/cli.js pace samples/form-in-motion.genesis.json 96 > build/Quick.genesis.json
node src/cli.js pace samples/form-in-motion.genesis.json 144 48:33 96:78 > build/Syncopation.genesis.json
```

### Adjust timing

Enter an exact zero-based frame beside the clock and press Enter. The chevrons or `[` and `]` jump between keyframes on the selected layer. If it has no keys, they navigate the whole composition.

Each diamond represents all the keys on that layer at that frame. Drag the diamond to move them together. Hold Shift when you start dragging to copy them. Press Escape to cancel a drag. A red diamond means a property already has a key at the destination. Releasing it leaves the original keys intact.

Click a diamond, or go to the frame and use **Motion → Edit keys**, to move, copy or delete a single property or the whole group. Each edit takes one undo step. Locked layers and proposal previews allow seeking only. For a slow start or gentle stop, choose `ease-in` or `ease-out` on the key that starts a segment. Choose `smooth` to ease both ends.

### Split a layer at the playhead

Select an unlocked layer and move the playhead inside its range. Press **S** or choose **Split** in the timeline. The current frame starts the second piece. Genesis selects it so you can immediately change its text, replace its image or edit its keys. Undo reverses the split in one step.

- Both pieces retain the original animation, even mid-fade or partway through a stroke reveal, line entrance or reversed sequence. Both reference the same media until you replace one. The composition’s audio and guides stay in place.
- A hollow diamond marks a key outside the visible range. Those keys still affect interpolation. Drag a bar edge to reveal hidden frames. Moving an entire bar moves every key and stops at the composition boundary.
- Split a member inside an unlocked group to keep both pieces under the original controller. Splitting the controller itself is unavailable. Each piece counts toward layer, path, sequence and key limits.

**Try Two Hours.** Open `Last-Light.genesis.json`, select Ridgeline and split at frame 48. Split the selected piece again at 84. Select the middle piece, choose **Replace image** and open `Blue-hour.png`. The palette switches for 36 frames without interrupting the pan. Choose **Export → Contact sheet → Cuts** to check frames 47, 48, 83 and 84.

To try a model edit, open the supplied `Dusk.genesis.json` and choose **Model exchange → Entire document**. Load `Dusk.proposal.json`, preview and apply. The reply splits the clock text twice and changes the time during the blue shot. This produces `Two-Hours.genesis.json`. For a selected-layer handoff, make the splits yourself before requesting changes to the middle piece. See [scope and review](docs/models.md#review-a-cut).

After generating [Last Light](#pan-and-zoom-inside-a-frame), reproduce the files with `node samples/dusk.js`. These commands recreate the intermediate and final projects from the source artwork. Omit the final argument to `split` for an automatic ID.

```sh
node src/cli.js split build/Last-Light.genesis.json image1 48 dusk |
  node src/cli.js split - dusk 84 return > build/Ridge-cuts.genesis.json
node src/cli.js import build/Ridge-cuts.genesis.json build/Blue-hour.png dusk > build/Dusk.genesis.json
node src/cli.js apply build/Dusk.genesis.json build/Dusk.proposal.json > build/Two-Hours.genesis.json
node src/cli.js sheet build/Two-Hours.genesis.json --cuts > build/Two-Hours-sheet.png
node src/cli.js mp4 build/Two-Hours.genesis.json --silent > build/Two-Hours.mp4
```

### Roll a cut

Open `Two-Hours.genesis.json` from the split example. Press **R** or choose **Roll**. Genesis finds the cut closest to the playhead and checks all eligible layers on both sides. Keep the clock and image checked together so they switch at the same instant. Uncheck a layer to leave its timing alone.

1. Choose the cut at 48. Drag the divider to 32 or type **32** and press Enter. Check the full composition at frames 31 and 32. The dashed line marks the original cut.
2. Choose **Play cut** to loop up to a second on each side. If the project has a recording, you can hear the change against the soundtrack and see its waveform. Click a numbered guide to place the cut there. Use **Show original** to compare.
3. Choose **Apply cut**. Press **R** again, choose the cut at 84 and move it to 96. The blue shot now lasts 64 frames instead of 36. The camera keeps moving and the film still lasts five seconds. Each cut takes one undo step.

Keep at least one frame per layer and one checked layer per side. A group boundary or the available source frames for a fade, reveal, entrance or sequence can restrict the draggable range. [Roll with a model](docs/models.md#move-a-cut-with-your-model) to try the same edits with just frame numbers and layer IDs.

Run `node samples/roll.js` after the split example to generate both briefs, replies and project files. To reproduce the result directly, pass the original cut, new first incoming frame, outgoing IDs and incoming IDs.

```sh
node src/cli.js roll build/Two-Hours.genesis.json 48 32 time,image1 later,dusk > build/roll-first.json
node src/cli.js roll build/roll-first.json 84 96 later,dusk earlier,return > build/roll-final.json
node src/cli.js mp4 build/roll-final.json --silent > build/Longer-Dusk.mp4
```

### Trim or move a layer

Open [Form in Motion](samples/form-in-motion.genesis.json) for a six-second title sequence with cuts at frames 48 and 96. Pause on frame 70 and select the word **IN**. The colored bar shows the layer’s visible range. A diamond underneath marks a transform key.

- Drag the ends of the bar to trim the layer. Existing keys stay at their original times, so extending the bar restores the motion.
- Drag the middle of a movable bar to shift the layer and every key together. Movement stops at the composition edges, including when a key outside the trimmed range reaches an edge. Escape cancels a drag.
- Under **Layer timing**, enter exact start and end frames or press **Start here** or **End here** at the playhead. Both endpoints are included. A single-frame layer has matching endpoints. **Reset** restores the full duration and clears fades.
- Fade in and out lengths count frame intervals. A fade in of 6 starting at frame 12 goes from transparent at frame 12 to full layer opacity at frame 18. Fades multiply the animated opacity. Their combined duration must leave at least one source frame at full strength. A split piece can show only part of a fade.
- If a layer is outside its range, select it from Layers. The timeline shows the current selection and layers with timing or animation.

### Review several frames at once

Choose **Export → Contact sheet** to save a flattened PNG of the composition. The default samples up to nine evenly spaced frames, including both ends. Enter 1–12 increasing frame numbers separated by commas, or choose **Keyframes** when the visible layers have 1–12 distinct key times. Choose **Cuts** to inspect adjacent frames on either side of the visible layers’ start and end boundaries. The preset is available when the result fits in 1–12 frames. Each tile shows its zero-based frame number and elapsed seconds. The export leaves the playhead and document untouched.

To share a visual reference with a model, open **Model exchange → Contact sheet**. This follows the same scope as the brief. A selected-layer sheet includes only that layer on gray and uses a generic filename. During proposal review, **Frames** switches between the original and proposed motion at matching times. Check the scope above the sheet before sharing it. A contact sheet can miss changes between samples, so play the loop as well.

### Try the Print Run template

Open `Print-Run.genesis.json` from the sample download. Select **Artwork**, choose **Replace image**, and press Space. The new print fans out from five colored sheets on a four-second loop. Set Fit to `contain` to see all of a portrait or landscape source. The initial `cover` setting crops to 4∶3.

To recreate the sample after building the native worker, run `node samples/print-run.js`. It renders Phase Shift, imports that PNG through Prism and adds offset translation and rotation keys for each sheet. Run `node src/cli.js apng build/Print-Run.genesis.json > build/Print-Run.apng` to render the loop.

## Bring your own model

If your client supports MCP, [connect the local Genesis server](docs/models.md). A model can inspect a single layer, render proposed edits and leave a file for you to review. You can also use any chat client directly.

1. Select an unlocked layer. Open **Model exchange**. Check the scope before copying. A selected-layer brief includes that layer and composition geometry and timing. A text-only brief includes the chosen IDs, wording, canvas dimensions, frame count and frame rate. A whole-document brief includes hidden and locked layers. Briefs omit embedded PNG data. Rendered previews can show artwork. The page sends nothing by itself.
2. Use **Copy brief** or the download button beside it to save a JSON file for a model you trust. Add a request such as “Make the solar disc blue and pulse twice over this loop.” Keep private instructions and credentials out of the document.
3. Paste the JSON reply back into Genesis and preview the change. Play the animation, compare the original, then discard or apply. **Try example** generates a local proposal to exercise this workflow without a model.

A reply contains a base digest and an ordered list of operations. The caller chooses the scope independently. An edit fails if the content or scope has changed. A selected-layer edit can set properties, replace individual path points and edit keyframes on that layer. Whole-document edits can also add, remove and reorder. Locked layers cannot be directly modified by a proposal. Other layers can still obscure them. These controls apply to the proposal interface, not to programs with write access to the source file.

### Ask for a revision

Open **Review edits → Notes** on a proposal from any model. Add a comment at a frame or mark an inclusive [loop](#loop-a-cut-with-sound) and choose **Loop** to comment on the whole range. Click a note's frame label to jump back to it. Blue bars on the waveform mark the notes.

- **Save notes** writes just the comments, bounds and two digests. Keep this file alongside the proposal. To resume later, open the same project, scope and proposal and choose **Load notes**. If you checked a subset, save that selection with **Save proposal** too.
- **Save model request** builds one JSON file with your notes, the original scoped brief and the checked proposal. Review its contents before giving it to a model. Genesis does not contact a provider.
- **Load revision** checks a complete replacement reply against the original project and scope. Wipe between the reviewed version on the left and the revision on the right. Play the same range or jump between notes. Expand **Revised operations** to inspect every edit. The reply can change other frames within the authorized scope. **Apply revision** commits the whole replacement in one undo step. Escape returns to the notes.

Try [Night Crossing's two example comments and revised timing](docs/models.md#request-and-check-a-revision) without an account. Notes live in memory while the proposal stays open. Save them before applying edits, discarding the proposal or closing the page.

### Keep part of a proposal

The [Pulse proposal](samples/pulse.proposal.json) changes the color and animation of the solar disc in Phase Shift. To keep the original orange with the new motion, load the unmodified sample and select **Solar disc**.

1. In **Model exchange**, leave **Selected layer** active. Load Pulse, preview it, then choose **Review edits**.
2. Go to frame 45. In **Wipe**, drag across the artwork or focus the divider and use the arrow keys. The original stays on the left. **Difference** shows matching screen colors in black. Use **Original** and **Selection** to see either side full size.
3. Uncheck **sun · fill**. Leave **sun · scale track** checked. Play the loop. The arrows next to the frame number jump between frames referenced by the selected edits. Expand an edit number to see its proposed data.
4. **Save proposal** downloads your selection against the original project and scope. **Apply selected** commits it as one undo step. **Back** returns to the full preview and discards the checkbox choices.

Review edits always shows the full composition locally. For a scoped image to send to a model, use **Frames** in the main review bar or [render a scoped difference](docs/models.md#compare-changed-pixels). With transparency the browser compares colors over a checkerboard, so use the native comparison to check alpha changes precisely.

To try this from the command line, use one-based edit numbers from `review`. The `pick` command writes a proposal. Pass that file to `apply` to make a project.

```sh
file=samples/phase.genesis.json
reply=samples/pulse.proposal.json
node src/cli.js review "$file" "$reply" sun
node src/cli.js pick "$file" "$reply" 2 sun > build/Motion-only.proposal.json
node src/cli.js apply "$file" build/Motion-only.proposal.json sun > build/Motion-only.genesis.json
node samples/review.js
```

The generator also makes `build/Review.genesis.json`, an editable three-panel comparison of the original, the full proposal and the selected motion. Play frames 0–179 at 30 fps. Frame 180 repeats the first pose.

The editor groups explicit key edits on each track. You can pick fields from a multi-field `set`. A complete replacement of `tracks` stays together. If an edit needs another one, Genesis blocks saving or applying the incomplete selection. See the [selection rules](docs/format.md#partial-review).

### Recolor a design with a small brief

Open [Pelagia](samples/pelagia.genesis.json) and choose **Model exchange → Palette only**. Check `bell`, `mantle` and `rim`. Search for each ID in turn. Click **Review 3** to see the checked layers together, then **Load proposal** from [Lagoon](samples/lagoon.proposal.json). Preview it at frame 24.

The small circles in each row restore the original or suggested color. Use the square picker or type a six-digit hex value with a leading `#` for your own choice. Scroll through the rows to see every color. **Swatches** shows the palette in isolation. **Show original** compares the full artwork. Apply the adjusted proposal in one undo step or discard it.

The palette brief shares only IDs and existing fill and stroke colors, along with the editing instructions and revision digest. For these three layers the CLI brief is about 1 KiB. The [model guide](docs/models.md#share-a-palette) includes a prompt and the CLI commands.

### Coordinate edits across several layers

Open Phase Shift. Choose **Model exchange → Choose layers** and check `sun` and `orbit`. Load [Eclipse](samples/eclipse.proposal.json) and preview at frames 0, 90 and 180. This changes the disc color, the orbital lines and their rotation. The model receives the chosen layers and their motion. The surrounding typography and aperture stay private. See [Choose several layers](docs/models.md#choose-several-layers).

### Try an example proposal

Open the unmodified Phase Shift sample and select **Solar disc**. In **Model exchange**, keep **Selected layer**, then **Load proposal** from [pulse.proposal.json](samples/pulse.proposal.json). Preview, play and compare before accepting. The proposal turns the disc blue and animates two pulses using the same operations available to your model. Applying it a second time fails the revision check. You can also run it from the terminal.

```sh
node src/cli.js apply samples/phase.genesis.json samples/pulse.proposal.json sun > build/Pulse.genesis.json
```

## Build

Use Node 22 or newer. The standalone editor and the motion module in the source download are prebuilt. You can run `npm ci` and `npm run bundle` to change the web editor without compiling Omega.

To rebuild from Omega source, use the two fixes in `Omega-Genesis.patch` from the download. They apply to CathedralOS/Omega at `1b17fcf054f85fc3d31b25a53cb6cbb7a7ff0e9f`. Start in Genesis with a clean, isolated Omega worktree at that revision. The example assumes the worktree is at `../Omega`. Skip the patch commands if your compiler already has both fixes.

```sh
git -C ../Omega apply --check ../Genesis/Omega-Genesis.patch
git -C ../Omega apply ../Genesis/Omega-Genesis.patch
(cd ../Omega && cargo build --locked --release -p omega)
```

The optional `Omega-Psi.patch` in the download fixes two additional interpreter bugs found during verification. It keeps a claimed byte buffer alive across control transfers and recognizes the declared WASI clock services. If you need those fixes, apply that patch after `Omega-Genesis.patch` and before building Omega. [Integration notes](docs/omega-git.md) list the regression tests.

The motion worker handles partial input, reads 12-byte motion records and processes PCM in blocks of up to 4096 bytes. Older WASI backends can silently drop bytes during multi-byte loads and stores. The build checks a fractional animation value, a frame-rate conversion, a short PCM fade and passage boundaries before replacing the installed module. Set `OMEGA` to an absolute executable path to override the compiler for all builds.

```sh
export PATH="$PWD/../Omega/target/release:$PATH"
export OMEGA_LIBRARY_ROOT="$PWD/../Omega/source/library"
npm ci
npm run build
npm test
CHROMIUM=/usr/bin/chromium npm run test:editor
npm run start:layers
```

The build writes `build/Layers.html`. The optional development server serves just that page on loopback port 4173. Reload the page after rebuilding. The editor test starts its own ephemeral server. Run `npm run build` after updating the motion worker. Older modules cannot process PCM requests. Motion compiles to WASI from `motion/` and runs with only in-memory input and output. Browser PNG uses canvas. The CLI PNG pipeline requires the additional native build below.

## Headless use

```sh
node src/cli.js validate samples/phase.genesis.json
node src/cli.js brief samples/phase.genesis.json sun > build/brief.json
node -p 'JSON.stringify(require("./build/brief.json").exampleReply)' > build/reply.json
node src/cli.js apply samples/phase.genesis.json build/reply.json sun > build/edited.json
node src/cli.js inspect build/edited.json 45
node src/cli.js apply samples/open-studios.genesis.json samples/night-shift.proposal.json title > build/Night-Shift.genesis.json
node src/cli.js inspect build/Night-Shift.genesis.json 14
node src/cli.js svg build/edited.json 45 > build/edited.svg
```

Use the same layer ID or the same `--mask`, `--group`, `--timing`, `--layers`, `--layout`, `--palette` or `--text` selection on brief and apply. Omit the scope from both for a whole composition. Substitute `-` for one input to use stdin. Commands write results to stdout and JSON errors to stderr. Write to a fresh file to preserve your original. See [document and operation format](docs/format.md).

### Artwork

With the native worker built, place a JPEG or PNG over a composition or replace the pixels on an existing unlocked image layer.

```sh
node src/cli.js import samples/phase.genesis.json photo.jpg > build/placed.json
node src/cli.js import build/placed.json replacement.png image1 > build/revised.json
node src/cli.js png build/revised.json 0 > build/revised.png
```

Use still images up to 4096 × 4096 and 8 MiB each.

- **JPEG** accepts 8-bit grayscale and three-channel baseline or progressive photographs. The CLI uses Prism, and the editor uses the browser decoder. Both apply camera rotation and mirroring and save the resulting pixels as a PNG. The original filename, EXIF, comments and profiles are discarded. Decoder rounding and chroma upsampling can differ. To keep exactly the same pixels between environments, import once and share the saved project. Resize the photo before import if the normalized PNG exceeds 8 MiB.
- **PNG** accepts non-interlaced 8-bit RGB or RGBA. Use RGBA for transparency. The CLI decodes and re-encodes scanlines through Prism. The browser checks inflated scanlines and keeps their compressed data. Both discard ancillary chunks including color profiles, so convert your artwork to sRGB first.

Imported data must fit the [project limits](docs/format.md#images). The saved project contains full PNGs, including hidden layers. A frame SVG embeds the complete source of every visible image, even areas outside a crop. **Share a flattened PNG if you only want to share visible pixels.**

## Omega and Prism

Genesis follows [Omega #29279](https://github.com/CathedralOS/Omega/issues/29279) for local matches and terminal transitions. See [dispatch conventions, tests and the Prism upgrade check](docs/omega-git.md#local-work-and-terminal-dispatch) before changing the compiler or package pins.

Genesis uses the PNG, JPEG, WAV, frame and DSP packages from CathedralOS/omega-prism. The four Git dependencies in `native/build.omg` and two in `wave/build.omg` share a pin and overlap with Prism's own relative dependencies. The [Git integration notes](docs/omega-git.md) describe how to exercise all five Git selections in both orders with `npm run build:git-local -- --combined`.

**Local Git integration** uses an authorized checkout or archive. On a POSIX host, `build:git-local` verifies the five Git tree IDs and copies the unchanged packages into a temporary repository. It adds a workspace declaration to that copy, commits it locally and pins the temporary client to that new commit. Omega fetches via Git upload-pack on the same machine using its own integration test transport. The build checks that all five named packages share one workspace in Omega’s v1 cache. It then disconnects the repository, rebuilds both workers with `--offline` in fresh output directories and compares sample frames, decoded photos and WAV files. Both builds must pass before activation. The temporary cache and repo are disposable.

**Direct upstream integration** runs with `npm run build:native` and no overrides. This remains blocked here. Git HTTPS could not authenticate to the private repository, and the pinned upstream snapshot lacks a root workspace declaration for named selection. The integration test only modifies its temporary copy. For offline path builds use `PRISM_ROOT="$snapshot" npm run build:native`. This also checks the five pinned Git trees and stages manifests under build.

For example, with GitHub CLI read access, start in the Genesis directory and run the following.

```sh
mkdir -p build
snapshot=$(mktemp -d "$PWD/build/prism.XXXXXXXX")
gh api repos/CathedralOS/omega-prism/tarball/aecc62c38a638a5735795f4fab17d1e0511ffce8 > "$snapshot/source.tar.gz"
tar -xzf "$snapshot/source.tar.gz" --strip-components=1 -C "$snapshot"
PRISM_ROOT="$snapshot" npm run build:git-local
npm run test:native  # requires FFmpeg for independent APNG decoding
node src/cli.js png samples/phase.genesis.json 45 > build/frame.png
node src/cli.js sheet samples/phase.genesis.json > build/contact.png
node src/cli.js sheet samples/open-studios.genesis.json --text title,venue 7 22 45 > build/lettering.png
node src/cli.js sheet samples/form-in-motion.genesis.json --cuts > build/cuts.png
node src/cli.js apng samples/form-in-motion.genesis.json > build/titles.apng
node src/cli.js sheet samples/open-studios.genesis.json 0 4 10 14 22 45 > build/Open-Studios-sheet.png
node src/cli.js apng samples/open-studios.genesis.json > build/Open-Studios.apng
node src/cli.js sheet samples/high-pass.genesis.json --layer route 0 24 40 54 72 92 > build/High-Pass-route.png
node src/cli.js apng samples/high-pass.genesis.json > build/High-Pass.apng
node src/cli.js sheet samples/phase.genesis.json --layer sun 0 45 90 135 180 > build/sun.png
node src/cli.js apng samples/phase.genesis.json 15 74 > build/two-seconds.apng
node src/cli.js apng samples/phase.genesis.json > build/loop.apng
```

Verified on x86-64 Linux with AVX2 and PCLMULQDQ. The CLI rasterizes the SVG with resvg, then sends width, height and RGBA8 bytes to a native Omega process. The process checks framing and dimensions, allocates page-backed buffers, converts premultiplied RGBA to straight alpha in place, and encodes with Prism. Rebuild the worker when upgrading to transparent export support. Its entry has no filesystem or network authority. The native suite independently decodes PNG output and compares pixels. Font availability can change text metrics across machines.

### Contact sheets from the CLI

Use `sheet FILE [--layer ID | --mask ID | --group ID | --timing ID,ID | --layers ID,ID | --layout ID,ID | --palette ID,ID | --text ID,ID] [--cuts | FRAME ...]` with the native worker. Omitting frame numbers uses the same even spacing as the editor. Use `--cuts` to inspect up to twelve frames at visibility boundaries. `--layer` requires an unlocked layer. Each tile is rasterized separately at thumbnail size, so artwork outside the composition cannot cross into another tile. The final PNG is encoded through Prism. Full-size frame exports remain available for inspecting fine detail.

### Animation export

The CLI accepts either both frame numbers or neither. It streams encoded frames to stdout, so use a fresh output file and check the exit code before keeping it. A late failure can leave a partial stream. The browser and CLI both use Genesis's APNG muxer. It verifies each still image, reuses the compressed pixel data, and assigns a delay of 1/fps to each frame. This keeps timing independent of rendering speed. The first frame is also visible in static PNG viewers. Some viewers clamp very short delays.

Prism's APNG packet interface at this pin takes up to 32 KiB of filtered pixels. For larger compositions the native worker uses Prism's PNG scanline and DEFLATE APIs. The browser gets its compressed pixels from Canvas and can export offline without the native worker. Both paths render full frames. They may rasterize fonts differently.

## Source map

- `motion/phrase.omg` detects sound and quiet gaps. `web/trim.js` selects source passages and auditions raw PCM. `src/guides.js` converts local samples to timing guides. `web/guides.js` manages the list, waveform and sharing controls.
- `wave/` contains the Prism WAV worker. `motion/pcm.omg` applies gain and fades to PCM16 samples. `src/mix.js` validates private mix replies. `src/audio.js` validates recordings and renders audio. `web/audio.js` and `web/sound.js` handle placement, playback and waveforms.

- `src/table.js` reads and writes variant tables. `web/table.js` manages editable cells, previews and block paste.
- `web/proof.js` compares template rows, measures text and saves selections and feedback. `src/sheet.js` arranges the proof grid for the CLI and browser.
- `src/template.js` defines reusable fields, scoped briefs and batch validation. `web/template.js` previews variants and exports projects and stills.
- `motion/sequence.omg` samples playback. `src/sequence.js` places media, `src/frames.js` streams ZIPs and `web/sequence.js` previews import.
- `src/captions.js` parses subtitles, uses the Omega rate converter and builds timed layers. `web/captions.js` edits tracks and opens scoped translation.
- `src/reframe.js` validates placements and transforms animation tracks. `web/reframe.js` previews crops and saves plans or editable copies.
- `src/review.js` validates partial proposals. `web/review.js` compares the two animations. `native/difference.omg` compares premultiplied frames before Prism encoding.
- `src/mask.js` builds local outlines, clip paths and silhouette previews. `web/mask.js` handles presets and edits to the whole contour.
- `src/output.js` builds isolated render views and keeps inherited group motion. `web/export.js` handles browser previews and downloads. `native/alpha.omg` converts resvg pixels for Prism.
- `src/document.js` defines documents, validation, atomic edits, revision checks, and model briefs.
- `src/mcp.js` exposes a saved snapshot to MCP clients. `src/local.js` provides the Node adapters used by MCP and the CLI.
- `src/transfer.js` and `web/insert.js` handle selection export, collision-free copies and placement previews.
- `src/group.js` composes group and member poses and converts canvas drags into local offsets.
- `src/pace.js` and `web/pace.js` map timing events, preview edits and review timing proposals.
- `web/arrange.js` previews whole-animation transforms and exchanges layout proposals.
- `src/sheet.js` handles scope, sampling, layout and labeling for contact sheets.
- `src/paint.js` validates gradient paints, maps colors for palette sharing and builds SVG paint definitions. `web/gradient.js` edits stops and motion in a draft.
- `src/path.js` handles Bézier subdivision, point interpolation and stroke reveals. `web/pen.js` and `web/point-keys.js` edit path poses in layer coordinates.
- `src/feedback.js` validates review notes and builds scoped revision requests. `web/feedback.js` manages comments and replacement replies.
- `src/movie.js` selects frames and audio for both encoders. `src/mp4.js` drives FFmpeg. `web/movie.js` uses WebCodecs and `web/webm.js` writes the WebM container and seek index.
- `src/render.js` emits SVG used by the browser and CLI. `src/motion.js` hosts the Omega timing module.
- `motion/` contains Omega cut mapping, frame rate conversion, interpolation, layer fades and staggered line timing. `native/` contains the Prism PNG encoder and PNG and JPEG import worker.
- `web/wording.js` handles draft text batches, comparison and proposal downloads.
- `web/recovery.js` queues accepted document changes. `web/recovery-db.js` checks the copy version and writes metadata and artwork together.
- `web/` contains the browser interaction code and styles. `tools/` builds and packages the workspace.

Current limits include a single flat composition, system fonts, and full-frame animation export. There is no automatic cloud upload, direct provider connection, video import, or persistent undo journal. Browser controls and document logic are JavaScript. The motion kernel and native PNG worker are Omega. The build includes Lucide's icon license.
