#include "Harmony.h"
#include "../Separation/Fft.h"
#include <algorithm>
#include <cmath>
#include <numeric>

namespace hmd::harmony
{
namespace
{
    const double pi = 3.14159265358979323846;
    const char* const sharpNames[] = { "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B" };

    int mod12 (int x) { return ((x % 12) + 12) % 12; }

    double median (std::vector<double> v)
    {
        if (v.empty()) return 0;
        std::nth_element (v.begin(), v.begin() + (ptrdiff_t) (v.size() / 2), v.end());
        return v[v.size() / 2];
    }

    /** Pitch classes of the key's scale (major or natural minor). */
    std::array<bool, 12> scaleOf (int root, bool minor)
    {
        static const int maj[] = { 0, 2, 4, 5, 7, 9, 11 }, min[] = { 0, 2, 3, 5, 7, 8, 10 };
        std::array<bool, 12> s {};
        for (int i = 0; i < 7; ++i) s[(size_t) mod12 (root + (minor ? min[i] : maj[i]))] = true;
        return s;
    }

    /** 12-bin chroma per frame (hop = fftSize/2), from 55 Hz to 1760 Hz. */
    std::vector<std::array<float, 12>> chromagram (const float* x, int n, double rate, int fftSize, double& hopSeconds)
    {
        sep::FftPlan fft (fftSize);
        const int hop = fftSize / 2;
        hopSeconds = hop / rate;
        std::vector<double> re ((size_t) fftSize), im ((size_t) fftSize), window ((size_t) fftSize);
        for (int i = 0; i < fftSize; ++i) window[(size_t) i] = 0.5 - 0.5 * std::cos (2 * pi * i / fftSize);
        std::vector<int> binPc ((size_t) fftSize / 2, -1);
        for (int b = 1; b < fftSize / 2; ++b)
        {
            const double hz = b * rate / fftSize;
            if (hz < 55.0 || hz > 1760.0) continue;
            binPc[(size_t) b] = mod12 ((int) std::lround (69.0 + 12.0 * std::log2 (hz / 440.0)));
        }
        std::vector<std::array<float, 12>> out;
        for (int start = 0; start + fftSize <= n; start += hop)
        {
            for (int i = 0; i < fftSize; ++i) { re[(size_t) i] = x[start + i] * window[(size_t) i]; im[(size_t) i] = 0; }
            fft.forward (re.data(), im.data());
            std::array<float, 12> c {};
            for (int b = 1; b < fftSize / 2; ++b)
                if (binPc[(size_t) b] >= 0)
                    c[(size_t) binPc[(size_t) b]] += (float) std::sqrt (re[(size_t) b] * re[(size_t) b] + im[(size_t) b] * im[(size_t) b]);
            out.push_back (c);
        }
        return out;
    }
} // namespace

juce::String Chord::name() const { return juce::String (sharpNames[mod12 (root)]) + (minor ? "m" : ""); }

bool parseKey (const juce::String& key, int& root, bool& minor)
{
    const auto k = key.trim().replace (juce::String::fromUTF8 ("\xe2\x99\xaf"), "#").replace (juce::String::fromUTF8 ("\xe2\x99\xad"), "b");
    if (k.isEmpty()) return false;
    static const int letters[] = { 9, 11, 0, 2, 4, 5, 7 };   // A..G
    const auto c = juce::CharacterFunctions::toUpperCase (k[0]);
    if (c < 'A' || c > 'G') return false;
    int r = letters[c - 'A'];
    int i = 1;
    if (k[1] == '#') { ++r; ++i; }
    else if (k[1] == 'b') { --r; ++i; }
    const auto rest = k.substring (i);
    minor = rest.startsWith ("m") && ! rest.startsWith ("maj");
    root = mod12 (r);
    return true;
}

// ---------------------------------------------------------------------------
// Melody (YIN pitch tracking, then notes)
// ---------------------------------------------------------------------------
std::vector<Note> detectMelody (const float* mono, int numSamples, double rate)
{
    // Work at about 11 kHz: plenty for a voice, and four times less to compute.
    const int dec = juce::jmax (1, (int) std::lround (rate / 11025.0));
    const double r = rate / dec;
    std::vector<float> x ((size_t) (numSamples / dec));
    for (size_t i = 0; i < x.size(); ++i)
    {
        float a = 0;
        for (int j = 0; j < dec; ++j) a += mono[i * (size_t) dec + (size_t) j];
        x[i] = a / (float) dec;
    }

    const int W = (int) (r * 0.046), hop = (int) (r * 0.010);
    const int tauMin = (int) (r / 900.0), tauMax = (int) (r / 75.0);
    const int frames = ((int) x.size() - W - tauMax) / hop;
    if (frames <= 0) return {};

    std::vector<double> pitch ((size_t) frames, 0.0), level ((size_t) frames, 0.0);
    std::vector<double> d ((size_t) tauMax + 1);
    for (int f = 0; f < frames; ++f)
    {
        const float* s = x.data() + (size_t) f * (size_t) hop;
        double e = 0;
        for (int j = 0; j < W; ++j) e += (double) s[j] * s[j];
        level[(size_t) f] = std::sqrt (e / W);

        double running = 0;
        d[0] = 1;
        int best = -1;
        for (int tau = 1; tau <= tauMax; ++tau)
        {
            double sum = 0;
            for (int j = 0; j < W; ++j) { const double v = s[j] - s[j + tau]; sum += v * v; }
            running += sum;
            d[(size_t) tau] = running > 0 ? sum * tau / running : 1.0;
        }
        for (int tau = tauMin; tau < tauMax; ++tau)
            if (d[(size_t) tau] < 0.15)
            {
                while (tau + 1 < tauMax && d[(size_t) tau + 1] < d[(size_t) tau]) ++tau;
                best = tau;
                break;
            }
        if (best < 0) continue;
        // Parabolic refinement between lags.
        const double a = d[(size_t) best - 1], b = d[(size_t) best], c = d[(size_t) best + 1];
        const double denom = a - 2 * b + c;
        const double tau = best + (std::abs (denom) > 1e-12 ? 0.5 * (a - c) / denom : 0.0);
        pitch[(size_t) f] = 69.0 + 12.0 * std::log2 ((r / tau) / 440.0);
    }

    // Voiced = a clear pitch and loud enough next to the loud parts of the take.
    auto sorted = level;
    std::sort (sorted.begin(), sorted.end());
    const double loud = sorted[(size_t) (sorted.size() * 0.95)];
    const double gate = juce::jmax (0.003, loud * 0.06);
    for (int f = 0; f < frames; ++f)
        if (level[(size_t) f] < gate) pitch[(size_t) f] = 0;

    // Median of five frames removes single-frame jumps.
    auto smooth = pitch;
    for (int f = 2; f + 2 < frames; ++f)
    {
        std::vector<double> w;
        for (int k = -2; k <= 2; ++k) if (pitch[(size_t) (f + k)] > 0) w.push_back (pitch[(size_t) (f + k)]);
        smooth[(size_t) f] = w.size() >= 3 ? median (w) : 0.0;
    }

    std::vector<Note> notes;
    const double hopS = hop / r;
    int f = 0;
    while (f < frames)
    {
        if (smooth[(size_t) f] <= 0) { ++f; continue; }
        std::vector<double> vals { smooth[(size_t) f] };
        int g = f + 1, gap = 0;
        while (g < frames)
        {
            const double p = smooth[(size_t) g];
            if (p <= 0) { if (++gap > 3) break; ++g; continue; }   // up to 30 ms of breathiness
            if (std::abs (p - median (vals)) > 0.8) break;          // a different note
            gap = 0;
            vals.push_back (p);
            ++g;
        }
        const int last = g - gap;
        const double dur = (last - f) * hopS;
        if (dur >= 0.09)
            notes.push_back ({ f * hopS, dur, (int) std::lround (median (vals)) });
        f = juce::jmax (f + 1, last);
    }

    // Join pieces of the same note split by a short dip.
    std::vector<Note> joined;
    for (auto& n : notes)
    {
        if (! joined.empty() && joined.back().midi == n.midi && n.start - joined.back().end() < 0.035)
            joined.back().dur = n.end() - joined.back().start;
        else
            joined.push_back (n);
    }
    return joined;
}

/** The highest sung line when several voices sing together (a choir stem). Looks for the
    highest pitch whose harmonics are clearly present, frame by frame. */
std::vector<Note> detectTopLine (const float* mono, int numSamples, double rate)
{
    const int N = 4096, hop = 512;
    sep::FftPlan fft (N);
    std::vector<double> re ((size_t) N), im ((size_t) N), window ((size_t) N), mag ((size_t) N / 2);
    for (int i = 0; i < N; ++i) window[(size_t) i] = 0.5 - 0.5 * std::cos (2 * pi * i / N);
    const int lo = 55, hi = 86;                      // G3 .. D6
    const double hopS = hop / rate;
    std::vector<double> pitch, level;
    for (int start = 0; start + N <= numSamples; start += hop)
    {
        double e = 0;
        for (int i = 0; i < N; ++i) { re[(size_t) i] = mono[start + i] * window[(size_t) i]; im[(size_t) i] = 0; e += (double) mono[start + i] * mono[start + i]; }
        level.push_back (std::sqrt (e / N));
        fft.forward (re.data(), im.data());
        for (int b = 0; b < N / 2; ++b) mag[(size_t) b] = std::sqrt (re[(size_t) b] * re[(size_t) b] + im[(size_t) b] * im[(size_t) b]);
        auto peakAt = [&] (double hz)
        {
            const int b = (int) std::lround (hz * N / rate);
            if (b < 2 || b >= N / 2 - 2) return 0.0;
            return std::max ({ mag[(size_t) b - 1], mag[(size_t) b], mag[(size_t) b + 1] });
        };
        double sal[128] = {};
        double best = 0;
        for (int m = lo; m <= hi; ++m)
        {
            const double f0 = 440.0 * std::pow (2.0, (m - 69) / 12.0);
            const double h1 = peakAt (f0), h2 = peakAt (2 * f0), h3 = peakAt (3 * f0), h4 = peakAt (4 * f0);
            // A real voice has a fundamental and its next harmonics; one alone is likely someone else's overtone.
            sal[m] = h1 > 0 ? (h1 + 0.7 * h2 + 0.45 * h3 + 0.3 * h4) * (std::min (h1, h2) > 0.15 * std::max (h1, h2) ? 1.0 : 0.4) : 0.0;
            best = std::max (best, sal[m]);
        }
        double top = 0;
        for (int m = hi; m >= lo && best > 0; --m)
        {
            if (sal[m] < 0.55 * best) continue;
            if (sal[m] < sal[m - 1] || sal[m] < sal[m + 1]) continue;        // not a local peak
            // Skip the octave ghost of a stronger note below (its 2nd harmonic is this note's 1st).
            if (m - 12 >= lo && sal[m - 12] > 1.6 * sal[m]) continue;
            top = m;
            break;
        }
        pitch.push_back (top);
    }
    const int frames = (int) pitch.size();
    if (frames == 0) return {};
    auto sorted = level;
    std::sort (sorted.begin(), sorted.end());
    const double gate = juce::jmax (0.003, sorted[(size_t) (sorted.size() * 0.95)] * 0.12);
    for (int f = 0; f < frames; ++f) if (level[(size_t) f] < gate) pitch[(size_t) f] = 0;

    // Majority vote over ~80 ms, then notes.
    auto smooth = pitch;
    for (int f = 3; f + 3 < frames; ++f)
    {
        std::vector<double> w;
        for (int k = -3; k <= 3; ++k) if (pitch[(size_t) (f + k)] > 0) w.push_back (pitch[(size_t) (f + k)]);
        smooth[(size_t) f] = w.size() >= 4 ? median (w) : 0.0;
    }
    std::vector<Note> notes;
    int f = 0;
    while (f < frames)
    {
        if (smooth[(size_t) f] <= 0) { ++f; continue; }
        int g = f;
        while (g < frames && std::abs (smooth[(size_t) g] - smooth[(size_t) f]) < 0.5) ++g;
        const double dur = (g - f) * hopS;
        if (dur >= 0.1) notes.push_back ({ f * hopS, dur, (int) std::lround (smooth[(size_t) f]) });
        f = g;
    }
    return notes;
}

// ---------------------------------------------------------------------------
// Key and chords (chroma)
// ---------------------------------------------------------------------------
juce::String estimateKey (const float* mono, int numSamples, double rate)
{
    double hopS = 0;
    const auto frames = chromagram (mono, numSamples, rate, 4096, hopS);
    std::array<double, 12> total {};
    for (auto& f : frames) for (size_t i = 0; i < 12; ++i) total[i] += f[i];
    static const double maj[] = { 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88 };
    static const double min[] = { 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17 };
    auto corr = [&] (const double* profile, int root)
    {
        double mx = 0, my = 0;
        for (int i = 0; i < 12; ++i) { mx += total[(size_t) i]; my += profile[i]; }
        mx /= 12; my /= 12;
        double num = 0, dx = 0, dy = 0;
        for (int i = 0; i < 12; ++i)
        {
            const double a = total[(size_t) mod12 (i + root)] - mx, b = profile[i] - my;
            num += a * b; dx += a * a; dy += b * b;
        }
        return dx > 0 && dy > 0 ? num / std::sqrt (dx * dy) : -1.0;
    };
    double best = -2;
    juce::String key = "C";
    for (int root = 0; root < 12; ++root)
    {
        if (const double c = corr (maj, root); c > best) { best = c; key = sharpNames[root]; }
        if (const double c = corr (min, root); c > best) { best = c; key = juce::String (sharpNames[root]) + "m"; }
    }
    return key;
}

std::vector<Chord> detectChords (const float* mono, int numSamples, double rate, double bpm, int keyRoot, bool keyMinor)
{
    double hopS = 0;
    const auto frames = chromagram (mono, numSamples, rate, 4096, hopS);
    if (frames.empty()) return {};

    // A chord may change every two beats.
    const double seg = (bpm >= 40 && bpm <= 240) ? 2.0 * 60.0 / bpm : 1.0;
    const int nSeg = juce::jmax (1, (int) std::ceil (frames.size() * hopS / seg));
    const auto scale = scaleOf (keyRoot, keyMinor);

    std::vector<std::array<double, 24>> score ((size_t) nSeg);
    for (int s = 0; s < nSeg; ++s)
    {
        std::array<double, 12> c {};
        const int f0 = (int) (s * seg / hopS), f1 = juce::jmin ((int) frames.size(), (int) ((s + 1) * seg / hopS) + 1);
        for (int f = f0; f < f1; ++f) for (size_t i = 0; i < 12; ++i) c[i] += frames[(size_t) f][i];
        double norm = 0;
        for (auto v : c) norm += v * v;
        norm = std::sqrt (norm);
        for (int st = 0; st < 24; ++st)
        {
            const int root = st % 12;
            const bool minor = st >= 12;
            const int third = mod12 (root + (minor ? 3 : 4)), fifth = mod12 (root + 7);
            double v = norm > 1e-9 ? (c[(size_t) root] * 1.0 + c[(size_t) third] * 0.85 + c[(size_t) fifth] * 0.9) / (norm * 1.59) : 0.0;
            // Chords that belong to the key are far more likely.
            if (scale[(size_t) root] && scale[(size_t) third] && scale[(size_t) fifth]) v += 0.08;
            score[(size_t) s][(size_t) st] = v;
        }
    }

    // Viterbi: prefer staying on a chord unless the music clearly moves.
    const double stay = 0.06;
    std::vector<std::array<double, 24>> best ((size_t) nSeg);
    std::vector<std::array<int, 24>> from ((size_t) nSeg);
    best[0] = score[0];
    for (int s = 1; s < nSeg; ++s)
        for (int st = 0; st < 24; ++st)
        {
            double b = -1e9; int arg = 0;
            for (int p = 0; p < 24; ++p)
            {
                const double v = best[(size_t) s - 1][(size_t) p] - (p == st ? 0.0 : stay);
                if (v > b) { b = v; arg = p; }
            }
            best[(size_t) s][(size_t) st] = b + score[(size_t) s][(size_t) st];
            from[(size_t) s][(size_t) st] = arg;
        }
    std::vector<int> path ((size_t) nSeg);
    path.back() = (int) (std::max_element (best.back().begin(), best.back().end()) - best.back().begin());
    for (int s = nSeg - 1; s > 0; --s) path[(size_t) s - 1] = from[(size_t) s][(size_t) path[(size_t) s]];

    std::vector<Chord> chords;
    for (int s = 0; s < nSeg; ++s)
    {
        const int root = path[(size_t) s] % 12;
        const bool minor = path[(size_t) s] >= 12;
        if (! chords.empty() && chords.back().root == root && chords.back().minor == minor)
            chords.back().dur += seg;
        else
            chords.push_back ({ s * seg, seg, root, minor });
    }
    return chords;
}

// ---------------------------------------------------------------------------
// The harmony
// ---------------------------------------------------------------------------
Parts harmonise (const std::vector<Note>& melody, const std::vector<Chord>& chords, int keyRoot, bool keyMinor)
{
    Parts p;
    if (melody.empty()) return p;
    const auto scale = scaleOf (keyRoot, keyMinor);

    // Put the melody in the soprano's range: move the whole tune by octaves so its middle sits near A4.
    std::vector<double> pitches;
    for (auto& n : melody) pitches.push_back (n.midi);
    const int shift = 12 * (int) std::lround ((69.0 - median (pitches)) / 12.0);

    // The seven triads of the key. Choirs sing close triads with the melody on top, so each
    // melody note is harmonised by one of the (up to three) triads that contain it.
    struct Triad { int pcs[3]; };
    std::vector<Triad> triads;
    {
        std::vector<int> degrees;
        for (int i = 0; i < 12; ++i) if (scale[(size_t) mod12 (keyRoot + i)]) degrees.push_back (mod12 (keyRoot + i));
        for (size_t d = 0; d < degrees.size(); ++d)
            triads.push_back ({ { degrees[d], degrees[(d + 2) % degrees.size()], degrees[(d + 4) % degrees.size()] } });
    }
    auto has = [] (const Triad& t, int pc) { return t.pcs[0] == pc || t.pcs[1] == pc || t.pcs[2] == pc; };

    /** The nearest tone of the triad strictly below `from`. */
    auto below = [&] (const Triad& t, int from)
    {
        for (int m = from - 1; m > from - 12; --m) if (has (t, mod12 (m))) return m;
        return from - 12;
    };

    for (auto& n : melody)
    {
        const int s = n.midi + shift;
        int best = -1;
        double bestScore = -1e9;
        for (int i = 0; i < (int) triads.size(); ++i)
        {
            const auto& t = triads[(size_t) i];
            if (! has (t, mod12 (s))) continue;
            double score = 0;
            // Measured against a choir's real soprano/alto/tenor recordings: the key's three main
            // chords (I, IV, V) explain the parts far better than the band's chord of the moment.
            // Even as a tie-breaker the band's chord made the match worse, so it is not used here.
            if (t.pcs[0] == mod12 (keyRoot)) score += 1.0;                // I first,
            else if (t.pcs[0] == mod12 (keyRoot + 5)) score += 0.99;      // then IV,
            else if (t.pcs[0] == mod12 (keyRoot + 7)) score += 0.98;      // then V
            if (t.pcs[1] == mod12 (s)) score += 0.1;                      // otherwise: melody as the third of the chord
            if (score > bestScore) { bestScore = score; best = i; }
        }

        int a, t;
        if (best >= 0)
        {
            a = below (triads[(size_t) best], s);
            t = below (triads[(size_t) best], a);
        }
        else
        {
            // A note outside the key: follow it in parallel a third and a sixth below.
            a = s - 4;
            t = s - 9;
        }
        p.soprano.push_back ({ n.start, n.dur, s });
        p.alto.push_back ({ n.start, n.dur, a });
        p.tenor.push_back ({ n.start, n.dur, t });
    }

    // Bass: the root of each chord, while anyone is singing in it.
    for (auto& c : chords)
    {
        double first = -1, last = -1;
        for (auto& n : melody)
            if (n.end() > c.start && n.start < c.end())
            {
                if (first < 0) first = juce::jmax (n.start, c.start);
                last = juce::jmin (n.end(), c.end());
            }
        if (first < 0 || last - first < 0.1) continue;
        int m = 36 + mod12 (c.root);
        while (m < 40) m += 12;      // E2 and up
        p.bass.push_back ({ first, last - first, m });
    }
    return p;
}

Result generate (const float* lead, int leadSamples, const float* band, int bandSamples, double rate, double bpm, const juce::String& keyHint)
{
    Result r;
    int root = 0;
    bool minor = false;
    r.key = keyHint.trim();
    if (! parseKey (r.key, root, minor))
    {
        r.key = estimateKey (band != nullptr ? band : lead, band != nullptr ? bandSamples : leadSamples, rate);
        parseKey (r.key, root, minor);
    }
    r.melody = detectMelody (lead, leadSamples, rate);
    if (band != nullptr && bandSamples > 0)
        r.chords = detectChords (band, bandSamples, rate, bpm, root, minor);
    r.parts = harmonise (r.melody, r.chords, root, minor);
    return r;
}

// ---------------------------------------------------------------------------
// Sound and storage
// ---------------------------------------------------------------------------
std::vector<float> renderPiano (const std::vector<Note>& notes, double rate, double lengthSeconds)
{
    std::vector<float> out ((size_t) juce::jmax (1.0, lengthSeconds * rate), 0.0f);
    for (auto& n : notes)
    {
        const double hz = 440.0 * std::pow (2.0, (n.midi - 69) / 12.0);
        const int start = (int) (n.start * rate);
        const int len = (int) ((n.dur + 0.12) * rate);
        const double hold = n.dur * rate, attack = 0.006 * rate, release = 0.1 * rate;
        for (int i = 0; i < len; ++i)
        {
            const size_t idx = (size_t) (start + i);
            if (start + i < 0 || idx >= out.size()) continue;
            const double t = i / rate;
            double env = juce::jmin (1.0, i / attack) * std::exp (-t / 1.4);
            if (i > hold) env *= juce::jmax (0.0, 1.0 - (i - hold) / release);
            double v = 0;
            for (int k = 1; k <= 6; ++k)
            {
                if (hz * k > rate * 0.45) break;
                v += std::sin (2 * pi * hz * k * t) * std::exp (-t * 0.9 * (k - 1)) / std::pow ((double) k, 1.3);
            }
            out[idx] += (float) (0.22 * env * v);
        }
    }
    return out;
}

static juce::var notesVar (const std::vector<Note>& notes)
{
    juce::Array<juce::var> a;
    for (auto& n : notes)
    {
        juce::Array<juce::var> one;
        one.add (std::round (n.start * 1000.0) / 1000.0);
        one.add (std::round (n.dur * 1000.0) / 1000.0);
        one.add (n.midi);
        a.add (juce::var (one));
    }
    return juce::var (a);
}

static std::vector<Note> notesFrom (const juce::var& v)
{
    std::vector<Note> out;
    if (auto* a = v.getArray())
        for (auto& n : *a)
            if (n.size() >= 3)
                out.push_back ({ (double) n[0], (double) n[1], (int) n[2] });
    return out;
}

juce::var toVar (const Result& r)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("version", 1);
    o->setProperty ("key", r.key);
    auto* parts = new juce::DynamicObject();
    parts->setProperty ("soprano", notesVar (r.parts.soprano));
    parts->setProperty ("alto", notesVar (r.parts.alto));
    parts->setProperty ("tenor", notesVar (r.parts.tenor));
    parts->setProperty ("bass", notesVar (r.parts.bass));
    o->setProperty ("parts", juce::var (parts));
    juce::Array<juce::var> chords;
    for (auto& c : r.chords)
    {
        juce::Array<juce::var> one;
        one.add (std::round (c.start * 1000.0) / 1000.0);
        one.add (std::round (c.dur * 1000.0) / 1000.0);
        one.add (c.name());
        chords.add (juce::var (one));
    }
    o->setProperty ("chords", chords);
    return juce::var (o);
}

Result fromVar (const juce::var& v)
{
    Result r;
    if (! v.isObject()) return r;
    r.key = v["key"].toString();
    r.parts.soprano = notesFrom (v["parts"]["soprano"]);
    r.parts.alto = notesFrom (v["parts"]["alto"]);
    r.parts.tenor = notesFrom (v["parts"]["tenor"]);
    r.parts.bass = notesFrom (v["parts"]["bass"]);
    if (auto* a = v["chords"].getArray())
        for (auto& c : *a)
            if (c.size() >= 3)
            {
                Chord ch { (double) c[0], (double) c[1], 0, false };
                parseKey (c[2].toString(), ch.root, ch.minor);
                r.chords.push_back (ch);
            }
    return r;
}
} // namespace hmd::harmony
