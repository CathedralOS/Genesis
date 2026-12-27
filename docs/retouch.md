# One-file Genesis

Open the downloaded HTML in a current desktop browser. Choose **Open**, drop a PNG or paste a PNG from the clipboard. Use E to erase, R to restore, O to compare and M to preview inverse alpha. Ctrl S and **Export mask** request downloads. The original stays untouched. History lasts until you close the page or replace the picture. Keep the downloaded copy before leaving the page. The editor cannot tell if you cancelled a browser download.

The [desktop controls, mask semantics and image limits](desktop.md) also apply here. Browser memory limits may be lower. The 1080 × 680 surface scales to fit. The bundled font covers basic Latin and Latin-1. No server, cross-origin isolation, extension, model or internet connection is required. A host that blocks local HTML or inline scripts can prevent startup.

## One editor, two hosts

Both targets import `retouch/`. Manuscript resolves the same slots and layout, Scribe lays out text, Illumination draws the controls, and Prism handles PNG input and output. The canvas preview and brush kernels run in Omega. Both targets use the software path.

`portable/main.omg` runs one editor instance per document. The WASI stream starts with name, font and PNG byte counts followed by the three byte strings. Each subsequent input is four little-endian unsigned 32-bit words containing x + 1, y + 1, a physical key code and button/modifier flags. Each output starts with three words containing kind, byte count and unsaved state. Kinds 0, 1 and 2 carry an RGBA frame, an edited PNG and a mask PNG respectively.

The HTML host handles the file picker, browser events, a local worker, downloads and copying the completed frame to a canvas. Binaryen Asyncify yields at the input boundary so each event resumes the suspended Omega call. One worker stays alive until another file successfully produces its first frame. A bad PNG leaves the current document open.

## Rebuild

Start in Genesis with the [desktop sibling packages](desktop.md#build-from-source). Use Python 3, FontTools with `pyftsubset`, DejaVu Sans and Binaryen 125 with `wasm-opt`. Set `WASM_OPT` if necessary. The packaging script reads the local font, subsets it and embeds its license. The default build starts empty. Pass `--sample path/to/example.png` to include a local example in the resulting file.

The tested compiler combines the last pre-dispatch revision of Omega with [the WASI page buffer fix](https://github.com/CathedralOS/Omega/pull/29468). This is a build dependency isolated from your normal compiler. The original desktop compiler lacks this fix. With the Omega repository alongside Genesis and the listed commits available locally, build the compatibility compiler once in a fresh directory.

~~~sh
mkdir -p build/retouch-compiler
git -C ../Omega archive e93953b2a292b025fc600f9a238349e09384a5ae | tar -xf - -C build/retouch-compiler
git -C ../Omega diff 512bb9f4f8693ae85400a66cf0e30da3ce127239^ 512bb9f4f8693ae85400a66cf0e30da3ce127239 -- source-rust | (cd build/retouch-compiler && patch -p1)
(cd build/retouch-compiler && cargo build --locked --release -p omega)
~~~

Build and package the editor with that compiler.

~~~sh
tool="$PWD/build/retouch-compiler"
OMEGA_LIBRARY_ROOT="$tool/source/library" "$tool/target/release/omega" build --offline --target wasm32_wasi --build-dir build/web portable/build.omg
python3 tools/retouch.py
~~~

Open `build/Genesis-Retouch.html`. The file embeds compressed WebAssembly, font and optional example. It uses WebAssembly SIMD, Web Workers, Blob URLs and gzip DecompressionStream. No generated media or binaries enter the source tree.

## Verify

Build the [native editor](desktop.md#build-from-source) first. With Node 22+, npm dependencies, Chromium and ImageMagick installed, run `node --test test/retouch.mjs`. The test disables networking, edits a generated image, compares both downloaded PNGs byte for byte against native exports, then checks failed replacement, drop and paste. Set `CHROMIUM` to override the browser path. In an environment where local file navigation is unavailable, `GENESIS_TEST_BYTES=1` loads the actual HTML bytes into an offline test page. This mode does not verify local file navigation.
