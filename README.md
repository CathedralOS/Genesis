# Genesis

## Omega image editor

[Build a single offline HTML file](docs/retouch.md) from the same Omega image editor used on desktop. Drop or paste a PNG to start. Browser builds can include an optional example. The page uses a local WebAssembly worker for editing, software rendering and PNG codecs.

### Native desktop

[Open a PNG in the Omega desktop editor](docs/desktop.md). Erase and restore pixels, compare the original, and export a new PNG or replacement mask. The Linux build renders in software with Manuscript, Illumination and Scribe, and uses Prism for image I/O. With the [compatible compiler and sibling packages](docs/desktop.md#build-from-source) in place, run `./desktop.sh image.png`.

## Browser project editor

[Download the portable editor](https://github.com/CathedralOS/Genesis/archive/refs/tags/portable-preview-2.zip) while signed into GitHub with repository access. Extract the ZIP and open **Genesis.html** in Chrome or Edge. If your browser blocks local HTML, run `python3 Start.py` inside the extracted folder (`py Start.py` on Windows). This starts a local server on a random loopback port and opens the editor. Keep the terminal open until you save.

Choose **Open example · Observatory** to edit a ten-second sequence. Click **First contact** to see the title, stills and audio, or **Project graph** to inspect the two grades of the shared scene.

From source, run `npm ci` followed by `npm run build:editor` with Omega installed. Open `build/Genesis.html` in a current desktop Chromium browser. The standalone editor works offline. Alternatively, run `npm start` with Node 22 or newer and open http://127.0.0.1:4173. Opening the prebuilt HTML requires no installation. The optional local launcher uses Python 3.

## One file

Drop a file, use **Open file**, or paste an image. **New image** creates a transparent canvas. A single document has no project sidebar.

- **Image** opens a canvas. Paint, erase to transparency, restore from the original and change brush size or color. B and E switch between paint and erase. Save a PNG copy.
- **Audio** opens a waveform. Drag to select an interval, press Space to audition, trim to the selection, adjust gain and fades, and save a stereo WAV copy.
- **Video** opens a timeline. Seek on the ruler, move clips, drag either edge to trim, split at the playhead, or add more media. Save a WebM copy.

Ctrl Z and Ctrl Shift Z undo and redo. **Save copy** downloads a rendered file. **Save as project** downloads the editable document with its sources and opens project tools. The editor never overwrites an imported original.

## Projects

For a small editable example, run `npm run example` after `npm run build:editor`. This requires FFmpeg with Flite. Open `build/Observatory.zip` and double-click **Main cut**. The cut plays the same five-second scene twice with different grades. Edit the title in **First contact** to change both versions. The [project file](samples/observatory.genesis) is plain text. The command generates only its two landscapes and one voice line and works with or without the Prism worker.

Start with **New project**, open multiple files together, or reopen a Genesis ZIP. Unpacked projects can be opened with **Open project folder**. The standalone page holds edits in memory until you download a ZIP with **Save project**. Use the folder workflow for larger projects.

Right-click the canvas to create or import a source. Right-click an asset to see compatible operations, fork it or build a timeline from its output. Adding nodes in the graph preserves your selection and viewport. Double-click a new node to enter its editor.

The graph shows dependencies. Each operation has a named output that can be reused in other graphs or placed on a timeline. A timeline owns its tracks and placements and produces an output just like any other source. The UI and renderer use the same references.

1. Double-click a source to edit it. Escape returns to the graph. Click a tab to return to an editor.
2. With an image selected, choose **Create timeline**. Drop a voice recording onto that timeline. The first audio clip starts at the beginning of A1. Each subsequent import appends on its own track.
3. Choose **Operation**, set up a color grade, then **Create timeline** again. Double-click the new timeline. It plays the graded inner timeline, including its sound.
4. Fork the grade and change its settings. Drag its output onto a clip input in the graph to switch just that use. Drag to empty space to extend the graph. Drag onto a timeline node to append a clip.
5. Choose **Focus connections** to see direct inputs and consumers. Timelines with more than six clips group repeated references in the overview. Focus exposes individual placements in pages, starting at the selected clip when entered from an editor.

Drag a source from the sidebar onto a track, or use **Add clip** for exact placement. **Fit timeline** scales the view. V1–V9 are picture layers. A1–A9 carry sound. A video on a picture track includes its decodable audio. The clip level scales opacity and volume together. Insert an operation with the graph button beside **Edit source** to affect just that clip. Forking a timeline copies its placements and shares their referenced sources.

**Follow** uses the full source duration. **Hold** keeps the requested duration, holds the final picture and pads exhausted audio with silence. **Fixed** blocks movie export if the input becomes too short. Positions are absolute. Changing a follow clip can leave gaps or overlaps. Later placements on the same track draw on top, and overlapping sound mixes.

## Titles

Right-click the graph and choose **New title**, or click **Title** in a timeline to place a transparent overlay at the playhead. Double-click the title to edit its wording, font, weight, color, alignment and position. It produces a still image, so it can also feed a composite or color grade. Edit it once to update shared uses. Fork it for independent wording. Text uses the browser’s available generic fonts and can render differently across systems.

## Image edits with your own worker

Erase a region and choose **Request image edit**. Enter instructions, a result count and an optional price per result. The download contains a readable `edit.brief`, the rendered `source.png` and an inverse-alpha `mask.png`. White requests changes. Black asks the worker to preserve those pixels. A fully opaque input requests a whole-frame edit. Genesis sends no data to a service and never charges for a request.

Give those files to your worker. Return full-size PNGs using **Import results** with the original brief, or run the following against a saved project.

```sh
node studio/cli.js return project.genesis edit.brief result-1.png result-2.png
```

Each result is an independent image connected to its source. **Compare** shows the source and result. **Use in…** changes all original placements in one chosen consumer or in all direct consumers. Inspect returned pixels before using them. The mask guides the worker, and Genesis accepts complete frames without enforcing a pixel-level mask.

New returns require a matching source revision. Prior results remain visible with a stale flag if an upstream edit changes their inputs. Changing a label or moving a graph node leaves the revision intact. Keep media files immutable, as the revision follows media identifiers and edit records. Save the editable project before closing a standalone session to preserve pending request identities.

## External editing

A V3 project is a UTF-8 `.genesis` manifest with flat media files beside it. [Manifest reference](workbench/README.md) documents the records and validation. No generator or model service is required.

```sh
node studio/cli.js new project.genesis "First film"
node studio/cli.js serve project.genesis
```

The live editor polls for external edits while clean. **Save project** commits changes to disk with a revision check. If another writer saved first, download a backup ZIP before reloading. A worker can edit a separate candidate manifest and preview its effects before committing.

```sh
node studio/cli.js inspect project.genesis
node studio/cli.js plan project.genesis candidate.txt
node studio/cli.js apply project.genesis REVISION candidate.txt
```

Use the revision printed by plan. Put new media beside the project under fresh filenames before applying. The plan lists typed outputs, duration changes, placement rules and conflicts. Replacing file bytes in place does not trigger the project watcher.

## Build and test

The optional legacy Prism codec workers currently need the [older toolchain](docs/omega-git.md). The pinned Prism WAV source uses transition blocks rejected by Omega #29293. The V3 editor and its native engine build independently of those workers.

To test [Omega Git package resolution](docs/omega-git.md) against a local Prism snapshot, run `PRISM_ROOT=/path/to/omega-prism npm run build:git-local -- --combined`. This checks all five package trees, builds both workers, disconnects the test remote and rebuilds offline.

Run `npm run build:portable` to package the editor, generated example and Python launcher into `build/Genesis.zip`. It uses the editor and example prerequisites above. With Chromium and Python 3 installed, run `npm run test:portable` to exercise the actual ZIP offline.

The editor-only build is independent of all sample media and codecs. The complete build below also prepares the legacy editors and tests. It requires FFmpeg with libvpx and Flite, ImageMagick with the `convert` command, and a POSIX shell. Run `npm run build:native` before the full build to use Prism for PNG encoding and the native tests. With a local snapshot, set `PRISM_ROOT` to the pinned omega-prism source tree.

`npm run fixtures` renders the character and landscape studies from vector source, synthesizes the dialogue, encodes camera moves, and builds small JPEG decoder inputs. Resvg renders the vectors. The Omega Prism worker encodes PNG when present. Otherwise Resvg encodes PNG. FFmpeg makes JPEG, WAV and VP8 files. Generated media stays under ignored `build/` directories. The legacy Pelagia document is regenerated from its sample script.

```sh
npm ci
npm run build
npm test
npm run test:workbench
npm run test:studio
```

The build uses Omega on PATH or in `OMEGA`, with the matching `OMEGA_LIBRARY_ROOT`. Use a compiler including [Omega #29468](https://github.com/CathedralOS/Omega/pull/29468) for dynamic page buffers on WASI. If the compiled modules are present under `build/clock`, `build/engine` and `build/animation`, use `npm run bundle` to rebuild just the browser editors. The browser tests use Chromium, FFmpeg, FFprobe and unzip. Set `CHROMIUM` for a different executable path.

## Running the Omega engine

The [engine](engine/README.md) resolves the graph, checks typed connections, plans pictures and sound, computes clip and trim edits and processes RGBA pixels on the CPU. The editor embeds its wasm32 WASI build and the [Omega Wire placement codec](tools/wire-text/placement.omg). The same engine builds as a native executable.

After building the editor, run these commands to inspect the generated example without opening a browser.

```sh
npm run build:engine-native
GENESIS_ENGINE=native node studio/cli.js frame samples/observatory.genesis film 6
npm run test:engine-native
```

The frame command prints active picture inputs with their source frames and the audio ranges that intersect that frame. The CLI defaults to the embedded engine's WASI target. The native option runs the graph and media engine as a subprocess. Both paths use the WASI placement codec.

JavaScript hosts the DOM, undo history, the [outer text format](workbench/model.js), revision tracking, media handles and file I/O. Omega rasterizes committed strokes and generates edit masks. Canvas supplies glyphs, pointer feedback, image scaling and display. The browser provides decoding, playback, audio mixing and video encoding. There is no native window or GPU backend. CPU filters and full frame transfers can make large previews slow.

### Native filters

Build the [native filter](engine/filter.omg) directly with Omega. This entry point runs without a browser, Node, npm or a GPU. It processes a stream of tightly packed RGBA8 frames at fixed dimensions, reusing one allocation. The following example uses FFmpeg for PNG decoding and encoding.

```sh
omega build --offline --build-dir build/engine-native engine/build.omg
filter=build/engine-native/omega-program
"$filter" --help
ffmpeg -v error -i input.png -vf scale=1280:720 -pix_fmt rgba -f rawvideo - \
  | "$filter" grade 1280 720 113 106 68 \
  | "$filter" blur 1280 720 3 \
  | ffmpeg -v error -f rawvideo -pixel_format rgba -video_size 1280x720 -i - -frames:v 1 output.png
```

Set both dimensions to your image size to preserve its aspect ratio. Grade takes brightness, contrast and saturation percentages from 0 to 200, with 100 as neutral. Blur takes a radius from 0 to 60. `mask WIDTH HEIGHT` writes the same inverse-alpha mask as an external edit request. Input and output contain only pixels. Pass audio and timing separately when working with video.

## Current limits

- Supported formats depend on browser codecs. Try PNG, JPEG, WebP, WAV, MP3, FLAC, Ogg, M4A, MP4 or WebM. Video opens without sound if Web Audio cannot decode its audio track.
- The paint tools cover simple raster edits. Effects include color grade, blur, composite, gain and mix. Generation runs externally. A plug-in host and general layer painting are outside this build.
- New projects use 24 fps. Images and timelines are limited to 8192 pixels per side and 32 megapixels. The manifest is limited to 8 MB and 60,000 lines. Project ZIPs are uncompressed ZIP32 archives read into memory.
- WebM export requires WebCodecs VP8 and, for sound, Opus. WebM writes indexed two-second clusters with continuous Opus audio. WAV renders in eight-second windows and uses RF64 for files beyond RIFF sizes. For estimated outputs of 128 MiB or larger, supported browsers offer a file picker and stream directly to disk. Other exports use browser-managed downloads. Source audio files are still decoded in full and browser memory, codecs and disk space can limit large projects.
- Earlier files remain accessible with the [V1/V2 library](studio/LIBRARY.md) and [Layers](LAYERS.md). A V1/V2 manifest passed to the live server opens the legacy library editor. There is no automatic migration.
