#pragma once

#include <juce_core/juce_core.h>
#include <array>
#include <vector>

namespace hmd::sep
{
/** Polyphonic note detection: for every moment, how strongly each of the 88 piano notes is
    sounding. Runs Spotify's Basic Pitch network (Apache 2.0) on ONNX Runtime. */
class Transcriber
{
public:
    static constexpr double framesPerSecond = 22050.0 / 256.0;   // 86.13
    using Frame = std::array<float, 88>;                          // index 0 = A0 (MIDI 21)

    /** `model` is the bytes of basic_pitch_nmp.onnx. */
    Transcriber (const void* model, size_t modelBytes);
    ~Transcriber();

    /** Mono audio at any rate. Throws std::runtime_error on failure. Returns {} if cancelled. */
    std::vector<Frame> activations (const float* mono, int numSamples, double rate,
                                    const std::function<void (float)>& progress = {}, const std::function<bool()>& cancelled = {});

private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
} // namespace hmd::sep
