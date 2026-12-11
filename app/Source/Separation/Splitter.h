#pragma once

#include "Mdx.h"
#include <juce_audio_formats/juce_audio_formats.h>

namespace hmd::sep
{
/** Splits a finished song into instrumental, lead vocal and backing vocals, on this computer.
    Quick network: the instrumental (vocals = mix minus it). Karaoke network on the vocals:
    the backing vocals (lead = vocals minus them). Same networks and maths as Easy Stems,
    so the parts always add back up to the original. */
class Splitter
{
public:
    static constexpr double sampleRate = 44100.0;

    struct Parts { Stereo instrumental, vocals, lead, backing; };
    using Progress = std::function<void (float fraction, const juce::String& what)>;
    using Cancelled = std::function<bool()>;

    explicit Splitter (juce::File modelFolder) : folder (std::move (modelFolder)) {}

    bool modelsReady() const;
    /** About how much has to be downloaded the first time, in bytes. */
    static juce::int64 downloadSize();
    /** Downloads any missing model. Returns an error message, or empty. Blocking. */
    juce::String downloadModels (const Progress&, const Cancelled&);

    /** Decodes any audio file to 44.1 kHz stereo. Returns an error message, or empty. */
    static juce::String load (const juce::File&, Stereo& out);

    /** Blocking; run on a background thread. Throws std::runtime_error on failure.
        Returns empty parts if cancelled. */
    Parts split (const Stereo& mix, const Progress&, const Cancelled&);

    static bool writeWav (const juce::File&, const Stereo&, int bits = 16);
    /** Lossless and about half the size of WAV; the web app plays it too. */
    static bool writeFlac (const juce::File&, const Stereo&, int bits = 16);

private:
    juce::File modelFile (const char* name) const { return folder.getChildFile (name); }
    juce::File folder;
    std::unique_ptr<MdxModel> quick, karaoke;
};
} // namespace hmd::sep
