// direct <type> <channels> <fromRate> <toRate> <fromDepth> <toDepth> < in > out
// One call of libsamplerate for the whole input, with end_of_input set.
#include <samplerate.h>
#include <stdio.h>
#include <stdlib.h>
int main(int argc, char **argv)
{
    int type = atoi(argv[1]), ch = atoi(argv[2]), fd = atoi(argv[5]), td = atoi(argv[6]);
    double ratio = atof(argv[4]) / atof(argv[3]);
    size_t cap = 1 << 26, n = 0, k;
    char *in = malloc(cap);
    while ((k = fread(in + n, 1, cap - n, stdin)) > 0) n += k;
    long items = n / (fd / 8), frames = items / ch, out = (long)(frames * ratio) + 100;
    float *fi = malloc(sizeof(float) * (items + 1)), *fo = malloc(sizeof(float) * out * ch);
    if (fd == 16) src_short_to_float_array((short *)in, fi, items);
    else src_int_to_float_array((int *)in, fi, items);
    SRC_DATA d = { .data_in = fi, .data_out = fo, .input_frames = frames, .output_frames = out, .src_ratio = ratio, .end_of_input = 1 };
    int err;
    SRC_STATE *s = src_new(type, ch, &err);
    if (!s || (err = src_process(s, &d))) { fprintf(stderr, "%s\n", src_strerror(err)); return 1; }
    long gen = d.output_frames_gen * ch;
    void *o = malloc(gen * 4 + 4);
    if (td == 16) src_float_to_short_array(fo, o, gen);
    else src_float_to_int_array(fo, o, gen);
    fwrite(o, td / 8, gen, stdout);
    fprintf(stderr, "used %ld of %ld\n", d.input_frames_used, frames);
    return 0;
}
