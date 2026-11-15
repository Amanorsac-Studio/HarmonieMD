#pragma once

#include <cmath>

namespace hmd::eq
{
/** The three-band lane EQ, same bands as the web mixer: bass shelf 250 Hz, mid bell 1 kHz (Q 0.9),
    treble shelf 4 kHz. Standard RBJ biquads (Web Audio's own filters use the same formulas). */
struct Biquad
{
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;

    /** Magnitude response in dB at `hz`. */
    double magnitudeDb (double hz, double rate) const
    {
        const double w = 2.0 * 3.14159265358979323846 * hz / rate;
        const double c1 = std::cos (w), s1 = std::sin (w), c2 = std::cos (2 * w), s2 = std::sin (2 * w);
        const double nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2);
        const double dr = 1 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
        return 10.0 * std::log10 ((nr * nr + ni * ni) / (dr * dr + di * di));
    }
};

enum class Band { Bass = 0, Mid = 1, Treble = 2 };

inline double frequency (Band b) { return b == Band::Bass ? 250.0 : b == Band::Mid ? 1000.0 : 4000.0; }

inline Biquad make (Band band, double gainDb, double rate)
{
    Biquad q;
    if (std::abs (gainDb) < 0.01)
        return q;   // flat: passes audio unchanged
    const double pi = 3.14159265358979323846;
    const double A = std::pow (10.0, gainDb / 40.0);
    const double w0 = 2.0 * pi * frequency (band) / rate;
    const double cs = std::cos (w0), sn = std::sin (w0);
    double b0, b1, b2, a0, a1, a2;
    if (band == Band::Mid)
    {
        const double alpha = sn / (2.0 * 0.9);
        b0 = 1 + alpha * A; b1 = -2 * cs; b2 = 1 - alpha * A;
        a0 = 1 + alpha / A; a1 = -2 * cs; a2 = 1 - alpha / A;
    }
    else
    {
        const double alpha = sn / 2.0 * std::sqrt (2.0);   // shelf slope S = 1
        const double sq = 2.0 * std::sqrt (A) * alpha;
        if (band == Band::Bass)
        {
            b0 = A * ((A + 1) - (A - 1) * cs + sq);
            b1 = 2 * A * ((A - 1) - (A + 1) * cs);
            b2 = A * ((A + 1) - (A - 1) * cs - sq);
            a0 = (A + 1) + (A - 1) * cs + sq;
            a1 = -2 * ((A - 1) + (A + 1) * cs);
            a2 = (A + 1) + (A - 1) * cs - sq;
        }
        else
        {
            b0 = A * ((A + 1) + (A - 1) * cs + sq);
            b1 = -2 * A * ((A - 1) + (A + 1) * cs);
            b2 = A * ((A + 1) + (A - 1) * cs - sq);
            a0 = (A + 1) - (A - 1) * cs + sq;
            a1 = 2 * ((A - 1) - (A + 1) * cs);
            a2 = (A + 1) - (A - 1) * cs - sq;
        }
    }
    q.b0 = b0 / a0; q.b1 = b1 / a0; q.b2 = b2 / a0; q.a1 = a1 / a0; q.a2 = a2 / a0;
    return q;
}

/** Direct form II transposed, one channel. */
struct State
{
    double z1 = 0, z2 = 0;
    float process (const Biquad& q, float x)
    {
        const double in = x;
        const double out = q.b0 * in + z1;
        z1 = q.b1 * in - q.a1 * out + z2;
        z2 = q.b2 * in - q.a2 * out;
        return (float) out;
    }
};
} // namespace hmd::eq
