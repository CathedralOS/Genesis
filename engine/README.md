# Genesis engine

The WASI entry point and the native executable with no arguments both run the packet handler in `main.omg`. It reads a request from standard input, allocates a page buffer, runs a single operation and writes the result to standard output. Only the native Node adapter spawns a process. The browser loads the module once and instantiates it with in-memory streams per request. Neither runtime needs to open project or media files.

With arguments, the native executable uses `filter.omg` to run grade, blur or mask over consecutive frames. Use `--help` to list the commands. It verifies argument counts, dimension bounds and frame boundaries. Exit status 2 signals invalid parameters, 3 indicates allocation failure and 4 reports a partial frame or I/O failure. Complete frames are emitted immediately.

## Internal packet format

The adapter in [core.js](../workbench/core.js) constructs a little-endian u32 byte length followed by a table of that size. The response is the table alone with its first word replaced by status. Zero means success. The maximum table size is 512 MiB. All offsets are measured in bytes from the first word of the table. These packets are private to matching builds of the host and engine. Save the human-readable manifest for interchange.

| Operation | Input and output |
| --- | --- |
| 1 | Resolve graph in place, storing postorder, kinds, sizes, depths, durations and conflicts |
| 2 | Expand a resolved graph at an output and frame, returning an ordered picture queue |
| 3 | Apply brightness, contrast and saturation percentages to straight RGBA8 |
| 4 | Composite the second RGBA8 plane over the first at the specified opacity percentage |
| 5 | Blur by width, height and radius using a second plane as scratch |
| 6 | Expand an output and time range into audio requests |
| 7 | Split a clip at a playhead frame |
| 8 | Trim an audio source by offsets in milliseconds |
| 9–11 | Move, trim left or trim right by a signed distance in frames |
| 12 | Make an inverse-alpha grayscale edit mask, requesting the full image when opaque |
| 13 | Rasterize brush, erase and restore strokes in order |

Raster operations start with four words including the opcode. Clip commands use six words for operation, position, source start, length, point or distance and a negative flag. Split writes the second source start and length over the last two fields. Audio trim takes source start, source end, selection start and selection end with a padding word.

## Graph table

Eight header words carry operation, node count, fps, output node, frame, queue offset and two reserved words. Resolution records a failing node in the output field. Each node occupies 20 words, in the following order.

- Operation index in the adapter's `ops` array, width, height, frames and kind
- First edge, exclusive end of edges, graph depth
- Visit state, parent, next edge, postorder entry
- Start, end, gain, fade in, fade out and secondary level, then two reserved words

Every input edge occupies 12 words. They store source offset, video lane (zero for audio), placement frame, rule (follow, fixed or hold), source start, length, level, x, y, scale, condition (normal, freeze or conflict) and a reserved word. The Wire codec parses and canonicalizes placement expressions before resolution. The resolver applies them once input lengths are known. A returned image has a provenance edge that participates in resolution but does not request its upstream pixels during rendering.

The queues follow the edge table. Status 10 asks the adapter for more space. On success the queue offset points just past the last request.

- A picture row contains node, local frame, incoming edge and a half-open child range. Evaluate descendants before parents, preserving child order within a composition.
- An audio row contains node, gain in millionths and three u64 tick counts for destination time, source time and duration. One frame equals 48,000 ticks and one 48 kHz sample equals fps ticks. Held tails stop at source exhaustion.

## Brush requests

The header contains opcode 13, width, height and the byte offset of the first stroke. The host sends two copies of the original straight RGBA8 image. The first is the working plane and the second supplies restore pixels. Reserve five zeroed bytes per pixel after the two planes, then align to four bytes. The engine uses that space for a u32 queue of touched pixel indices and a coverage byte per pixel.

Each stroke stores a byte length including the header, mode (0 paint, 1 erase, 2 restore), four RGBA bytes, diameter in pixels and one or more u32 coordinate pairs. The rasterizer computes distance from pixel centers to round-capped line segments. It combines coverage with a maximum across the path before applying the stroke. A retraced path cannot erase an antialiased edge twice. A separate stroke can.
