# Exercising Omega Git dependencies with Prism

Tested with the [patched Omega release build](../LAYERS.md#build) based on `1b17fcf054f8` on Linux x86-64, AVX2 and PCLMULQDQ, using the five package directories from Prism `aecc62c38a638a5735795f4fab17d1e0511ffce8`. Genesis only reads the original source trees.

## Working configuration

| Product | Named Git selections | Additional relative dependencies |
| --- | --- | --- |
| [Image](../native/build.omg) | prism_png, prism_jpeg, prism_frame, prism_dsp | PNG and JPEG use frame and DSP. Frame also uses DSP. |
| [WAV](../wave/build.omg) | prism_wav, prism_dsp | WAV uses DSP. |

Both products use the same repository and pin. The two workers have separate stdin protocols and share one source cache during the integration test.

Install ImageMagick with the `convert` command. The Git test generates its own progressive JPEG in memory. It can run directly from a clean checkout without building the editors or sample media.

Follow the [build instructions](../LAYERS.md#omega-and-prism) to prepare a clean Prism snapshot. Set `PRISM_ROOT` to its absolute path. Run the following from Genesis with the Omega compiler and library configured.

```sh
export PRISM_ROOT=/path/to/omega-prism
npm run build:git-local
npm run test:native
```

1. [tools/prism.js](../tools/prism.js) compares the package tree IDs with those at the authored revision. [tools/git-build.js](../tools/git-build.js) copies the five packages into a temporary repository, adds [a root workspace](../tools/workspace.omg), commits it there and verifies the Git tree IDs again. The temporary client uses the new commit and a local Git upload-pack transport.
2. The first pair of builds begins with an empty Omega cache. The test checks that the five expected member trees appear exactly once under one Git workspace in the v1 cache.
3. The test moves the temporary repository out of reach, rebuilds both products into new directories with `--offline`, and checks the cache again. It compares sample RGBA and progressive JPEG inputs encoded as PNG, plus normalized WAV output between builds. Both pairs passed. The second pair becomes the active local workers.
4. The fixture and its cache are removed. The installed workers are independent of the fixture.

`PRISM_ROOT="$PRISM_ROOT" npm run build:native` is a separate offline check using path dependencies. With the variable unset, `npm run build:native` requests the real upstream Git revision. Direct Git HTTPS access to the private repository failed in this environment. The snapshot available through the GitHub API also has no root workspace declaration for named selection. The local test demonstrates Git resolution, reuse and offline rebuilding against a temporary commit. Upstream resolution remains unverified.

## Selecting all three codecs in one product

```sh
PRISM_ROOT="$PRISM_ROOT" npm run build:git-local -- --combined
npm run test:native
```

This test expands both temporary manifests to select all five packages. PNG comes first in one product and WAV comes first in the other. Each program still uses its original protocol. The cold and offline builds must pass the same cache, PNG, JPEG and PCM checks as the default test.

On Omega `bb4b8b7cbe2b`, the first combined build fails before worker activation.

```text
error: source adapter failed for product dependency row 0 of package `prism_wav`: source acquisition policy belongs to another project request
```

Omega captured the member trees under the first Git request. Selecting another package from that workspace reused the tree without recording the second request. When the second package requested a relative dependency, the policy lookup could not find the exact request. [Omega #29387](https://github.com/CathedralOS/Omega/pull/29387) retains each verified selection separately while sharing the captured content. Its regression test builds two named packages with a common relative dependency, reverses the order offline and checks that an undeclared package is still rejected.

## Compiler regression tests

Run these in an isolated Omega worktree containing [the compiler fixes](https://github.com/CathedralOS/Omega/pull/29387). The comparison suite uses Wasmtime on PATH. The reference run used Wasmtime 52.0.1 on Linux x86-64.

```sh
export OMEGA_LIBRARY_ROOT="$PWD/source/library"
cargo test --release --locked -p omega --test authored_git_source
cargo test --release --locked -p omega --test wasm_compare_tests
cargo test --release --locked -p terminal-runtime --lib wasi_
```

For just the Genesis fixes, run the first Cargo command and filter the comparison test with `wasi_unaligned_byte_words`. That case stores and reads unaligned 32-bit and 64-bit words inside a 12-byte slice and checks the adjacent bytes. The optional Psi patch covers activation claims and the clock cases in the full suite.

Genesis also tests stream reads of every size from 1 to 12 bytes and an incomplete final request. The prebuilt editor includes the validated module. Running `npm run bundle` with that module reproduces the editor byte for byte. Compiling Omega source from a different checkout path can change the emitted module's function order. Compare motion results when checking builds from different paths.

## Local work and terminal dispatch

Genesis follows the [Omega dispatch ruling](https://github.com/CathedralOS/Omega/blob/main/wiki/spec/language/patterns.md#local-work-and-terminal-dispatch) ahead of [compiler enforcement](https://github.com/CathedralOS/Omega/issues/29279).

- Use `match` to compute a local binding or perform work that rejoins the current machine. For example, a page allocation can bind a status after releasing the buffer on the successful branch.
- Keep `transition` last. Use only values, Unit or one terminal call in Genesis arms. Bind shared calls before dispatch. Move branch-specific work into a successor with explicit parameters and the bounds it needs. The motion reader only calls `receive` with room left in its buffer. Only `respond` samples a complete record.
- Keep loop edges terminal. A local recursive call can leave a continuation alive on every iteration. Test long runs as well as small examples.

After `npm run build`, run `npm test` for the temporary source checks, short reads and a 65,536-request batch. The checks cover the dispatch syntax Genesis uses. Only the compiler can check resolved operators and fully validate the language rules. Run `npm run test:psi` with the patched interpreter to compare its output against compiled WASI. After building both workers, `npm run test:native` also checks that invalid headers terminate with the input pipe still open.

**Dependency upgrade check** — The current Prism pin predates enforcement. For example, `codecs/audio/wav/wav.omg` around line 94 still uses a statement block in a transition arm. Before adopting a compiler that rejects these forms, check for a migrated Prism revision, refresh all package pins and tree IDs together, and run both local Git builds and their disconnected rebuilds. The source checks cover Genesis-owned files only. The integration test preserves Prism's exact trees.
