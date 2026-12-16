#include "Studio.h"
#include "Theme.h"
#include "../Audio/PartSynth.h"
#include "../Logic/Music.h"

namespace hmd::studio
{
int beatsPerBar (const Arrangement& a)
{
    const int num = juce::jmax (1, a.timeSig.upToFirstOccurrenceOf ("/", false, false).getIntValue());
    const int den = a.timeSig.fromFirstOccurrenceOf ("/", false, false).getIntValue();
    if (den == 8 && num % 3 == 0)
        return num / 3;
    return num;
}

double barSeconds (const Arrangement& a)
{
    return beatsPerBar (a) * 60.0 / juce::jmax (30, a.bpm);
}

juce::Array<Section> sections (const Arrangement& a)
{
    juce::Array<Section> out;
    const double bar = barSeconds (a);
    int bars = 0;
    for (auto& line : parseChart (a.chart))
    {
        if (line.kind == ChartLine::Kind::Section)
        {
            if (! out.isEmpty())
                out.getReference (out.size() - 1).end = bars * bar;
            out.add ({ line.section, bars * bar, bars * bar });
        }
        else
        {
            for (auto& seg : line.segments)
                if (seg.chord.isNotEmpty())
                    ++bars;
        }
    }
    if (! out.isEmpty())
        out.getReference (out.size() - 1).end = bars * bar;
    out.removeIf ([] (const Section& s) { return s.end <= s.start; });
    return out;
}

static juce::String safeName (const juce::String& s)
{
    return juce::File::createLegalFileName (s).replaceCharacter (' ', '_');
}

juce::File stemFile (const AppContext& ctx, const juce::String& songId, const juce::String& part)
{
    return ctx.dataDir().getChildFile ("stems").getChildFile (safeName (songId)).getChildFile (safeName (part) + ".wav");
}

juce::File takesDir (const AppContext& ctx, const juce::String& songId)
{
    // Takes are user content: Documents/Amanorsac Studio/HarmonieMD/Takes for the real church file.
    // A church file opened with --data (tests, screenshots) keeps its takes beside it.
    const auto root = ctx.store.getFile() == Store::defaultFile()
                        ? Store::userContentDir().getChildFile ("Takes")
                        : ctx.dataDir().getChildFile ("takes");
    return root.getChildFile (safeName (songId));
}

juce::Array<juce::File> takes (const AppContext& ctx, const juce::String& songId)
{
    auto files = takesDir (ctx, songId).findChildFiles (juce::File::findFiles, false, "*.wav");
    files.sort();
    return files;
}

juce::File nextTakeFile (const AppContext& ctx, const juce::String& songId)
{
    const int n = takes (ctx, songId).size() + 1;
    return takesDir (ctx, songId).getChildFile ("Take " + juce::String (n) + ".wav");
}

bool isRecorded (const AppContext& ctx, const juce::String& songId, const juce::String& part)
{
    return stemFile (ctx, songId, part).existsAsFile();
}

static bool readMono (const juce::File& f, juce::AudioBuffer<float>& out, double& rate)
{
    juce::AudioFormatManager fm;
    fm.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (fm.createReaderFor (f));
    if (reader == nullptr || reader->lengthInSamples <= 0)
        return false;
    const int len = (int) juce::jmin (reader->lengthInSamples, (juce::int64) (reader->sampleRate * 60 * 15));
    juce::AudioBuffer<float> tmp ((int) reader->numChannels, len);
    reader->read (&tmp, 0, len, 0, true, true);
    out.setSize (1, len);
    out.clear();
    for (int ch = 0; ch < tmp.getNumChannels(); ++ch)
        out.addFrom (0, 0, tmp, ch, 0, len, 1.0f / tmp.getNumChannels());
    rate = reader->sampleRate;
    return true;
}

void load (AppContext& ctx, const Song& song, int arrangement, bool includeTakes, bool force)
{
    auto& engine = ctx.audio;
    const auto& arr = song.arrangements[juce::jlimit (0, juce::jmax (0, song.arrangements.size() - 1), arrangement)];
    const auto key = song.id + "#" + juce::String (arrangement) + (includeTakes ? "+takes" : "")
                   + "#" + juce::String (takes (ctx, song.id).size());

    engine.setClick (engine.clickEnabled(), arr.bpm, beatsPerBar (arr));
    if (! force && engine.loadedKey() == key)
        return;

    engine.stop();
    engine.clearTracks();
    engine.clearLoop();
    engine.setPositionSeconds (0.0);

    PartSynth::Request req;
    req.chords = chordsOf (arr.chart, 64);
    req.key = arr.key;
    req.bpm = arr.bpm;
    req.beatsPerBar = beatsPerBar (arr);
    req.sampleRate = engine.sampleRate();
    req.maxBars = 64;

    auto parts = song.stems;
    if (parts.isEmpty())
        parts = { "Piano", "Vocals" };

    for (auto& part : parts)
    {
        juce::AudioBuffer<float> buf;
        double rate = engine.sampleRate();
        const auto f = stemFile (ctx, song.id, part);
        if (! (f.existsAsFile() && readMono (f, buf, rate)))
        {
            buf = PartSynth::render (part, req);
            rate = req.sampleRate;
        }
        engine.addTrack (part, buf, rate, theme::partColour (part), 0, false, f);
    }

    if (includeTakes)
    {
        for (auto& f : takes (ctx, song.id))
        {
            juce::AudioBuffer<float> buf;
            double rate = 0;
            if (readMono (f, buf, rate))
            {
                // The take's offset is stored in its name's companion file (written when recorded).
                const auto offsetFile = f.withFileExtension ("offset");
                const auto offset = offsetFile.existsAsFile() ? offsetFile.loadFileAsString().getLargeIntValue() : 0;
                engine.addTrack (f.getFileNameWithoutExtension(), buf, rate, theme::red, offset, true, f);
            }
        }
    }

    engine.setLoadedKey (key);
}

juce::String stemForPosition (const juce::String& positionName)
{
    const auto p = positionName.toLowerCase();
    if (p.contains ("guitar")) return "Guitar";
    if (p.contains ("drum"))   return "Drums";
    if (p.contains ("keys") || p.contains ("piano")) return "Keys";
    if (p == "bass")           return "Bass";
    if (p.contains ("soprano")) return "Soprano";
    if (p.contains ("alto"))   return "Alto";
    if (p.contains ("tenor"))  return "Tenor";
    if (p.contains ("bass voice")) return "Bass voice";
    if (p.contains ("vocal") || p.contains ("worship leader")) return "Vocals";
    return {};
}

bool promoteTake (const AppContext& ctx, const juce::File& take, const juce::String& songId, const juce::String& part)
{
    auto dest = stemFile (ctx, songId, part);
    dest.getParentDirectory().createDirectory();
    return take.copyFileTo (dest);
}

juce::String timeText (double seconds, bool tenths)
{
    seconds = juce::jmax (0.0, seconds);
    const int m = (int) (seconds / 60.0);
    const double s = seconds - m * 60;
    if (tenths)
        return juce::String (m) + ":" + juce::String (s, 1).paddedLeft ('0', 4);
    return juce::String (m) + ":" + juce::String ((int) s).paddedLeft ('0', 2);
}
} // namespace hmd::studio
