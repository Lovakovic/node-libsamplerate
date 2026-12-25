# What changes for a caller

Written from the diff of `src/`, `index.ts` and `CMakeLists.txt` between
`fix-output-buffer-size` and `4e1bfef`, before reading the commit messages.
"To measure" marks what the code alone does not settle.

## Output
1. `_flush` is new: after `end()` the sinc converters give the frames that they
   held back. One more 'data' event, after the caller has called `end()`.
   To measure: does it come inside the call of `end()`?
2. Bytes of an incomplete frame are kept for the next chunk. Before, they were
   dropped and each chunk started on a new frame. A single chunk with a byte too
   many now shifts all that follows, until the shift is made up for.
3. Input that `src_process` leaves over is converted in the same call. Before, it
   was lost and a line went to stdout. The size of an output chunk is no longer
   limited to `floor(ratio * frames) + 1` frames.
4. LINEAR and ZERO_ORDER_HOLD no longer read in front of the input buffer.
5. An input buffer may start at any address.
6. The rates are used as doubles. Before, they were cut to 32 bit integers.

## Errors
7. The constructor throws for a rate that is not above 0, for a ratio outside
   [1/256, 256], and for channels that are not an integer in 1..0x1fffffff.
   Before: 2.5 channels were 2, and a bad ratio threw at the first chunk.
8. `setRatio` throws for a bad ratio, before it was the next `write`.
9. An error of a conversion goes to the callback: 'error' event, and the stream
   is destroyed. Before, it was thrown out of `write()`, where `try` caught it.
10. Every C++ exception becomes a JavaScript error. Before, a failed allocation
    ended the process.
11. Stream options that are not numbers are accepted (`signal`, `objectMode`,
    `decodeStrings`, `encoding`, `transform`, `flush`...). Before, the constructor
    threw "A number was expected". To measure: `transform` in C++ does not check
    that it got a buffer, and with `objectMode` it can get anything.

## Life of a stream
12. `_destroy` frees the converter at once, before it was the garbage collector.
13. `_final` is no longer overridden, so 'finish' and 'end' can change places.
14. A subclass with its own `_flush` now replaces the end of the sound; one with
    its own `_final` loses it.

## Memory and threads
15. The converter is reported to V8 as external memory; the output is an ordinary
    `Buffer` instead of an external one.
16. No static reference to the constructor, so more than one thread can load it.
17. While a thread is terminated, a failed N-API call no longer ends the process.

## Seen while reading, to be tested
- `flush` passes `dataIn`, the address right behind its input buffer, together
  with 0 input frames. `src_process` compares it with `data_out`. When an
  allocator puts the output there, the two are equal, and it returns "Input and
  output data arrays overlap". glibc keeps a header between two blocks, but
  other allocators (jemalloc, tcmalloc, mimalloc, macOS) do not.
- `(int)lengthIn`: a chunk of 2^31 samples or more. It was the same before.
