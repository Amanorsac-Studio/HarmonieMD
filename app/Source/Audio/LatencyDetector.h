#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

namespace hmd::latency
{
/** A short rising chirp. Played out of the speakers (or a loopback cable) and
    recorded back in to measure the true round-trip delay of the audio hardware.
    Browsers and many drivers misreport this number, which is why takes drift. */
juce::AudioBuffer<float> makeProbe (double sampleRate);

struct Result
{
    bool ok = false;
    int samples = 0;
    double ms = 0.0;
    double confidence = 0.0;   // peak-to-runner-up ratio; above ~2 is a clean reading
    juce::String message;
};

/** Finds where `probe` occurs in `recorded` using cross-correlation.
    `probeStartSample` is where the probe started in the output stream relative to the
    first recorded sample. */
Result detect (const float* recorded, int numRecorded,
               const juce::AudioBuffer<float>& probe, int probeStartSample, double sampleRate);
} // namespace hmd::latency
