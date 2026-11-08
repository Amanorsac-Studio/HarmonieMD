#pragma once

#include "../Model/Types.h"

namespace hmd
{
struct CoverageRow
{
    String teamId;
    int services = 0, required = 0, filled = 0, lateFills = 0, declines = 0;

    double coverage() const { return required > 0 ? (double) filled / required : 1.0; }
};

/** Coverage for each team over published and draft services in [from, to]. */
juce::Array<CoverageRow> coverageReport (const Church&, Date from, Date to, const String& campus = {});
CoverageRow coverageTotal (const juce::Array<CoverageRow>&);

struct FrequencyRow
{
    String personId;
    int served = 0, declined = 0;
};

/** How often each person served in [from, to], most first. */
juce::Array<FrequencyRow> servingFrequency (const Church&, Date from, Date to);

/** Number of services where `positionId` was left open, out of the services that needed it. */
std::pair<int, int> openCount (const Church&, const String& positionId, Date from, Date to);
} // namespace hmd
