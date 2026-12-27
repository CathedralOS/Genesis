# Genesis legacy library

Genesis is a local multimedia workspace for comparing variants, selecting references, and assembling compositions. Start with photographs, voice recordings or clips. A project can have any number of compositions, including zero.

## Open the example

Open `build/Library.html` in a current desktop Chromium browser. The self-contained example runs offline. The standalone page keeps edits in memory. Use **Save** to download the project with its media. Extract the ZIP and choose **Afterlight → Open project folder** to continue.

- **Characters → Mara → Appearance** opens a contact sheet of nine portraits. Click a card to inspect it. Double-click or press Space for a large preview. **Compare** shows two alternatives side by side. Change either side using its selector.
- **Set as pick** changes the shared reference for a set. The current pick carries a check. A highlighted border just means the inspector is showing that variant. A shared change previews timing and stale results before you apply it.
- **Voice lines** has six synthesized readings. Click a waveform to listen from that point. **Footage → Transmission** contains three short camera moves made from the portraits.
- **Collections** organize sets. Import files together to make a set or add them to an existing one. Use the set menu to rename or move it. **Create from this** makes an external batch brief or attaches finished results. Open **Dependencies** for the work list.
- **Main cut** opens the editor. V1 is a ripple sequence. Higher visual tracks and audio tracks are placed at absolute frames. Drag an overlay or audio clip to reposition it. Select a clip to edit its source, time range, scale, position, opacity or gain. Fork to try another arrangement.
- **Arrow keys** browse variants, **C** compares, **P** picks and **X** moves a variant to trash or restores it. Ctrl K searches across the project. Ctrl Z and Ctrl Shift Z undo and redo local edits.

The example uses procedural vector portraits, procedural landscapes rendered through Prism, camera studies encoded with FFmpeg, and offline Flite speech. The sample recipes and prices illustrate external work. Genesis has no provider connections.

## Live editing with an agent

Extract the source package. With Node 22 or newer, run the following from its Genesis directory. The prebuilt package needs no installation to serve the editor or use the CLI.

```sh
cp -r build/atlas build/library
node studio/cli.js serve build/library/afterlight.genesis
# In another shell
project=build/library/afterlight.genesis
node studio/cli.js library "$project"
node studio/cli.js takes "$project" mara
node studio/cli.js plan "$project" pick mara mara3
```

Visit http://127.0.0.1:4173. The live editor saves on each change and checks for external revisions while idle. Run `node studio/cli.js serve path/to/project.genesis` to work on another project. Use the [project and command guide](README.md) for returning results, recording dependencies and pricing edits.

## Building from source

```sh
npm ci
npm run build
npm test
CHROMIUM=/usr/bin/chromium npm run test:studio
```

The build uses Omega on PATH or in `OMEGA`, with the matching `OMEGA_LIBRARY_ROOT`. The supplied build used the local Omega checkout at `41cdcaa22fb`. If `build/clock` and `build/animation` already contain the compiled modules, `npm run bundle` rebuilds the front end and assembles the sample. The browser tests need Chromium, unzip and FFprobe. [Build notes](../LAYERS.md#build) cover earlier compiler fixes. The full build regenerates the sample media under `build/atlas`. See [build prerequisites](../README.md#build-and-test).

## Scope

A set contains visual variants or audio variants. Visual sources can be still images or browser-decodable MP4 and WebM. Standalone sound files can be WAV, MP3, FLAC, M4A or Ogg when supported by the browser. The composition editor uses separate sound tracks. Embedded movie audio is ignored. Export renders a 1280 × 720 WebM with VP8 and, when sound tracks are present, Opus. The browser must support these WebCodecs encoders. Still-image tools here focus on review, references and organization.

The earlier layer and audio editor remains available as [Layers](../LAYERS.md), `build/Layers.html` and `node src/cli.js`. Its files and MCP interface belong to that editor.
