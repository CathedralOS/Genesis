# Omega Wire timing policy

`placement.omg` and `trim.omg` implement Wire Encode and StrictDecode. The supported spellings are `follow`, `trim 24..96`, and `hold trim 24..96`, each terminated by LF. Frame numbers are canonical decimal integers. The stop frame is exclusive.

`build.omg` builds the production clock. The host in `studio/clock.js` sends batches of 54-byte requests with a little-endian source length, one length byte and the rule. Each 58-byte reply contains the start and duration, status, text length and encoded rule. The clock accepts 32-bit project frame counts. Fixed headers apply only to the in-memory WASI transport.

For the standalone 64-bit range tests run `omega run --target wasm32_wasi example.omg` in this directory. Expect `trim 24..96` followed by LF. The check covers insufficient capacity, malformed input, overflow and both directions of the codec.
