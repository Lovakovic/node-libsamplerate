// Replaces new[] by one that leaves nothing between two blocks: each block ends where
// the one before it starts. Loaded with LD_PRELOAD by adjacentMemory.test.js.
#include <atomic>
#include <cstdint>
#include <cstdlib>
#include <new>

alignas(16) static char arena[64 << 20];
static std::atomic<char *> top(arena + sizeof(arena));

void *operator new[](std::size_t size)
{
    const uintptr_t align = size >= 16 ? 16 : size >= 8 ? 8 : 4;
    char *last = top, *block;
    do {
        if (size > (std::size_t)(last - arena)) { // full
            if (void *other = std::malloc(size))
                return other;
            throw std::bad_alloc();
        }
        block = (char *)((uintptr_t)(last - size) & ~(align - 1));
    } while (!top.compare_exchange_weak(last, block));
    return block;
}

void operator delete[](void *block) noexcept
{
    if ((char *)block < arena || (char *)block >= arena + sizeof(arena))
        std::free(block);
}

void operator delete[](void *block, std::size_t) noexcept
{
    operator delete[](block);
}
