#include "Types.h"

namespace hmd
{
// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
String toString (Role r)
{
    switch (r)
    {
        case Role::Admin:     return "admin";
        case Role::Scheduler: return "scheduler";
        case Role::TeamLead:  return "lead";
        case Role::Volunteer: return "volunteer";
    }
    return "volunteer";
}

String roleLabel (Role r)
{
    switch (r)
    {
        case Role::Admin:     return "Admin";
        case Role::Scheduler: return "Scheduler";
        case Role::TeamLead:  return "Team lead";
        case Role::Volunteer: return "Volunteer";
    }
    return "Volunteer";
}

Role roleFromString (const String& s)
{
    if (s == "admin")     return Role::Admin;
    if (s == "scheduler") return Role::Scheduler;
    if (s == "lead")      return Role::TeamLead;
    return Role::Volunteer;
}

String toString (Response r)
{
    switch (r)
    {
        case Response::Pending:   return "pending";
        case Response::Confirmed: return "confirmed";
        case Response::Declined:  return "declined";
    }
    return "pending";
}

Response responseFromString (const String& s)
{
    if (s == "confirmed") return Response::Confirmed;
    if (s == "declined")  return Response::Declined;
    return Response::Pending;
}

String Person::initials() const
{
    auto words = StringArray::fromTokens (name.trim(), " ", "");
    words.removeEmptyStrings();
    String out;
    if (words.size() > 0) out << words[0].substring (0, 1);
    if (words.size() > 1) out << words[words.size() - 1].substring (0, 1);
    return out.toUpperCase();
}

int Service::firstStartMin() const
{
    int best = -1;
    for (auto& t : times)
    {
        const int m = minutesOf (t);
        if (m >= 0 && (best < 0 || m < best))
            best = m;
    }
    return best < 0 ? 9 * 60 : best;
}

// ---------------------------------------------------------------------------
// Church lookups
// ---------------------------------------------------------------------------
String Church::makeId (const String& prefix)
{
    return prefix + "_" + String (idCounter++);
}

template <typename T>
static T* findById (juce::Array<T>& items, const String& id)
{
    for (auto& it : items)
        if (it.id == id)
            return &it;
    return nullptr;
}

template <typename T>
static const T* findById (const juce::Array<T>& items, const String& id)
{
    for (auto& it : items)
        if (it.id == id)
            return &it;
    return nullptr;
}

Person* Church::person (const String& id)                     { return findById (people, id); }
const Person* Church::person (const String& id) const         { return findById (people, id); }
Team* Church::team (const String& id)                         { return findById (teams, id); }
const Team* Church::team (const String& id) const             { return findById (teams, id); }
const Position* Church::position (const String& id) const     { return findById (positions, id); }
Song* Church::song (const String& id)                         { return findById (songs, id); }
const Song* Church::song (const String& id) const             { return findById (songs, id); }
Service* Church::service (const String& id)                   { return findById (services, id); }
const Service* Church::service (const String& id) const       { return findById (services, id); }
Thread* Church::thread (const String& id)                     { return findById (threads, id); }
const Thread* Church::thread (const String& id) const         { return findById (threads, id); }
const Template* Church::templ (const String& id) const        { return findById (templates, id); }

String Church::personName (const String& id) const
{
    if (auto* p = person (id)) return p->name;
    return {};
}

String Church::positionName (const String& id) const
{
    if (auto* p = position (id)) return p->name;
    return {};
}

String Church::teamName (const String& id) const
{
    if (auto* t = team (id)) return t->name;
    return {};
}

String Church::teamOfPosition (const String& positionId) const
{
    if (auto* p = position (positionId)) return p->teamId;
    return {};
}

juce::Array<const Position*> Church::positionsOfTeam (const String& teamId) const
{
    juce::Array<const Position*> out;
    for (auto& p : positions)
        if (p.teamId == teamId)
            out.add (&p);
    return out;
}

juce::Array<const Person*> Church::membersOfTeam (const String& teamId) const
{
    juce::Array<const Person*> out;
    for (auto& person : people)
        for (auto& pid : person.positionIds)
            if (teamOfPosition (pid) == teamId)
            {
                out.add (&person);
                break;
            }
    return out;
}

StringArray Church::teamsOfPerson (const String& personId) const
{
    StringArray out;
    if (auto* p = person (personId))
        for (auto& pid : p->positionIds)
            out.addIfNotAlreadyThere (teamOfPosition (pid));
    out.removeEmptyStrings();
    return out;
}

// ---------------------------------------------------------------------------
// Serialisation helpers
// ---------------------------------------------------------------------------
namespace
{
    using juce::var;
    using Obj = juce::DynamicObject;

    var strings (const StringArray& a)
    {
        juce::Array<var> out;
        for (auto& s : a) out.add (s);
        return out;
    }

    StringArray strings (const var& v)
    {
        StringArray out;
        if (auto* arr = v.getArray())
            for (auto& s : *arr) out.add (s.toString());
        return out;
    }

    template <typename T, typename Fn>
    var list (const juce::Array<T>& items, Fn&& fn)
    {
        juce::Array<var> out;
        for (auto& it : items) out.add (fn (it));
        return out;
    }

    template <typename T, typename Fn>
    juce::Array<T> list (const var& v, Fn&& fn)
    {
        juce::Array<T> out;
        if (auto* arr = v.getArray())
            for (auto& it : *arr) out.add (fn (it));
        return out;
    }

    String str (const var& o, const char* k) { return o.getProperty (k, {}).toString(); }
    int num (const var& o, const char* k, int def) { auto v = o.getProperty (k, def); return v.isVoid() ? def : (int) v; }
    bool flag (const var& o, const char* k, bool def) { auto v = o.getProperty (k, def); return v.isVoid() ? def : (bool) v; }

    var orderItemToVar (const OrderItem& i)
    {
        auto* o = new Obj();
        o->setProperty ("kind", i.kind == OrderItem::Kind::Header ? "header" : i.kind == OrderItem::Kind::Song ? "song" : "item");
        o->setProperty ("title", i.title);
        o->setProperty ("who", i.who);
        o->setProperty ("notes", i.notes);
        o->setProperty ("songId", i.songId);
        o->setProperty ("key", i.key);
        o->setProperty ("arrangement", i.arrangement);
        o->setProperty ("lengthSec", i.lengthSec);
        o->setProperty ("cues", strings (i.cues));
        return var (o);
    }

    OrderItem orderItemFromVar (const var& v)
    {
        OrderItem i;
        const auto k = str (v, "kind");
        i.kind = k == "header" ? OrderItem::Kind::Header : k == "song" ? OrderItem::Kind::Song : OrderItem::Kind::Item;
        i.title = str (v, "title");
        i.who = str (v, "who");
        i.notes = str (v, "notes");
        i.songId = str (v, "songId");
        i.key = str (v, "key");
        i.arrangement = num (v, "arrangement", 0);
        i.lengthSec = num (v, "lengthSec", 0);
        i.cues = strings (v.getProperty ("cues", {}));
        return i;
    }
} // namespace

juce::var toVar (const Church& c)
{
    auto* root = new Obj();
    root->setProperty ("format", "harmoniemd-church");
    root->setProperty ("version", 1);
    root->setProperty ("name", c.name);
    root->setProperty ("campuses", strings (c.campuses));
    root->setProperty ("currentUserId", c.currentUserId);
    root->setProperty ("idCounter", c.idCounter);

    root->setProperty ("people", list (c.people, [] (const Person& p)
    {
        auto* o = new Obj();
        o->setProperty ("id", p.id);
        o->setProperty ("name", p.name);
        o->setProperty ("email", p.email);
        o->setProperty ("phone", p.phone);
        o->setProperty ("campus", p.campus);
        o->setProperty ("role", toString (p.role));
        o->setProperty ("positionIds", strings (p.positionIds));
        o->setProperty ("maxPerMonth", p.maxPerMonth);
        o->setProperty ("invitePending", p.invitePending);
        o->setProperty ("joinedOn", p.joinedOn);
        o->setProperty ("notifyRequests", p.notifyRequests);
        o->setProperty ("notifyReminders", p.notifyReminders);
        o->setProperty ("notifyPlanChanges", p.notifyPlanChanges);
        o->setProperty ("notifyByText", p.notifyByText);
        return var (o);
    }));

    root->setProperty ("teams", list (c.teams, [] (const Team& t)
    {
        auto* o = new Obj();
        o->setProperty ("id", t.id);
        o->setProperty ("name", t.name);
        o->setProperty ("ministry", t.ministry);
        o->setProperty ("leadId", t.leadId);
        o->setProperty ("callOffsetMin", t.callOffsetMin);
        return var (o);
    }));

    root->setProperty ("positions", list (c.positions, [] (const Position& p)
    {
        auto* o = new Obj();
        o->setProperty ("id", p.id);
        o->setProperty ("teamId", p.teamId);
        o->setProperty ("name", p.name);
        return var (o);
    }));

    root->setProperty ("songs", list (c.songs, [] (const Song& s)
    {
        auto* o = new Obj();
        o->setProperty ("id", s.id);
        o->setProperty ("title", s.title);
        o->setProperty ("author", s.author);
        o->setProperty ("ccli", s.ccli);
        o->setProperty ("stems", strings (s.stems));
        o->setProperty ("arrangements", list (s.arrangements, [] (const Arrangement& a)
        {
            auto* ao = new Obj();
            ao->setProperty ("name", a.name);
            ao->setProperty ("key", a.key);
            ao->setProperty ("bpm", a.bpm);
            ao->setProperty ("timeSig", a.timeSig);
            ao->setProperty ("chart", a.chart);
            ao->setProperty ("sequence", a.sequence);
            ao->setProperty ("notes", a.notes);
            return var (ao);
        }));
        return var (o);
    }));

    root->setProperty ("services", list (c.services, [] (const Service& s)
    {
        auto* o = new Obj();
        o->setProperty ("id", s.id);
        o->setProperty ("title", s.title);
        o->setProperty ("type", s.type);
        o->setProperty ("campus", s.campus);
        o->setProperty ("date", s.date);
        o->setProperty ("series", s.series);
        o->setProperty ("linkedServiceId", s.linkedServiceId);
        o->setProperty ("location", s.location);
        o->setProperty ("times", strings (s.times));
        o->setProperty ("published", s.published);
        o->setProperty ("order", list (s.order, orderItemToVar));
        o->setProperty ("slots", list (s.slots, [] (const Slot& sl)
        {
            auto* so = new Obj();
            so->setProperty ("positionId", sl.positionId);
            so->setProperty ("personId", sl.personId);
            so->setProperty ("response", toString (sl.response));
            so->setProperty ("requestedOn", sl.requestedOn);
            so->setProperty ("respondedOn", sl.respondedOn);
            so->setProperty ("note", sl.note);
            return var (so);
        }));
        return var (o);
    }));

    root->setProperty ("templates", list (c.templates, [] (const Template& t)
    {
        auto* o = new Obj();
        o->setProperty ("id", t.id);
        o->setProperty ("name", t.name);
        o->setProperty ("type", t.type);
        o->setProperty ("location", t.location);
        o->setProperty ("times", strings (t.times));
        o->setProperty ("order", list (t.order, orderItemToVar));
        o->setProperty ("positionIds", strings (t.positionIds));
        return var (o);
    }));

    root->setProperty ("blocks", list (c.blocks, [] (const Block& b)
    {
        auto* o = new Obj();
        o->setProperty ("id", b.id);
        o->setProperty ("personId", b.personId);
        o->setProperty ("from", b.from);
        o->setProperty ("to", b.to);
        o->setProperty ("note", b.note);
        return var (o);
    }));

    root->setProperty ("threads", list (c.threads, [] (const Thread& t)
    {
        auto* o = new Obj();
        o->setProperty ("id", t.id);
        o->setProperty ("title", t.title);
        o->setProperty ("kind", t.kind);
        o->setProperty ("teamId", t.teamId);
        o->setProperty ("serviceId", t.serviceId);
        o->setProperty ("memberIds", strings (t.memberIds));
        o->setProperty ("readBy", strings (t.readBy));
        o->setProperty ("messages", list (t.messages, [] (const Message& m)
        {
            auto* mo = new Obj();
            mo->setProperty ("authorId", m.authorId);
            mo->setProperty ("text", m.text);
            mo->setProperty ("sentAt", m.sentAt);
            return var (mo);
        }));
        return var (o);
    }));

    auto* s = new Obj();
    s->setProperty ("latencyMs", c.settings.latencyMs);
    s->setProperty ("latencyCalibrated", c.settings.latencyCalibrated);
    s->setProperty ("latencyCalibratedOn", c.settings.latencyCalibratedOn);
    s->setProperty ("softwareMonitoring", c.settings.softwareMonitoring);
    s->setProperty ("audioDeviceState", c.settings.audioDeviceState);
    root->setProperty ("settings", var (s));

    return var (root);
}

bool fromVar (const juce::var& v, Church& c, String& error)
{
    if (! v.isObject() || str (v, "format") != "harmoniemd-church")
    {
        error = "This file is not a HarmonieMD church file.";
        return false;
    }

    if (num (v, "version", 0) > 1)
    {
        error = "This file was made by a newer version of HarmonieMD.";
        return false;
    }

    Church out;
    out.name = str (v, "name");
    out.campuses = strings (v.getProperty ("campuses", {}));
    out.currentUserId = str (v, "currentUserId");
    out.idCounter = num (v, "idCounter", 1);

    out.people = list<Person> (v.getProperty ("people", {}), [] (const var& o)
    {
        Person p;
        p.id = str (o, "id");
        p.name = str (o, "name");
        p.email = str (o, "email");
        p.phone = str (o, "phone");
        p.campus = str (o, "campus");
        p.role = roleFromString (str (o, "role"));
        p.positionIds = strings (o.getProperty ("positionIds", {}));
        p.maxPerMonth = num (o, "maxPerMonth", 2);
        p.invitePending = flag (o, "invitePending", false);
        p.joinedOn = str (o, "joinedOn");
        p.notifyRequests = flag (o, "notifyRequests", true);
        p.notifyReminders = flag (o, "notifyReminders", true);
        p.notifyPlanChanges = flag (o, "notifyPlanChanges", true);
        p.notifyByText = flag (o, "notifyByText", false);
        return p;
    });

    out.teams = list<Team> (v.getProperty ("teams", {}), [] (const var& o)
    {
        Team t;
        t.id = str (o, "id");
        t.name = str (o, "name");
        t.ministry = str (o, "ministry");
        t.leadId = str (o, "leadId");
        t.callOffsetMin = num (o, "callOffsetMin", 90);
        return t;
    });

    out.positions = list<Position> (v.getProperty ("positions", {}), [] (const var& o)
    {
        return Position { str (o, "id"), str (o, "teamId"), str (o, "name") };
    });

    out.songs = list<Song> (v.getProperty ("songs", {}), [] (const var& o)
    {
        Song s;
        s.id = str (o, "id");
        s.title = str (o, "title");
        s.author = str (o, "author");
        s.ccli = str (o, "ccli");
        s.stems = strings (o.getProperty ("stems", {}));
        s.arrangements = list<Arrangement> (o.getProperty ("arrangements", {}), [] (const var& a)
        {
            Arrangement r;
            r.name = str (a, "name");
            r.key = str (a, "key");
            r.bpm = num (a, "bpm", 72);
            r.timeSig = str (a, "timeSig");
            r.chart = str (a, "chart");
            r.sequence = str (a, "sequence");
            r.notes = str (a, "notes");
            return r;
        });
        return s;
    });

    out.services = list<Service> (v.getProperty ("services", {}), [] (const var& o)
    {
        Service s;
        s.id = str (o, "id");
        s.title = str (o, "title");
        s.type = str (o, "type");
        s.campus = str (o, "campus");
        s.date = str (o, "date");
        s.series = str (o, "series");
        s.linkedServiceId = str (o, "linkedServiceId");
        s.location = str (o, "location");
        s.times = strings (o.getProperty ("times", {}));
        s.published = flag (o, "published", false);
        s.order = list<OrderItem> (o.getProperty ("order", {}), orderItemFromVar);
        s.slots = list<Slot> (o.getProperty ("slots", {}), [] (const var& so)
        {
            Slot sl;
            sl.positionId = str (so, "positionId");
            sl.personId = str (so, "personId");
            sl.response = responseFromString (str (so, "response"));
            sl.requestedOn = str (so, "requestedOn");
            sl.respondedOn = str (so, "respondedOn");
            sl.note = str (so, "note");
            return sl;
        });
        return s;
    });

    out.templates = list<Template> (v.getProperty ("templates", {}), [] (const var& o)
    {
        Template t;
        t.id = str (o, "id");
        t.name = str (o, "name");
        t.type = str (o, "type");
        t.location = str (o, "location");
        t.times = strings (o.getProperty ("times", {}));
        t.order = list<OrderItem> (o.getProperty ("order", {}), orderItemFromVar);
        t.positionIds = strings (o.getProperty ("positionIds", {}));
        return t;
    });

    out.blocks = list<Block> (v.getProperty ("blocks", {}), [] (const var& o)
    {
        return Block { str (o, "id"), str (o, "personId"), str (o, "from"), str (o, "to"), str (o, "note") };
    });

    out.threads = list<Thread> (v.getProperty ("threads", {}), [] (const var& o)
    {
        Thread t;
        t.id = str (o, "id");
        t.title = str (o, "title");
        t.kind = str (o, "kind");
        t.teamId = str (o, "teamId");
        t.serviceId = str (o, "serviceId");
        t.memberIds = strings (o.getProperty ("memberIds", {}));
        t.readBy = strings (o.getProperty ("readBy", {}));
        t.messages = list<Message> (o.getProperty ("messages", {}), [] (const var& m)
        {
            return Message { str (m, "authorId"), str (m, "text"), str (m, "sentAt") };
        });
        return t;
    });

    auto s = v.getProperty ("settings", {});
    out.settings.latencyMs = (double) s.getProperty ("latencyMs", 0.0);
    out.settings.latencyCalibrated = flag (s, "latencyCalibrated", false);
    out.settings.latencyCalibratedOn = str (s, "latencyCalibratedOn");
    out.settings.softwareMonitoring = flag (s, "softwareMonitoring", false);
    out.settings.audioDeviceState = str (s, "audioDeviceState");

    c = std::move (out);
    return true;
}
} // namespace hmd
