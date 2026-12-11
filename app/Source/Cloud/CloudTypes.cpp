#include "CloudTypes.h"
#include <map>

namespace hmd::cloud
{
namespace
{
    juce::String str (const juce::var& v, const char* k)
    {
        const auto& x = v[k];
        return x.isVoid() || x.isUndefined() ? juce::String() : x.toString();
    }
    double num (const juce::var& v, const char* k, double fallback = 0)
    {
        const auto& x = v[k];
        if (x.isVoid() || x.isUndefined()) return fallback;
        if (x.isString()) return x.toString().getDoubleValue();
        return (double) x;
    }
    bool flag (const juce::var& v, const char* k, bool fallback)
    {
        const auto& x = v[k];
        return x.isBool() ? (bool) x : fallback;
    }
    juce::StringArray strings (const juce::var& v)
    {
        juce::StringArray out;
        if (auto* a = v.getArray())
            for (auto& s : *a)
                out.add (s.toString());
        return out;
    }
}

juce::String trackLabel (const juce::String& key)
{
    if (key == "song") return "Song";
    if (key == "instrumental") return "Instrumental";
    if (key.startsWith ("harm_")) { const auto p = key.fromFirstOccurrenceOf ("_", false, false); return p.substring (0, 1).toUpperCase() + p.substring (1) + " notes"; }
    if (key == "lead_vocal") return "Lead vocal";
    if (key == "backing_vocals") return "Backing vocals";
    const auto part = trackPart (key);
    return part.substring (0, 1).toUpperCase() + part.substring (1) + (key.endsWith ("_l") ? " L" : key.endsWith ("_r") ? " R" : "");
}

juce::String trackPart (const juce::String& key)
{
    return key.upToFirstOccurrenceOf ("_", false, false);
}

float trackPan (const juce::String& key)
{
    static const std::map<juce::String, float> angles { { "soprano", 63.0f }, { "alto", 45.0f }, { "tenor", 54.0f }, { "bass", 36.0f } };
    const auto it = angles.find (trackPart (key));
    if (it == angles.end()) return 0.0f;
    return (key.endsWith ("_l") ? -it->second : it->second) / 90.0f;
}

juce::String Member::roleLabel() const
{
    if (role == "md") return "Music director";
    if (role == "amd") return "Asst. MD";
    return part.isNotEmpty() ? part.substring (0, 1).toUpperCase() + part.substring (1) : juce::String ("Choir");
}

juce::String Setlist::when() const
{
    const auto d = serviceDate.isNotEmpty() ? serviceDate : date;
    if (d.length() < 10) return d;
    juce::Time t (d.substring (0, 4).getIntValue(), d.substring (5, 7).getIntValue() - 1, d.substring (8, 10).getIntValue(), 12, 0);
    return t.getWeekdayName (true) + ", " + t.getMonthName (true) + " " + juce::String (t.getDayOfMonth());
}

Team parseTeam (const juce::var& v)
{
    return { str (v, "id"), str (v, "name"), str (v, "join_code"), str (v, "plan") };
}

Member parseMember (const juce::var& v)
{
    Member m;
    m.id = str (v, "id"); m.userId = str (v, "user_id"); m.name = str (v, "name");
    m.initials = str (v, "initials"); m.part = str (v, "part"); m.role = str (v, "role"); m.status = str (v, "status");
    if (m.initials.isEmpty() && m.name.isNotEmpty())
    {
        for (auto& w : juce::StringArray::fromTokens (m.name, " ", {}))
            if (w.isNotEmpty() && m.initials.length() < 2) m.initials << w.substring (0, 1).toUpperCase();
    }
    return m;
}

Song parseSong (const juce::var& v)
{
    Song s;
    s.id = str (v, "id"); s.title = str (v, "title").trim(); s.key = str (v, "song_key");
    s.bpm = num (v, "bpm");
    s.timeSig = str (v, "time_sig"); if (s.timeSig.isEmpty()) s.timeSig = "4/4";
    s.chart = str (v, "chart"); s.sequence = str (v, "sequence"); s.arrangementNotes = str (v, "arrangement_notes");
    s.category = str (v, "category"); s.teamName = str (v, "team_name"); s.createdBy = str (v, "created_by_name");
    s.coverUrl = str (v, "cover_image_url");
    s.isPublic = flag (v, "is_public", false);
    s.avgRating = num (v, "avg_rating"); s.ratingCount = (int) num (v, "rating_count");
    s.choirNotes = parseChoirNotes (v["choir_notes"]);
    if (v["harmony"].isObject()) s.harmony = v["harmony"];
    return s;
}

Setlist parseSetlist (const juce::var& v)
{
    Setlist s;
    s.id = str (v, "id"); s.title = str (v, "title"); s.date = str (v, "date"); s.status = str (v, "status");
    s.description = str (v, "description"); s.notes = str (v, "md_notes");
    s.serviceDate = str (v, "service_date"); s.callTime = str (v, "call_time"); s.location = str (v, "location");
    s.serviceTimes = strings (v["service_times"]);
    return s;
}

ServiceItem parseItem (const juce::var& v)
{
    ServiceItem i;
    i.id = str (v, "id"); i.kind = str (v, "kind"); i.title = str (v, "title"); i.who = str (v, "who");
    i.songId = str (v, "song_library_id"); i.key = str (v, "song_key"); i.notes = str (v, "notes");
    i.position = (int) num (v, "position"); i.lengthSec = (int) num (v, "length_sec");
    i.cues = strings (v["cues"]);
    return i;
}

ChoirNotes parseChoirNotes (const juce::var& v)
{
    ChoirNotes n;
    if (! v.isObject()) return n;
    n.lead = str (v, "lead");
    n.artist = str (v, "artist");
    if (auto* a = v["rows"].getArray())
        for (auto& r : *a)
        {
            ChoirRow row;
            row.sec = str (r, "sec");
            row.parts = str (r, "parts");
            row.notes = str (r, "notes");
            row.times = juce::jlimit (1, 8, (int) num (r, "times", 1));
            row.half = flag (r, "half", false);
            row.at = r.hasProperty ("at") && (r["at"].isDouble() || r["at"].isInt()) ? (double) r["at"] : -1.0;
            n.rows.add (row);
        }
    return n;
}

juce::var choirNotesToVar (const ChoirNotes& n)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("lead", n.lead);
    o->setProperty ("artist", n.artist);
    juce::Array<juce::var> rows;
    for (auto& r : n.rows)
    {
        auto* e = new juce::DynamicObject();
        e->setProperty ("sec", r.sec);
        e->setProperty ("times", r.times);
        e->setProperty ("half", r.half);
        e->setProperty ("parts", r.parts);
        if (r.at >= 0.0) e->setProperty ("at", std::round (r.at * 10.0) / 10.0);
        e->setProperty ("notes", r.notes);
        rows.add (juce::var (e));
    }
    o->setProperty ("rows", rows);
    return juce::var (o);
}

juce::String choirSheetText (const Song& s)
{
    auto u = [] (const char* t) { return juce::String::fromUTF8 (t); };
    const auto dot = u (" \xc2\xb7 ");
    juce::StringArray lines;
    lines.add ((s.title.isEmpty() ? juce::String ("Untitled") : s.title).toUpperCase());
    juce::String facts = "Key " + (s.key.isEmpty() ? juce::String ("C") : s.key);
    if (s.bpm > 0) facts += dot + juce::String ((int) s.bpm) + " bpm";
    facts += dot + s.timeSig;
    if (s.choirNotes.lead.isNotEmpty()) facts += dot + "Lead: " + s.choirNotes.lead;
    if (s.choirNotes.artist.isNotEmpty()) facts += dot + s.choirNotes.artist;
    lines.add (facts);
    lines.add ({});
    int i = 1;
    for (auto& r : s.choirNotes.rows)
    {
        juce::String l = juce::String (i++) + ". " + r.sec + "  " + u ("\xc3\x97") + juce::String (r.times) + (r.half ? u ("\xc2\xbd") : juce::String())
                       + "  [" + r.parts + "]";
        if (r.notes.isNotEmpty()) l += "  " + u ("\xe2\x80\x94") + " " + r.notes;
        lines.add (l);
    }
    lines.add ({});
    lines.add ("amanorsac.studio/choir-notes");
    return lines.joinIntoString ("\n");
}

Away parseAway (const juce::var& v)
{
    return { str (v, "id"), str (v, "member_id"), str (v, "from_date"), str (v, "to_date"), str (v, "note") };
}

Notice parseNotice (const juce::var& v)
{
    return { str (v, "id"), str (v, "title"), str (v, "body"), str (v, "priority"), str (v, "created_at"), str (v["team_members"], "name") };
}

Attendance parseAttendance (const juce::var& v)
{
    return { str (v, "id"), str (v, "member_id"), str (v, "status"), str (v, "position") };
}

Clip parseClip (const juce::var& v)
{
    Clip c;
    c.id = str (v, "id"); c.songId = str (v, "song_id"); c.trackKey = str (v, "track_key"); c.filePath = str (v, "file_path");
    c.start = num (v, "start_time"); c.duration = num (v, "duration"); c.offset = num (v, "clip_offset");
    c.gain = num (v, "gain", 1.0); c.muted = flag (v, "muted", false);
    c.active = flag (v, "is_active", true); c.take = juce::jmax (1, (int) num (v, "take_number", 1));
    return c;
}

juce::var clipRow (const Clip& c, const juce::String& teamId, const std::vector<float>& peaks, bool withTakes)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("song_id", c.songId);
    o->setProperty ("track_key", c.trackKey);
    o->setProperty ("file_path", c.filePath);
    o->setProperty ("start_time", c.start);
    o->setProperty ("duration", c.duration);
    o->setProperty ("team_id", teamId);
    juce::Array<juce::var> p;
    for (auto v : peaks) p.add (std::round (v * 1000.0f) / 1000.0f);
    o->setProperty ("peaks", p);
    if (withTakes)
    {
        o->setProperty ("take_number", c.take);
        o->setProperty ("is_active", c.active);
        o->setProperty ("clip_offset", c.offset);
    }
    return juce::var (o);
}

int nextTakeNumber (const juce::Array<Clip>& clips, const juce::String& trackKey)
{
    int m = 0;
    for (auto& c : clips)
        if (c.trackKey == trackKey) m = juce::jmax (m, c.take);
    return m + 1;
}

void addTake (juce::Array<Clip>& clips, Clip take)
{
    take.active = true;
    for (auto& c : clips)
        if (c.trackKey == take.trackKey && c.active && c.overlaps (take))
            c.active = false;
    clips.add (take);
}

void activateTake (juce::Array<Clip>& clips, const juce::String& clipId)
{
    const Clip* target = nullptr;
    for (auto& c : clips) if (c.id == clipId) target = &c;
    if (target == nullptr) return;
    const auto t = *target;
    for (auto& c : clips)
        if (c.trackKey == t.trackKey)
            c.active = c.id == t.id ? true : (c.overlaps (t) ? false : c.active);
}

std::vector<float> webPeaks (const float* data, int numSamples)
{
    constexpr int n = 1500;
    std::vector<float> peaks ((size_t) n, 0.0f);
    const int block = juce::jmax (1, numSamples / n);
    for (int i = 0; i < n; ++i)
    {
        float p = 0.0f;
        for (int j = i * block; j < juce::jmin (numSamples, (i + 1) * block); ++j)
            p = juce::jmax (p, std::abs (data[j]));
        peaks[(size_t) i] = p < 0.012f ? 0.0f : p;
    }
    return peaks;
}
} // namespace hmd::cloud
