#include "Model/Store.h"
#include "Logic/Scheduling.h"
#include "Logic/Planning.h"
#include "Logic/Reports.h"

namespace hmd
{
struct SchedulingTests : juce::UnitTest
{
    SchedulingTests() : juce::UnitTest ("Scheduling", "HarmonieMD") {}

    static int slotOf (const Service& s, const juce::String& positionId)
    {
        for (int i = 0; i < s.slots.size(); ++i)
            if (s.slots[i].positionId == positionId)
                return i;
        return -1;
    }

    void runTest() override
    {
        const auto today = Date::fromKey ("2026-11-10");
        auto c = makeExampleChurch (today);
        auto* sunday = c.service ("svc_2026-11-15");

        beginTest ("this Sunday matches the example scenario");
        expect (sunday != nullptr);
        expect (nextService (c, today) == sunday);
        auto total = totalReadiness (c, *sunday);
        expectEquals (total.required, 33);
        expectEquals (total.open, 1);
        expectEquals (total.declined, 1);
        expectEquals (total.pending, 1);
        expectEquals (total.confirmed, 30);

        beginTest ("needs attention lists open, declined, then pending");
        auto items = needsAttention (c, *sunday, today);
        expectEquals (items.size(), 3);
        expect (items[0].kind == Attention::Kind::Open);
        expect (items[0].title.contains ("Sound engineer"));
        expect (items[1].kind == Attention::Kind::Declined);
        expect (items[1].detail.contains ("Jamie Park"));
        expect (items[2].kind == Attention::Kind::Pending);
        expect (items[2].detail.contains ("2 days ago"));

        beginTest ("candidates for the open sound slot");
        const int sound = slotOf (*sunday, "pr_sound");
        auto cands = candidatesFor (c, *sunday, sound);
        expect (cands.size() >= 4);
        expect (cands[0].fit == Fit::Available);
        bool sawConflict = false, sawUnavailable = false;
        for (auto& cand : cands)
        {
            if (cand.personId == "p_ray")  { expect (cand.fit == Fit::Conflict); sawConflict = true; }
            if (cand.personId == "p_greg") { expect (cand.fit == Fit::Unavailable); sawUnavailable = true; }
        }
        expect (sawConflict && sawUnavailable);
        for (int i = 1; i < cands.size(); ++i)
            expect ((int) cands[i - 1].fit <= (int) cands[i].fit, "candidates are sorted");

        beginTest ("assign, then respond");
        assign (*sunday, sound, "p_nate", today);
        expect (sunday->slots[sound].response == Response::Pending);
        expectEquals (sunday->slots[sound].requestedOn, today.key());
        respond (*sunday, sound, Response::Confirmed, {}, today);
        expectEquals (totalReadiness (c, *sunday).open, 0);
        expectEquals (totalReadiness (c, *sunday).confirmed, 31);

        beginTest ("replacement request reopens the slot with a note");
        requestReplacement (*sunday, sound, "Sick");
        expect (sunday->slots[sound].isOpen());
        expect (needsAttention (c, *sunday, today)[0].detail.contains ("Sick"));

        beginTest ("blocking dates reopens covered assignments");
        const int eg = slotOf (*sunday, "w_eg");
        expectEquals (sunday->slots[eg].personId, juce::String ("p_marcus"));
        const int reopened = addBlock (c, Block { {}, "p_marcus", "2026-11-14", "2026-11-16", "Trip" });
        expect (reopened >= 1);
        sunday = c.service ("svc_2026-11-15");
        expect (sunday->slots[eg].isOpen());
        expect (isBlocked (c, "p_marcus", "2026-11-15"));

        beginTest ("a person's assignments are in date order");
        auto mine = assignmentsFor (c, "p_leah", today);
        expect (mine.size() >= 2);
        for (int i = 1; i < mine.size(); ++i)
            expect (c.service (mine[i - 1].serviceId)->date.compare (c.service (mine[i].serviceId)->date) <= 0);
    }
};

struct PlanningTests : juce::UnitTest
{
    PlanningTests() : juce::UnitTest ("Planning", "HarmonieMD") {}

    void runTest() override
    {
        const auto today = Date::fromKey ("2026-11-10");
        auto c = makeExampleChurch (today);
        const auto* sunday = c.service ("svc_2026-11-15");

        beginTest ("run sheet times");
        auto starts = itemStartTimes (*sunday, sunday->firstStartMin());
        expectEquals (starts[1], 8 * 60 + 55);   // countdown at 8:55
        expectEquals (starts[3], 9 * 60);        // welcome at 9:00
        expectEquals (starts[5], 9 * 60 + 3);    // first song at 9:03
        expectEquals (plannedSeconds (*sunday), 68 * 60 + 30);
        expectEquals (preServiceSeconds (*sunday), 300);
        expectEquals (nextPlayableItem (*sunday, 0), 1);
        expectEquals (sectionOf (*sunday, 6), juce::String ("Worship"));

        beginTest ("call times use each team's offset");
        expectEquals (clockText (callTimeFor (c, *sunday, "t_worship")), juce::String ("7:30"));
        expectEquals (clockText (callTimeFor (c, *sunday, "t_kids")), juce::String ("8:30"));

        beginTest ("template to service and back");
        auto s = serviceFromTemplate (c, *c.templ ("tpl_weekend2"), Date::fromKey ("2027-01-03"), "Downtown");
        expectEquals (s.slots.size(), 33);
        expect (s.slots[0].isOpen());
        expectEquals (s.title, juce::String ("Sunday Gathering"));
        auto t = templateFromService (c, *sunday, "Copy");
        expectEquals (t.positionIds.size(), 33);
        expectEquals (t.order.size(), sunday->order.size());

        beginTest ("song usage");
        expect (lastUsed (c, "s_atn", Date::fromKey ("2026-11-15")).isNotEmpty());
        expect (timesUsed (c, "s_hs", today.plusDays (-90), today.plusDays (30)) >= 1);

        beginTest ("coverage report");
        auto rows = coverageReport (c, today.plusDays (-84), today.plusDays (7));
        expect (rows.size() >= 5);
        auto totalRow = coverageTotal (rows);
        expect (totalRow.coverage() > 0.85 && totalRow.coverage() <= 1.0);
        auto open = openCount (c, "pr_sound", today.plusDays (-84), today.plusDays (7));
        expect (open.first >= 3);
        expect (servingFrequency (c, today.plusDays (-84), today).size() > 20);
    }
};

static SchedulingTests schedulingTests;
static PlanningTests planningTests;
} // namespace hmd
