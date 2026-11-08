#pragma once

#include "AppContext.h"

namespace hmd::studio
{
/** Beats per bar as the click counts them (6/8 counts in two). */
int beatsPerBar (const Arrangement&);

/** Seconds per bar for an arrangement. */
double barSeconds (const Arrangement&);

struct Section
{
    juce::String name;
    double start = 0.0, end = 0.0;
};

/** Sections of the practice audio, from the chart (one bar per chord). */
juce::Array<Section> sections (const Arrangement&);

/** Where a recorded stem for a part lives. A file here replaces the generated practice part. */
juce::File stemFile (const AppContext&, const juce::String& songId, const juce::String& part);
juce::File takesDir (const AppContext&, const juce::String& songId);
juce::Array<juce::File> takes (const AppContext&, const juce::String& songId);
juce::File nextTakeFile (const AppContext&, const juce::String& songId);

/** Loads a song's stems (recorded or generated) and takes into the engine, and sets the click.
    Does nothing if the same song and arrangement are already loaded. */
void load (AppContext&, const Song&, int arrangement, bool includeTakes, bool force = false);

/** Which stem a volunteer plays, from their position ("Electric guitar" -> "Guitar"). */
juce::String stemForPosition (const juce::String& positionName);

/** True if the part is a real recording rather than generated practice audio. */
bool isRecorded (const AppContext&, const juce::String& songId, const juce::String& part);

/** Copies a take into place as the recorded stem for `part`. */
bool promoteTake (const AppContext&, const juce::File& take, const juce::String& songId, const juce::String& part);

/** "1:04" from seconds. */
juce::String timeText (double seconds, bool tenths = false);
} // namespace hmd::studio
