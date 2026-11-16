#pragma once

#include "Canvas.h"
#include "../Cloud/CloudTypes.h"

namespace hmd
{
/** A song's choir notes drawn as phone-shaped pictures (1080 x 1920, the shape of a WhatsApp
    status). A long song is split between whole sections onto as many pictures as it needs.
    Same layout as the web app's "Phone images". */
juce::Array<juce::Image> choirSheetImages (const cloud::Song&, const cloud::ChoirNotes&);

/** Writes the pictures as PNG files into `folder`. Returns the files written. */
juce::Array<juce::File> saveChoirSheetImages (const cloud::Song&, const cloud::ChoirNotes&, const juce::File& folder);
} // namespace hmd
