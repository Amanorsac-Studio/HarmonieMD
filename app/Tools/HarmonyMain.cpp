#include "Logic/Harmony.h"
#include "Separation/Splitter.h"
#include "Separation/Transcriber.h"
#include <iostream>
#include <map>

using namespace hmd;

static std::vector<float> mono (const sep::Stereo& s)
{
    std::vector<float> m (s.size());
    for (size_t i = 0; i < m.size(); ++i) m[i] = 0.5f * (s.l[i] + s.r[i]);
    return m;
}

/** How often `made` sounds the same pitch class as `real`, over the time both are sounding. */
static void compare (const char* label, const std::vector<harmony::Note>& made, const std::vector<harmony::Note>& real)
{
    auto at = [] (const std::vector<harmony::Note>& v, double t) { for (auto& n : v) if (t >= n.start && t < n.end()) return n.midi; return -1; };
    int both = 0, same = 0, third = 0;
    for (double t = 0; t < 600; t += 0.02)
    {
        const int a = at (made, t), b = at (real, t);
        if (a < 0 || b < 0) continue;
        ++both;
        const int d = ((a - b) % 12 + 12) % 12;
        if (d == 0) ++same;
        if (d == 3 || d == 4 || d == 8 || d == 9) ++third;
    }
    std::cout << label << ": overlap " << both * 0.02 << " s, same note " << (both ? 100 * same / both : 0) << "%, a third/sixth apart " << (both ? 100 * third / both : 0) << "%\n";
}

int main (int argc, char** argv)
{
    if (argc == 3 && juce::String (argv[1]) == "--notes")
    {
        sep::Stereo st;
        if (auto e = sep::Splitter::load (juce::File::getCurrentWorkingDirectory().getChildFile (argv[2]), st); e.isNotEmpty()) { std::cerr << e << "\n"; return 1; }
        const auto m = mono (st);
        for (auto& n : harmony::detectMelody (m.data(), (int) m.size(), 44100.0)) std::cout << n.start << " " << n.dur << " " << n.midi << "\n";
        return 0;
    }
    if (argc >= 6 && juce::String (argv[1]) == "--choir")
    {
        // --choir <model.onnx> <backing> <lead or -> <key> [refSoprano refAlto refTenor]
        auto file = [] (const char* p) { return juce::File::getCurrentWorkingDirectory().getChildFile (p); };
        juce::MemoryBlock model;
        file (argv[2]).loadFileAsData (model);
        sep::Stereo backing, lead;
        if (auto e = sep::Splitter::load (file (argv[3]), backing); e.isNotEmpty()) { std::cerr << e << "\n"; return 1; }
        auto b = mono (backing);
        auto all = b;
        if (juce::String (argv[4]) != "-" && sep::Splitter::load (file (argv[4]), lead).isEmpty())
        {
            const auto l = mono (lead);
            for (size_t i = 0; i < juce::jmin (all.size(), l.size()); ++i) all[i] += l[i];
        }
        int root = 0; bool minor = false;
        harmony::parseKey (argv[5], root, minor);
        const auto t0 = juce::Time::getMillisecondCounterHiRes();
        sep::Transcriber tr (model.getData(), model.getSize());
        auto fb = tr.activations (b.data(), (int) b.size(), 44100.0);
        auto fa = tr.activations (all.data(), (int) all.size(), 44100.0);
        for (size_t t = 0; t < juce::jmin (fb.size(), fa.size()); ++t) for (size_t i = 0; i < 88; ++i) fb[t][i] += fa[t][i];
        const auto singing = harmony::singingFrames (b.data(), (int) b.size(), 44100.0, sep::Transcriber::framesPerSecond, (int) fb.size());
        const auto parts = harmony::decodeChoir (fb, sep::Transcriber::framesPerSecond, root, minor, &singing);
        if (getenv ("HM_OUT") != nullptr)
        {
            harmony::Result r;
            r.key = argv[5];
            r.parts = parts;
            r.parts.bass = harmony::bassLine (parts.soprano, {});
            juce::File (getenv ("HM_OUT")).replaceWithText (juce::JSON::toString (harmony::toVar (r)));
        }
        std::cout << "extracted in " << (juce::Time::getMillisecondCounterHiRes() - t0) / 1000.0 << " s: " << parts.soprano.size() << " / " << parts.alto.size() << " / " << parts.tenor.size() << " notes\n";
        const char* names[] = { "soprano", "alto", "tenor" };
        const std::vector<harmony::Note>* made[] = { &parts.soprano, &parts.alto, &parts.tenor };
        for (int i = 0; i < 3 && argc > 6 + i; ++i)
        {
            sep::Stereo ref;
            if (sep::Splitter::load (file (argv[6 + i]), ref).isNotEmpty()) continue;
            const auto m = mono (ref);
            const auto real = harmony::detectMelody (m.data(), (int) m.size(), 44100.0);
            auto at = [] (const std::vector<harmony::Note>& v, double t) { for (auto& n : v) if (t >= n.start && t < n.end()) return n.midi; return -1; };
            int sung = 0, exact = 0, sounding = 0;
            for (double t = 0; t < 600; t += 0.02)
            {
                const int r = at (real, t), g = at (*made[i], t);
                if (r < 0) continue;
                ++sung; if (g > 0) ++sounding; if (g == r) ++exact;
            }
            std::cout << names[i] << ": exactly right " << 100 * exact / juce::jmax (1, sung) << "% of the time the real " << names[i] << " sings (a note is given " << 100 * sounding / juce::jmax (1, sung) << "%)\n";
        }
        return 0;
    }
    if (argc < 5) { std::cout << "usage: HarmonieHarmony <lead> <band> <bpm> <key> [outDir] [refSoprano refAlto refTenor]\n"; return 2; }
    auto file = [] (const char* p) { return juce::File::getCurrentWorkingDirectory().getChildFile (p); };
    sep::Stereo lead, band;
    if (auto e = sep::Splitter::load (file (argv[1]), lead); e.isNotEmpty()) { std::cerr << e << "\n"; return 1; }
    if (auto e = sep::Splitter::load (file (argv[2]), band); e.isNotEmpty()) { std::cerr << e << "\n"; return 1; }
    const auto l = mono (lead), b = mono (band);
    const auto t0 = juce::Time::getMillisecondCounterHiRes();
    auto r = harmony::generate (l.data(), (int) l.size(), b.data(), (int) b.size(), 44100.0, atof (argv[3]), argv[4]);
    std::cout << "generated in " << (juce::Time::getMillisecondCounterHiRes() - t0) / 1000.0 << " s, key " << r.key << ", " << r.melody.size() << " melody notes, " << r.chords.size() << " chords\n";
    std::cout << "chords: ";
    for (auto& c : r.chords) std::cout << c.name() << "(" << c.start << ") ";
    std::cout << "\nfirst notes  S/A/T: ";
    for (size_t i = 0; i < juce::jmin<size_t> (14, r.parts.soprano.size()); ++i)
        std::cout << r.parts.soprano[i].midi << "/" << r.parts.alto[i].midi << "/" << r.parts.tenor[i].midi << " ";
    std::cout << "\n";
    if (argc > 5)
    {
        file (argv[5]).createDirectory();
        file (argv[5]).getChildFile ("harmony.json").replaceWithText (juce::JSON::toString (harmony::toVar (r)));
        const double len = l.size() / 44100.0;
        struct P { const char* name; const std::vector<harmony::Note>* notes; };
        for (auto p : { P { "soprano", &r.parts.soprano }, P { "alto", &r.parts.alto }, P { "tenor", &r.parts.tenor }, P { "bass", &r.parts.bass } })
        {
            auto a = harmony::renderPiano (*p.notes, 44100.0, len);
            sep::Stereo st { a, a };
            sep::Splitter::writeWav (file (argv[5]).getChildFile (juce::String ("harmony_") + p.name + ".wav"), st);
        }
    }
    if (argc > 8)
    {
        std::vector<harmony::Note> ref[3];
        for (int i = 0; i < 3; ++i)
        {
            sep::Stereo st;
            sep::Splitter::load (file (argv[6 + i]), st);
            const auto m = mono (st);
            ref[i] = harmony::detectMelody (m.data(), (int) m.size(), 44100.0);
        }
        auto at = [] (const std::vector<harmony::Note>& v, double t) { for (auto& n : v) if (t >= n.start && t < n.end()) return n.midi; return -1; };
        std::map<int, int> sa, at2, st3;
        int chordTone[3] = {}, inKey[3] = {}, total[3] = {};
        int kr = 0; bool km = false;
        harmony::parseKey (r.key, kr, km);
        static const int maj[] = { 0, 2, 4, 5, 7, 9, 11 };
        for (double t = 0; t < 600; t += 0.02)
        {
            const int S = at (ref[0], t), A = at (ref[1], t), T = at (ref[2], t);
            if (S > 0 && A > 0) sa[S - A]++;
            if (A > 0 && T > 0) at2[A - T]++;
            if (S > 0 && T > 0) st3[S - T]++;
            const harmony::Chord* ch = nullptr;
            for (auto& c : r.chords) if (t >= c.start && t < c.end()) ch = &c;
            const int v[3] = { S, A, T };
            for (int i = 0; i < 3; ++i)
            {
                if (v[i] < 0 || ch == nullptr) continue;
                ++total[i];
                const int pc = ((v[i] - ch->root) % 12 + 12) % 12;
                if (pc == 0 || pc == 7 || pc == (ch->minor ? 3 : 4)) ++chordTone[i];
                const int kp = ((v[i] - kr) % 12 + 12) % 12;
                for (int k : maj) if (k == kp) ++inKey[i];
            }
        }
        auto show = [] (const char* n, std::map<int, int>& h) { int tot = 0; for (auto& e : h) tot += e.second; std::cout << n << ": "; for (auto& e : h) if (e.second * 100 / juce::jmax (1, tot) >= 3) std::cout << e.first << "st=" << e.second * 100 / tot << "% "; std::cout << "\n"; };
        show ("REAL soprano minus alto", sa);
        show ("REAL alto minus tenor", at2);
        show ("REAL soprano minus tenor", st3);
        for (int i = 0; i < 3; ++i)
            std::cout << "REAL voice " << i << ": on a tone of my detected chord " << 100 * chordTone[i] / juce::jmax (1, total[i]) << "%, in the key " << 100 * inKey[i] / juce::jmax (1, total[i]) << "%\n";
        auto range = [] (const std::vector<harmony::Note>& v) { int lo = 200, hi = 0; for (auto& n : v) { lo = juce::jmin (lo, n.midi); hi = juce::jmax (hi, n.midi); } return juce::String (lo) + ".." + juce::String (hi); };
        std::cout << "REAL ranges S " << range (ref[0]) << "  A " << range (ref[1]) << "  T " << range (ref[2]) << "\n";
    }
    if (getenv ("HM_TOP") != nullptr)
    {
        r.melody = harmony::detectTopLine (l.data(), (int) l.size(), 44100.0);
        int kr = 0; bool km = false;
        harmony::parseKey (r.key, kr, km);
        r.parts = harmony::harmonise (r.melody, r.chords, kr, km);
        std::cout << "top line: " << r.melody.size() << " notes\n";
    }
    const char* names[] = { "soprano", "alto", "tenor" };
    const std::vector<harmony::Note>* made[] = { &r.parts.soprano, &r.parts.alto, &r.parts.tenor };
    for (int i = 0; i < 3 && argc > 6 + i; ++i)
    {
        sep::Stereo ref;
        if (sep::Splitter::load (file (argv[6 + i]), ref).isNotEmpty()) continue;
        const auto m = mono (ref);
        const auto real = harmony::detectMelody (m.data(), (int) m.size(), 44100.0);
        std::cout << "real " << names[i] << " track: " << real.size() << " notes. ";
        compare ((juce::String ("generated ") + names[i] + " vs real " + names[i]).toRawUTF8(), *made[i], real);
        if (i == 0) { compare ("  (melody as heard vs real soprano)", r.melody, real); }
    }
    return 0;
}
