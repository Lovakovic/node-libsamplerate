# Check of 4e1bfef against fix-output-buffer-size

`old` is `fix-output-buffer-size`, `new` is `4e1bfef`. Linux x64, glibc, gcc 13,
Node 20.20, 22.24 and 24.24. The usage of each script is in its first lines; most take
the directory of a checkout that is built with `cmake-js build` and `tsc`.
`changes.md` was written before reading the commit messages.

## Findings
1. `overlap.js`: with an allocator that keeps no header between two blocks, `flush`
   fails with "Input and output data arrays overlap." for a part of the streams with 2 or
   4 channels: 'error' instead of 'end'. Since 31a4509, not in 0100a14. 1,500 streams:

   | allocator | old | new, 1 channel | new, 2 channels |
   | --- | --- | --- | --- |
   | glibc | - | 0 | 0 |
   | jemalloc 5 | 0 | 0 | 8 to 12 |
   | tcmalloc | 0 | 0 | 22 to 34 |
   | mimalloc 2 | 0 | 0 | 79 to 91 |

   With chunks of whole frames none fail in the middle (`overlap.js`, `middle.js`). But an
   empty chunk, or one that is smaller than a sample, gives the same address there too
   (`empty.js`, every fifth chunk, 2 channels, 1,500 streams, errors in the middle):

   | allocator | old | new, 0 bytes | new, 1 byte |
   | --- | --- | --- | --- |
   | jemalloc 5 | 0 | 31 | 3 |
   | tcmalloc | 0 | 36 | 34 |
   | mimalloc 2 | 0 | 209 | 32 |

   Repaired in 7df023e with one float more in `dataInFloat`: 0 errors in all of these
   scripts, with 2 and 4 channels, for all three allocators.
2. `oddbyte.js`: after one chunk with a byte too many or too few, 89 of 100 output chunks
   are noise at full scale. Old: 0. For a byte stream cut at any place it is the reverse:
   old 98, new 0.
3. `life.js`, "sink closed before end()": the added 'data' event comes inside the call of
   `end()`. A sink that was ended before now gets a write after its end.

## Counts
- `fuzz-native.js` and `fuzz-stream.js` with ASan and UBSan, 3 x 8 minutes on new: 410,600
  calls on the native class and 267,860 streams, no report. On old, ASan stops in the first
  seconds (LINEAR reads in front of its input).
- `native.js`: flush twice, transform after flush, reset, destroy, and the memory V8 is
  told of: 118,296 bytes for each converter, 0 after destroy, after a second destroy, after
  a collection, and after 2,000 constructors that throw.
- `sound.js`: 5 converters x 288 cases x 3 ways to cut the input, 4,320 comparisons with one
  call of libsamplerate: 4,311 the same bit for bit, 9 of LINEAR have one frame more at the
  end (the one call leaves its last input frame over).
- `setratio.js`: 216 runs each. New: largest error 0.32 frames, which is 1.3e-5 of full
  scale; old: up to 862 frames lost (ZERO_ORDER_HOLD).
- `tail.js`: the added end.
- `life.js`: 68 scenarios, the same on Node 20, 22 and 24; 27 the same in old and new.
- `threads.js`: new 900 processes, no failure. Old 300 processes, 125 ended by a signal.
- `time.js`, `memory.js`: see `results/time.txt`. 100,000 streams on new: 101 to 103 MB.
- `limits.js`: a chunk of 2^31 samples gives wrong output in old and in new.
