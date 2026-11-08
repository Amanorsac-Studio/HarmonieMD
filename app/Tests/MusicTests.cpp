#include "Logic/Music.h"

namespace hmd
{
struct MusicTests : juce::UnitTest
{
    MusicTests() : juce::UnitTest ("Music", "HarmonieMD") {}

    void runTest() override
    {
        beginTest ("note names");
        expectEquals (noteIndex ("C"), 0);
        expectEquals (noteIndex ("F#"), 6);
        expectEquals (noteIndex ("Gb"), 6);
        expectEquals (noteIndex ("Cb"), 11);
        expectEquals (noteIndex ("H"), -1);
        expectEquals (noteName (10, true), juce::String ("Bb"));
        expectEquals (noteName (10, false), juce::String ("A#"));

        beginTest ("keys");
        expect (keyUsesFlats ("F"));
        expect (keyUsesFlats ("Bb"));
        expect (keyUsesFlats ("Dm"));
        expect (! keyUsesFlats ("G"));
        expectEquals (semitonesBetween ("G", "A"), 2);
        expectEquals (semitonesBetween ("G", "F"), -2);
        expectEquals (transposeKey ("G", 3), juce::String ("Bb"));
        expectEquals (transposeKey ("D", 1), juce::String ("Eb"));
        expectEquals (transposeKey ("E", 2), juce::String ("F#"));

        beginTest ("chords");
        expectEquals (transposeChord ("D/F#", 2, false), juce::String ("E/G#"));
        expectEquals (transposeChord ("Em7", 2, false), juce::String ("F#m7"));
        expectEquals (transposeChord ("C2", -2, true), juce::String ("Bb2"));
        expectEquals (transposeChord ("N.C.", 2, false), juce::String ("N.C."));

        beginTest ("charts");
        const juce::String chart = "# Verse 1\n[G]Morning [D/F#]breaks\n\n[C2] . . .";
        expectEquals (transposeChart (chart, "G", "A"), juce::String ("# Verse 1\n[A]Morning [E/G#]breaks\n\n[D2] . . ."));
        auto lines = parseChart (chart);
        expectEquals (lines.size(), 4);
        expect (lines[0].kind == ChartLine::Kind::Section);
        expectEquals (lines[0].section, juce::String ("Verse 1"));
        expectEquals (lines[1].segments.size(), 2);
        expectEquals (lines[1].segments[1].chord, juce::String ("D/F#"));
        expectEquals (lines[1].segments[1].text, juce::String ("breaks"));
        expect (lines[1].hasLyrics);
        expect (! lines[3].hasLyrics);
        expectEquals (chordsOf (chart).joinIntoString (" "), juce::String ("G D/F# C2"));

        beginTest ("chord tones");
        expect (chordTones ("Em7") == juce::Array<int> { 4, 7, 11, 2 });
        expect (chordTones ("D") == juce::Array<int> { 2, 6, 9 });
        expect (chordTones ("Bm") == juce::Array<int> { 11, 2, 6 });
        expect (chordTones ("Gsus4") == juce::Array<int> { 7, 0, 2 });
        expectEquals (prettyChord ("F#m"), juce::String (juce::CharPointer_UTF8 ("F\xe2\x99\xafm")));
    }
};

static MusicTests musicTests;
} // namespace hmd
