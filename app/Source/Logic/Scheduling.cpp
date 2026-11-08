#include "Scheduling.h"

namespace hmd
{
juce::Array<TeamReadiness> readiness (const Church& c, const Service& s)
{
    juce::Array<TeamReadiness> out;
    for (auto& team : c.teams)
    {
        TeamReadiness r;
        r.teamId = team.id;
        for (auto& slot : s.slots)
        {
            if (c.teamOfPosition (slot.positionId) != team.id)
                continue;
            ++r.required;
            if (slot.isOpen())                              ++r.open;
            else if (slot.response == Response::Confirmed)  ++r.confirmed;
            else if (slot.response == Response::Declined)   ++r.declined;
            else                                            ++r.pending;
        }
        if (r.required > 0)
            out.add (r);
    }
    return out;
}

TeamReadiness totalReadiness (const Church& c, const Service& s)
{
    TeamReadiness total;
    for (auto& r : readiness (c, s))
    {
        total.required += r.required;
        total.confirmed += r.confirmed;
        total.pending += r.pending;
        total.declined += r.declined;
        total.open += r.open;
    }
    return total;
}

juce::Array<Attention> needsAttention (const Church& c, const Service& s, Date today)
{
    juce::Array<Attention> open, declined, pending;

    for (int i = 0; i < s.slots.size(); ++i)
    {
        const auto& slot = s.slots.getReference (i);
        const auto team = c.teamName (c.teamOfPosition (slot.positionId));
        const auto pos = c.positionName (slot.positionId);

        Attention a;
        a.serviceId = s.id;
        a.slotIndex = i;

        if (slot.isOpen())
        {
            a.kind = Attention::Kind::Open;
            a.title = "Open position: " + pos;
            a.detail = team + " · "_u + s.times.joinIntoString (" & ") + " · No one assigned"_u;
            if (slot.note.isNotEmpty())
                a.detail << " · \""_u << slot.note << "\"";
            open.add (a);
        }
        else if (slot.response == Response::Declined)
        {
            a.kind = Attention::Kind::Declined;
            a.title = c.teamName (c.teamOfPosition (slot.positionId)) + " volunteer declined";
            a.detail = pos + " · "_u + c.personName (slot.personId);
            if (slot.note.isNotEmpty())
                a.detail << " · \""_u << slot.note << "\"";
            declined.add (a);
        }
        else if (slot.response == Response::Pending)
        {
            const auto asked = Date::fromKey (slot.requestedOn);
            const int days = slot.requestedOn.isEmpty() ? 99 : asked.daysTo (today);
            if (days >= 1)
            {
                a.kind = Attention::Kind::Pending;
                a.title = "Invitation not answered";
                a.detail = team + " · "_u + c.personName (slot.personId) + " · "_u + pos + " · sent "_u
                         + (days == 1 ? String ("yesterday") : String (days) + " days ago");
                pending.add (a);
            }
        }
    }

    juce::Array<Attention> out;
    out.addArray (open);
    out.addArray (declined);
    out.addArray (pending);
    return out;
}

const Block* blockFor (const Church& c, const String& personId, const String& dateKey)
{
    for (auto& b : c.blocks)
        if (b.personId == personId && dateInRange (dateKey, b.from, b.to))
            return &b;
    return nullptr;
}

bool isBlocked (const Church& c, const String& personId, const String& dateKey)
{
    return blockFor (c, personId, dateKey) != nullptr;
}

juce::Array<Candidate> candidatesFor (const Church& c, const Service& s, int slotIndex)
{
    juce::Array<Candidate> out;
    if (! juce::isPositiveAndBelow (slotIndex, s.slots.size()))
        return out;

    const auto& slot = s.slots.getReference (slotIndex);
    const Date day = s.day();

    for (auto& p : c.people)
    {
        if (! p.positionIds.contains (slot.positionId) || p.id == slot.personId)
            continue;

        Candidate cand;
        cand.personId = p.id;

        String otherPosition;
        for (int i = 0; i < s.slots.size(); ++i)
            if (i != slotIndex && s.slots[i].personId == p.id && s.slots[i].response != Response::Declined)
                otherPosition = c.positionName (s.slots[i].positionId);

        if (auto* b = blockFor (c, p.id, s.date))
        {
            cand.fit = Fit::Unavailable;
            cand.reason = "Blocked out " + Date::fromKey (b->from).monthShort() + " " + String (Date::fromKey (b->from).day)
                        + " – "_u + String (Date::fromKey (b->to).day)
                        + (b->note.isNotEmpty() ? " · \""_u + b->note + "\"" : String());
        }
        else if (otherPosition.isNotEmpty())
        {
            cand.fit = Fit::Conflict;
            cand.reason = "Already on " + otherPosition + " at this service";
        }
        else
        {
            // Look at the weeks either side to avoid wearing people out.
            StringArray near;
            int lastServed = -1;
            for (auto& other : c.services)
            {
                if (other.id == s.id || other.type != s.type)
                    continue;
                const int delta = day.daysTo (other.day());
                for (auto& sl : other.slots)
                {
                    if (sl.personId != p.id || sl.response == Response::Declined)
                        continue;
                    if (std::abs (delta) <= 7)
                        near.add (other.day().monthShort() + " " + String (other.day().day));
                    if (delta < 0 && (lastServed < 0 || -delta < lastServed))
                        lastServed = -delta;
                }
            }

            const int monthCount = timesServed (c, p.id, day.plusDays (1), 30);
            if (near.size() >= 1 || monthCount >= p.maxPerMonth)
            {
                cand.fit = Fit::Busy;
                cand.reason = near.size() > 0 ? "Also serving " + near.joinIntoString (", ")
                                              : "Already served " + String (monthCount) + "× this month"_u;
            }
            else
            {
                cand.fit = Fit::Available;
                cand.reason = lastServed < 0 ? String ("Hasn't served yet")
                                             : "Last served " + day.plusDays (-lastServed).monthShort() + " " + String (day.plusDays (-lastServed).day);
            }
        }
        out.add (cand);
    }

    std::stable_sort (out.begin(), out.end(), [] (const Candidate& a, const Candidate& b) { return (int) a.fit < (int) b.fit; });
    return out;
}

void assign (Service& s, int slotIndex, const String& personId, Date today)
{
    if (! juce::isPositiveAndBelow (slotIndex, s.slots.size()))
        return;
    auto& slot = s.slots.getReference (slotIndex);
    slot.personId = personId;
    slot.response = Response::Pending;
    slot.requestedOn = today.key();
    slot.respondedOn = {};
    slot.note = {};
}

void unassign (Service& s, int slotIndex)
{
    if (! juce::isPositiveAndBelow (slotIndex, s.slots.size()))
        return;
    auto& slot = s.slots.getReference (slotIndex);
    slot.personId = {};
    slot.response = Response::Pending;
    slot.requestedOn = {};
    slot.respondedOn = {};
}

void respond (Service& s, int slotIndex, Response r, const String& note, Date today)
{
    if (! juce::isPositiveAndBelow (slotIndex, s.slots.size()))
        return;
    auto& slot = s.slots.getReference (slotIndex);
    slot.response = r;
    slot.respondedOn = today.key();
    slot.note = note;
}

void requestReplacement (Service& s, int slotIndex, const String& note)
{
    if (! juce::isPositiveAndBelow (slotIndex, s.slots.size()))
        return;
    auto& slot = s.slots.getReference (slotIndex);
    slot.personId = {};
    slot.response = Response::Pending;
    slot.note = note.isNotEmpty() ? note : String ("Replacement requested");
}

int addBlock (Church& c, Block block)
{
    if (block.to.compare (block.from) < 0)
        std::swap (block.from, block.to);
    if (block.id.isEmpty())
        block.id = c.makeId ("b");
    c.blocks.add (block);

    int reopened = 0;
    for (auto& s : c.services)
    {
        if (! dateInRange (s.date, block.from, block.to))
            continue;
        for (auto& slot : s.slots)
            if (slot.personId == block.personId)
            {
                slot.personId = {};
                slot.response = Response::Pending;
                slot.note = c.personName (block.personId) + " is away: " + (block.note.isNotEmpty() ? block.note : String ("blocked date"));
                ++reopened;
            }
    }
    return reopened;
}

juce::Array<PersonSlot> assignmentsFor (const Church& c, const String& personId, Date from, bool includePast)
{
    juce::Array<PersonSlot> out;
    for (auto& s : c.services)
    {
        if (! includePast && s.day() < from)
            continue;
        if (includePast && s.day() >= from)
            continue;
        for (int i = 0; i < s.slots.size(); ++i)
            if (s.slots[i].personId == personId)
                out.add ({ s.id, i });
    }

    std::sort (out.begin(), out.end(), [&c, includePast] (const PersonSlot& a, const PersonSlot& b)
    {
        auto da = c.service (a.serviceId)->date, db = c.service (b.serviceId)->date;
        return includePast ? da.compare (db) > 0 : da.compare (db) < 0;
    });
    return out;
}

juce::Array<const Service*> servicesBetween (const Church& c, Date from, Date to, const String& type, const String& campus)
{
    juce::Array<const Service*> out;
    for (auto& s : c.services)
    {
        if (s.day() < from || s.day() > to)
            continue;
        if (type.isNotEmpty() && s.type != type)
            continue;
        if (campus.isNotEmpty() && s.campus != campus)
            continue;
        out.add (&s);
    }
    std::sort (out.begin(), out.end(), [] (const Service* a, const Service* b)
    {
        if (a->date != b->date) return a->date.compare (b->date) < 0;
        if (a->firstStartMin() != b->firstStartMin()) return a->firstStartMin() < b->firstStartMin();
        return a->campus.compare (b->campus) < 0;
    });
    return out;
}

const Service* nextService (const Church& c, Date today, const String& campus)
{
    auto list = servicesBetween (c, today, today.plusDays (366), "Weekend", campus);
    // Prefer the campus with the most positions so the main service leads.
    const Service* best = nullptr;
    for (auto* s : list)
    {
        if (best != nullptr && s->date != best->date)
            break;
        if (best == nullptr || s->slots.size() > best->slots.size())
            best = s;
    }
    return best;
}

int timesServed (const Church& c, const String& personId, Date before, int days)
{
    int n = 0;
    const Date from = before.plusDays (-days);
    for (auto& s : c.services)
    {
        if (s.day() < from || s.day() >= before)
            continue;
        for (auto& sl : s.slots)
            if (sl.personId == personId && sl.response == Response::Confirmed)
            {
                ++n;
                break;
            }
    }
    return n;
}
} // namespace hmd
