#!/bin/sh
# san.sh <node arguments>: run node with the sanitizers of gcc preloaded
export LD_PRELOAD="$(gcc -print-file-name=libasan.so) $(gcc -print-file-name=libubsan.so)"
export ASAN_OPTIONS=detect_leaks=0:halt_on_error=1:abort_on_error=0:allocator_may_return_null=1:alloc_dealloc_mismatch=1
export UBSAN_OPTIONS=print_stacktrace=1:halt_on_error=0
exec node "$@"
