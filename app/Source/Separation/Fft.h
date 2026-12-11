#pragma once

#include <vector>
#include <cstdint>

namespace hmd::sep
{
/** In-place complex FFT for sizes that are an odd number times a power of two
    (5120, 6144, 7680...), which the separation models use. Same method as Easy Stems:
    a small odd-sized DFT feeding a radix-2 FFT. Not thread-safe; one plan per thread. */
class FftPlan
{
public:
    explicit FftPlan (int n);
    void forward (double* re, double* im);
    /** Inverse, scaled by 1/n. */
    void inverse (double* re, double* im);
    int size() const { return n; }

private:
    void radix2 (double* re, double* im, int offset);

    int n = 0, p = 1, m = 1;
    std::vector<uint32_t> rev;
    std::vector<double> cosT, sinT, twRe, twIm, pRe, pIm, bufRe, bufIm;
};
} // namespace hmd::sep
