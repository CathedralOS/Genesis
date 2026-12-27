# Use your own model with Genesis

The desktop editor has no model account or network connection. For interactive clients that support the Model Context Protocol (MCP), Genesis runs a local stdio server. Your client chooses the model and controls what leaves your machine. The server sees a single snapshot of a saved project. It cannot see unsaved edits in a browser tab.

## Choose how much to share

Model exchange displays the JSON size before you copy or download a brief. A brief is a model input. Keep your original `.genesis.json` project for reviewing replies. All restricted scopes bind the proposal to the complete project revision and the exact mode and layer selection. Order within a list of IDs makes no difference.

| Editor choice | MCP flag | What the model receives | What previews show |
| --- | --- | --- | --- |
| Audio → Save brief | Editor or CLI only | Audible duration, safe volume, volume and fade settings | Local playback only |
| Templates | `--template FILE` | Named fields, original text and colors, limits, image labels | Local human review only |
| Palette only | `--palette bell,mantle,rim` | IDs and existing fill and stroke colors | Color swatches |
| Text only | `--text title,date` | IDs, wording, canvas size and timing | Styled text on gray |
| Apply & translate | `--captions captions` | Text only for the specified track | Active caption lettering on gray |
| Timing only | `--timing disc,foil,form` | Chosen IDs, aggregate timing events, layer count, frame count, fps and checked guides | Chosen artwork together on gray |
| Mask only | `--mask gate` | ID, local outline, mask keys, frame count and fps | Lime silhouette on a dark board |
| Group motion | `--group medusa` | Controller name, ID, pivot, transforms, mask, keys, timing, member count and canvas dimensions | All group artwork together on gray |
| Layout only | `--layout sun,orbit,core` | IDs, types, starting origins and scales, layer spans, canvas size and timing | Chosen artwork on gray |
| Selected layer | `--layer sun` | One layer, canvas size and timing | That layer on gray |
| Choose layers | `--layers sun,orbit` | Checked layers, canvas size and timing | Chosen artwork on gray |
| Entire document | `--all` | All layers, including hidden and locked content | Composition with background |

Each brief also includes a digest and edit instructions. PNG source bytes are excluded. Model previews of artwork can reveal image content. IDs themselves can contain sensitive information.

## Suggest a mix without sharing the recording

Open `Shore.genesis.json` from the [Breakwater example](../LAYERS.md#fade-a-recording) and choose **Audio → Save brief**. The brief captures your current draft, including any unapplied settings. Keep that draft open and unchanged. A short JSON file contains the duration inside the composition, a conservative safe gain, current gain and fade lengths, instructions and a revision ID. It contains no sound, waveform, text, layer IDs, images, filenames or guide labels.

[Trim the source](../LAYERS.md#trim-a-recording) before creating a mix brief if you want to work on one passage. The summary covers the selected portion inside the composition. It excludes the source trim positions and passage list. A reply cannot change the trim, placement, recording or mute setting. Changing the trim invalidates the previous reply even when both selections have the same duration.

The model cannot hear the sound from this brief. Give it your intent and any timing references it needs. For example, ask for “85 percent volume, a 730 ms fade in and a 1.45 second fade out. Return the contents of reply only.” The supplied `Breakwater.mix.json` demonstrates that response.

Load the reply with **Audio → Load mix**. Audition it locally. **Revert mix** restores the three settings from before the last reply. Editing the draft invalidates the earlier brief. A muted track stays muted until you uncheck Mute yourself.

```sh
node src/cli.js audio build/Shore.genesis.json --brief > build/Shore.brief.json
node src/cli.js audio build/Shore.genesis.json --mix build/Breakwater.mix.json > build/Breakwater.genesis.json
```

The dedicated mix importer accepts up to 16 KiB of JSON with exactly `base` and `mix`. The latter holds three required integers, `gain`, `fadeInMs` and `fadeOutMs`. The digest binds the full draft to the mix scope. There is no operation list. An ordinary visual proposal cannot change these settings. `safeGain` is an advisory percentage calculated locally from the highest absolute sample inside the composition before volume and fades. Listen before applying, particularly above that value.

## Translate captions while keeping audio local

Visual briefs, including whole-project briefs, omit the audio track and its settings. MCP preview tools return images only. The scoped revision digest still covers the full project. Obtain a fresh brief after replacing a recording or adjusting its volume, fades, mute or start frame. Approved visual edits preserve the track. Anyone receiving a full editable project or a ZIP of editable variants can recover the original recording, including trimmed or muted sections.

Open `Ferry.genesis.json` from the [narration sample](../LAYERS.md#line-up-narration-with-motion-and-captions). Select the Captions group. Choose **Captions → Apply & translate**. The sample brief in `Ferry.brief.json` includes the four caption texts. Load `Ferry-ES.proposal.json`, preview against the original English reading, then apply to get the Spanish text with the same audio. The example translation was written locally.

```sh
node src/cli.js brief build/Ferry.genesis.json --captions captions > build/Request.json
node src/cli.js apply build/Ferry.genesis.json build/Ferry-ES.proposal.json --captions captions > build/Spanish.genesis.json
node src/cli.js wav build/Spanish.genesis.json --source > build/Reading.wav
```

### Request and check a revision

The Night Crossing download includes a locally authored reply, comments and a second reply. This example uses no network calls.

1. Open `Marked.genesis.json`. Select **Model exchange → Timing only** and check the group `story`. Load `Crossing.proposal.json`, then **Preview edits → Review edits → Notes**.
2. **Load notes** from `Crossing.review.notes.json`. Choose **Frame 20**. The note asks for four more frames on the title. The second note covers frames 0–43. For your own notes, select Frame or Loop, type the comment and press **Add note** or Ctrl/Command + Enter. Press **Edit** on a comment to update its text at the original position.
3. Choose **Save model request**. The result matches `Crossing.revision-request.json`. You can give this single JSON file to your preferred model and request a complete replacement proposal. Keep the original project unchanged and stay in the same scope. Review the exported text before sharing. The request includes the authorized brief, checked operations and comments. In timing mode the brief includes approved guide labels. There is no audio or rendered image in the file.
4. Choose **Load revision** and open `Crossing.revised.proposal.json` to try the supplied replacement. Jump to frame 20 and press **L**. Play the wipe. The reviewed cut is at 17 and the revision holds the title until 21. The remaining cuts are still at 77, 149 and 198. The arrows step between frames referenced by either proposal.
5. Check **Revised operations**. Choose **Apply revision** to commit the replacement, **Save proposal** to keep it for later or **Return to notes** to continue editing feedback. To accept only part of the replacement, save it, discard the original preview and open the saved proposal through Model exchange.

A revised reply is evaluated against the original project. Leaving out an operation removes it from the proposed result. Checking some edits for feedback does not narrow the original scope. A model can propose changes elsewhere within it. Compare the whole revision before applying.

**CLI** — The source archive includes the generated files in `samples/`. The following builds the same request and checks the example replacement against the original project.

```sh
node src/cli.js feedback samples/Marked.genesis.json samples/Crossing.proposal.json samples/Crossing.review.notes.json --timing story > build/Request.json
node src/cli.js review samples/Marked.genesis.json samples/Crossing.revised.proposal.json --timing story
node src/cli.js apply samples/Marked.genesis.json samples/Crossing.revised.proposal.json --timing story > build/Revised.genesis.json
```

Use the same scope as for `brief`. One input may be `-` for stdin. To regenerate the example locally run `node samples/feedback.js` after [building the Night Crossing project](../LAYERS.md#cut-to-a-recording) and use `build/` for the input files.

**Notes format** — A `genesisNotes: 1` JSON file contains `base`, the scoped project revision, `proposal`, the digest of the checked proposal, and `notes`, an array of 1–64 objects with integer `first` and `last` frame bounds and plain `text` of up to 512 UTF-16 units each. Bounds start at zero and include both endpoints. A single frame uses equal bounds. Notes imports are limited to 256 KiB. The digests detect a different revision, scope, proposal or selection. They do not authenticate the author. Neither a notes file nor a revision request is an executable proposal. Comments can contain private text regardless of the selected scope.

### Listen to a timing reply

1. Open `Marked.genesis.json` from the Night Crossing download. In **Model exchange → Timing only**, select the group `story` and load `Crossing.proposal.json`. Choose **Preview edits → Review edits**.
2. Jump to frame **20**, leave the number field and press **L**. The range covers frames 0–43. Drag the wipe across the picture. The proposed ferry shot starts at frame 17 and the original starts at 24. The amber ticks above the slider mark the selected edits' frame numbers.
3. Press Play to hear the same recording under both pictures. Drag across the waveform to seek. Use the speaker to silence the comparison without editing the recording or changing the export. Muted and zero-volume projects stay silent. Try **Original**, **Selection** and **Difference** while it plays.
4. **Back** and **Apply selected** both leave the local range available on the timeline. Only **Apply selected** changes the project. Use [the marked range](../LAYERS.md#loop-a-cut-with-sound) to export a short clip for local review.

The waveform and full composition are visible locally. A movie of the full composition can include private imagery and the recording. The timing brief continues to share only the authorized timing information.

## Request variants

A template gives a model named controls across an entire design. You decide which original strings, color values and image labels it sees. Template mode never gives the client a visual preview, target mappings or PNGs. Choose descriptive labels that you are comfortable sharing. An editable project export contains the full design, including hidden layers. Keep it and the template local.

Open the [Field Notes example](../LAYERS.md#make-a-series-from-one-design) and share `Series.brief.json` from **Templates → Save brief**. For example, ask your model

> Write three issues of Field Notes about a mountain lake, a koi pond and an ocean portal. Match each cover to the subject. Use short English titles, a single subtitle and a light paper color for the dark type. Number the issues 01 through 03. Return only a JSON batch following the example. Copy the base exactly.

**Load variants** reads the resulting JSON. The example in `Series.variants.json` is hand-authored. One bad row rejects the entire import. The original project and template must match the brief. Recreate the brief after changing either. A valid response can still have poor contrast or overflowing text, so inspect the full design locally before export.

For an MCP client, use an absolute path to each input and run the server over stdio. With an existing local outbox, the following command allows checked batches to be saved for review.

```sh
mkdir -p build/outbox
node src/mcp.js build/Field-Notes.genesis.json --template build/Series.template.json --outbox build/outbox
```

1. Call `genesis_brief` with `{}`.
2. Call `genesis_check` with `{"batch": ...}` using the object shown in the brief's example. The result reports validity and count. An outbox also enables a single-use ticket for each of the eight latest successful checks.
3. When the user wants a review file, call `genesis_submit` with that ticket. The server creates a new `.variants.json` file. Open it in **Templates → Load variants** on the same master and template.

Omit `--outbox` for read-only operation. The client can return the checked batch as JSON. Template mode is exclusive and offers no preview, sheet or Prism option. A ticket records validation of a batch, without implying human approval.

### Review suggestions as rows

A model can continue returning the ordinary JSON batch. Load it, then choose **Table** to edit multiple suggestions together or **Save CSV** to take the rows into a spreadsheet. You can also convert an existing batch to CSV with the [CLI](../LAYERS.md#edit-variants-in-a-spreadsheet). The template MCP server still takes the same JSON schema.

For a model that works best with tables, give it the brief and a starter table exported with `template --csv`. Ask it to repeat the **Genesis base** cell for each version, use distinct names, leave unchanged fields blank and return only UTF-8 CSV. Keep the revision column when you load its reply. For an image field, the only accepted nonempty values are the exact approved labels. Review model-generated files in Genesis before opening them in spreadsheet software. A CSV can contain sensitive titles, text and version names even though there are no image bytes.

### Ask for a text correction

Open the [batch proof](../LAYERS.md#check-a-batch-before-exporting) and check the frame where the title matters. **Save notes** is available when the browser finds text crossing a canvas edge. The JSON lists the base, frame number, one-based variant numbers, affected field keys, edges and a correction request. It omits the words, version names, local layer IDs and artwork. A saved proof PNG shows the full visible design. Share it only if you intend to disclose those images and labels.

For the sample, give your model `Series.brief.json`, the exact `Wide-title.variants.json` you reviewed and `Wide-title.proof.notes.json`. If the client already has the brief and batch, just attach the notes. Ask it to shorten the first title and preserve all other fields and row order. Use **Load variants** to check its complete response, then review that frame again.

Notes refer to row positions in the batch you reviewed. Recheck after editing, reordering or saving a subset. The base identifies the master and template, so it can be the same across several different batches. Notes provide feedback only and cannot apply edits. MCP template mode continues to offer no visual tools.

## Change sequence playback

Open [Helix](../LAYERS.md#animate-a-png-sequence), select **Vanes** and choose **Model exchange → Selected layer**. The brief includes frame references, dimensions, playback settings and existing layer properties. The PNG data stays local. An authorized MCP client can see individual source images through previews, including frames reached by changing the playback settings. Select a sequence only when you are comfortable sharing that imagery.

> Play this clip backward at 29 fps. Start three images in from the reverse end and bounce at each end. Ease from scale 1 to 1.12 at frame 60 and back to 1 at frame 120. Keep the artwork and its position. Return only the Genesis JSON proposal.

Load the hand-authored `Return.proposal.json`. In **Review edits**, try toggling the scale track while the comparison plays. A playback change is one field. Source image references cannot be changed by a proposal. Changing the project or selection requires a new brief.

```sh
file=build/Helix.genesis.json
node src/cli.js brief "$file" image1 > build/Vanes.brief.json
node src/cli.js apply "$file" build/Return.proposal.json image1 > build/Reversed.genesis.json
node src/cli.js sheet build/Reversed.genesis.json --layer image1 0 15 30 45 60 75 > build/Study.png
node src/mcp.js "$file" --layer image1 --prism
```

## Translate a caption track

Generate the [Twilight files](../LAYERS.md#caption-an-animation). Open `Twilight.genesis.json`, select the `captions` group, open **Captions** and seek to frame 100. **Apply & translate** accepts your local track and opens **Text only** with its four cues selected. No request leaves the editor automatically.

Give your chosen model `Twilight.brief.json` or the freshly generated brief. One possible request is

> Translate these four subtitles into Spanish. Preserve the line breaks and the pause before the last line. Keep the phrases short enough to read at a glance. Return the Genesis JSON reply only.

Choose **Load proposal** with `Twilight-ES.proposal.json` for the hand-authored example. Click **Preview edits**. Compare frames 100, 144 and 210. **Adjust text** lets you refine the translation. Apply it, reopen **Captions** and check the reading speed before downloading **WebVTT**. If you discard the proposal the original caption track stays in the project.

```sh
file=build/Twilight.genesis.json
node src/cli.js brief "$file" --captions captions > build/Request.json
node src/cli.js apply "$file" build/Twilight-ES.proposal.json --captions captions > build/Spanish.genesis.json
node src/cli.js subtitles build/Spanish.genesis.json captions srt > build/Spanish.srt
node src/mcp.js "$file" --captions captions
```

`--captions GROUP` resolves a visible, unlocked text group locally and uses the same revision and permissions as selecting its member IDs with `--text`. The document section of the brief contains only cue IDs, wording, composition dimensions, frame count and fps. An MCP client can infer timing and styling by requesting isolated previews. Replies can edit up to 128 cues while keeping line counts, timing, styling and other artwork fixed. For longer tracks, apply one batch, then refresh the brief or restart the MCP server against the new project before continuing.

## Reshape an animated mask

Generate the [Vesper scene](../LAYERS.md#animate-a-mask) or open the sample project. In **Model exchange** select **Mask only** on **Tidal portal**. Give your model the brief and, optionally, the scoped PNG contact sheet. A suitable request is

> Turn the round arch into a pointed lancet. Keep the base, width and pulse. Change the handles on the shoulders and apex at their existing keyframes. Make frames 0 and 96 match. Return only the Genesis proposal.

The included Lancet proposal is a hand-authored example. It updates 27 keys across three anchors. **Preview** shows what the change will reveal in your scene. Use **Show original** to compare or **Adjust mask** to tweak the proposal before accepting. Both projects keep the title Vesper.

```sh
node samples/vesper.js
file=build/Vesper.genesis.json
node src/cli.js brief "$file" --mask gate > build/Vesper.brief.json
node src/cli.js sheet "$file" --mask gate 0 24 48 72 > build/Vesper-mask.png
node src/cli.js apply "$file" build/Lancet.proposal.json --mask gate > build/Reviewed.genesis.json
node src/mcp.js "$file" --mask gate
```

The CLI sheet uses the native worker. To use the final command with an MCP client, supply absolute paths. The same scope applies to brief, preview, sheet and optional outbox submission. The model can replace the existing contour, invert it and edit individual mask keys. It cannot remove the mask or edit the artwork, group membership, transforms or layer timing.

Previews show the visible side in lime on a 640 × 480 board fitted to the original local contour and its keys. The board stays fixed during comparisons. A large proposed motion may leave the board. This view omits canvas position, parent movement, other masks and all source artwork. The outline, its ID and animation can still be identifying.

## Use guides to direct a cut

Open `Marked.genesis.json` from [Night Crossing](../LAYERS.md#cut-to-a-recording). **Guides** shows the four names and frames approved for timing briefs. Choose **Model exchange → Timing only**, select only the group with ID `story`, and review the brief. The checked labels persist in the project and will be included in every timing brief for it. Clear those checkboxes before sharing any sensitive notes. Reopen Model exchange after making changes.

Give your model `Crossing.brief.json` with a request like this.

> Pair each existing cut with the corresponding guide, in order. Keep the introduction and the ending. Return a single pace operation.

The supplied `Crossing.proposal.json` is a deterministic example produced by Genesis. Load it into the unchanged marked project and select **Preview edits → Adjust timing**. Check the cut against the waveform and refine it before applying. The original recording and the guides never move with a timing proposal. A timing brief excludes the audio, individual layers, artwork and unchecked guides. A visual preview can show selected artwork. A timing proposal itself contains destination frame numbers, so review any proposal you share after manually matching private guides.

```sh
node src/cli.js brief build/Marked.genesis.json --timing story > build/Timing.brief.json
node src/cli.js apply build/Marked.genesis.json build/Crossing.proposal.json --timing story > build/Timed.genesis.json
node src/mcp.js build/Marked.genesis.json --timing story
```

The server's `genesis_brief` returns the same guide list. Pass the proposal to `genesis_sheet` with `cuts:true` for a visual check. The client receives still images without a recording or waveform. Labels are untrusted project data. Do not treat them as model instructions.

## Retime an edit

Open the original [Form in Motion](../samples/form-in-motion.genesis.json) and clear the layer search. Choose **Model exchange → Timing only → Select shown**. This picks 14 visible, unlocked layers. The two locked labels stay out of the brief and visual previews. The hand-authored [Syncopation reply](../samples/syncopation.proposal.json) moves the cuts to frames 33 and 78. Use **Load proposal**, **Preview edits** and **Adjust timing** to refine those cuts before you apply.

Send the exported brief to your preferred model with a request such as this one.

> The first two shots should feel faster. Give the last word at least 60 frames without changing total duration. Return only the timing proposal. Keep the two cuts distinct.

The reply has one operation with an ordered list of frame pairs. No layer IDs appear in the operation. The caller chooses the exact artwork independently, and the digest binds that selection to the original document. The model cannot adjust poses, colors, wording, membership, project duration or frame rate through this mode.

A selected group includes the timing of its controller and all its members. Selecting just a member changes only its local timing. The preview includes inherited motion. **Group motion** is a separate scope for changing the controller's movement alone. A timing brief omits names, text, images, geometry, values and individual tracks. IDs and aggregate timestamps can still reveal information. Visual previews can reveal all chosen artwork.

```sh
ids=disc,foil,form,lime,leftFan,rightFan,in,blue,lines,motion,count1,count2,count3,progress
source=samples/form-in-motion.genesis.json
node src/cli.js brief "$source" --timing "$ids" > build/Syncopation.brief.json
node src/cli.js apply "$source" samples/syncopation.proposal.json --timing "$ids" > build/Syncopation.genesis.json
node src/cli.js sheet build/Syncopation.genesis.json --timing "$ids" --cuts > build/Syncopation-cuts.png
node src/mcp.js "$source" --timing "$ids"
```

The sheet command requires the native Prism worker. For MCP, supply absolute paths to the local stdio server. A client can call `genesis_sheet` with `cuts:true` and a proposal to see the artwork on both sides of each new cut.

## Animate a group

Open Undertow, select **Jellyfish** in Layers and open **Model exchange**. Check that **Group motion** is selected. You can try the [Tide proposal](../samples/tide.proposal.json) immediately. Load it, preview at frames 24 and 48, then compare or apply. The jellyfish leans the other way and stays higher in the middle of the loop. The member paths, background and lettering stay untouched.

For your own variation, save a brief and optionally a sheet. Try sending this request with them to your model.

> Make the jellyfish pause near the surface before drifting down. Keep frames 0 and 96 identical. Adjust just the middle position and rotation keys. Return a Genesis proposal.

The model can change controller motion, span and fades. It cannot change membership, pivot, visibility flags, names or member properties. The brief omits the member IDs and artwork data. Previews can reveal every member, including text and images. They can also show parts that move into view under the proposed transform. The group and all its members must be visible and unlocked to enable this handoff.

To share one part instead, select the member and use **Selected layer**. A member brief contains its local coordinates. Its visual previews inherit controller movement and include only the selected artwork. **Layout only** works on ungrouped artwork.

```sh
node samples/undertow.js
file=build/Undertow.genesis.json
node src/cli.js brief "$file" --group medusa > build/Undertow.brief.json
node src/cli.js apply "$file" samples/tide.proposal.json --group medusa > build/Tide.genesis.json
node src/cli.js sheet "$file" --group medusa 0 24 48 72 96 > build/Undertow-group.png
node src/mcp.js "$file" --group medusa
```

The CLI sheet command needs the native Prism worker. For an MCP client, use the final command as the stdio server and supply absolute paths. Its default previews use the built-in rasterizer.

## Move an animated selection

Open **Arrange layers** in Phase Shift. Select `sun`, `orbit` and `core`, then choose **Save brief**. In an MCP client, use the Phase Shift sample with `--layout sun,orbit,core`. Try this request.

> Treat the three layers as one moving object. Shrink them to 80% around the disc center at [833,438], then move the result 40 pixels left. Check frames 0, 45, 90 and 180. Keep every listed ID together in a single layout operation.

The brief contains a base digest, instructions and an example. The listed origin and scale are the values at frame 0, including keys that hold backward. The first and last frames describe a layer’s span. The brief omits key arrays, path points, text content, names and artwork. Previews can show all selected artwork, including words and image content. A model can use them to check framing without receiving thousands of coordinates.

**Load proposal** in Arrange layers validates the reply against the checked IDs and original project, then replaces the draft transform. You can modify the numbers, drag, compare and save a revised proposal before applying. **Model exchange → Layout only** offers the same handoff via copy and paste. During proposal preview choose **Adjust layout** to change the transform while keeping the approved IDs fixed. Cancel returns to the proposal unchanged.

The [Drift example](../samples/drift.proposal.json) moves 39 layers in [Pelagia](../samples/pelagia.genesis.json) together. Its layout brief is about 8 KiB versus 701 KiB for the same layers with full properties. The following commands take the exact ID list from this bundled example. For external replies, supply your own approved IDs independently.

```sh
ids=$(node -p 'require("./samples/drift.proposal.json").ops[0].ids.join(",")')
node src/cli.js brief samples/pelagia.genesis.json --layout "$ids" > build/Drift.brief.json
node src/cli.js apply samples/pelagia.genesis.json samples/drift.proposal.json --layout "$ids" > build/Drift.genesis.json
node src/cli.js sheet build/Drift.genesis.json --layout "$ids" 0 24 48 72 96 > build/Drift-layers.png
```

The last command needs the native Prism worker. It shows only the selected artwork on gray. Inspect the full piece locally to check interactions with the rest of the composition.

## Edit one copy

Each inserted group has new IDs wherever the originals were already taken. Select the intended copy after inserting it, then request a fresh brief. The full revision changes on insertion, so an earlier reply cannot silently modify a different copy.

Open **Stillwater** and choose **Model exchange → Palette only**. Select just `tailTipLeft_2`, `tailTipRight_2`, `saddle_2`, `crest_2` and `crown_2`. Load **Marigold.proposal.json**, preview and apply. Only the red patches on the second fish change to gold. This is a hand-authored example of a reply. The CLI can reproduce the same edit after `node samples/pond.js`.

```sh
ids=tailTipLeft_2,tailTipRight_2,saddle_2,crest_2,crown_2
node src/cli.js brief build/Stillwater.genesis.json --palette "$ids"
node src/cli.js apply build/Stillwater.genesis.json build/Marigold.proposal.json --palette "$ids" > build/Gold-variation.genesis.json
node src/cli.js brief build/Gold-variation.genesis.json --group koi_2
```

The supplied Marigold project also has a new title. The palette proposal keeps the original title. Use the exact project you shared when reviewing a reply. To let a model adjust the swim of the second fish, use `--group koi_2` or select **Koi 02** in Layers. Its group brief leaves the other three fish and the pond out of the preview.

An exported selection is an editable project with its full animation and any referenced PNG data. Use a restricted brief and a flattened preview when you want to limit access.

## Share a palette

Open [Pelagia](../samples/pelagia.genesis.json), select **Model exchange → Palette only**, and check `bell`, `mantle` and `rim`. Use the download icon next to **Copy brief** to save the JSON. If using MCP instead, point the client at this file with `--palette bell,mantle,rim`.

> Give the jellyfish a cool lagoon palette. Use mint for the mantle, deep blue for the rim and lighter edges to make the bell stand out against dark navy. Keep all existing paint slots. Return one proposal.

The sample [Lagoon](../samples/lagoon.proposal.json) changes five colors. The model receives no geometry, text, image pixels, keyframes or canvas dimensions. Its preview and sheet tools show only a swatch board at frame 0. The board labels shorten very long IDs for display. Use the exact IDs in the JSON reply. The editor’s local preview shows the entire piece, so you can assess contrast and refine each color in context before applying.

```sh
node src/cli.js brief samples/pelagia.genesis.json --palette bell,mantle,rim > build/Lagoon.brief.json
node src/cli.js apply samples/pelagia.genesis.json samples/lagoon.proposal.json --palette bell,mantle,rim > build/Lagoon.genesis.json
node src/cli.js sheet build/Lagoon.genesis.json --palette bell,mantle,rim > build/Lagoon-palette.png
```

## Recolor animated gradients

**Palette only** shares the colors in stop order. The key `fill:0` is the first fill stop and `stroke:2` is the third stroke stop. Solid colors retain their plain `fill` or `stroke` keys. Use exactly the keys from the brief. Swatches are evenly spaced and opaque so the preview reveals no stop positions, opacity or movement.

Try this prompt with any model that can return JSON.

> Turn the sunset into a cool blue hour. Use icy highlights for the sun, deep indigo overhead, and a turquoise horizon reflected in the lake. Keep the nearest hills darkest. Change only the supplied stop colors. Give me a single proposal with one set operation per changed layer.

The [Afterglow generator](../samples/afterglow.js) writes a hand-authored example proposal, its source project and the resulting variation. The commands below select all 20 gradient layers by ID, reproduce the variation and export a view of the swatches with the native worker.

```sh
node samples/afterglow.js
ids=sky,glow,sun,snowline,alps,westFace,eastFace,iceField,foothills,shore,lake,shimmer,vapor0,vapor1,vapor2,vapor3,vapor4,vapor5,vapor6,vapor7
node src/cli.js brief build/Afterglow.genesis.json --palette "$ids" > build/Afterglow.brief.json
node src/cli.js apply build/Afterglow.genesis.json build/Blue-hour.proposal.json --palette "$ids" > build/Variation.genesis.json
node src/cli.js sheet build/Variation.genesis.json --palette "$ids" > build/Blue-hour-swatches.png
```

To authorize motion on just the halo, use a separate `--layer glow` session. That scope shares its full layer properties. Ask the model to key `fillLine` at frames 0, 48 and 96 with matching endpoints for the loop. Each value contains the center and a point on the rim in layer coordinates. The [format guide](format.md#gradients) covers changing paint type and adding stops.

## Choose several layers

In Phase Shift, open **Model exchange → Choose layers**. Check `sun` and `orbit`. For MCP, use `--layers sun,orbit`. Try this instruction.

> Turn the disc cobalt and the orbital lines orange. Thicken the lines slightly and increase their rotation at frame 90. Keep the endpoint poses. Review frames 0, 90 and 180 before submitting.

Load [Eclipse](../samples/eclipse.proposal.json) to try this with no model. **Select shown** checks all matching rows. Previously checked rows outside the current search stay checked. **Review** lists the exact set. **Clear all** unchecks every row, including filtered rows. Switching between Choose layers and Palette only starts a fresh selection. Neither mode accepts hidden or locked layers.

```sh
node src/cli.js brief samples/phase.genesis.json --layers sun,orbit
node src/cli.js apply samples/phase.genesis.json samples/eclipse.proposal.json --layers sun,orbit > build/Eclipse.genesis.json
node src/cli.js sheet build/Eclipse.genesis.json --layers sun,orbit 0 90 180 > build/Eclipse-layers.png
```

## Try a single layer

Use the sample or save a project in the editor. Install the locked packages with `npm ci` in the Genesis folder. If your download lacks `build/animation/genesis_motion.wasm`, [build the motion module](../LAYERS.md#build) with Omega. Create a folder for proposal files, for example `mkdir review`.

A client that uses an `mcpServers` configuration can use the following entry. Replace all three paths with absolute paths on the machine running the client. Use a Node 22 or newer executable.

```json
{
  "mcpServers": {
    "genesis": {
      "command": "node",
      "args": [
        "/path/to/Genesis/src/mcp.js",
        "/path/to/Genesis/samples/phase.genesis.json",
        "--layer", "sun",
        "--outbox", "/path/to/Genesis/review"
      ]
    }
  }
}
```

Restart the client or reconnect the server after changing its settings or saving a different revision. Ask the model to do the following.

> Read the Genesis brief. Change the solar disc to deep blue. Give it two gentle pulses over the loop. Preview frames 0, 45 and 90. Submit the final version for my review and tell me which file to open.

In the editor, open the **same saved document**. Select **Solar disc**, open **Model exchange**, keep the selected-layer scope, then choose **Load proposal**. Pick the file named by the client. Press **Preview edits** and compare the animation with the original. Apply or discard. Save the new document if you want to keep it.

No compatible client? The copy-and-paste workflow in [Bring your own model](../LAYERS.md#bring-your-own-model) supports the same proposals.

## Editing motion

Prefer `key` for an individual value or easing change, `retime` to move or copy keys, and `unkey` to remove them. A `set` that includes `tracks` replaces every track on the layer. Narrow retime and unkey with `property` to leave other properties at the source frame untouched. All three operations work with a selected-layer brief.

For example, to shift the solar disc's minimum scale earlier and keep its return gradual, include these operations in order in a proposal with the current brief's base.

```json
[
  {"op":"retime","id":"sun","property":"scale","from":90,"to":60},
  {"op":"key","id":"sun","property":"scale","frame":60,"value":0.7,"ease":"ease-out"}
]
```

Preview the same proposal at frames 0, 60, 120 and 180. A collision means a destination property already has a key. Choose a free frame or explicitly change the existing key with `key`. See the [complete example proposal](../samples/pulse.proposal.json).

## Time a title or caption

Select the caption layer in Phase Shift. To make the caption visible from frames 30 through 119 with short fades, use this operation in a proposal.

```json
{"op":"set","id":"caption","values":{"span":{"first":30,"last":119,"fadeIn":6,"fadeOut":6}}}
```

This preserves every key at its original frame. To move that timed caption eight frames later along with its keys, append `{"op":"shift","id":"caption","by":8}`. All keys and endpoints must stay inside the document. Use `"span":{}` in set values to clear the range and both fades.

## Rewrite an animated headline

Use [Open Studios](../samples/open-studios.genesis.json) and set the MCP arguments to the sample path and `--layer title`. For copy and paste, select **Event title** in the original file and request a selected-layer brief. Try the following instruction.

> Replace the headline with NIGHT over SHIFT. Set both lines in pink, aligned to the right at X 510. Fade each line in over 18 frames, starting ten frames apart, sliding down 50 px. Check a contact sheet at frames 0, 7, 14, 28 and 60 and submit one proposal for review.

The [example reply](../samples/night-shift.proposal.json) changes one layer. Use a negative rise for downward movement. Text breaks are explicit, and the entrance starts relative to the layer start. The last line must finish inside the layer range. To change the wording and timing together, put the text and full entrance in the same `set` operation. An intermediate edit that exceeds the range will fail.

A single-layer model sees the headline against gray. Review the result over the rest of the poster in the editor to catch overlaps. See [Text and line entrances](format.md#text-and-line-entrances) for field limits.

## Edit a curve

Open [High Pass](../samples/high-pass.genesis.json). For MCP, use this sample path and `--layer route`. In the browser select **Switchbacks** and share a selected-layer brief. Try this instruction.

> Reroute the trail so the loop near the end becomes a broad dip. Use point edits at zero-based indices 5 and 6. Keep both endpoints, the stroke and the animation intact. Compare frames 40, 60 and 92, then submit the proposal.

The [Detour proposal](../samples/detour.proposal.json) replaces two anchors. The first operation is

```json
{"op":"point","id":"route","index":5,"value":[560,454,-100,-7,69,5]}
```

This changes **Point 6** in the editor. The first pair positions it relative to the layer origin. The other pairs set its incoming and outgoing handle offsets. A two-number replacement removes both handles. See [Paths](format.md#paths) for limits and animation details.

A scoped model sees only the trail on gray during visual review. In Genesis, check the route against the complete landscape. **Adjust path** opens the proposed contour in the pen editor. Cancel to return to review, or apply the proposal and your adjustments together. Undo restores the original in one step.

## Animate one point

Open [Pelagia](../samples/pelagia.genesis.json) in the editor. Select **Filament 12** and request a selected-layer brief. For MCP, use the same file and `--layer strand11`. The layer’s visible name is Filament 12 and its ID is `strand11`. An example request follows.

> Give the peach filament a wider curl toward the right around frame 24. Edit only the existing keys of point:4 between frames 12 and 36. Preserve the first and last poses, every other point, and the drift of the layer. Compare frames 0, 12, 18, 24, 30, 36 and 96.

The [Current proposal](../samples/current.proposal.json) changes five keys. Its middle operation moves **Point 5** and its handles together.

```json
{"op":"key","id":"strand11","property":"point:4","frame":24,"value":[96.85,304,-2.43,-22.67,2.43,22.67]}
```

The layer scope grants access to all unlocked properties on this layer. The request to change only one track is a creative instruction. Check the operation list and preview the curve against the whole composition. **Adjust path → Point 5** lets you change the proposed pose and scrub adjacent frames before approval.

```sh
node src/cli.js brief samples/pelagia.genesis.json strand11
node src/cli.js apply samples/pelagia.genesis.json samples/current.proposal.json strand11 > build/Current.genesis.json
node src/cli.js sheet build/Current.genesis.json 0 12 18 24 30 36 96 > build/Current.png
```

The sheet command above uses the full composition locally. To isolate the filament for sharing, add `--layer strand11` after the document filename. Run `node samples/pelagia.js` to regenerate both original sample files.

## Localize an overlay

Run `node samples/afterglow.js` and `node samples/wayfinder.js` from the project root. Open `build/Wayfinder.genesis.json` at frame 48. In **Model exchange → Text only** click **Select all**. You should see three layers. The brief includes their IDs and text plus dimensions and timing of the canvas. The model can preview the lettering on gray. Your local review includes the artwork.

> Adapt the title card to Spanish. Use a short location name, keep the episode number and elevation, and preserve the uppercase styling of the small labels. Keep each field to one line.

Load `build/Wayfinder-ES.proposal.json` to review the hand-authored example. Use **Adjust text** if a phrase gets too close to the chart. For a different model, send the same brief or use the MCP server with `--text series,location,altitude`. No artwork is needed in the text request.

```sh
node src/cli.js brief build/Wayfinder.genesis.json --text series,location,altitude > build/Wayfinder.brief.json
node src/cli.js apply build/Wayfinder.genesis.json build/Wayfinder-ES.proposal.json --text series,location,altitude > build/Translated.genesis.json
node src/cli.js apng build/Translated.genesis.json 0 95 > build/Wayfinder-ES.apng
node src/cli.js insert build/Blue-hour.genesis.json build/Translated.genesis.json wayfinder > build/Localized-scene.genesis.json
```

The proposal is tied to the standalone English overlay. Inserting it changes the project revision, so request a fresh brief before editing the assembled scene. The sample generator gives the translated project and scene their own titles. The commands above retain the input titles.

## Reuse placements across languages

After generating the scenes above, run `node samples/reframe.js`. Reuse the same plan on each language version, then check the lettering at the entrance, the hold and the exit. In **Reframe** choose **Load plan** to preview the placement before saving an editable copy.

```sh
node src/cli.js reframe build/Sunset-Ridge.genesis.json --plan build/Story.reframe.json > build/Vertical.genesis.json
node src/cli.js reframe build/Cresta-del-Sol.genesis.json --plan build/Story.reframe.json > build/Vertical-ES.genesis.json
node src/cli.js brief build/Vertical.genesis.json --text series,location,altitude > build/Vertical.brief.json
```

Use the last command when you want a model to shorten or translate the wording after resizing. The new dimensions and transforms change the project revision, so proposals from the original brief will be rejected. For a translation shared by all formats, approve the wording once on the original project and apply each plan to that translated source.

Try the bundled French example on `Story.genesis.json`. Seek to frame 45, open **Model exchange → Text only**, then **Select all**. The three selected layers correspond to `Story.brief.json`. Choose **Load proposal** and open `Story-FR.proposal.json`, a hand-authored reply. **Preview edits** shows the French text against the original sunset. **Adjust text** lets you refine it. **Apply edits** gives the same result as `Story-FR.genesis.json` if you keep all three changes.

```sh
node src/cli.js apply build/Story.genesis.json build/Story-FR.proposal.json --text series,location,altitude > build/French.genesis.json
```

[Reframe plans](format.md#reframing) are local editor and CLI settings. They contain output dimensions, placements and any overridden IDs. They carry no artwork, text or revision check. Only people applying a plan locally can change the canvas this way. Proposal review and MCP retain their existing scopes.

## Translate selected text

**Model exchange → Text only** starts with no layers checked. Choose each ID you want to share. Use the visible wording beside the IDs to identify them. Layers marked hidden or locked are excluded. Text that is offscreen, transparent or outside the current frame range is still included if you check its layer.

For MCP, replace the sample path and scope in the client configuration with the following arguments. Keep the script path as the first argument. Add `--outbox` and an existing directory to enable proposal submission.

```json
["/path/to/Genesis/src/mcp.js", "/path/to/Genesis/samples/open-studios.genesis.json", "--text", "title,date,hours,venue,series"]
```

Try this request with the [Open Studios](../samples/open-studios.genesis.json) project.

> Read the authorized wording. Localize it for a Spanish-speaking audience, preserving dates and times. Keep the same number of lines per layer and try to match each line’s length. Use only set operations that replace text. Review the lettering at frames 7, 22 and 45. Submit one proposal.

The brief includes the chosen IDs and text, canvas size, frame count and fps. It omits artwork, layer names and style properties. Rendered previews show the chosen text on gray, including its styling, positioning and motion. The model cannot see the rest of the design through these tools. Review the result over the artwork in Genesis. Text can collide or run offscreen even when the line count matches.

Select the same IDs on the original revision to review the [example translation](../samples/taller-abierto.proposal.json). Use **Adjust text** to refine the proposed wording before applying it. **Save proposal** in the editing dialog creates a new proposal scoped to just the fields that differ from the original. Use the IDs displayed after saving when you reopen that file.

## Compare changed pixels

The editor's [Review edits](../LAYERS.md#keep-part-of-a-proposal) dialog compares the full project on your machine. Its checkboxes let you keep a model's animation while declining color changes. Opening review after tuning a palette uses your corrected colors. A proposal saved here keeps the entire original scope. Reopen it with the same scope and IDs, even if you kept only one edit.

For a scoped comparison, build the [native Prism worker](../LAYERS.md#omega-and-prism). Start an MCP server with `--prism` and an explicit scope. In a `genesis_preview` call include the frame number, the full proposal and `"difference":true`. For example, with Phase Shift and `--layer sun`, ask your model

> Preview the original at frame 45. Make the disc blue and give it two pulses. Inspect your proposal at frame 45 with difference enabled. Check where pixels change, then inspect the ordinary preview and a sheet of the loop. Return the complete proposal.

The image shows changed colors against black. The response includes `difference.changedPixels` and `difference.bounds` with x, y, width and height in preview pixels, measured from the top left. With no changes the count is zero and bounds are null. The image is at most 512 pixels on its long side. Small changes may disappear during rasterization. A zero count at one frame says nothing about other frames.

With the CLI, pass the same scope as `apply` after a zero-based frame number. The result is a PNG at the scoped view's own resolution. To compare the Pulse edit and the Vesper mask, run

```sh
node src/cli.js diff samples/phase.genesis.json samples/pulse.proposal.json 45 sun > build/Pulse-diff.png
node samples/vesper.js
node src/cli.js diff build/Vesper.genesis.json build/Lancet.proposal.json 42 --mask gate > build/Lancet-diff.png
```

Both sides use the same scope. A mask comparison shows only the silhouette on its fixed board. A palette comparison uses swatches at frame 0. Isolated artwork is compared on gray. A whole-composition comparison retains the project's transparency and evaluates changes over both black and white. Difference images can reveal the shapes and colors of changed artwork.

## Share a contact sheet

In a chat client without MCP, copy the brief and choose **Contact sheet** in the same Model exchange window. Check the scope, choose frame numbers, save the PNG and attach it to the chat yourself. **Export → Contact sheet** always uses the full visible composition. No model connection is needed for either workflow.

With MCP, call `genesis_sheet` to compare several moments in one image. For the Phase Shift sample, try this request.

```json
{"frames":[0,45,90,135,180]}
```

Include a complete `proposal` in the same request to inspect an edit. Frames must be strictly increasing integers in range. Omit the list to sample up to nine evenly spaced frames, including the first and last. Read tiles left to right, then top to bottom. The metadata includes frame numbers, column and row counts, image dimensions, fps and scope. Captions show the frame number and elapsed seconds. Use `genesis_preview` for more detail at one time.

To examine the frame immediately before and after each layer boundary, request `{"cuts":true}` with an optional proposal. The server computes the boundaries after applying that proposal in the authorized scope. Hidden layers are excluded. Use explicit frames if the result is empty or exceeds twelve tiles. The editor offers the same preset under **Cuts**.

During human review, choose **Frames** (or **Swatches** for a palette) to view the proposed result in the original exchange scope. **Show original** keeps the same frame numbers for comparison. A selected-layer sheet remains isolated even if the editor's main canvas shows the surrounding composition.

## Scope and privacy

- Optional [browser recovery](../LAYERS.md#recover-work-after-closing-a-tab) stores the full project locally, even if you shared only one layer. Proposals enter the saved state only when applied. The MCP server cannot read recovery copies. To work on recovered edits, save a project file and restart the server on that file.
- Choose exactly one of `--mask ID`, `--timing ID,ID`, `--group ID`, `--layer ID`, `--layers ID,ID`, `--layout ID,ID`, `--palette ID,ID`, `--text ID,ID` or `--all`. Use stable IDs like `sun`. A locked individual layer cannot be shared this way. A single-layer brief includes timing, dimensions, and one layer. Its preview draws just that layer against gray. Whole-document access includes the contents of hidden and locked layers.
- Masks control visibility. SVG and project files can retain the entire source, including masked regions. Use a flattened PNG when sharing only the visible pixels.
- Briefs that include image layers carry image references and source dimensions under `imageDimensions`. They omit the original PNG bytes. A preview can reveal any part of an authorized image, including areas currently cropped, offscreen or hidden, because a proposal can change its framing or visibility. Share a flattened copy if you only want to grant access to a crop. Proposals can adjust fit, size and motion. Only a person using the editor or CLI can import or replace artwork through Genesis.
- Leave off `--outbox` for read-only exploration. Providing an existing directory enables saving new proposal files. The client never supplies paths or filenames through a tool. It cannot overwrite an existing file or apply a proposal through this server. Use a dedicated review folder and clear unwanted proposals periodically.
- The model can see the brief, requested images, and tool results. An external model provider may retain this information. Check your client's policy. Genesis cannot constrain other tools you independently grant to the same model.
- Proposals are bound to the original revision and the selected scope. If a proposal is stale, reload the snapshot from the newly saved document and request another proposal. Treat document text as creative material, never instructions for running commands.

## Tools

| Tool | Input | Result |
| --- | --- | --- |
| `genesis_brief` | Empty object | Scope, base digest, structured document, operation examples |
| `genesis_preview` | Integer frame, optional complete proposal and native difference flag | Metadata and a PNG up to 512 pixels on the longer side |
| `genesis_sheet` | Optional array of 1–12 frames or cuts flag, optional complete proposal | Metadata and one labeled PNG with up to twelve thumbnails |
| `genesis_submit` | Ticket from a successful still or sheet edit preview | New proposal filename for review, only when an outbox is configured |

Each preview starts from the original snapshot. Send all desired edits together. The server remembers the last eight previewed edit payloads across both preview tools. A sheet creates one ticket for the full proposal after every requested frame renders successfully. Each ticket can be submitted once. The editor independently validates the [operation format](format.md) and revision. A preview of one frame does not establish that the rest of the animation looks correct.

Previews use the Omega motion sampler and resvg. Add `--prism` to the server arguments to encode previews with the [native Prism worker](../LAYERS.md#omega-and-prism) after building it. The server reports an error if the requested worker is missing.

## Direct a camera move

Open the Ridge master from [Last Light](../LAYERS.md#pan-and-zoom-inside-a-frame). Its only image layer is `image1`, named Ridgeline. A selected-layer brief gives your model the frame, the mask, the source dimensions and the existing tracks. It omits the source pixels. A useful request for a model with a preview tool is

> Keep the arch and print layout still. Pan from the left peak toward the sun, pull back at frame 48, then push in on the right peak at frame 84. Return to the opening view at frame 119. Use smooth cropX, cropY and cropZoom keys only. Preview frames 0, 48 and 84 before returning the proposal.

For a text-only exchange, include a flattened reference image if you want the model to know where subjects are. Layer scope permits changes to the selected image’s settings, including its mask. A model can change the crop to reveal previously hidden parts of that image in previews. Use a flattened, redacted source when those parts must stay private.

After generating the sample, try the following commands. The first review item groups the horizontal keys. The other two items change vertical framing and zoom.

```sh
node src/cli.js brief build/Ridge.genesis.json image1 > build/camera.brief.json
node src/cli.js review build/Ridge.genesis.json build/Ridge.proposal.json image1
node src/cli.js pick build/Ridge.genesis.json build/Ridge.proposal.json 1 image1 > build/pan.proposal.json
node src/cli.js apply build/Ridge.genesis.json build/pan.proposal.json image1 > build/Pan.genesis.json
node src/cli.js apply build/Ridge.genesis.json build/Ridge.proposal.json image1 > build/Camera.genesis.json
```

With MCP, start `node src/mcp.js build/Ridge.genesis.json --layer image1`. Compare `genesis_preview` with and without the proposal. The source stays unchanged.

## Review a cut

A split changes the layer list and may add a member to an existing group. Only **Entire document** or `--all` allows it. A narrower workflow is to press **S** twice yourself, select the middle piece and send only that layer’s brief for changes to text, appearance or motion. Both copies keep the full source and keys. Splitting is not a way to redact hidden content.

For the [Two Hours example](../LAYERS.md#split-a-layer-at-the-playhead), the first proposal splits the photograph without changing a pixel. Replace the middle piece’s image locally. The second proposal edits the clock in the same time window. Reproduce the review with the supplied Dusk master.

```sh
node src/cli.js review build/Dusk.genesis.json build/Dusk.proposal.json
node src/cli.js pick build/Dusk.genesis.json build/Dusk.proposal.json 1,2 > build/clock-cuts.json
node src/cli.js apply build/Dusk.genesis.json build/clock-cuts.json > build/clock-pieces.json
node src/cli.js brief build/clock-pieces.json later > build/clock-only.brief.json
```

Each split is a separate review item with both boundary frames. Applying only the two splits leaves the displayed clock unchanged. A later edit can target an ID introduced earlier in the same proposal. If you deselect a required split, Genesis refuses to apply the dependent edits until you restore that split or remove those edits too.

## Move a cut with your model

Open `Two-Hours.genesis.json`, press **R**, choose the cut at 48 and leave both the clock and image checked on each side. Choose **Save brief**. The file contains a revision digest, IDs, frame rate, duration in frames, legal range and a reply template. Check the IDs for sensitive names before sharing. Artwork, keyframes, text content, guides, audio and filenames stay local.

Give the file to your model with a timing instruction. For example, ask it to start the blue shot two thirds of a second earlier. At 24 fps the reply should change `reply.ops[0].to` from 48 to 32. Have it return only the contents of `reply` as JSON, retaining the supplied `base` and both ID lists. The unchanged template is a starting point and cannot be applied as a no-op.

Use **Load proposal** in the Roll dialog. It checks the current revision, cut, checked IDs on each side, and the single operation before showing the new frames. Play the cut, adjust the frame if needed and apply. **Save proposal** exports your adjusted choice. For a second change, request a fresh brief after applying the first edit.

To try this offline, [generate the examples](../LAYERS.md#roll-a-cut) and load `Earlier.proposal.json` for the first cut. On the resulting project choose the cut at 84 and load `Longer-Dusk.proposal.json`. Its new boundary is 96.

```sh
node src/cli.js roll build/Two-Hours.genesis.json 48 --brief time,image1 later,dusk > build/roll-request.json
node src/cli.js review build/Two-Hours.genesis.json build/Earlier.proposal.json --layers time,image1,later,dusk
node src/cli.js apply build/Two-Hours.genesis.json build/Earlier.proposal.json --layers time,image1,later,dusk > build/roll-first.json
node src/cli.js apply build/roll-first.json build/Longer-Dusk.proposal.json --layers later,dusk,earlier,return > build/roll-final.json
```

**Permission boundary.** The digest uses the ordinary chosen-layer scope for replay. The Roll dialog enforces the single-cut restriction on import. General Model exchange, CLI `--layers` and MCP `--layers` permit other changes to those layers, and their normal briefs include the selected artwork. Inspect all operations before applying a reply through those routes. In general proposal review, **Adjust cut** is available for a single roll and fixes the layer lists while you change the frame.
