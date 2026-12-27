# Genesis 3 text records

Records use spaces between fields and one newline per record. Identifiers start with a letter, followed by up to 63 letters, digits, underscores or hyphens. Labels occupy the remainder of a line. IDs carry identity through renames and are unique within the document. Forward references are allowed for graph edges. A cyclic dependency or incompatible media input rejects the whole edit.

```text
genesis 3 24 Assembly
media photo 1 mountain.jpg
image photo 1600 900 Landscape
media voice 96 voice.wav
audio voice 4000 0 4000 100 80 150 Narration
timeline scene 1280 720 Opening
clip scene V1 photo 0 100 50 50 100 hold trim 0..120
clip scene A1 voice 0 100 50 50 100 follow
grade grade1 scene 95 105 70 Evening
timeline film 1280 720 Final cut
clip film V1 grade1 0 100 50 50 100 follow
```

The header records version, integer frames per second and title. Times on clips are nonnegative frame indices. Audio file trims and fades use integer milliseconds. Percentages use 100 for unity.

```text
media ID FRAMES FILENAME
image ID WIDTH HEIGHT LABEL
video ID WIDTH HEIGHT HAS_SOUND LABEL
audio ID DURATION_MS IN_MS OUT_MS GAIN FADE_IN_MS FADE_OUT_MS LABEL
canvas ID WIDTH HEIGHT LABEL
title ID WIDTH HEIGHT FAMILY WEIGHT SIZE COLOR ALIGN X Y LABEL
text ID LINE
edit IMAGE_ID SOURCE_ID SOURCE_REVISION UNIT_CENTS INSTRUCTION
stroke ID brush|erase|restore #RRGGBB DIAMETER X Y [X Y …]
timeline ID WIDTH HEIGHT LABEL
clip ID TRACK SOURCE START LEVEL X Y SCALE RULE
position ID X Y
grade ID SOURCE BRIGHTNESS CONTRAST SATURATION LABEL
blur ID SOURCE RADIUS_PX LABEL
overlay ID BASE TOP OPACITY SCALE X Y LABEL
gain ID SOURCE GAIN LABEL
mix ID MAIN BED BED_LEVEL LABEL
```

Each imported source needs an earlier media record with the same ID. Use one frame for a still and 0 or 1 for HAS_SOUND. Strokes, positions and clips follow their owning node. Stroke coordinates are in source pixels. Clip and overlay centers use percentages. A centered layer has X and Y of 50.

RULE is one of `follow`, `trim FIRST..STOP`, or `hold trim FIRST..STOP` with an exclusive end. The timeline output ends at the latest placement. A held picture freezes beyond its input, with silence after the sound ends. Fixed spans extending beyond their inputs are reported during planning and block movie export.

Grade and blur process only the picture and pass through sound. Overlay uses both pictures and passes through base sound. Gain and mix preserve the main picture, if present. Mix sums main and scaled bed audio. A timeline can reference any compatible source, operation or timeline. The project graph and reverse uses are computed from these references. Editor undo and graph layout do not affect rendering.

An edit record attaches provenance to a returned PNG. The result has its own media file and editable strokes. Its source edge stays fixed. The revision is a cache key over the source construction using immutable media names. It excludes label and layout. It is not a file signature. A stale edge propagates through consumers without discarding their cached results.

Title sources require one text record per line in display order. FAMILY is sans-serif, serif or monospace. WEIGHT is 100 to 900. SIZE is measured in source pixels, COLOR is a six-digit hex color prefixed by #, and ALIGN is left, center or right. X and Y anchor the block in percentages of its canvas.
