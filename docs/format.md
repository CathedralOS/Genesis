# Genesis 1

See [Phase Shift](../samples/phase.genesis.json) for a complete example.

A document has a nonempty title, integer width and height from 1 to 4096, a background color, an integer frame count from 1 to 65536, and an integer fps from 1 to 120. The `genesis` version must be 1. Layers paint from bottom to top. All colors are six-digit hex with a leading #.

```json
{
  "genesis": 1, "title": "Hello",
  "width": 800, "height": 600, "background": "#ffffff",
  "frames": 61, "fps": 30,
  "layers": [
    {
      "id": "label", "type": "text", "text": "Hello",
      "x": 40, "y": 300, "size": 84, "fill": "#222222",
      "tracks": {
        "x": [
          {"frame": 0, "value": 40, "ease": "smooth"},
          {"frame": 60, "value": 400}
        ]
      }
    }
  ]
}
```

## Templates and variants

A separate template file defines fields for an existing project. The project itself retains the ordinary Genesis 1 format. For a master with a text layer named `label`, a minimal template could be

```json
{
  "template": 1,
  "fields": [
    {"key":"Title","targets":[["label","text"]],"limit":20},
    {"key":"Ink","targets":[["label","fill"]]}
  ]
}
```

- Use 1–64 distinct field keys matching `[A-Za-z][A-Za-z0-9_-]{0,47}`. A field binds 1–256 unique layer ID and property pairs. A target can appear only once across all fields. Linked targets must have exactly matching values and types. Hidden or locked layers and members of hidden or locked groups are unavailable.
- A text target uses `text`. Replacement strings keep the original number of LF-separated lines. The optional limit counts UTF-16 units including line breaks, must fit the original text and defaults to 512. A color target is an existing solid `fill` or `stroke`, or a zero-based stop such as `fill:1`. Replacing a stop preserves its position, opacity and animated gradient geometry.
- A still image target uses `image`. The optional top-level `images` object maps up to 32 labels to base64 PNGs using the project image rules, with 8 MiB and 16 megapixels across the library. Labels use the field key syntax. Image fields require at least one choice. All image fields share this library. A replacement keeps the frame, fit, mask and animation. Shared source assets stay in place for unchanged layers. Sequences are excluded.

The brief's base is the project revision algorithm applied to `{doc,template}`. Use it verbatim in a separate batch file, for example

```json
{"base":"<digest from the brief>","variants":[
  {"name":"Spring","values":{"Title":"In bloom","Ink":"#814362"}},
  {"name":"Winter","values":{"Ink":"#5288ad"}}
]}
```

A batch contains 1–32 rows with distinct names after trimming, each 1–64 UTF-16 units without control characters. Each values object can set only exposed keys. Omitted fields retain their master values. For an image, supply an approved label. Each row starts from the same master. Replacing an image prunes unused assets before validating the result. Unknown fields, stale digests and invalid rows reject the entire batch. Project and template inputs each have a 16 MiB file limit and batch inputs have a 4 MiB limit. ZIP entries use a one-based index and a sanitized ASCII name.

## Variant tables

The alternate batch format is UTF-8 CSV or TSV up to 4 MiB, with an optional leading byte order mark. Use a single header row followed by 1–32 equally wide records. Commas or tabs delimit fields. Double quotes enclose cells containing line breaks, delimiters or quote marks. Double a literal quote inside quoted text. CRLF, LF and CR normalize to LF, including inside quoted cells. Tabs inside a value are invalid. Unknown, blank and duplicate headers are rejected. Header names are case sensitive. Columns may appear in any order.

| Column | Meaning |
| --- | --- |
| `Variant name` | Required distinct name following the JSON rules |
| One column per exposed key | Text, six-digit hex color with a leading # or an exact image choice label |
| `Genesis base` | The literal prefix `g1:` followed by the brief's 64-character digest, repeated on every row |

Missing field columns or blank cells leave master values intact. A cell containing only `\` explicitly sets an empty string. A literal leading backslash is doubled. When exporting CSV, Genesis also prefixes a backslash to strings starting with a spreadsheet formula marker such as `=`, `+`, `-` or `@`, including after whitespace. Bound import reverses this guard. Genesis treats spreadsheet content as data and does not evaluate formulas. Import columns as text in other applications. Keep the JSON copy when working with software that automatically changes dates or numbers.

The manual **Table → Open CSV** flow can stage a sheet without a `Genesis base` column. Nonempty values in these external sheets are literal strings, including leading backslashes. Review the draft before using or exporting it. To load previously generated results, keep the revision column. Neither **Load variants** nor the CLI accepts unbound tables.

## Transparency

The optional top-level `transparent` boolean defaults to false. A true value skips painting the canvas background for preview and export. The `background` field remains a required six-digit hex color so the composition can switch back to solid without losing the color. All layers draw normally. The editor stores the checkerboard and preview mattes outside the project.

- Selection projects inherit transparency. Inserting artwork into a destination preserves the destination setting. Model proposals have no operation to change the canvas or export settings.
- Whole-composition previews preserve alpha. Contact sheets flatten transparent tiles over a checkerboard. Restricted layer, group, layout, timing and text previews continue to render on neutral gray. Palette previews use their own swatch board.
- The native worker accepts little-endian u16 width and height followed by straight RGBA8. A preceding u16 pair `(0,1)` selects premultiplied RGBA8 and is followed by the usual dimensions and pixels. The pair `(0,0)` selects PNG import and `(0,3)` selects JPEG import. Both accept a little-endian u32 encoded length and exactly that many bytes, followed by EOF. Both return a metadata-free PNG. The maximum dimension is 4096. The worker checks for a complete input and rejects trailing bytes before encoding.
- A preceding u16 pair `(0,2)` selects difference mode. Send the dimensions once, followed by two premultiplied RGBA8 frames. For each channel with values C and D and alpha bytes A and B, the opaque result is `max(abs(C − D), abs((C + 255 − A) − (D + 255 − B)))`. This measures the larger channel difference over black or white. Clamp premultiplied inputs to their respective alpha bytes first. The worker writes the difference into the first frame buffer before encoding it with Prism.
- To store a premultiplied channel C at alpha A, the worker writes zero for A=0 and otherwise rounds C × 255 / A to the nearest byte, clipping at 255. The alpha byte is preserved. Quantization can affect RGB at low alpha. Each APNG frame replaces the entire prior canvas, including all transparent pixels.

## Layers

Every layer has a unique ASCII id starting with a letter followed by up to 63 letters, digits, underscores or hyphens. Every layer requires type, x and y. Shapes and text require fill (possibly `none`) and accept stroke and strokeWidth. Optional fields for all types are name, hidden, locked, scale, opacity, rotation in degrees and tracks.

| Type | Geometry | Optional |
| --- | --- | --- |
| group | Pivot position x and y, fixed pivot, members | No paint |
| image | Center x and y, width, height, asset | fit of contain (default), cover or stretch |
| path | Origin x and y, points | closed, draw, drawEase |
| rect | Center x and y, width, height | radius |
| ellipse | Center x and y, width, height | copies from 1 to 128, turn in degrees per copy |
| text | Anchor x and first baseline y, text, size | font of sans, serif or mono, weight of 400 or 700, spacing, align, lineHeight, entrance |

Scale defaults to 1 and must stay between 0.01 and 10. Opacity ranges from 0 to 1. A track overrides an entire base property. All layers accept x, y, scale, opacity and rotation tracks. Images also accept crop tracks. Paths also accept a track per anchor. Gradients accept a track for the two handles together. Keys require strictly increasing zero-based integer frame numbers, value, and optionally ease. The first and last values extend to the composition ends. The earlier key selects the outgoing curve. For normalized time t from 0 to 1, the available curves are `linear` (default), `smooth` (t² × (3 − 2t)), `ease-in` (t²), `ease-out` (t × (2 − t)) and `hold` (stay at the first value until the next key). The Omega sampler computes normalized progress with a denominator of 65535. Endpoint keys are exact.

## Gradients

The `fill` and `stroke` of any shape, path or text layer accept a solid color or a gradient. Fill also allows `"none"`. The composition uses a solid color when its background is visible. Images and groups have no paint fields.

```json
{
  "id":"disc","type":"ellipse","x":400,"y":300,"width":320,"height":320,
  "fill":{
    "type":"radial","line":[-40,-30,150,0],
    "stops":[
      {"at":0,"color":"#fff4ae"},
      {"at":0.45,"color":"#ff752e"},
      {"at":1,"color":"#932875","opacity":0.5}
    ]
  },
  "tracks":{"fillLine":[
    {"frame":0,"value":[-40,-30,150,0],"ease":"smooth"},
    {"frame":48,"value":[40,-30,190,0]}
  ]}
}
```

- The line contains four finite layer-local coordinates in pixels, each within ±16384. Its endpoints must be at least 0.01 pixels apart. For `linear` they mark the start and end. For `radial` they mark the center and a point on the circumference. The paint follows the drawing through layer and group transforms. Each rotated ellipse copy repeats its local paint.
- Use 2–8 stops. The `at` values must increase strictly in the inclusive range 0–1. The first and last colors extend beyond the stops. Each stop requires a six-digit hex color with a leading #. Optional opacity is in 0–1 and defaults to 1.
- Key `fillLine` or `strokeLine` only while the corresponding gradient exists. Each key holds a complete line. Omega samples the outgoing easing once for the four coordinates. A sampled line shorter than 0.01 paints the final stop including its opacity. This can happen when two endpoints cross between valid keys.
- Stop positions, colors, opacity and type are static. A standard `set` replaces the entire paint object. Clear its line track before switching to a solid, or replace both in one edit preserving any other tracks. Removing a line's last key restores its base coordinates.

## Motion groups

```json
{"id":"rotor","type":"group","members":["sun","orbit","core"],"pivot":[833,438],"x":833,"y":438}
```

A group takes one layer slot and draws nothing. Its members are 1–255 distinct existing artwork IDs. Controllers cannot be members. A layer can belong to only one group. Adding a controller requires visible, unlocked members. The CLI uses the canvas center as the pivot when both coordinates are omitted. Each pivot coordinate must be within ±16384.

Sample controller and member at the same composition frame. For local member position P and fixed pivot C, the displayed origin is `[group.x,group.y] + rotate(group.rotation, group.scale * (P - C))`. Positive angles rotate clockwise in canvas coordinates. Scales multiply and angles add. The controller preserves the paint slot of every member, even if other artwork falls between them. Member and controller opacities and fade gains multiply before each member draws. Hiding a controller or trimming its range suppresses its members outside the visible interval. Shifting controller timing leaves member timing unchanged.

`inspect` retains local values and adds a computed `world` pose to each sampled member. Never store the computed fields in project files. Remove a group to restore local poses. Release a member before removing its layer. Releasing the last member removes the controller. Setting `members` or `pivot` through a proposal is invalid.

Group scope binds the digest to `{group:[controllerID],doc}`. Only `key`, `retime`, `unkey`, `shift` and `set` on that controller are permitted. The allowed set fields are x, y, rotation, scale, opacity, tracks and span. A single layer scope must target artwork. Layout operations cannot target members directly.

## Reusing artwork

Selection exports are ordinary Genesis 1 files. The title comes from the selection name or ID. The file keeps the source background, canvas dimensions, frame count and fps. A group retains its member IDs, relative paint order, locks, local tracks and controller. A single member cannot be exported alone while it depends on a controller. Hidden selections and groups with hidden members cannot be transferred.

Insertion appends the selected layers in source order and keeps the destination background and canvas. Every free layer ID is reserved before conflicting IDs receive numeric suffixes beginning with `_2`. Long names are shortened to stay within 64 characters. Member references follow the remapped IDs. Identical embedded PNG data reuses an existing destination asset. Replacing that art later still forks the reference. The original source and all previous destination layers remain unchanged.

The base position of the imported root defaults to its stored x and y. For each position key, the new position is `newBase + scaleFactor × (key − oldBase)`. The factor multiplies base scale and scale keys. Group members retain local geometry. The fixed group pivot stays in the original coordinate system.

The start offset maps source frame 0 into the destination. The full source timeline determines how much space the insertion occupies, including any empty leading frames or trailing hold. Where necessary an explicit span keeps the imported artwork inside its own time window. Existing destination layers that run to the composition end follow the new duration.

For **Keep seconds**, Omega maps a timestamp `t` to `floor((t × targetFps + floor(sourceFps / 2)) / sourceFps)`. A half-frame tie rounds up. Request mode 65533 in the motion stream returns an integer frame number. The host checks timeline capacity before conversion. The mapping applies to every key, span boundary, fade edge and path reveal endpoint. Text duration and stagger convert as intervals. Integer rounding can alter interpolation between keys. **Keep frames** uses the original values with just the start offset.

A collision on one track, a fade or reveal reduced to zero, a line entrance that cannot fit, or a document limit violation rejects the entire import. These are human and CLI actions. Model proposals cannot read other project files or insert external artwork.

## Reframing

A `.reframe.json` file describes a local change of canvas coordinates. The result is an ordinary Genesis document. This example centers a landscape 80 pixels to the left of the destination center and places one title group relative to the bottom left corner.

```json
{
  "reframe": 1,
  "width": 720,
  "height": 1280,
  "base": {"mode": "fill", "dx": -80},
  "overrides": [
    {"id": "wayfinder", "mode": "fit", "anchor": "bottom-left", "zoom": 145, "dy": -24}
  ]
}
```

- Require version 1 and integer output dimensions from 1 to 4096 px. Plan files are limited to 256 KiB. Reject unknown fields.
- `base` is optional. It applies to every top-level layer without an override, including hidden and locked layers. `overrides` defaults to an empty list. Allow up to 256 distinct IDs of visible, unlocked groups or ungrouped layers. Each placement uses the original canvas independently. Missing fields in either placement use the defaults below.
- For horizontal and vertical ratios of output to input dimensions, choose the smaller for `fit` (default), larger for `fill`, horizontal for `width`, vertical for `height`, or 1 for `actual`. Multiply by `zoom` divided by 100. Zoom ranges from 1 to 10000 and defaults to 100.
- Use the same `anchor` on the source and destination. Options are `top-left`, `top`, `top-right`, `left`, `center` (default), `right`, `bottom-left`, `bottom` and `bottom-right`. On each axis, take the remaining space after scaling, multiply by 0, 0.5 or 1 according to the anchor and add `dx` or `dy` in output pixels. Both offsets default to 0 and allow ±32768.
- Multiply each root's base and keyed scale by the scale factor. Multiply base and keyed positions by the same factor and add the offset. Members inherit this through their group. Pivots, member coordinates, masks, timing and flags keep their original values. Reject the entire change if any transformed value fails document validation.

The plan carries no revision. Reusing it on a differently sized source recalculates the scale factors. Reapplying it to its own output can move artwork again.

## Masks

Every artwork layer and group can carry one optional `mask` object. A layer can also inherit a second mask from its group. The following layer moves the bottom right corner of a triangular window during the first 12 frames.

```json
{
  "id":"window","type":"rect","x":200,"y":150,"width":300,"height":200,"fill":"#ffcc88",
  "mask":{"points":[[-120,80],[0,-90],[120,80]]},
  "tracks":{"mask:2":[{"frame":0,"value":[120,80]},{"frame":11,"value":[60,80]}]}
}
```

- `points` has 3–512 local anchors using the [path format](#paths). Paths and masks share the 8192-anchor project limit. The only other field is optional boolean `invert`, default false.
- Close the contour and apply the even-odd fill rule. Inversion keeps the exterior within the canvas. A member uses its world pose, and a group uses its moving pivot, scale and rotation. Intersect the resulting clips with each other and any image crop. Draw members in their original stacking order.
- The SVG renderer chains clip paths in canvas coordinates and applies opacity once to the clipped artwork. This keeps large translucent images intact when part of a masked composition falls outside the new canvas.
- `mask:N` addresses a zero-based anchor. It uses the same interpolation and hold rules as `point:N`. The two sets of tracks are independent. Keep the point count fixed while any mask tracks remain. An empty mask object is a removal instruction in a `set` operation only. Remove mask tracks first or supply the remaining tracks in that same operation.
- Mask scope hashes `{mask:[id],doc}` and requires an existing mask on a visible, unlocked layer or controller. A hidden parent blocks member access. Allowed operations are `set` with a complete mask as its only field and `key`, `retime` or `unkey` with an explicit `mask:N` property. The mask must remain present.
- Group motion scope prohibits direct mask edits. While mask keys exist, it also forbids replacing tracks and moving or removing keys without specifying a property. A controller `shift` still carries every controller key with its span.

## Paths

A path contains one connected contour. Use 2–512 anchors per layer and up to 8192 across all paths and masks in a document. Set `closed` to true to join the last point to the first. A closed contour requires at least three points. The following open arch takes 24 frame intervals to draw.

```json
{
  "id":"arch","type":"path","x":200,"y":200,
  "points":[[-120,0,0,0,0,-100],[120,0,0,-100,0,0]],
  "fill":"none","stroke":"#ffe353","strokeWidth":6,
  "draw":24,"drawEase":"smooth"
}
```

- Each anchor is either `[x,y]` or `[x,y,inDx,inDy,outDx,outDy]`. Numbers must be finite and within −16384 to 16384. The first pair is relative to the layer origin. Both handle pairs are offsets from the anchor itself. Positive Y points downward.
- A segment uses the outgoing handle of its start and the incoming handle of its end. Missing handles have zero offset. Two zero offsets produce a straight line. Rotation, scale and translation apply to the whole contour. The editor numbers points from 1 and the JSON `point` operation indexes them from 0.
- Fills use SVG’s nonzero rule. An open path with a fill has an implicit straight closing edge for the fill only. Use `"fill":"none"` for an unfilled stroke. Round caps and joins apply to the outline.
- `draw` defaults to 0. A positive integer enables a stroke reveal from the first source frame through source start + draw, which must fit within the source timing. Set a stroke color and a positive stroke width for a visible reveal. `drawEase` accepts the transform easing names and defaults to linear. Trimming an unsplit start restarts the reveal there. A split retains the original progress. Shifting the layer moves the entire effect.
- The Omega sampler supplies normalized progress, reported as `drawProgress` by CLI inspection when the effect is active. The renderer estimates distance with 32 equal parameter steps per cubic, finds the tip and splits the last segment with de Casteljau subdivision. The exported SVG retains a cubic curve. Distance and therefore speed are approximate. Stroke distance is measured on the sampled contour at each frame.

### Animated anchors

Use a track named `point:N` for a single existing anchor, where N is its zero-based decimal index without leading zeros. For instance, these tracks move **Point 2** from a corner to a curve over 24 frames.

```json
{
  "point:1": [
    {"frame":0,"value":[40,0],"ease":"smooth"},
    {"frame":24,"value":[40,-80,-18,0,18,0]}
  ]
}
```

Each value is a complete anchor in the same local coordinates as `points`. The Omega sampler supplies one eased fraction for both coordinates and all four handle offsets. A corner contributes zero handle offsets when interpolating to or from a curve. At a key, the pose preserves the original two- or six-number array. The first and last poses hold outside the keyed interval. Layer transforms apply afterward. CLI `inspect` reports the sampled local coordinates in `points`.

The track overrides its entry in the base array. Removing its last key restores that base entry. Keep anchor indices stable while editing a path. To change the point count, first remove all point tracks or replace `tracks` in the same `set` operation with only the desired transform tracks. **Freeze points** in the pen writes the sampled contour to the base array and removes all point tracks.

## Text and line entrances

```json
{
  "id":"title", "type":"text", "text":"OPEN\nSTUDIOS",
  "x":45, "y":268, "size":114, "weight":700, "fill":"#fff1df",
  "align":"left", "lineHeight":0.88, "spacing":-5,
  "entrance":{"duration":15,"stagger":7,"rise":56}
}
```

Text accepts up to 32 lines and 512 UTF-16 units in total. Use LF (written as `\n` in JSON) to separate lines. Other control characters below U+0020 are invalid. Empty lines consume vertical space and stagger time. Each line counts toward the drawing limit. Multiline text preserves ordinary spaces. For compatibility, a single line follows SVG’s default whitespace handling.

Each line uses the same `align` of `left` (default), `center` or `right`. Its baseline in layer coordinates is the zero-based row number times `size` times `lineHeight`. Line height ranges from 0.25 through 5 and defaults to 1.2. Layer transforms rotate and scale the entire block around the first line’s anchor. Text stays editable and uses installed fonts. There is no automatic wrapping.

The optional `entrance` object requires a positive integer `duration` in frame intervals. Optional `stagger` is a nonnegative integer delay per row. Optional `rise` is a signed distance in local pixels from −4096 to 4096. Both default to zero. The entrance starts at the first source frame plus the row number times stagger. The final line must finish by the last source frame. This example reaches its final layout at frame 22.

The Omega module computes a cubic ease-out fraction p = 1 − (1 − t)³ from elapsed time divided by duration and clamped to [0, 1]. The line’s local opacity is p and its baseline offset is rise × (1 − p). Layer fades, opacity and transforms still apply to the group. The CLI’s `inspect` includes each line’s text, local y and local opacity in `lines`. Fully unrevealed lines are omitted from frame SVGs.

## Layer timing

An optional `span` on any layer specifies an inclusive range and two linear fades. The following layer appears for one second at 24 fps with five frame intervals of fade at each end.

```json
{
  "id":"word", "type":"text", "text":"IN", "size":80,
  "x":120, "y":220, "fill":"#ffffff",
  "span":{"first":24,"last":47,"fadeIn":5,"fadeOut":5}
}
```

All span values are optional integers. First defaults to 0 and last to frames minus one. First may equal last. An unsplit one-frame layer cannot have a fade. Both fade lengths default to zero. They must be nonnegative and their sum cannot exceed the source interval length defined below. Explicit endpoints must fit inside the composition. Omitted endpoints follow changes to its duration.

The Omega timing module computes a linear exposure between 0 and 1, quantized in steps of 1/65535. Exposure is zero outside the range. A positive fade in starts at zero on the first source frame and ends at one after fadeIn intervals. Fade out starts at one on the last source frame minus fadeOut and ends at zero on the last source frame. Zero-length fades are hard cuts. The CLI's `inspect` reports the sampled opacity, exposure for timed layers, and `effectiveOpacity` after applying exposure and the hidden flag. The renderer excludes layers with zero exposure, including the bytes of any artwork used only by those layers.

Tracks always use absolute composition frames. A trim preserves keys outside the visible range and still evaluates their interpolation. Use `shift` to translate an entire layer in time.

### Split pieces

The optional span fields `lead` and `trail` are counts of hidden source frames before and after the visible interval. Both default to zero. The source runs from `first - lead` through `last + trail`. Both counts must be nonnegative and `last - first + lead + trail` must be at most 65535. The visible endpoints must remain in the composition. The source can extend beyond it after moving a split piece.

For example, splitting a layer visible from frame 2 through 17 before frame 7 produces a left span with `first: 2, last: 6, trail: 11` and a right span with `first: 7, last: 17, lead: 5`. Both retain the original fade lengths. The first visible frame on the right uses five elapsed frames of source time. The Omega sampler evaluates fades, stroke reveals, line entrances and sequence playback relative to the source start. The visibility check still uses the visible endpoints. Repeated splits accumulate the hidden frame counts.

Both pieces keep all absolute keys, including keys outside the visible interval. Editor trim handles on a split piece adjust the hidden counts to preserve the source timing while revealing or hiding frames. Extending beyond the available source extends that interval. Resetting the span clears both counts and both fades. Retiming maps the visible cuts and source interval together. A hidden endpoint outside the composition follows the nearest timing segment’s speed. During frame-rate conversion, the boundary between pieces maps once so their frame ranges remain adjacent.

### Rolling a cut

A roll moves a shared boundary in one operation. Frame numbers start at zero. For example, move an image and its clock label together from the first incoming frame 48 to frame 32.

```json
{"op":"roll","from":48,"to":32,"outgoing":["time","image1"],"incoming":["later","dusk"]}
```

Each outgoing layer must end at `from - 1`. Each incoming layer must start at `from`. Use two nonempty lists with no repeated ID across either side. Group controllers, hidden or locked layers and members of hidden or locked groups are ineligible. The affected edges must be within the parent span. Other layers at the same boundary can stay out of the edit.

The new last outgoing frame is `to - 1`. The new first incoming frame is `to`. The two cut positions must be different integers. Each layer keeps at least one visible frame within its parent. The outer endpoints, absolute keys, guides, recording and total duration stay fixed. The editor intersects the allowed ranges for all listed layers.

The outgoing `trail` and incoming `lead` adjust to preserve source time. A fade out limits outgoing extension to the source end. A fade in, stroke reveal, line entrance or image sequence limits incoming extension to the source start. Otherwise the source interval can grow on that side up to 65536 frames. Review keeps both sides in a single item and shows the frame before and at each of the original and proposed cuts.

## Audio

The optional top-level `audio` object holds a single local recording. The first four keys are required when present. The WAV and unique PNG assets together may use up to 8 MiB before base64 encoding.

| Key | Value |
| --- | --- |
| `wav` | Standard padded base64 of a normalized RIFF WAVE file without a data URL prefix |
| `offset` | Integer from −65535 to 65535. Frame at which the first selected sample would play. A negative value trims the beginning during playback. |
| `gain` | Integer percent from 0 to 200. Unity is 100. |
| `muted` | Boolean. True silences playback and rendered WAV ranges. |
| `fadeInMs` | Optional integer from 0 through 60000. Linear fade from silence, in milliseconds. Defaults to 0. |
| `fadeOutMs` | Optional integer from 0 through 60000. Linear fade to silence, in milliseconds. Defaults to 0. |
| `trim` | Optional object with integer `start` (inclusive) and `end` (exclusive) in samples per channel. Omit for the full recording. |

Import accepts up to 8 MiB of little-endian PCM16, 1 or 2 channels interleaved, 8000–48000 Hz, at most 1024 chunks. Use one 16-byte PCM format chunk (or 18 with zero extension) before one nonempty frame-aligned data chunk. The stored file has a canonical 44-byte header, a 16-byte format chunk and unchanged PCM. Ancillary chunks and padding are removed.

The selected source obeys `0 <= start < end <= length`. Length counts samples in a single channel. At 24 kHz, `"trim":{"start":134400,"end":160080}` selects the 1.07 seconds beginning at 5.6 seconds, for mono or stereo. Changing the frame rate keeps both positions. Replacing a recording clears this range unless the caller specifies a new one. Selecting a different range leaves the placement frame unchanged. A negative offset skips samples from the beginning of the selection.

To render frames `first` through `last`, Omega converts `first`, `last+1` and the absolute offset from frame numbers to PCM sample positions at the source rate. Each conversion rounds to nearest with half ties up. Restore the sign of the offset and place the start of the selection at that sample. Intersect with the requested interval and pad uncovered samples with silence. Multiply the magnitude of each signed sample by gain/100 and the fade level, round half up once, restore its sign and saturate to −32768…32767. The maximum rendered WAV size is 64 MiB including the header.

Intersect the selected source with the entire composition to find the audible length `N` in samples per channel. This includes source silence. Convert each fade length from milliseconds to a number of sample intervals by rounding `ms * rate / 1000` half up. For a zero-based sample `i` inside this intersection the level is the minimum of 1, `i / rise` and `(N - 1 - i) / fall`. Omit terms with a zero denominator. Both stereo channels use the same factor. A range export retains the original `i` and `N`. Moving a track or changing the composition duration recomputes the intersection.

The Omega WASI request starts with six little-endian u16 values giving channels, gain, sample rate, mode 65529, fade-in ms and fade-out ms. Three little-endian u32 values follow for the first selected `i`, full `N` and requested sample count per channel. The payload and response contain just the selected interleaved PCM16 bytes. Omega computes ratios and saturation with integer arithmetic. The host handles silence padding, mute and the unmodified unity-gain copy. Waveform previews use approximate peaks. Guide detection reads the source before fades, volume and mute.

Changing project duration or retiming visuals leaves the recording, volume, fade settings and numeric offset unchanged. Extending at import sets the frame count to at least `offset + ceil(selectedSamples * fps / sampleRate)`. `wav --source` emits the complete normalized recording. `wav --selection` writes a new WAV header followed by the exact selected interleaved bytes. Both bypass timeline offset, gain, fades and mute. A layer extract omits audio and inserting artwork retains only the receiving project's recording.

## Timed captions

Each track is a motion group with one text layer per cue. This uses ordinary Genesis 1 fields. The first track has ID `captions`, with member IDs like `captions-001`. The importer allocates unused IDs on collision. Hide unused language tracks before rendering the full composition.

- Import plain UTF-8 SRT or WebVTT up to 512 KiB. UTF-8 BOM, LF, CRLF and CR are supported. Separate cues with blank lines. Optional numeric sequence labels are discarded. Use `HH:MM:SS,mmm --> HH:MM:SS,mmm` for SRT. For WebVTT use a `WEBVTT` header, a blank line and periods before milliseconds. WebVTT may omit hours.
- Use plain text with 1–32 nonempty lines and up to 512 UTF-16 units per cue. WebVTT decodes `&amp;`, `&lt;`, `&gt;`, `&nbsp;`, `&lrm;` and `&rlm;`. Encode literal ampersands and less-than signs. Styled cues, placement settings, comments, regions and arbitrary identifiers are outside this subset.
- One track needs one controller and 1–255 text layers within the 256-layer project limit. Cues must be chronological and nonoverlapping. Adjacent cues may share a boundary. A cue that collapses below one frame on import fails with its cue number.
- The host splits timestamps into whole seconds and a remainder. Omega's rate converter maps the remainder from 1000 ticks per second to the project's fps, rounding to nearest with half ties up. Convert each absolute boundary independently to avoid accumulated drift. A cue covering frames `[start,end)` stores `span.first = start` and `span.last = end - 1`. An exclusive end of 65536 is valid. Extension changes only the frame count on existing artwork. Layers with implicit ends continue to the new end.
- Export uses the current frame boundaries and the inverse conversion to nearest milliseconds. A round trip preserves frame ranges at every supported fps. Millisecond values between frames can change. The controller and its members must be visible and unlocked. The controller's range must include every cue. Fades, masks, opacity, position and other styling stay in the project.
- Reading speed counts Unicode code points, including spaces and one space per line break, divided by seconds and rounded up. The 20 characters per second threshold is advisory. The bounds warning checks rendered text boxes on the current frame. It cannot predict clipping by a mask, stroke edges or font substitutions in a different renderer.

## Timing guides

Optional `guides` is an array of up to 128 fixed positions on the composition clock. Use unique integer frames from zero through `frames-1` in increasing order. A guide has a frame, a nonblank single-line label of up to 64 UTF-16 units and an optional boolean `share` that defaults to false.

```json
[
  {"frame":17,"label":"Departure","share":true},
  {"frame":77,"label":"Across the lake"}
]
```

Guides survive visual retiming, frame-rate changes and audio replacement at their original frame numbers. The editor rejects a duration that would put any guide past the last frame. Extracting artwork omits guides. Inserting artwork preserves only the destination guides. A guide adds no pixels, keyframes or PCM data.

**Detection** scans the overlapping part of the selected recording before mute, fades and gain. The host computes peak absolute amplitude across both channels for each complete 10 ms window, rounding sample boundaries independently at the source rate. The integer threshold is `round(32768 × 10^(dBFS/20))`. Choose a whole number from −60 to −1 dBFS, default −32. The quiet gap is 50–5000 ms in multiples of ten, default 350 ms.

Omega mode 65530 takes the peak, threshold, quiet window count and restart bit in the frame, first, last and rise fields. A scan starts armed. The module emits 1 at the third consecutive window meeting the threshold, otherwise 0. After a trigger, rearming requires the full gap of consecutive windows below threshold. The host maps the start of the first loud window to the nearest project frame using Omega's rate converter and the placed sample offset. Duplicate frames coalesce. Existing labels and sharing flags win. Exceeding 128 guides rejects the entire addition.

**Source passages** use mode 65528 over the full recording at −32 dBFS with a 350 ms gap. In addition to the onset signal, the module emits 2 on completion of the quiet gap. Subtract the confirmation delays to recover the beginning of the first loud window and the start of the quiet gap. Include up to 120 ms of room on each side, clamped to the recording. When the recording ends during an open passage, keep its remaining samples. The CLI reports the sample rate, total length and a list of one-based passage numbers with sample boundaries. The project stores only the selected bounds. No audio analysis results or passage numbers enter a model brief.

**Alignment** pairs ordered source events with the ordered guide frames above zero. The counts must agree. The CLI uses distinct layer cuts, while the editor can change which source events to pair. Normal marker validation and collision checks apply. The full guide list affects the revision. Only guides explicitly marked for sharing can enter a timing brief. Every other model scope omits the list.

## Retiming an animation

A composition edit takes an output frame count of 1–65536 and 0–32 marker pairs. A timing-only proposal uses the original frame count and exactly one operation.

```json
{"op":"pace","markers":[[48,33],[96,78]]}
```

The first number in each pair is an original frame. The second is its destination. Both lists must increase strictly between zero and their respective frame counts. The implicit endpoints are `[0,0]` and `[oldFrameCount,newFrameCount]`. Each marker starts the next interval. The example turns three 48-frame shots into shots of 33, 45 and 66 frames. No persistent marker data is added to the document.

- **Cuts** are the first visible frame and the frame immediately after the last visible frame. Within a source interval of length S and output interval of length D, Omega maps a boundary offset t to `floor((t × D + floor(S / 2)) / S)`. Requests use mode 65532 and encode S and D minus one. The result is relative to the destination interval start. Convert back to an inclusive last frame by subtracting one from the exclusive end. Adjacent shots share one boundary.
- **Keys** map by the ratio of frame intervals, using S − 1 and D − 1 in Omega's frame rate converter. This preserves first and last poses. A single source frame maps to the start of its output interval. Keys on layer boundaries follow those edges. Keys outside a trim stay on the shared composition clock. Values, handles, easing and ordering are unchanged.
- **Effects** map their endpoints. Fades and path reveals use the distance to the mapped endpoint. A multiline entrance keeps one common stagger, rounded from the time between the first and final row starts. Its duration is the remaining interval up to the final row's mapped end.
- **Validation** rejects overlapping keys on a track, disappearing spans or effects, and edits to locked timing fields. Rounding can change intermediate poses. A marker does not add a key or subdivide a curve. Layers with no explicit end continue to the end of the resized composition.

Timing scope hashes `{timing:ids,doc}` in document order. The scope requires distinct visible and unlocked IDs. A group expands to its members, all of which must be visible and unlocked. A member chosen alongside its group is processed once. The operation accepts only `op` and `markers`. The frame rate is fixed for all timing edits.

## Images

The optional top-level `assets` object maps IDs such as `img1` to standard padded base64 PNGs without a data URL prefix. Each ID has the form `img` followed by 1–5 decimal digits with no leading zero. Every image layer must reference a stored asset. Multiple layers can share one asset. Deleting the last reference removes the asset. An image layer might look like this.

```json
{"id":"image1","type":"image","asset":"img1","x":400,"y":300,"width":320,"height":180,"fit":"cover"}
```

Contain centers the entire source inside the box. Cover fills the box and clips excess, centering by default. Stretch scales the axes independently. Clipping never removes source data. New images start centered and shrink to fit the composition. Replacement preserves the box and animation of the selected instance.

The editor and CLI support still, non-interlaced RGB8 or RGBA8 PNGs and 8-bit grayscale or three-channel JPEGs with sides up to 4096. Both check JPEG marker boundaries and dimensions before decoding. JPEG import applies EXIF orientation once, including reflected axes, and stores opaque pixels as PNG. The same conversion applies to the editor’s template image library. Neither project JSON nor template JSON accepts raw JPEG data.

 Stored PNGs contain IHDR, IDAT and IEND only. The loader checks CRCs, compressed pixels, row filters and asset references. Each input image and the combined stored PNG and WAV data are limited to 8 MiB. Stored images may total up to 16,777,216 pixels. Document input is limited to 16 MiB.

### Image crops

`cropZoom` is a multiplier in [1, 10] over the minimum cover scale. `cropX` and `cropY` are percentages in [0, 100] of the available horizontal and vertical travel. Defaults are 1, 50 and 50 respectively. These optional image properties accept scalar tracks and use the same Omega easing as transforms. Only cover uses them. Changing fit, replacing the source or switching sequence frames keeps their values.

For a source of size W × H in a box of width w and height h, compute `s = max(w/W, h/H) * cropZoom`. In box coordinates, the center of the scaled bitmap shifts by `(W*s - w) * (0.5 - cropX/100)` horizontally and `(H*s - h) * (0.5 - cropY/100)` vertically. The layer transform applies to both the frame and the bitmap. The crop intersects the layer and parent masks. Cropping leaves the entire bitmap in the project and in exported SVGs.

## PNG sequences

An image can carry both a `sequence` array and a `playback` object. Each entry is an asset ID. The image's `asset` must be the first entry. All frames have the same pixel dimensions. Duplicate references are allowed and share the same immutable PNG.

```json
{
  "id":"image1","type":"image","asset":"img1","x":320,"y":240,"width":320,"height":180,
  "sequence":["img1","img2","img3","img2"],
  "playback":{"fps":15,"mode":"loop","reverse":false,"offset":0},
  "span":{"first":10,"last":89}
}
```

- A sequence has 2–256 entries. A project allows 8192 sequence entries across its layers. All images count toward the shared [asset limits](#images). Import reads up to 64 MiB of source files or one Genesis ZIP, checks the frames, strips ancillary data and shares identical normalized PNGs. Source file paths and names are discarded.
- `fps` is an integer from 1 to 120. Mode is `hold`, `loop` or `bounce`. Optional `reverse` defaults to false. Optional `offset` is an integer from zero through the image count minus one and defaults to zero. Replacing playback replaces the object as a whole.
- Subtract the first source frame (`first - lead`) from the project frame. For inspection outside the visible interval, clamp elapsed times to 0–65535. Omega computes `floor(elapsed × sourceFps / projectFps) + offset`. Hold clamps the index at the last image, loop takes the remainder modulo the image count and bounce reflects at each end with period `2 × (count − 1)`. Reverse reflects the result about the middle of the array. No frames are blended.
- Mode 65531 in the Omega motion stream uses elapsed frames, source fps, project fps, image count and `offset × 6 + reverse × 3 + modeIndex`. Mode indices are 0 for hold, 1 for loop and 2 for bounce. The returned word is the zero-based source index. CLI inspection reports this as `sourceFrame` and resolves `asset` to the sampled image. Exported SVGs embed only the sampled asset of each visible layer.
- Trimming an unsplit start restarts playback there. Trimming a split piece preserves its source clock. Retiming spans or transferring a sequence to another frame rate retains the source fps. Changing playback has no effect on transform keys, masks or the span. A saved document or extracted layer includes **all** source frames, even the ones outside the visible range.

### Frame archives

Export uses standard ZIP32 with stored entries. The first entry is `sequence.json`, followed by PNGs such as `frame-00015.png` in project frame order. The manifest records `genesisFrames: 1`, width, height, fps and the inclusive first and last frames. Absolute labels allow separate ranges to line up. On import the first PNG starts at the chosen destination frame.

The browser limits the ZIP to 128 MiB. The CLI streams up to 65,534 frames within the ZIP32 size limit. Genesis directly imports only the exact stored layout it writes. It checks the record names, lengths, checksums and central directory in memory. Extract other ZIPs first and select the PNG files. A one-frame export can be extracted and loaded as a still.

## Proposals

The base is a SHA-256 digest of the canonical document with recursively sorted object keys. Selected scope includes the selected ID in the digest. Copy the exact value returned by brief. Proposals contain only base and ops. Use 1–128 operations. Each intermediate state must be valid. Errors leave the original document untouched.

```json
{
  "base": "<copy the digest from brief>",
  "ops": [
    {"op":"set","id":"label","values":{"text":"Good morning","fill":"#203060"}}
  ]
}
```

- `set` merges values at the top level. Supplying tracks replaces the entire tracks object. An empty tracks object removes animation. Identity, type, asset, sequence references, group membership, pivot and lock flags cannot be set.
- `set` with `values.entrance` replaces the complete text entrance. Use an empty object to clear the effect.
- `set` with `values.span` replaces the whole range and fade specification. Use an empty span object to restore the default duration and clear both fades.
- `point` replaces one static anchor on a path. For animated anchors use `key` with a property such as `point:1`. Provide id, a zero-based index and the full replacement array in value. Other anchors are preserved. To change the number of points use `set` with a complete points array.
- [`roll`](#rolling-a-cut) takes `from`, `to`, `outgoing` and `incoming`. Whole-composition and chosen-layer proposals can roll a shared boundary.
- `split` takes an existing non-group `id`, an integer `frame` after the first visible frame and at most the last, and a fresh `newId`. Only whole-composition proposals may split. The original ends one frame before the cut. The new piece occupies the next paint slot and the next position in the same group, if any. The layer and its parent must be unlocked. Source media stays shared. See [split pieces](#split-pieces).
- `shift` uses id and a nonzero signed integer `by` in frames. It translates both endpoints and every key on the layer by that amount. If any would leave the composition, the entire proposal fails.
- `key` inserts or updates one property at a frame. Provide id, property, frame and value. Optional ease overrides the outgoing curve. Omitting ease preserves an existing curve and defaults to linear on insertion.
- `retime` moves the keys on id from an integer frame `from` to a different integer frame `to`. Include `"copy":true` to keep the originals. Optional property narrows the operation to one track. Any collision on the same property rejects the entire proposal. Keys for different properties can share a frame.
- `unkey` removes keys on id at frame. Optional property limits deletion to one track. Removing the final key on a track restores the base property. Both retime and unkey require at least one matching source key.
- `add` appends a complete group, text or shape layer in the layer field. Omit locked.
- `remove` deletes by id.
- `order` moves id to an absolute zero-based index, back to front.

A single-layer proposal can use `set`, `point`, `key`, `retime`, `unkey`, `shift` and `layout` on the selected ID. Structural edits require whole-composition scope. The [pulse example](../samples/pulse.proposal.json) uses the selected solar disc in Phase Shift.

Validation rejects unknown fields, out-of-range and nonfinite numbers, and malformed IDs. Project titles and layer names stay on one line and are limited to 512 UTF-16 units. Up to 256 layers, 2048 painted shapes and 8192 keys fit in one composition. The editor displays user text as text, never as executable markup.

## Partial review

A saved selection uses the ordinary proposal format. The original `base` binds it to the same project and scope, including IDs that receive no remaining changes. Review validates the complete reply first. It then filters the operations and validates the result against the original from scratch. Invalid combinations produce no proposal or edited project.

- `review FILE PROPOSAL [SCOPE]` emits the submitted base and numbered items. Numbers start at 1 in order of first appearance. Each item includes its kind, applicable ID or property, referenced frames and proposed edits. An edit's `index` is the zero-based position in the original operations array. Numbers apply to that exact proposal and field order.
- `pick FILE PROPOSAL N,N [SCOPE]` takes distinct item numbers. Order in the list has no effect. Original operations retain their order. A `set` contributes one item per top-level field. Selected fields stay together in that operation. Drop it if none remain. Each field value, including a whole `tracks` replacement, gradient or mask, remains intact.
- Explicit `key`, `retime` and `unkey` operations on the same layer and property form one item, even across intervening operations. Each other operation is one item. A layout, timing map or all-property key move cannot be split.
- Referenced frames include both sides of splits, explicit key times, both ends of retiming moves, timing markers, span endpoints and times in track replacements. An edit can affect other frames through interpolation or timing. A valid selection may have a different visual effect when another edit is omitted.

## Layout transforms

The `layout` operation transforms one to 256 distinct, unlocked layers at once. It modifies the existing document directly, so no new layer type or playback support is required. For example, this scales three animated layers about a point and moves them left.

```json
{"op":"layout","ids":["sun","orbit","core"],"scale":0.8,"pivot":[833,438],"dx":-40,"dy":0}
```

For pivot `[a,b]` and scale factor `s`, the new X is `a + (x − a) × s + dx`, Y is `b + (y − b) × s + dy` and scale is `s × scale`. This works independently on the base values and on each value in the corresponding tracks. Affine changes commute with interpolation, so the sampler can retain every key time and outgoing easing, even when X and Y use different curves. Local path geometry, text sizes, stroke widths, rotations, spans and image references stay unchanged. Stroke and type appear scaled through the layer transform.

The default pivot is `[0,0]` in the operation format. The editor starts at the canvas center and writes that pivot explicitly. Both pivot components are bounded by ±16384 pixels. Offsets default to zero and are bounded by ±32768 pixels. The positive scale factor defaults to 1 and must be in 0.001–1000. The usual layer limits also apply to every transformed base and key, including those outside the visible span. One invalid member rejects the entire proposal.

Layout-only scope (`--layout ID,ID`) accepts one layout operation covering exactly the authorized set. IDs must be distinct, unlocked and have the hidden flag off. The base digest binds `{layout:ids,doc}` with IDs in document order. A broader editing scope can target a subset of its authorized IDs. Palette-only and text-only scopes reject layout operations.

## Chosen layers and palette proposals

The caller specifies a nonempty list of distinct IDs of unlocked layers whose hidden flag is off. Layer span, opacity and position do not affect eligibility. The two modes bind the full source revision to distinct scopes. Internally the canonical digest covers `{layers:ids,doc}` for chosen layers or `{palette:ids,doc}` for a palette. IDs use document stacking order. A one-item list has a different digest from a selected layer or a text-only list.

- `--layers` accepts the operations available to a single selected layer across all listed IDs. It also allows a roll with both sides in the selection. Every operation must stay in that set. Setting hidden to true is disallowed. The brief includes complete selected layers. Previews render only the selected artwork against gray.
- `--palette` requires each listed layer to have a painted fill or stroke, including gradients. The brief contains IDs and these existing paint values. It excludes `fill: "none"`. A reply can use one `set` per changed layer with one or more existing color keys. A solid uses `fill` or `stroke`. For a gradient use `fill:0`, `stroke:1` and so on with zero-based stop indices. Only these scoped replies use indexed keys. Positions, opacity, type and geometry stay private and unchanged. Values must be six-digit hex colors prefixed by `#`. Adding, removing or disabling a paint, changing its width or adjusting motion fails the batch.

An operation from [Lagoon](../samples/lagoon.proposal.json) changes two colors together.

```json
{"op":"set","id":"rim","values":{"fill":"#156eab","stroke":"#8ff8ff"}}
```

## Text-only proposals

The caller provides a nonempty set of distinct text layer IDs. Every layer in this set must be unlocked and have its hidden flag off. The text-only base binds the complete source revision to the chosen IDs in document order. A one-ID text scope and a single-layer editing scope have different bases. A change anywhere in the source invalidates an old proposal.

A text-only operation replaces an entire text value. Each ID may occur once. For example, one operation for [Open Studios](../samples/open-studios.genesis.json) is

```json
{"op":"set","id":"title","values":{"text":"TALLER\nABIERTO"}}
```

Use the same line count, including any blank lines. All normal text limits apply. A proposal can omit unchanged IDs. Unknown fields, duplicate edits, non-text values and changes to any other property fail the entire batch. A successful edit leaves all layout and animation properties intact. The new glyphs can still have different widths. See the [complete five-layer example](../samples/taller-abierto.proposal.json).
