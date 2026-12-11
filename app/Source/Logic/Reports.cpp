#include "Reports.h"

namespace hmd
{
juce::Array<CoverageRow> coverageReport (const Church& c, Date from, Date to, const String& campus)
{
    juce::Array<CoverageRow> rows;
    for (auto& team : c.teams)
    {
        CoverageRow row;
        row.teamId = team.id;
        for (auto& s : c.services)
        {
            if (s.day() < from || s.day() > to)
                continue;
            if (campus.isNotEmpty() && s.campus != campus)
                continue;

            bool counted = false;
            for (auto& slot : s.slots)
            {
                if (c.teamOfPosition (slot.positionId) != team.id)
                    continue;
                if (! counted)
                {
                    ++row.services;
                    counted = true;
                }
                ++row.required;
                if (! slot.isOpen() && slot.response != Response::Declined)
                {
                    ++row.filled;
                    // A "late fill" is a request sent less than a week before the service.
                    if (slot.requestedOn.isNotEmpty() && Date::fromKey (slot.requestedOn).daysTo (s.day()) < 7)
                        ++row.lateFills;
                }
                if (slot.response == Response::Declined)
                    ++row.declines;
            }
        }
        if (row.required > 0)
            rows.add (row);
    }
    return rows;
}

CoverageRow coverageTotal (const juce::Array<CoverageRow>& rows)
{
    CoverageRow t;
    for (auto& r : rows)
    {
        t.services = juce::jmax (t.services, r.services);
        t.required += r.required;
        t.filled += r.filled;
        t.lateFills += r.lateFills;
        t.declines += r.declines;
    }
    return t;
}

juce::Array<FrequencyRow> servingFrequency (const Church& c, Date from, Date to)
{
    juce::Array<FrequencyRow> rows;
    for (auto& p : c.people)
    {
        FrequencyRow r;
        r.personId = p.id;
        for (auto& s : c.services)
        {
            if (s.day() < from || s.day() > to)
                continue;
            for (auto& slot : s.slots)
                if (slot.personId == p.id)
                {
                    if (slot.response == Response::Declined) ++r.declined;
                    else if (slot.response == Response::Confirmed) ++r.served;
                }
        }
        if (r.served + r.declined > 0)
            rows.add (r);
    }
    std::sort (rows.begin(), rows.end(), [] (const FrequencyRow& a, const FrequencyRow& b) { return a.served > b.served; });
    return rows;
}

std::pair<int, int> openCount (const Church& c, const String& positionId, Date from, Date to)
{
    int open = 0, total = 0;
    for (auto& s : c.services)
    {
        if (s.day() < from || s.day() > to)
            continue;
        bool needs = false, wasOpen = false;
        for (auto& slot : s.slots)
            if (slot.positionId == positionId)
            {
                needs = true;
                if (slot.isOpen())
                    wasOpen = true;
            }
        if (needs)
        {
            ++total;
            if (wasOpen) ++open;
        }
    }
    return { open, total };
}
} // namespace hmd
