#pragma once

#include <juce_core/juce_core.h>

namespace hmd
{
using juce::String;

/** C = 0 ... B = 11, or -1. Accepts #, b, ♯ and ♭. */
int noteIndex (const String& note);

/** Name for a pitch class, using flats or sharps. */
String noteName (int index, bool flats);

/** True for keys that are normally written with flats (F, Bb, Eb, Ab, Db, Gb and their minors). */
bool keyUsesFlats (const String& key);

/** Semitones to move from one key to another, in the range -5..6. */
int semitonesBetween (const String& fromKey, const String& toKey);

/** Moves a key name by `semitones`. */
String transposeKey (const String& key, int semitones);

/** Transposes one chord symbol, including slash chords ("D/F#" -> "E/G#"). */
String transposeChord (const String& chord, int semitones, bool flats);

/** Transposes every [Chord] in a chart to the target key. */
String transposeChart (const String& chart, const String& fromKey, const String& toKey);

/** Displays # and b as ♯ and ♭. */
String prettyChord (const String& chord);

struct ChartSegment
{
    String chord, text;
};

struct ChartLine
{
    enum class Kind { Section, Lyric, Blank };
    Kind kind = Kind::Blank;
    String section;
    juce::Array<ChartSegment> segments;
    bool hasLyrics = false;
};

/** "# Verse 1" lines become sections; other lines are split at [Chord] markers. */
juce::Array<ChartLine> parseChart (const String& chart);

/** Chords in order of appearance (used to build practice audio). */
juce::StringArray chordsOf (const String& chart, int maxChords = 64);

/** Pitch classes in a chord, root first: "Em7" -> {4, 7, 11, 2}. */
juce::Array<int> chordTones (const String& chord);

/** All 12 major key names, for key pickers. */
juce::StringArray allKeys();
} // namespace hmd
