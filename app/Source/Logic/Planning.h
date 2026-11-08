#pragma once

#include "../Model/Types.h"

namespace hmd
{
/** Start time (minutes from midnight) of every order item for a service starting at `startMin`.
    Items before the first header that follows "Pre-service" count down to the start. */
juce::Array<int> itemStartTimes (const Service&, int startMin);

/** Total planned length in seconds, excluding anything before the start (pre-service). */
int plannedSeconds (const Service&);

/** Seconds of pre-service items (they run before the start time). */
int preServiceSeconds (const Service&);

/** Index of the first non-header item at or after `index`, or -1. */
int nextPlayableItem (const Service&, int index);
int previousPlayableItem (const Service&, int index);

/** Section header that an item belongs to. */
String sectionOf (const Service&, int index);

/** Creates (but does not add) a service from a template, with open slots. */
Service serviceFromTemplate (Church&, const Template&, Date date, const String& campus);

/** Turns a service into a reusable template. */
Template templateFromService (Church&, const Service&, const String& name);

/** Moves an order item, keeping indices valid. */
void moveOrderItem (Service&, int from, int to);

/** Last date a song was (or is) used in a weekend service before `before`, or empty. */
String lastUsed (const Church&, const String& songId, Date before);
int timesUsed (const Church&, const String& songId, Date from, Date to);

/** Call time for a team at a service (first start minus the team's call offset). */
int callTimeFor (const Church&, const Service&, const String& teamId);
} // namespace hmd
