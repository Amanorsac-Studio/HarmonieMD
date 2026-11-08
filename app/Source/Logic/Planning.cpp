#include "Planning.h"

namespace hmd
{
namespace
{
    bool isPreServiceHeader (const OrderItem& i)
    {
        return i.kind == OrderItem::Kind::Header && i.title.containsIgnoreCase ("pre-service");
    }

    /** Index where the service proper begins (the first header after any pre-service block). */
    int startIndex (const Service& s)
    {
        if (s.order.isEmpty() || ! isPreServiceHeader (s.order.getReference (0)))
            return 0;
        for (int i = 1; i < s.order.size(); ++i)
            if (s.order.getReference (i).kind == OrderItem::Kind::Header)
                return i;
        return s.order.size();
    }
} // namespace

int preServiceSeconds (const Service& s)
{
    int total = 0;
    const int start = startIndex (s);
    for (int i = 0; i < start; ++i)
        total += s.order.getReference (i).lengthSec;
    return total;
}

int plannedSeconds (const Service& s)
{
    int total = 0;
    for (int i = startIndex (s); i < s.order.size(); ++i)
        total += s.order.getReference (i).lengthSec;
    return total;
}

juce::Array<int> itemStartTimes (const Service& s, int startMin)
{
    juce::Array<int> out;
    int t = startMin * 60 - preServiceSeconds (s);
    for (auto& item : s.order)
    {
        out.add (t / 60);
        t += item.lengthSec;
    }
    return out;
}

int nextPlayableItem (const Service& s, int index)
{
    for (int i = juce::jmax (0, index); i < s.order.size(); ++i)
        if (s.order.getReference (i).kind != OrderItem::Kind::Header)
            return i;
    return -1;
}

int previousPlayableItem (const Service& s, int index)
{
    for (int i = juce::jmin (index, s.order.size() - 1); i >= 0; --i)
        if (s.order.getReference (i).kind != OrderItem::Kind::Header)
            return i;
    return -1;
}

String sectionOf (const Service& s, int index)
{
    for (int i = juce::jmin (index, s.order.size() - 1); i >= 0; --i)
        if (s.order.getReference (i).kind == OrderItem::Kind::Header)
            return s.order.getReference (i).title;
    return {};
}

Service serviceFromTemplate (Church& c, const Template& t, Date date, const String& campus)
{
    Service s;
    s.id = c.makeId ("svc");
    s.title = t.name.upToFirstOccurrenceOf (" · "_u, false, false);
    s.type = t.type;
    s.campus = campus;
    s.date = date.key();
    s.location = t.location;
    s.times = t.times;
    s.order = t.order;
    for (auto& pid : t.positionIds)
    {
        Slot slot;
        slot.positionId = pid;
        s.slots.add (slot);
    }
    return s;
}

Template templateFromService (Church& c, const Service& s, const String& name)
{
    Template t;
    t.id = c.makeId ("tpl");
    t.name = name;
    t.type = s.type;
    t.location = s.location;
    t.times = s.times;
    t.order = s.order;
    for (auto& slot : s.slots)
        t.positionIds.add (slot.positionId);
    return t;
}

void moveOrderItem (Service& s, int from, int to)
{
    if (! juce::isPositiveAndBelow (from, s.order.size()))
        return;
    to = juce::jlimit (0, s.order.size() - 1, to);
    s.order.move (from, to);
}

String lastUsed (const Church& c, const String& songId, Date before)
{
    String best;
    for (auto& s : c.services)
    {
        if (s.day() >= before)
            continue;
        for (auto& item : s.order)
            if (item.songId == songId && s.date.compare (best) > 0)
                best = s.date;
    }
    return best;
}

int timesUsed (const Church& c, const String& songId, Date from, Date to)
{
    int n = 0;
    for (auto& s : c.services)
    {
        if (s.day() < from || s.day() > to || s.type != "Weekend")
            continue;
        for (auto& item : s.order)
            if (item.songId == songId)
            {
                ++n;
                break;
            }
    }
    return n;
}

int callTimeFor (const Church& c, const Service& s, const String& teamId)
{
    int offset = 60;
    if (auto* t = c.team (teamId))
        offset = t->callOffsetMin;
    return s.firstStartMin() - offset;
}
} // namespace hmd
