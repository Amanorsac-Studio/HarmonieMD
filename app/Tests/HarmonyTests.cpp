#include "Logic/Harmony.h"

namespace hmd::harmony
{
struct HarmonyTests : juce::UnitTest
{
    HarmonyTests() : juce::UnitTest ("Harmony", "HarmonieMD") {}

    static void tone (std::vector<float>& x, double rate, double start, double dur, int midi, float amp, bool voiceLike)
    {
        const double hz = 440.0 * std::pow (2.0, (midi - 69) / 12.0);
        for (int i = 0; i < (int) (dur * rate); ++i)
        {
            const size_t idx = (size_t) (start * rate) + (size_t) i;
            if (idx >= x.size()) break;
            const double t = i / rate;
            const double env = juce::jmin (1.0, t / 0.02) * juce::jmin (1.0, (dur - t) / 0.03);
            double v = std::sin (2 * 3.14159265358979 * hz * t);
            if (voiceLike) v += 0.5 * std::sin (2 * 3.14159265358979 * 2 * hz * t + 0.3) + 0.3 * std::sin (2 * 3.14159265358979 * 3 * hz * t);
            x[idx] += amp * (float) (env * v);
        }
    }

    void runTest() override
    {
        const double rate = 44100.0;

        beginTest ("keys");
        int root = -1; bool minor = false;
        expect (parseKey ("G", root, minor) && root == 7 && ! minor);
        expect (parseKey ("F#m", root, minor) && root == 6 && minor);
        expect (parseKey ("Bb", root, minor) && root == 10 && ! minor);
        expect (! parseKey ("?", root, minor));

        beginTest ("hears a sung melody as notes");
        const int tune[] = { 64, 62, 60, 62, 64, 64, 67, 55 };   // down to a low G: a wide range
        std::vector<float> lead ((size_t) (rate * 5.0), 0.0f);
        for (int i = 0; i < 8; ++i) tone (lead, rate, 0.25 + i * 0.5, 0.42, tune[i], 0.3f, true);
        auto melody = detectMelody (lead.data(), (int) lead.size(), rate);
        expectEquals ((int) melody.size(), 8);
        for (size_t i = 0; i < juce::jmin<size_t> (8, melody.size()); ++i)
        {
            expectEquals (melody[i].midi, tune[i]);
            expectWithinAbsoluteError (melody[i].start, 0.25 + (double) i * 0.5, 0.05);
            expectWithinAbsoluteError (melody[i].dur, 0.42, 0.08);
        }
        std::vector<float> silence ((size_t) rate, 0.0f);
        expect (detectMelody (silence.data(), (int) silence.size(), rate).empty(), "silence has no melody");

        beginTest ("hears the chords and the key");
        // C  F  G  Am, two beats each at 120 bpm (1 s per chord), twice.
        const int roots[] = { 0, 5, 7, 9 };
        const bool minors[] = { false, false, false, true };
        std::vector<float> band ((size_t) (rate * 8.0), 0.0f);
        for (int i = 0; i < 8; ++i)
        {
            const int r = roots[i % 4];
            tone (band, rate, i * 1.0, 0.98, 48 + r, 0.2f, true);
            tone (band, rate, i * 1.0, 0.98, 60 + r, 0.15f, true);
            tone (band, rate, i * 1.0, 0.98, 60 + r + (minors[i % 4] ? 3 : 4), 0.15f, true);
            tone (band, rate, i * 1.0, 0.98, 60 + r + 7, 0.15f, true);
        }
        auto chords = detectChords (band.data(), (int) band.size(), rate, 120.0, 0, false);
        expectEquals ((int) chords.size(), 8);
        for (size_t i = 0; i < juce::jmin<size_t> (8, chords.size()); ++i)
        {
            expectEquals (chords[i].root, roots[i % 4]);
            expect (chords[i].minor == minors[i % 4], "chord " + juce::String ((int) i) + " is " + chords[i].name());
        }
        expectEquals (estimateKey (band.data(), (int) band.size(), rate), juce::String ("C"));

        beginTest ("writes the parts under the melody");
        std::vector<Note> mel { { 0.0, 1.0, 64 }, { 1.0, 1.0, 65 }, { 2.0, 1.0, 67 }, { 3.0, 0.2, 69 }, { 3.2, 0.8, 72 } };
        std::vector<Chord> ch { { 0, 1, 0, false }, { 1, 1, 5, false }, { 2, 1, 7, false }, { 3, 1, 9, true } };
        auto p = harmonise (mel, ch, 0, false);
        expectEquals ((int) p.alto.size(), 5);
        expectEquals ((int) p.bass.size(), 4);
        const auto scaleC = std::array<int, 7> { 0, 2, 4, 5, 7, 9, 11 };
        for (size_t i = 0; i < 5; ++i)
        {
            const int s = p.soprano[i].midi, a = p.alto[i].midi, t = p.tenor[i].midi;
            expect (s > a && a > t, "voices never cross");
            expect (s - a >= 3 && s - a <= 9, "alto sits a third to a sixth under the melody");
            expect (a - t >= 3 && a - t <= 9, "tenor sits under the alto");
            expect (std::find (scaleC.begin(), scaleC.end(), a % 12) != scaleC.end(), "alto stays in the key");
            expect (std::find (scaleC.begin(), scaleC.end(), t % 12) != scaleC.end(), "tenor stays in the key");
            expectWithinAbsoluteError (p.alto[i].start, mel[i].start, 1e-9);
        }
        // E over C: alto takes C, tenor takes G: a full C chord.
        expectEquals (p.alto[0].midi % 12, 0);
        expectEquals (p.tenor[0].midi % 12, 7);
        // F over F major: A and C underneath? No: under F the chord tones are C then A.
        expectEquals (p.alto[1].midi % 12, 0);
        expectEquals (p.tenor[1].midi % 12, 9);
        expectEquals (p.bass[0].midi % 12, 0);
        expectEquals (p.bass[3].midi % 12, 9);
        expect (p.bass[0].midi >= 40 && p.bass[0].midi <= 51);
        // A low (male) melody is lifted into the soprano's range by whole octaves.
        std::vector<Note> low { { 0.0, 1.0, 52 }, { 1.0, 1.0, 55 } };
        auto lifted = harmonise (low, ch, 0, false);
        expectEquals (lifted.soprano[0].midi % 12, 52 % 12);
        expect (lifted.soprano[0].midi >= 60 && lifted.soprano[0].midi <= 76);

        beginTest ("the melody can be in any voice");
        {
            std::vector<Note> line3 { { 0.0, 1.0, 64 }, { 1.0, 1.0, 65 }, { 2.0, 1.0, 67 } };
            for (auto voice : { MelodyVoice::Soprano, MelodyVoice::Alto, MelodyVoice::Tenor })
            {
                auto q = harmonise (line3, ch, 0, false, voice);
                const auto& line = voice == MelodyVoice::Soprano ? q.soprano : voice == MelodyVoice::Alto ? q.alto : q.tenor;
                for (size_t i = 0; i < 3; ++i)
                {
                    expectEquals (line[i].midi % 12, line3[i].midi % 12, "the tune is kept, note for note");
                    expect (q.soprano[i].midi > q.alto[i].midi && q.alto[i].midi > q.tenor[i].midi, "soprano above alto above tenor");
                    expect (q.soprano[i].midi - q.tenor[i].midi <= 10, "close harmony: within an octave");
                }
            }
            // Tune in the alto: E over C puts G above it and C below.
            auto mid = harmonise (line3, ch, 0, false, MelodyVoice::Alto);
            expectEquals (mid.soprano[0].midi % 12, 7);
            expectEquals (mid.tenor[0].midi % 12, 0);
        }

        beginTest ("reads three sung parts out of a choir");
        {
            // Activations as the note model gives them: three voices singing C-major harmony, with noise,
            // overtone ghosts an octave up, then silence, then a move to F and G chords.
            const double fps = 86.13;
            struct Chordal { double from, to; int s, a, t; };
            const Chordal sung[] = { { 0.5, 1.5, 67, 64, 60 }, { 1.5, 2.5, 69, 65, 60 }, { 3.5, 4.5, 71, 67, 62 }, { 4.5, 5.5, 72, 67, 64 } };
            std::vector<std::array<float, 88>> frames ((size_t) (6.0 * fps));
            juce::Random rng (3);
            std::vector<bool> singing (frames.size(), false);
            for (size_t f = 0; f < frames.size(); ++f)
            {
                for (auto& v : frames[f]) v = 0.08f + rng.nextFloat() * 0.12f;      // the model's noise floor
                const double t = (double) f / fps;
                for (auto& c : sung)
                    if (t >= c.from && t < c.to)
                    {
                        singing[f] = true;
                        for (int m : { c.s, c.a, c.t })
                        {
                            frames[f][(size_t) (m - 21)] += 0.35f + rng.nextFloat() * 0.2f;
                            frames[f][(size_t) (m - 21 + 12)] += 0.15f;                 // overtone ghost
                        }
                        if (rng.nextFloat() < 0.25f) frames[f][(size_t) (c.a - 21)] = 0.1f;   // the alto drops out a quarter of the time
                    }
            }
            auto heard = decodeChoir (frames, fps, 0, false, &singing);
            auto at = [] (const std::vector<Note>& v, double t) { for (auto& n : v) if (t >= n.start && t < n.end()) return n.midi; return 0; };
            int right = 0, checks = 0;
            for (auto& c : sung)
                for (double t = c.from + 0.15; t < c.to - 0.15; t += 0.1)
                {
                    checks += 3;
                    right += (at (heard.soprano, t) == c.s) + (at (heard.alto, t) == c.a) + (at (heard.tenor, t) == c.t);
                }
            expect (right >= checks * 95 / 100, "heard " + juce::String (right) + " of " + juce::String (checks));
            expectEquals (at (heard.soprano, 3.0), 0, "silent where the choir rests");
            expectEquals (at (heard.alto, 0.2), 0);
            expect (heard.soprano.size() <= 6, "notes are whole notes, not fragments: " + juce::String ((int) heard.soprano.size()));
        }

        beginTest ("end to end, save and load");
        auto r = generate (lead.data(), (int) lead.size(), band.data(), (int) band.size(), rate, 120.0, "C");
        expect (! r.empty());
        expectEquals ((int) r.parts.alto.size(), (int) r.melody.size());
        auto back = fromVar (juce::JSON::parse (juce::JSON::toString (toVar (r))));
        expectEquals ((int) back.parts.tenor.size(), (int) r.parts.tenor.size());
        expectEquals (back.parts.alto[2].midi, r.parts.alto[2].midi);
        expectEquals ((int) back.chords.size(), (int) r.chords.size());
        expectEquals (back.key, juce::String ("C"));

        beginTest ("the piano sound plays the right pitch");
        auto audio = renderPiano ({ { 0.1, 0.8, 57 } }, rate, 1.2);   // A3 = 220 Hz
        auto heard = detectMelody (audio.data(), (int) audio.size(), rate);
        expect (heard.size() == 1 && heard[0].midi == 57, "piano note is in tune");
    }
};

static HarmonyTests harmonyTests;
} // namespace hmd::harmony
