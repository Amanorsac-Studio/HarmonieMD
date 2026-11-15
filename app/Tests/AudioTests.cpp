#include "Audio/LatencyDetector.h"
#include "Audio/PartSynth.h"
#include "Audio/Eq.h"
#include "Audio/AudioEngine.h"

namespace hmd
{
struct AudioTests : juce::UnitTest
{
    AudioTests() : juce::UnitTest ("Audio", "HarmonieMD") {}

    void runTest() override
    {
        const double sr = 48000.0;

        beginTest ("lane EQ boosts and cuts the right bands");
        {
            using eq::Band;
            const auto bass = eq::make (Band::Bass, 9.0, sr), mid = eq::make (Band::Mid, -6.0, sr), treble = eq::make (Band::Treble, 12.0, sr);
            expectWithinAbsoluteError (bass.magnitudeDb (40.0, sr), 9.0, 0.5);       // deep in the shelf
            expectWithinAbsoluteError (bass.magnitudeDb (4000.0, sr), 0.0, 0.3);     // far above it
            expectWithinAbsoluteError (mid.magnitudeDb (1000.0, sr), -6.0, 0.1);     // centre of the bell
            expectWithinAbsoluteError (mid.magnitudeDb (60.0, sr), 0.0, 0.3);
            expectWithinAbsoluteError (treble.magnitudeDb (14000.0, sr), 12.0, 0.6);
            expectWithinAbsoluteError (treble.magnitudeDb (200.0, sr), 0.0, 0.3);
            expectWithinAbsoluteError (bass.magnitudeDb (250.0, sr), 4.5, 0.2);      // shelf midpoint is half the gain
            const auto flat = eq::make (Band::Mid, 0.0, sr);
            expectEquals (flat.b0, 1.0);
            // The same filter on a real signal: a 100 Hz tone through +12 dB bass comes out ~4x bigger.
            eq::State st;
            const auto q = eq::make (Band::Bass, 12.0, sr);
            float peak = 0;
            for (int i = 0; i < 48000; ++i)
            {
                const float y = st.process (q, (float) std::sin (2 * 3.14159265358979 * 100.0 * i / sr));
                if (i > 24000) peak = juce::jmax (peak, std::abs (y));
            }
            expectWithinAbsoluteError (20.0 * std::log10 (peak), q.magnitudeDb (100.0, sr), 0.2);
        }

        beginTest ("the engine applies volume, pan, mute and EQ");
        {
            AudioEngine engine;   // no device: rendered offline
            const double rate = engine.sampleRate();
            engine.setClick (false, 120.0, 4);
            juce::AudioBuffer<float> tone (1, (int) rate);
            for (int i = 0; i < tone.getNumSamples(); ++i)
                tone.setSample (0, i, 0.5f * (float) std::sin (2 * 3.14159265358979 * 100.0 * i / rate));
            const int idx = engine.addTrack ("t", tone, rate, juce::Colour (0xFFFFFFFF));

            auto rms = [&] (std::vector<float>& v) { double a = 0; for (size_t i = v.size() / 2; i < v.size(); ++i) a += (double) v[i] * v[i]; return std::sqrt (a / (double) (v.size() / 2)); };
            auto render = [&] (std::vector<float>& l, std::vector<float>& r)
            {
                engine.setPositionSeconds (0.0);
                l.assign (8192, 0.0f); r.assign (8192, 0.0f);
                engine.play();
                for (size_t off = 0; off < l.size(); off += 512)
                    engine.renderOffline (l.data() + off, r.data() + off, 512);
                engine.stop();
            };
            std::vector<float> l, r;

            engine.setGain (idx, 1.0f); engine.setPan (idx, 0.0f);
            render (l, r);
            const double base = rms (l);
            expect (base > 0.2, "plays");
            expectWithinAbsoluteError (rms (r), base, base * 0.02);   // centred: both sides alike

            engine.setGain (idx, 0.5f);
            render (l, r);
            expectWithinAbsoluteError (rms (l) / base, 0.5, 0.02);

            engine.setGain (idx, 1.0f); engine.setPan (idx, -1.0f);
            render (l, r);
            expect (rms (l) > base, "hard left is louder on the left");
            expect (rms (r) < base * 0.01, "and silent on the right");

            engine.setPan (idx, 0.0f);
            engine.setEq (idx, 0, 12.0f);   // +12 dB bass on a 100 Hz tone
            render (l, r);
            const double boosted = 20.0 * std::log10 (rms (l) / base);
            expectWithinAbsoluteError (boosted, eq::make (eq::Band::Bass, 12.0, rate).magnitudeDb (100.0, rate), 0.5);
            expect (boosted > 8.0, "bass boost is heard");

            engine.setEq (idx, 0, 0.0f);
            engine.setEq (idx, 1, -12.0f);  // mid cut leaves a 100 Hz tone almost alone
            render (l, r);
            expectWithinAbsoluteError (20.0 * std::log10 (rms (l) / base), 0.0, 0.8);

            engine.setEq (idx, 1, 0.0f);
            engine.setMute (idx, true);
            render (l, r);
            expect (rms (l) < 1e-6);
        }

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
