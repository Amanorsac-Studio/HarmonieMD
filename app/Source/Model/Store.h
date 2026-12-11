#pragma once

#include <juce_events/juce_events.h>
#include "Types.h"

namespace hmd
{
/** Builds the example church ("Grace Church") with services placed around `today`. */
Church makeExampleChurch (Date today);

/** Builds an empty church with one admin. */
Church makeNewChurch (const String& churchName, const String& adminName, const String& adminEmail, Date today);

/** Owns the church data, saves it to disk and tells the UI when it changes. */
class Store : public juce::ChangeBroadcaster
{
public:
    explicit Store (juce::File fileToUse);

    static juce::File defaultFile();

    bool exists() const { return file.existsAsFile(); }
    bool load (String& error);
    bool save();
    bool importFrom (const juce::File& source, String& error);
    bool exportTo (const juce::File& destination) const;

    Church& data() { return church; }
    const Church& data() const { return church; }

    void replace (Church newData);

    /** Call after changing data(): saves and notifies listeners synchronously. */
    void changed();

    const juce::File& getFile() const { return file; }

private:
    juce::File file;
    Church church;
};
} // namespace hmd
