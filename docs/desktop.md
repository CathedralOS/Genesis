# Genesis desktop

Open one PNG, erase part of it, and export the result or a mask for an external editor. This is the first native editor. It has no browser, embedded model or network service. Audio, timelines and project graphs still use the existing applications.

## Run

The Linux x86-64 bundle includes an executable and a generated example. Extract it to a writable folder and run `./run` or `./run /path/to/image.png`. The tested host uses AVX2, PCLMULQDQ, glibc, X11, libX11-xcb, libxkbcommon and DejaVu Sans. Set `GENESIS_FONT` to another TrueType file up to 2 MiB. The window is 1080 × 680. Other platforms are unverified.

| Action | Input |
| --- | --- |
| Erase to transparency or restore source pixels | E or R, then drag |
| Cancel the in-progress stroke | Escape |
| Change brush diameter in image pixels | [ or ] or the slider |
| Pan | H, then drag |
| Zoom or fit | +, − or 0 |
| Compare with the read-only original | O |
| Paint while viewing inverse alpha | M |
| Undo or redo | Ctrl Z, Ctrl Shift Z or Ctrl Y |
| Export the edited PNG | Ctrl S |
| Export a replacement mask | Export mask |

The gold dot marks unsaved changes. Closing twice discards them. A PNG export records flattened pixels. The stroke history lives in memory. Exporting a mask leaves the edited image unsaved.

Genesis creates `name.png.edit-0001.png` and `name.png.mask-0001.png` beside the input. It skips existing names through 9999. A mask is opaque grayscale. White means replace and black means preserve. Partly transparent pixels get intermediate values. The preview always shows inverse alpha. When every pixel is opaque, the worker's whole-image convention produces a completely white export.

The decoder accepts PNGs up to 8 bits per channel, 8192 pixels per side, 33,554,432 pixels and 256 MiB of encoded data. Output is straight RGBA8. Metadata and animation are not preserved. The document uses 13 bytes per pixel, a 16-byte header and 16 MiB of stroke storage. Codec scratch adds to peak memory. A full history cancels the new stroke and displays a warning. Export and open the result to continue with a fresh history.

## Build from source

Place Genesis alongside these checkouts. Directory names are case sensitive. The desktop build uses local packages so it can run offline. The standalone codec workers still exercise [Omega Git resolution](omega-git.md).

| Sibling repository | Tested revision |
| --- | --- |
| Manuscript | `0f172ae8076fec58124528f32b97ab8401827023` |
| Scribe | `29f39b5461425eca4fa18f3472708a60312c6392` |
| Illumination | `164f5989473526335504f570133f2b14987518ec` |
| omega-prism | `29aa5dfdfde37b4ce7fac04e121dad709d36ec79` |

Use the Genesis compatibility toolchain for this target. The tested compiler is based on [the patched build](../LAYERS.md#build) at `1b17fcf054f8` with the bundled library from `e93953b2a292b025fc600f9a238349e09384a5ae`. The toolchain archive includes the exact patch and a launcher. Omega `512bb9f4` builds the shared engine but rejects an intermediate call in Prism's `dsp/filter/reflect.omg` under [the newer dispatch rules](https://github.com/CathedralOS/Omega/pull/29293). The desktop code passes buffers separately to avoid a native layout failure in the older compiler.

~~~sh
export OMEGA=/absolute/path/to/Genesis-Toolchain/omega
./desktop.sh /path/to/image.png
~~~

For an automated check, run these from Genesis with Python 3 and ImageMagick's `convert`. The test generates its inputs in a temporary directory. No display is required.

~~~sh
"$OMEGA" build --offline --build-dir build/desktop desktop/build.omg
omega build --offline --build-dir build/engine-native engine/build.omg
python3 test/desktop.py
~~~

The replay drives the same controls as the window. It erases, undoes, cancels a second stroke, redoes the first, then exports the mask and the edit. The test compares decoded RGBA to a separate worker invocation and checks the mask, collision handling, source integrity and rejection of truncated input.

## Rendering and parity

- `retouch/scene.omg` routes input through Manuscript slots. `preview.omg` maps pointer and canvas through the same clipped pixel-center projection. `view.omg` uses Manuscript's software painter, Scribe text and Illumination geometry. Omega WindowHost presents packed pixels.
- `image/` owns operations 12 and 13 for both the editor and the native and WASI workers. A live stroke tracks the maximum coverage per touched pixel. Commit, undo and redo use the same integer brush math. Prism reads and writes PNGs. The editor never samples a screen capture for export.
- Native and WebAssembly describe execution targets. The current desktop renderer is software. The [one-file WASI build](retouch.md) presents the same software renderer on a browser canvas. There is no GPU, wgpu or Cathedral presenter in this change.

A future accelerated preview must preserve clipping, hit tests, selection, layer order, text advances, gesture history and exported pixels. Compare the same source, font and input events against software. For preview compositing, allow at most one 8-bit step per color channel from rounding at equal coverage. Report differences in glyph or edge coverage separately and require review before accepting them. Use software for unsupported operations. Encoded PNG bytes may differ if decoded RGBA matches exactly. The existing `test/engine-native.mjs` checks native and WASI parity for worker outputs. GPU preview parity remains untested.
