#include "Audio/LatencyDetector.h"
#include "Audio/PartSynth.h"

namespace hmd
{
struct AudioTests : juce::UnitTest
{
    AudioTests() : juce::UnitTest ("Audio", "HarmonieMD") {}

    void runTest() override
    {
        const double sr = 48000.0;

        beginTest ("latency is found in a delayed, noisy recording");
        auto probe = latency::makeProbe (sr);
        const int delay = 557; // ~11.6 ms
        juce::AudioBuffer<float> rec (1, (int) sr / 2);
        juce::Random rng (7);
        for (int i = 0; i < rec.getNumSamples(); ++i)
            rec.setSample (0, i, (rng.nextFloat() - 0.5f) * 0.05f);
        rec.addFrom (0, delay, probe, 0, 0, probe.getNumSamples(), 0.4f);
        auto r = latency::detect (rec.getReadPointer (0), rec.getNumSamples(), probe, 0, sr);
        expect (r.ok, r.message);
        expectEquals (r.samples, delay);
        expectWithinAbsoluteError (r.ms, 11.6, 0.1);

        beginTest ("silence is reported, not guessed");
        juce::AudioBuffer<float> quiet (1, (int) sr / 2);
        quiet.clear();
        for (int i = 0; i < quiet.getNumSamples(); ++i)
            quiet.setSample (0, i, (rng.nextFloat() - 0.5f) * 0.01f);
        auto q = latency::detect (quiet.getReadPointer (0), quiet.getNumSamples(), probe, 0, sr);
        expect (! q.ok);

        beginTest ("practice parts render at the right length");
        PartSynth::Request req;
        req.chords = { "C", "F", "Am", "G" };
        req.bpm = 120;
        req.beatsPerBar = 4;
        req.sampleRate = sr;
        expectEquals (PartSynth::lengthInSamples (req), (int) (4 * 4 * 0.5 * sr));
        for (auto part : { "Soprano", "Alto", "Tenor", "Bass voice", "Piano", "Bass", "Drums", "Guitar" })
        {
            auto buf = PartSynth::render (part, req);
            expectEquals (buf.getNumSamples(), PartSynth::lengthInSamples (req));
            const float peak = buf.getMagnitude (0, buf.getNumSamples());
            expect (peak > 0.05f && peak <= 0.81f, juce::String (part) + " level " + juce::String (peak));
        }
    }
};

static AudioTests audioTests;
} // namespace hmd
