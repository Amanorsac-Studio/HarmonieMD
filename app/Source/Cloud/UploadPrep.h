#pragma once

#include <juce_audio_formats/juce_audio_formats.h>
#include <vector>

namespace hmd::cloud
{
/** Audio ready to store: small enough for the storage plan and in a format every
    member's phone and browser can play. */
struct PreparedAudio
{
    juce::MemoryBlock data;
    juce::String ext;            // ".flac", ".wav", ".mp3"...
    juce::String contentType;
    juce::String error;          // set when the file can't be used; say this to the person
    double duration = 0.0;       // seconds
    std::vector<float> peaks;    // waveform preview, as webPeaks() makes it
    bool converted = false;      // true if it was re-saved as FLAC
};

/** The storage plan's per-file limit, with a little room to spare. */
constexpr juce::int64 maxUploadBytes = 48 * 1024 * 1024;

/** True for the lanes that keep stereo (the song and its stems); voice parts are mono. */
bool isStereoLane (const juce::String& trackKey);

/** Reads the file in blocks (it is never held whole in memory as samples). A WAV,
    FLAC or MP3 that already fits is kept as it is; anything else, or anything too
    big, is re-saved as 16-bit FLAC, mono for voice parts, at the highest sample
    rate that fits. */
PreparedAudio prepareForUpload (const juce::File& file, const juce::String& trackKey,
                                juce::int64 maxBytes = maxUploadBytes);
} // namespace hmd::cloud
