#include "PartSynth.h"
#include "../Logic/Music.h"

namespace hmd
{
namespace
{
    double midiToHz (int note) { return 440.0 * std::pow (2.0, (note - 69) / 12.0); }

    /** Nearest MIDI note with pitch class `pc` at or above `low`. */
    int placeAbove (int pc, int low)
    {
        int n = low + (((pc - low) % 12) + 12) % 12;
        return n;
    }

    struct Voice
    {
        int lowNote;            // lowest MIDI note for the part
        int toneIndex;          // which chord tone it sings (0 = root, 1 = third, 2 = fifth)
        float level;
        bool vibrato;
    };

    void addTone (float* out, int start, int length, double sr, double hz, float level, bool vibrato, double attack, double release, int harmonics)
    {
        for (int i = 0; i < length; ++i)
        {
            const double t = i / sr;
            const double env = juce::jmin (1.0, t / attack) * juce::jmin (1.0, (length - i) / (release * sr));
            const double vib = vibrato ? 1.0 + 0.004 * std::sin (juce::MathConstants<double>::twoPi * 5.2 * t) : 1.0;
            double v = 0.0;
            for (int h = 1; h <= harmonics; ++h)
                v += std::sin (juce::MathConstants<double>::twoPi * hz * h * vib * t) / (h * h);
            out[start + i] += (float) (level * env * v);
        }
    }

    void addPluck (float* out, int start, int length, double sr, double hz, float level, double decay)
    {
        for (int i = 0; i < length; ++i)
        {
            const double t = i / sr;
            const double env = std::exp (-t / decay) * juce::jmin (1.0, t / 0.004);
            const double w = juce::MathConstants<double>::twoPi * hz * t;
            out[start + i] += (float) (level * env * (std::sin (w) + 0.35 * std::sin (2 * w) + 0.12 * std::sin (3 * w)));
        }
    }

    void addDrum (float* out, int start, int length, double sr, bool kick, float level, juce::Random& rng)
    {
        for (int i = 0; i < length; ++i)
        {
            const double t = i / sr;
            double v;
            if (kick)
                v = std::sin (juce::MathConstants<double>::twoPi * (55.0 + 90.0 * std::exp (-t * 30.0)) * t) * std::exp (-t * 12.0);
            else
                v = (rng.nextFloat() * 2.0f - 1.0f) * std::exp (-t * 25.0);
            out[start + i] += (float) (level * v);
        }
    }
} // namespace

int PartSynth::lengthInSamples (const Request& r)
{
    const int bars = juce::jmin (juce::jmax (1, r.chords.size()), r.maxBars);
    const double beat = 60.0 / juce::jmax (30, r.bpm);
    return (int) std::ceil (bars * r.beatsPerBar * beat * r.sampleRate);
}

juce::AudioBuffer<float> PartSynth::render (const juce::String& part, const Request& r)
{
    const int total = lengthInSamples (r);
    juce::AudioBuffer<float> buf (1, total);
    buf.clear();
    auto* out = buf.getWritePointer (0);

    const double sr = r.sampleRate;
    const int beatLen = (int) (60.0 / juce::jmax (30, r.bpm) * sr);
    const int barLen = beatLen * r.beatsPerBar;
    const int bars = juce::jmin (juce::jmax (1, r.chords.size()), r.maxBars);
    juce::Random rng (1234);

    const std::map<juce::String, Voice> voices {
        { "Soprano",    { 67, 0, 0.22f, true } },
        { "Alto",       { 60, 1, 0.22f, true } },
        { "Tenor",      { 53, 2, 0.22f, true } },
        { "Bass voice", { 43, 0, 0.26f, true } },
        { "Vocals",     { 62, 0, 0.22f, true } },
    };

    for (int bar = 0; bar < bars; ++bar)
    {
        const auto chord = r.chords.isEmpty() ? r.key : r.chords[bar % r.chords.size()];
        auto tones = chordTones (chord);
        if (tones.isEmpty())
            tones = chordTones (r.key);
        if (tones.isEmpty())
            tones = { 0, 4, 7 };

        const int start = bar * barLen;
        const int len = juce::jmin (barLen, total - start);
        if (len <= 0)
            break;

        if (auto it = voices.find (part); it != voices.end())
        {
            const auto& v = it->second;
            const int pc = tones[juce::jmin (v.toneIndex, tones.size() - 1)];
            addTone (out, start, len, sr, midiToHz (placeAbove (pc, v.lowNote)), v.level, v.vibrato, 0.08, 0.12, 3);
        }
        else if (part == "Piano" || part == "Keys")
        {
            for (int beat = 0; beat < r.beatsPerBar; beat += (r.beatsPerBar % 3 == 0 ? 3 : 2))
                for (int k = 0; k < juce::jmin (4, tones.size()); ++k)
                    addPluck (out, start + beat * beatLen, juce::jmin (len - beat * beatLen, beatLen * 2), sr,
                              midiToHz (placeAbove (tones[k], 55 + (k == 0 ? 0 : 3))), 0.12f, 0.6);
        }
        else if (part == "Guitar")
        {
            for (int beat = 0; beat < r.beatsPerBar; ++beat)
                for (int k = 0; k < juce::jmin (3, tones.size()); ++k)
                    addPluck (out, start + beat * beatLen + k * (int) (sr * 0.012), juce::jmin (len - beat * beatLen - k * (int) (sr * 0.012), beatLen), sr,
                              midiToHz (placeAbove (tones[k], 52 + k * 4)), 0.09f, 0.25);
        }
        else if (part == "Bass")
        {
            for (int beat = 0; beat < r.beatsPerBar; beat += 2)
                addPluck (out, start + beat * beatLen, juce::jmin (len - beat * beatLen, beatLen * 2), sr,
                          midiToHz (placeAbove (tones[0], 36)), 0.35f, 0.5);
        }
        else if (part == "Drums")
        {
            for (int beat = 0; beat < r.beatsPerBar; ++beat)
            {
                const bool kick = beat % 2 == 0;
                addDrum (out, start + beat * beatLen, juce::jmin (len - beat * beatLen, beatLen), sr, kick, kick ? 0.6f : 0.22f, rng);
            }
        }
    }

    // Keep everything well under full scale.
    const float peak = buf.getMagnitude (0, total);
    if (peak > 0.8f)
        buf.applyGain (0.8f / peak);
    return buf;
}
} // namespace hmd
