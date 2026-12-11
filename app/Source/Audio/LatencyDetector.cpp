#include "LatencyDetector.h"

namespace hmd::latency
{
juce::AudioBuffer<float> makeProbe (double sampleRate)
{
    const int length = (int) (sampleRate * 0.05); // 50 ms
    juce::AudioBuffer<float> probe (1, length);
    auto* d = probe.getWritePointer (0);

    const double f0 = 400.0, f1 = 8000.0, duration = (double) length / sampleRate;
    const double k = (f1 - f0) / duration;
    for (int i = 0; i < length; ++i)
    {
        const double t = i / sampleRate;
        const double phase = juce::MathConstants<double>::twoPi * (f0 * t + 0.5 * k * t * t);
        const double window = 0.5 - 0.5 * std::cos (juce::MathConstants<double>::twoPi * i / (length - 1));
        d[i] = (float) (0.8 * window * std::sin (phase));
    }
    return probe;
}

Result detect (const float* recorded, int numRecorded,
               const juce::AudioBuffer<float>& probe, int probeStartSample, double sampleRate)
{
    Result r;
    const int m = probe.getNumSamples();
    const auto* p = probe.getReadPointer (0);

    if (recorded == nullptr || numRecorded < m + probeStartSample)
    {
        r.message = "The recording was too short.";
        return r;
    }

    double energyProbe = 0.0;
    for (int i = 0; i < m; ++i)
        energyProbe += (double) p[i] * p[i];

    double best = 0.0, second = 0.0;
    int bestLag = -1;

    const int maxLag = numRecorded - m;
    for (int lag = probeStartSample; lag <= maxLag; ++lag)
    {
        double sum = 0.0, energyRec = 0.0;
        for (int i = 0; i < m; ++i)
        {
            const double x = recorded[lag + i];
            sum += x * p[i];
            energyRec += x * x;
        }
        const double norm = sum / std::sqrt (energyProbe * energyRec + 1.0e-12);
        if (norm > best)
        {
            // Only count a runner-up that is clearly a different echo, not the same peak.
            if (bestLag < 0 || lag - bestLag > m / 2)
                second = best;
            best = norm;
            bestLag = lag;
        }
        else if (norm > second && lag - bestLag > m / 2)
        {
            second = norm;
        }
    }

    if (bestLag < 0 || best < 0.3)
    {
        r.message = "Couldn't hear the test sound. Turn the volume up, or connect your output to your input.";
        return r;
    }

    r.ok = true;
    r.samples = bestLag - probeStartSample;
    r.ms = 1000.0 * r.samples / sampleRate;
    r.confidence = second > 0.0 ? best / second : 10.0;
    r.message = r.confidence >= 2.0 ? "Clean reading" : "Noisy reading, try again in a quieter room";
    return r;
}
} // namespace hmd::latency
