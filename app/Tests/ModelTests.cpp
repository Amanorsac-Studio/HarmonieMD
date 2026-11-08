#include "Model/Store.h"

namespace hmd
{
struct DateTests : juce::UnitTest
{
    DateTests() : juce::UnitTest ("Dates", "HarmonieMD") {}

    void runTest() override
    {
        beginTest ("round trip and weekdays");
        const auto d = Date::fromKey ("2026-11-15");
        expectEquals (d.key(), juce::String ("2026-11-15"));
        expectEquals (d.weekday(), 0);                       // a Sunday
        expectEquals (Date::fromKey ("1970-01-01").weekday(), 4);
        expectEquals (d.pretty(), juce::String ("Sun, Nov 15"));

        beginTest ("arithmetic");
        expectEquals (d.plusDays (17).key(), juce::String ("2026-12-02"));
        expectEquals (d.plusDays (-15).key(), juce::String ("2026-10-31"));
        expectEquals (Date::fromKey ("2026-11-08").nextWeekday (0, false).key(), juce::String ("2026-11-15"));
        expectEquals (Date::fromKey ("2026-11-10").nextWeekday (0, false).key(), juce::String ("2026-11-15"));
        expectEquals (Date::fromKey ("2028-02-10").daysInMonth(), 29);
        expectEquals (Date::fromKey ("2026-01-31").plusMonths (1).key(), juce::String ("2026-02-28"));
        expectEquals (Date::fromKey ("2026-12-15").plusMonths (1).key(), juce::String ("2027-01-15"));

        beginTest ("clock text");
        expectEquals (minutesOf ("9:00"), 540);
        expectEquals (minutesOf ("nope"), -1);
        expectEquals (clockText (450), juce::String ("7:30"));
        expectEquals (lengthText (2100), juce::String ("35:00"));
        expect (dateInRange ("2026-11-15", "2026-11-13", "2026-11-16"));
        expect (! dateInRange ("2026-11-17", "2026-11-13", "2026-11-16"));
    }
};

struct ModelTests : juce::UnitTest
{
    ModelTests() : juce::UnitTest ("Model and storage", "HarmonieMD") {}

    void runTest() override
    {
        const auto today = Date::fromKey ("2026-11-10");
        auto church = makeExampleChurch (today);

        beginTest ("example church is consistent");
        expect (church.people.size() > 40);
        expect (church.currentUser() != nullptr);
        for (auto& p : church.people)
            for (auto& pid : p.positionIds)
                expect (church.position (pid) != nullptr, "Unknown position " + pid + " on " + p.name);
        for (auto& s : church.services)
            for (auto& slot : s.slots)
            {
                expect (church.position (slot.positionId) != nullptr, "Unknown slot position " + slot.positionId);
                if (! slot.isOpen())
                    expect (church.person (slot.personId) != nullptr, "Unknown person " + slot.personId);
            }
        for (auto& t : church.teams)
            expect (church.person (t.leadId) != nullptr, "Team without a lead: " + t.name);

        beginTest ("nobody is booked twice in one service");
        for (auto& s : church.services)
        {
            juce::StringArray seen;
            for (auto& slot : s.slots)
                if (! slot.isOpen())
                {
                    expect (! seen.contains (slot.personId), slot.personId + " twice on " + s.id);
                    seen.add (slot.personId);
                }
        }

        beginTest ("JSON round trip keeps everything");
        auto json = juce::JSON::toString (toVar (church));
        Church back;
        juce::String error;
        expect (fromVar (juce::JSON::parse (json), back, error), error);
        expectEquals (back.people.size(), church.people.size());
        expectEquals (back.services.size(), church.services.size());
        expectEquals (back.threads.size(), church.threads.size());
        expectEquals (juce::JSON::toString (toVar (back)), json);

        beginTest ("rejects other files");
        Church junk;
        expect (! fromVar (juce::JSON::parse ("{\"hello\": 1}"), junk, error));
        expect (error.isNotEmpty());

        beginTest ("store saves and loads");
        juce::TemporaryFile temp (".json");
        Store store (temp.getFile());
        store.replace (church);
        expect (temp.getFile().existsAsFile());
        Store reopened (temp.getFile());
        expect (reopened.load (error), error);
        expectEquals (reopened.data().name, juce::String ("Grace Church"));

        beginTest ("new church starts with one admin and a template");
        auto fresh = makeNewChurch ("Hope Chapel", "Alex Doe", "alex@example.com", today);
        expectEquals (fresh.people.size(), 1);
        expect (fresh.people[0].role == Role::Admin);
        expectEquals (fresh.templates.size(), 1);
        expectEquals (fresh.people[0].initials(), juce::String ("AD"));
    }
};

static DateTests dateTests;
static ModelTests modelTests;
} // namespace hmd
