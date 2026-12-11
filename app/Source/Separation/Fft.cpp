#include "Fft.h"
#include <cmath>
#include <stdexcept>

namespace hmd::sep
{
FftPlan::FftPlan (int size) : n (size)
{
    int rest = n;
    while (rest % 2 == 0) rest /= 2;
    p = rest;
    m = n / p;
    if (m & (m - 1))
        throw std::runtime_error ("Unsupported FFT size");

    int bits = 0;
    while ((1 << bits) < m) ++bits;
    rev.resize ((size_t) m);
    for (int i = 0; i < m; ++i)
    {
        uint32_t r = 0;
        for (int b = 0; b < bits; ++b) r = (r << 1) | (uint32_t) ((i >> b) & 1);
        rev[(size_t) i] = r;
    }
    const double pi = 3.14159265358979323846;
    cosT.resize ((size_t) m / 2 + 1);
    sinT.resize ((size_t) m / 2 + 1);
    for (int i = 0; i < m / 2; ++i)
    {
        cosT[(size_t) i] = std::cos (-2 * pi * i / m);
        sinT[(size_t) i] = std::sin (-2 * pi * i / m);
    }
    twRe.resize ((size_t) n);
    twIm.resize ((size_t) n);
    for (int i = 0; i < n; ++i)
    {
        twRe[(size_t) i] = std::cos (-2 * pi * i / n);
        twIm[(size_t) i] = std::sin (-2 * pi * i / n);
    }
    pRe.resize ((size_t) p * (size_t) p);
    pIm.resize ((size_t) p * (size_t) p);
    for (int a = 0; a < p; ++a)
        for (int b = 0; b < p; ++b)
        {
            pRe[(size_t) (a * p + b)] = std::cos (-2 * pi * ((a * b) % p) / p);
            pIm[(size_t) (a * p + b)] = std::sin (-2 * pi * ((a * b) % p) / p);
        }
    bufRe.resize ((size_t) n);
    bufIm.resize ((size_t) n);
}

void FftPlan::radix2 (double* re, double* im, int offset)
{
    for (int i = 0; i < m; ++i)
    {
        const int r = (int) rev[(size_t) i];
        if (r > i)
        {
            std::swap (re[offset + i], re[offset + r]);
            std::swap (im[offset + i], im[offset + r]);
        }
    }
    for (int size = 2; size <= m; size *= 2)
    {
        const int half = size / 2, step = m / size;
        for (int start = 0; start < m; start += size)
            for (int k = 0; k < half; ++k)
            {
                const double wr = cosT[(size_t) (k * step)], wi = sinT[(size_t) (k * step)];
                const int a = offset + start + k, b = a + half;
                const double xr = re[b] * wr - im[b] * wi;
                const double xi = re[b] * wi + im[b] * wr;
                re[b] = re[a] - xr;
                im[b] = im[a] - xi;
                re[a] += xr;
                im[a] += xi;
            }
    }
}

void FftPlan::forward (double* re, double* im)
{
    if (p == 1) { radix2 (re, im, 0); return; }
    for (int b = 0; b < m; ++b)
        for (int k1 = 0; k1 < p; ++k1)
        {
            double sr = 0, si = 0;
            for (int a = 0; a < p; ++a)
            {
                const double xr = re[m * a + b], xi = im[m * a + b];
                const double wr = pRe[(size_t) (a * p + k1)], wi = pIm[(size_t) (a * p + k1)];
                sr += xr * wr - xi * wi;
                si += xr * wi + xi * wr;
            }
            const int t = (int) (((int64_t) b * k1) % n);
            const double wr = twRe[(size_t) t], wi = twIm[(size_t) t];
            bufRe[(size_t) (k1 * m + b)] = sr * wr - si * wi;
            bufIm[(size_t) (k1 * m + b)] = sr * wi + si * wr;
        }
    for (int k1 = 0; k1 < p; ++k1) radix2 (bufRe.data(), bufIm.data(), k1 * m);
    for (int k1 = 0; k1 < p; ++k1)
        for (int k2 = 0; k2 < m; ++k2)
        {
            re[k1 + p * k2] = bufRe[(size_t) (k1 * m + k2)];
            im[k1 + p * k2] = bufIm[(size_t) (k1 * m + k2)];
        }
}

void FftPlan::inverse (double* re, double* im)
{
    for (int i = 0; i < n; ++i) im[i] = -im[i];
    forward (re, im);
    for (int i = 0; i < n; ++i)
    {
        re[i] /= n;
        im[i] = -im[i] / n;
    }
}
} // namespace hmd::sep
