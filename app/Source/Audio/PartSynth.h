#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

namespace hmd
{
/** Renders simple practice stems from a song's chord chart, so every song in the
    library has something to rehearse with before real recordings exist.
    Each part follows the chords: voices sing chord tones, keys play the chords,
    bass plays roots, drums keep time. Real stems recorded in Studio replace these. */
struct PartSynth
{
    struct Request
    {
        juce::StringArray chords;     // one chord per bar
        juce::String key = "C";
        int bpm = 72;
        int beatsPerBar = 4;
        double sampleRate = 44100.0;
        int maxBars = 24;
    };

    /** Renders the named part ("Soprano", "Alto", "Tenor", "Bass voice", "Piano", "Keys",
        "Bass", "Drums", "Guitar", "Vocals"). Returns a mono buffer. */
    static juce::AudioBuffer<float> render (const juce::String& part, const Request&);

    /** Length in samples for a request (bars × beats × samples per beat). */
    static int lengthInSamples (const Request&);
};
} // namespace hmd
