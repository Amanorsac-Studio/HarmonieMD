#pragma once

#include <juce_core/juce_core.h>
#include <vector>

/** Harmony generation: hears the melody and the chords, then writes soprano, alto, tenor and
    bass lines as notes (not audio), which the studio plays with a piano sound. */
namespace hmd::harmony
{
struct Note  { double start = 0, dur = 0; int midi = 60; double end() const { return start + dur; } };
struct Chord { double start = 0, dur = 0; int root = 0; bool minor = false; double end() const { return start + dur; }
               juce::String name() const; };

struct Parts { std::vector<Note> soprano, alto, tenor, bass; };

struct Result
{
    juce::String key;                 // "G", "Em"
    std::vector<Note> melody;         // as heard
    std::vector<Chord> chords;
    Parts parts;
    bool empty() const { return parts.soprano.empty(); }
};

/** "G" -> 7/major, "F#m" -> 6/minor. False if it isn't a key. */
bool parseKey (const juce::String& key, int& root, bool& minor);

/** The sung melody as notes, from a (mostly) solo voice. Mono samples. */
std::vector<Note> detectMelody (const float* mono, int numSamples, double rate);

/** The highest line when several voices sing together (a choir or backing-vocal stem). Less exact than detectMelody. */
std::vector<Note> detectTopLine (const float* mono, int numSamples, double rate);

/** Key from the music itself, when the song has none set. */
juce::String estimateKey (const float* mono, int numSamples, double rate);

/** Chords through the song, from the instrumental. `bpm` sets how often a chord may change. */
std::vector<Chord> detectChords (const float* mono, int numSamples, double rate, double bpm, int keyRoot, bool keyMinor);

/** The harmony itself. Soprano carries the melody; alto and tenor sit under it on chord
    tones (thirds below on passing notes), moving as little as possible; bass holds the roots. */
Parts harmonise (const std::vector<Note>& melody, const std::vector<Chord>& chords, int keyRoot, bool keyMinor);

/** Everything in one call. `keyHint` may be empty. */
Result generate (const float* leadMono, int leadSamples, const float* bandMono, int bandSamples, double rate,
                 double bpm, const juce::String& keyHint);

/** A plain piano-like tone for a line, mono at `rate`. */
std::vector<float> renderPiano (const std::vector<Note>&, double rate, double lengthSeconds);

juce::var toVar (const Result&);
Result fromVar (const juce::var&);
} // namespace hmd::harmony
