#include "Music.h"

namespace hmd
{
namespace
{
    const char* const sharpNames[] = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
    const char* const flatNames[]  = { "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B" };

    String normalise (String s)
    {
        return s.replace (juce::CharPointer_UTF8 ("\xe2\x99\xaf"), "#")   // ♯
                .replace (juce::CharPointer_UTF8 ("\xe2\x99\xad"), "b");  // ♭
    }

    /** Splits "F#m7" into root "F#" and the rest "m7". */
    bool splitRoot (const String& chord, String& root, String& rest)
    {
        auto c = normalise (chord.trim());
        if (c.isEmpty())
            return false;
        const auto first = juce::CharacterFunctions::toUpperCase (c[0]);
        if (first < 'A' || first > 'G')
            return false;
        int len = 1;
        if (c.length() > 1 && (c[1] == '#' || c[1] == 'b'))
            len = 2;
        root = c.substring (0, len);
        rest = c.substring (len);
        return true;
    }
} // namespace

int noteIndex (const String& note)
{
    auto n = normalise (note.trim());
    if (n.isEmpty())
        return -1;

    static const int base[] = { 9, 11, 0, 2, 4, 5, 7 }; // A B C D E F G
    const auto letter = juce::CharacterFunctions::toUpperCase (n[0]);
    if (letter < 'A' || letter > 'G')
        return -1;

    int idx = base[letter - 'A'];
    for (int i = 1; i < n.length(); ++i)
    {
        if (n[i] == '#') ++idx;
        else if (n[i] == 'b') --idx;
        else break;
    }
    return ((idx % 12) + 12) % 12;
}

String noteName (int index, bool flats)
{
    index = ((index % 12) + 12) % 12;
    return flats ? flatNames[index] : sharpNames[index];
}

bool keyUsesFlats (const String& key)
{
    String root, rest;
    if (! splitRoot (key, root, rest))
        return false;
    const int pc = noteIndex (root);
    const bool minor = (rest.startsWith ("m") && ! rest.startsWith ("maj")) || rest.startsWith ("min");
    if (minor)
        return pc == 2 || pc == 7 || pc == 0 || pc == 5 || pc == 10 || pc == 3;   // Dm Gm Cm Fm Bbm Ebm
    return pc == 5 || pc == 10 || pc == 3 || pc == 8 || pc == 1;                  // F Bb Eb Ab Db
}

int semitonesBetween (const String& fromKey, const String& toKey)
{
    String a, b, rest;
    if (! splitRoot (fromKey, a, rest) || ! splitRoot (toKey, b, rest))
        return 0;
    int d = ((noteIndex (b) - noteIndex (a)) % 12 + 12) % 12;
    return d > 6 ? d - 12 : d;
}

String transposeKey (const String& key, int semitones)
{
    String root, rest;
    if (! splitRoot (key, root, rest))
        return key;
    const int target = noteIndex (root) + semitones;
    // Pick the spelling a musician would expect for the new key.
    const auto sharp = noteName (target, false) + rest;
    const auto flat = noteName (target, true) + rest;
    return keyUsesFlats (flat) ? flat : sharp;
}

String transposeChord (const String& chord, int semitones, bool flats)
{
    auto c = normalise (chord);
    String main = c, bass;
    if (c.containsChar ('/'))
    {
        main = c.upToFirstOccurrenceOf ("/", false, false);
        bass = c.fromFirstOccurrenceOf ("/", false, false);
    }

    String root, rest;
    if (! splitRoot (main, root, rest))
        return chord;

    String out = noteName (noteIndex (root) + semitones, flats) + rest;
    if (bass.isNotEmpty())
    {
        String bassRoot, bassRest;
        if (splitRoot (bass, bassRoot, bassRest))
            out << "/" << noteName (noteIndex (bassRoot) + semitones, flats) << bassRest;
        else
            out << "/" << bass;
    }
    return out;
}

String transposeChart (const String& chart, const String& fromKey, const String& toKey)
{
    const int semis = semitonesBetween (fromKey, toKey);
    if (semis == 0)
        return chart;

    const bool flats = keyUsesFlats (toKey);
    String out;
    auto p = chart.getCharPointer();
    while (! p.isEmpty())
    {
        const auto ch = p.getAndAdvance();
        if (ch == '[')
        {
            String chord;
            while (! p.isEmpty() && *p != ']')
                chord << p.getAndAdvance();
            if (! p.isEmpty())
                ++p;
            out << "[" << transposeChord (chord, semis, flats) << "]";
        }
        else
        {
            out << juce::String::charToString (ch);
        }
    }
    return out;
}

String prettyChord (const String& chord)
{
    String out;
    for (int i = 0; i < chord.length(); ++i)
    {
        const auto ch = chord[i];
        const bool afterNote = i > 0 && ((chord[i - 1] >= 'A' && chord[i - 1] <= 'G'));
        if (ch == '#' && afterNote)
            out << juce::String (juce::CharPointer_UTF8 ("\xe2\x99\xaf"));
        else if (ch == 'b' && afterNote)
            out << juce::String (juce::CharPointer_UTF8 ("\xe2\x99\xad"));
        else
            out << juce::String::charToString (ch);
    }
    return out;
}

juce::Array<ChartLine> parseChart (const String& chart)
{
    juce::Array<ChartLine> lines;
    for (auto raw : juce::StringArray::fromLines (chart))
    {
        ChartLine line;
        auto t = raw.trimEnd();
        if (t.trim().isEmpty())
        {
            line.kind = ChartLine::Kind::Blank;
        }
        else if (t.trim().startsWithChar ('#'))
        {
            line.kind = ChartLine::Kind::Section;
            line.section = t.trim().substring (1).trim();
        }
        else
        {
            line.kind = ChartLine::Kind::Lyric;
            ChartSegment current;
            auto p = t.getCharPointer();
            while (! p.isEmpty())
            {
                const auto ch = p.getAndAdvance();
                if (ch == '[')
                {
                    if (current.chord.isNotEmpty() || current.text.isNotEmpty())
                        line.segments.add (current);
                    current = {};
                    while (! p.isEmpty() && *p != ']')
                        current.chord << p.getAndAdvance();
                    if (! p.isEmpty())
                        ++p;
                }
                else
                {
                    current.text << juce::String::charToString (ch);
                }
            }
            if (current.chord.isNotEmpty() || current.text.isNotEmpty())
                line.segments.add (current);
            for (auto& seg : line.segments)
                if (seg.text.removeCharacters (" .").isNotEmpty())
                    line.hasLyrics = true;
        }
        lines.add (line);
    }
    return lines;
}

juce::StringArray chordsOf (const String& chart, int maxChords)
{
    juce::StringArray out;
    for (auto& line : parseChart (chart))
        for (auto& seg : line.segments)
            if (seg.chord.isNotEmpty() && out.size() < maxChords)
                out.add (seg.chord);
    return out;
}

juce::Array<int> chordTones (const String& chord)
{
    juce::Array<int> out;
    auto main = normalise (chord).upToFirstOccurrenceOf ("/", false, false);
    String root, rest;
    if (! splitRoot (main, root, rest))
        return out;

    const int r = noteIndex (root);
    const bool minor = (rest.startsWith ("m") && ! rest.startsWith ("maj")) || rest.startsWith ("min");
    const bool dim = rest.startsWith ("dim");
    const bool sus4 = rest.contains ("sus4") || rest == "sus";
    const bool sus2 = rest.contains ("sus2") || rest == "2";

    out.add (r);
    if (sus4)       out.add (r + 5);
    else if (sus2)  out.add (r + 2);
    else            out.add (r + (minor || dim ? 3 : 4));
    out.add (r + (dim ? 6 : 7));
    if (rest.contains ("maj7"))     out.add (r + 11);
    else if (rest.contains ("7"))   out.add (r + 10);
    if (rest.contains ("add9") || (rest.endsWith ("2") && ! sus2)) out.add (r + 2);

    for (auto& n : out)
        n = ((n % 12) + 12) % 12;
    return out;
}

juce::StringArray allKeys()
{
    return { "C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B" };
}
} // namespace hmd
