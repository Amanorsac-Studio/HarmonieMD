// The example church shown on first launch. Everything here is made up:
// names, songs (titles, charts and lyrics are original to this file) and data.

#include "Store.h"

namespace hmd
{
namespace
{
    struct Builder
    {
        Church& c;
        Date today;

        String person (const String& id, const String& name, Role role, StringArray positions, const String& campus = "Downtown")
        {
            Person p;
            p.id = id;
            p.name = name;
            p.role = role;
            p.positionIds = positions;
            p.campus = campus;
            p.email = name.toLowerCase().replaceCharacter (' ', '.').removeCharacters ("'") + "@example.com";
            p.phone = "(555) 01" + String (c.people.size()).paddedLeft ('0', 2) + "-" + String (2000 + c.people.size() * 37).substring (0, 4);
            p.joinedOn = today.plusDays (-400 + c.people.size() * 9).key();
            c.people.add (p);
            return id;
        }

        void team (const String& id, const String& name, const String& ministry, const String& lead, int callOffset)
        {
            c.teams.add (Team { id, name, ministry, lead, callOffset });
        }

        void position (const String& id, const String& teamId, const String& name)
        {
            c.positions.add (Position { id, teamId, name });
        }

        static OrderItem header (const String& title)
        {
            OrderItem i;
            i.kind = OrderItem::Kind::Header;
            i.title = title;
            return i;
        }

        static OrderItem item (const String& title, const String& who, int len, const String& notes = {}, StringArray cues = {})
        {
            OrderItem i;
            i.title = title;
            i.who = who;
            i.lengthSec = len;
            i.notes = notes;
            i.cues = cues;
            return i;
        }

        OrderItem songItem (const String& songId, const String& key, const String& notes, int len, StringArray cues = {})
        {
            OrderItem i;
            i.kind = OrderItem::Kind::Song;
            i.songId = songId;
            if (auto* s = c.song (songId))
                i.title = s->title;
            i.key = key;
            i.who = "Worship band";
            i.notes = notes;
            i.lengthSec = len;
            i.cues = cues;
            return i;
        }

        void song (const String& id, const String& title, StringArray stems, juce::Array<Arrangement> arrangements)
        {
            Song s;
            s.id = id;
            s.title = title;
            s.author = "HarmonieMD example song";
            s.ccli = "";
            s.stems = stems;
            s.arrangements = arrangements;
            c.songs.add (s);
        }
    };

    Arrangement arr (const String& name, const String& key, int bpm, const String& sig, const String& seq, const String& notes, const String& chart)
    {
        Arrangement a;
        a.name = name;
        a.key = key;
        a.bpm = bpm;
        a.timeSig = sig;
        a.sequence = seq;
        a.notes = notes;
        a.chart = chart;
        return a;
    }

    const char* chartAllThingsNew =
        "# Intro\n"
        "[G] . . . [D/F#] . . . [Em7] . . . [C2] . . .\n"
        "# Verse 1\n"
        "[G]Morning breaks on [D/F#]weary ground\n"
        "[Em7]Every shadow [C2]turning round\n"
        "[G]What was broken, [D/F#]what was lost\n"
        "[C2]You have carried [D]to the cross\n"
        "# Chorus\n"
        "[C2]You make [G]all things [D]new [Em7]\n"
        "[C2]Every [G]heart that [D]turns to You\n"
        "[C2]Old things [G]pass a[D]way [Em7]\n"
        "[C2]Light is [D]breaking [G]through\n"
        "# Verse 2\n"
        "[G]Where the river [D/F#]ran so dry\n"
        "[Em7]Living water [C2]rising high\n"
        "[G]Every promise [D/F#]You have made\n"
        "[C2]Stands forever, [D]never fades\n"
        "# Bridge\n"
        "[Em7]We will [D]sing, we will [C2]sing\n"
        "[Em7]Of the [D]hope that You [C2]bring\n";

    const char* chartHigherStill =
        "# Intro\n"
        "[D] . . [G/D] . . [D] . . [A/C#] . .\n"
        "# Verse 1\n"
        "[D]Above the noise, a[G/D]bove the storm\n"
        "[Bm]Your voice is calling [A]me\n"
        "[D]A steady light, a [G]shelter warm\n"
        "[Bm]Is where my [A]soul will [D]be\n"
        "# Chorus\n"
        "[G]Higher still, [D]higher still\n"
        "[A]Lift my eyes to [Bm]You\n"
        "[G]Every hill and [D]every valley\n"
        "[A]You are leading [D]through\n"
        "# Bridge\n"
        "[Bm]Nothing can [A]hold me [G]down\n"
        "[Bm]You are the [A]solid [G]ground\n";

    const char* chartKingdomCome =
        "# Intro\n"
        "[A] . . . [E] . . . [F#m] . . . [D] . . .\n"
        "# Verse 1\n"
        "[A]From the east to the [E]west we sing\n"
        "[F#m]Every tribe, every [D]voice will ring\n"
        "[A]Open doors, open [E]hands we bring\n"
        "[D]Here and now let Your [E]kingdom come\n"
        "# Chorus\n"
        "[D]Kingdom [A]come, Your [E]will be [F#m]done\n"
        "[D]On the [A]earth as [E]in heaven\n"
        "[D]Kingdom [A]come, the [E]victory's [F#m]won\n"
        "[D]Every [E]heart is [A]Yours\n"
        "# Bridge\n"
        "[F#m]Shout it [D]out, let the [A]whole world [E]know\n"
        "[F#m]Shout it [D]out, let Your [A]mercy [E]flow\n";

    const char* chartRiverOfGrace =
        "# Intro\n"
        "[C] . . . [F/C] . . . [C] . . . [G] . . .\n"
        "# Verse 1\n"
        "[C]There is a river [F]running deep\n"
        "[Am]It finds the lost, it [G]holds the weak\n"
        "[C]It carries every[F]one who comes\n"
        "[Am]Back to the [G]Father's [C]home\n"
        "# Chorus\n"
        "[F]River of [C]grace, [G]flow over [Am]me\n"
        "[F]Wash every [C]place, [G]set my heart [C]free\n"
        "# Bridge\n"
        "[Am]Deeper and [F]deeper, [C]wider and [G]wide\n"
        "[Am]Nothing can [F]keep me from [G]Your side\n";

    const char* chartMorningLight =
        "# Verse 1\n"
        "[E]Morning light is [B]on the hill\n"
        "[C#m]Every fear is [A]standing still\n"
        "# Chorus\n"
        "[A]Rise, [E]rise, the [B]day has come\n"
        "[A]Sing, [E]sing to the [B]risen [E]One\n";

    const char* chartSteadfast =
        "# Verse 1\n"
        "[Bb]Steadfast love that [Eb]never ends\n"
        "[Gm]Faithful to the [F]very end\n"
        "# Chorus\n"
        "[Eb]You are [Bb]steadfast, [F]You are [Gm]true\n"
        "[Eb]All my [F]hope is [Bb]You\n";

    const char* chartHomeAtLast =
        "# Verse 1\n"
        "[F]Long was the [Bb]road and the [F]night was [C]cold\n"
        "[Dm]You ran to [Bb]meet me, [C]You brought me [F]home\n"
        "# Chorus\n"
        "[Bb]Home at [F]last, [C]home at [Dm]last\n"
        "[Bb]All my [C]wandering [F]past\n";

    const char* chartOpenDoors =
        "# Verse 1\n"
        "[G]Open doors and [C]open hearts\n"
        "[Em]Everyone a [D]brand new start\n"
        "# Chorus\n"
        "[C]Come in, [G]come in, [D]there is [Em]room\n"
        "[C]At the [D]table, [G]made for you\n";
} // namespace

Church makeExampleChurch (Date today)
{
    Church c;
    c.name = "Grace Church";
    c.campuses.add ("Downtown");
    c.campuses.add ("Northside");
    c.idCounter = 1000;

    Builder b { c, today };

    // --- Teams and positions -------------------------------------------------
    b.team ("t_worship", "Worship band", "Worship", "p_leah", 90);
    b.team ("t_choir", "Choir", "Worship", "p_dana", 60);
    b.team ("t_prod", "Production", "Production", "p_omar", 90);
    b.team ("t_kids", "Kids", "Kids", "p_hannah", 30);
    b.team ("t_hosp", "Greeters & café"_u, "Hospitality", "p_luis", 45);
    b.team ("t_prayer", "Prayer team", "Prayer", "p_ruth", 45);

    b.position ("w_lead", "t_worship", "Worship leader");
    b.position ("w_vox", "t_worship", "Vocals");
    b.position ("w_keys", "t_worship", "Keys");
    b.position ("w_eg", "t_worship", "Electric guitar");
    b.position ("w_ag", "t_worship", "Acoustic guitar");
    b.position ("w_bass", "t_worship", "Bass");
    b.position ("w_drums", "t_worship", "Drums");

    b.position ("c_sop", "t_choir", "Soprano");
    b.position ("c_alto", "t_choir", "Alto");
    b.position ("c_ten", "t_choir", "Tenor");
    b.position ("c_bass", "t_choir", "Bass voice");

    b.position ("pr_sound", "t_prod", "Sound engineer");
    b.position ("pr_mon", "t_prod", "Monitors");
    b.position ("pr_light", "t_prod", "Lighting");
    b.position ("pr_slides", "t_prod", "Lyrics & slides");
    b.position ("pr_cam", "t_prod", "Camera");
    b.position ("pr_stream", "t_prod", "Livestream director");
    b.position ("pr_stage", "t_prod", "Stage manager");

    b.position ("k_nursery", "t_kids", "Nursery");
    b.position ("k_pre", "t_kids", "Preschool");
    b.position ("k_elem", "t_kids", "Elementary");

    b.position ("h_greet", "t_hosp", "Greeter");
    b.position ("h_cafe", "t_hosp", "Café"_u);

    b.position ("y_prayer", "t_prayer", "Prayer team");

    // --- People ----------------------------------------------------------------
    b.person ("p_jordan", "Jordan Davis", Role::Admin, {});
    b.person ("p_sam", "Sam Okafor", Role::Admin, {});
    b.person ("p_ana", "Ana Ruiz", Role::Scheduler, { "h_greet" });

    b.person ("p_leah", "Leah Kim", Role::TeamLead, { "w_lead", "w_vox", "c_sop" });
    b.person ("p_dana", "Dana Ortiz", Role::TeamLead, { "w_vox", "w_lead", "c_alto" });
    b.person ("p_grace", "Grace Yu", Role::Volunteer, { "w_vox", "c_sop" });
    b.person ("p_chris", "Chris Hall", Role::Volunteer, { "w_keys", "c_ten" });
    b.person ("p_marcus", "Marcus Reed", Role::Volunteer, { "w_eg", "w_ag" });
    b.person ("p_jon", "Jon Pratt", Role::Volunteer, { "w_eg" });
    b.person ("p_priya", "Priya Shah", Role::Volunteer, { "w_ag", "w_vox" });
    b.person ("p_tom", "Tom Becker", Role::Volunteer, { "w_bass" });
    b.person ("p_eli", "Eli Brooks", Role::Volunteer, { "w_drums" });
    b.person ("p_will", "Will Carter", Role::Volunteer, { "w_drums", "c_bass" });

    b.person ("p_omar", "Omar Aziz", Role::TeamLead, { "pr_stream" });
    b.person ("p_nate", "Nate Silva", Role::Volunteer, { "pr_sound" });
    b.person ("p_rachel", "Rachel Wu", Role::Volunteer, { "pr_sound" });
    b.person ("p_greg", "Greg Hill", Role::Volunteer, { "pr_sound", "pr_mon" });
    b.person ("p_kayla", "Kayla Moss", Role::Volunteer, { "pr_sound" });
    b.person ("p_ray", "Ray Chen", Role::Volunteer, { "pr_mon", "pr_sound" });
    b.person ("p_ivy", "Ivy Novak", Role::Volunteer, { "pr_light" });
    b.person ("p_paul", "Paul Jensen", Role::Volunteer, { "pr_light" });
    b.person ("p_ben", "Ben Ford", Role::Volunteer, { "pr_slides" });
    b.person ("p_mia", "Mia Lopez", Role::Volunteer, { "pr_slides" });
    b.person ("p_zoe", "Zoe Lane", Role::Volunteer, { "pr_cam" });
    b.person ("p_tess", "Tess Wade", Role::Volunteer, { "pr_cam" });
    b.person ("p_owen", "Owen Price", Role::Volunteer, { "pr_cam", "pr_stage" });
    b.person ("p_iris", "Iris Wong", Role::Volunteer, { "pr_stage" });
    b.person ("p_leo", "Leo Martin", Role::Volunteer, { "pr_stage" });

    b.person ("p_hannah", "Hannah Cole", Role::TeamLead, { "k_elem", "k_pre" });
    b.person ("p_jamie", "Jamie Park", Role::Volunteer, { "k_nursery" });
    b.person ("p_olivia", "Olivia Grant", Role::Volunteer, { "k_nursery" });
    b.person ("p_carlos", "Carlos Vega", Role::Volunteer, { "k_nursery", "k_pre" });
    b.person ("p_sara", "Sara Lind", Role::Volunteer, { "k_pre" });
    b.person ("p_kevin", "Kevin Moore", Role::Volunteer, { "k_elem" });
    b.person ("p_lucy", "Lucy Chen", Role::Volunteer, { "k_elem", "k_pre" });
    b.person ("p_ethan", "Ethan Ross", Role::Volunteer, { "k_elem" });
    b.person ("p_maya", "Maya Patel", Role::Volunteer, { "k_nursery", "k_elem" });

    b.person ("p_luis", "Luis Romero", Role::TeamLead, { "h_greet", "h_cafe" });
    b.person ("p_aisha", "Aisha Sesay", Role::Volunteer, { "h_greet" });
    b.person ("p_noah", "Noah Kim", Role::Volunteer, { "h_greet" });
    b.person ("p_emma", "Emma Diaz", Role::Volunteer, { "h_greet", "h_cafe" });
    b.person ("p_jack", "Jack Hughes", Role::Volunteer, { "h_greet" });
    b.person ("p_lily", "Lily Evans", Role::Volunteer, { "h_cafe" });
    b.person ("p_finn", "Finn O'Neil", Role::Volunteer, { "h_cafe", "h_greet" });

    b.person ("p_ruth", "Ruth Mensah", Role::TeamLead, { "y_prayer" });
    b.person ("p_david", "David Park", Role::Volunteer, { "y_prayer" });
    b.person ("p_joy", "Joy Adeyemi", Role::Volunteer, { "y_prayer" });
    b.person ("p_mark", "Mark Bell", Role::Volunteer, { "y_prayer" });
    b.person ("p_nina", "Nina Ford", Role::Volunteer, { "y_prayer" });

    c.person ("p_aisha")->invitePending = true;
    c.person ("p_marcus")->notifyByText = true;
    c.currentUserId = "p_jordan";

    // --- Songs -------------------------------------------------------------------
    const StringArray bandStems { "Drums", "Bass", "Keys", "Guitar", "Vocals" };
    const StringArray choirStems { "Soprano", "Alto", "Tenor", "Bass voice", "Piano" };

    b.song ("s_atn", "All Things New", bandStems, {
        arr ("Live", "G", 72, "4/4", "Intro V1 C V2 C B C C",
             "Electric: ambient swells in V1, drive from chorus 2.\nDrop to keys and vocals for the first bridge pass.\nLast chorus a cappella at the 11:00 service.",
             chartAllThingsNew),
        arr ("Acoustic", "F", 68, "4/4", "V1 C V2 C C", "Keys and acoustic only.", chartAllThingsNew) });
    b.song ("s_hs", "Higher Still", bandStems, {
        arr ("Default", "D", 68, "6/8", "Intro V1 C V1 C B C", "Acoustic intro, band enters at the first chorus.", chartHigherStill) });
    b.song ("s_kc", "Kingdom Come", bandStems, {
        arr ("Full band", "A", 128, "4/4", "Intro V1 C V1 C B B C", "Full energy. Click to band only.", chartKingdomCome) });
    b.song ("s_rog", "River of Grace", choirStems, {
        arr ("Choir", "C", 92, "4/4", "Intro V1 C V1 C B C", "Choir in four parts from the second verse.", chartRiverOfGrace) });
    b.song ("s_ml", "Morning Light", bandStems, {
        arr ("Default", "E", 110, "4/4", "V1 C V1 C C", "", chartMorningLight) });
    b.song ("s_sf", "Steadfast", StringArray {}, {
        arr ("Default", "Bb", 64, "4/4", "V1 C V1 C", "", chartSteadfast) });
    b.song ("s_hal", "Home at Last", StringArray {}, {
        arr ("Default", "F", 76, "3/4", "V1 C V1 C", "", chartHomeAtLast) });
    b.song ("s_od", "Open Doors", bandStems, {
        arr ("Default", "G", 118, "4/4", "V1 C V1 C C", "", chartOpenDoors) });

    // --- Required positions for a weekend service --------------------------------
    const StringArray weekendSlots {
        "w_lead", "w_vox", "w_keys", "w_eg", "w_ag", "w_bass", "w_drums",
        "pr_sound", "pr_mon", "pr_light", "pr_slides", "pr_cam", "pr_cam", "pr_stream", "pr_stage", "pr_stage",
        "k_nursery", "k_nursery", "k_pre", "k_pre", "k_elem", "k_elem", "k_elem",
        "h_greet", "h_greet", "h_greet", "h_greet", "h_cafe", "h_cafe",
        "y_prayer", "y_prayer", "y_prayer", "y_prayer" };

    // --- Templates -------------------------------------------------------------------
    juce::Array<OrderItem> weekendOrder;
    weekendOrder.add (Builder::header ("Pre-service"));
    weekendOrder.add (Builder::item ("Countdown & walk-in music", "Production", 300));
    weekendOrder.add (Builder::header ("Welcome"));
    weekendOrder.add (Builder::item ("Welcome & call to worship", "Host", 180));
    weekendOrder.add (Builder::header ("Worship"));
    weekendOrder.add (Builder::item ("Song 1", "Worship band", 300));
    weekendOrder.add (Builder::item ("Song 2", "Worship band", 360));
    weekendOrder.add (Builder::item ("Song 3", "Worship band", 360));
    weekendOrder.add (Builder::header ("Word"));
    weekendOrder.add (Builder::item ("Announcements", "Host", 240));
    weekendOrder.add (Builder::item ("Offering", "Hospitality", 180));
    weekendOrder.add (Builder::item ("Message", "Pastor", 2100));
    weekendOrder.add (Builder::header ("Response"));
    weekendOrder.add (Builder::item ("Response song", "Worship band", 240));
    weekendOrder.add (Builder::item ("Blessing & dismissal", "Pastor", 180));

    {
        Template t;
        t.id = "tpl_weekend2";
        t.name = "Sunday Gathering · 2 services"_u;
        t.type = "Weekend";
        t.location = "Main auditorium";
        t.times = { "9:00", "11:00" };
        t.order = weekendOrder;
        t.positionIds = weekendSlots;
        c.templates.add (t);

        Template single = t;
        single.id = "tpl_weekend1";
        single.name = "Sunday Gathering · single"_u;
        single.times = { "10:00" };
        c.templates.add (single);

        Template prayer;
        prayer.id = "tpl_prayer";
        prayer.name = "Midweek Prayer";
        prayer.type = "Midweek";
        prayer.location = "Chapel";
        prayer.times = { "19:00" };
        prayer.order.add (Builder::item ("Welcome", "Host", 300));
        prayer.order.add (Builder::item ("Worship", "Worship leader", 900));
        prayer.order.add (Builder::item ("Prayer stations", "Prayer team", 2400));
        prayer.order.add (Builder::item ("Closing", "Host", 300));
        prayer.positionIds = { "w_lead", "w_keys", "pr_sound", "h_greet", "y_prayer", "y_prayer", "y_prayer", "y_prayer" };
        c.templates.add (prayer);

        Template rehearsal;
        rehearsal.id = "tpl_rehearsal";
        rehearsal.name = "Saturday worship rehearsal";
        rehearsal.type = "Rehearsal";
        rehearsal.location = "Main auditorium";
        rehearsal.times = { "10:00" };
        rehearsal.order.add (Builder::item ("Line check", "Production", 900));
        rehearsal.order.add (Builder::item ("Run the set", "Worship band", 3600));
        rehearsal.order.add (Builder::item ("Transitions & notes", "Worship leader", 1800));
        rehearsal.positionIds = { "w_lead", "w_vox", "w_keys", "w_eg", "w_ag", "w_bass", "w_drums", "pr_sound", "pr_mon" };
        c.templates.add (rehearsal);
    }

    // --- Services --------------------------------------------------------------
    const Date nextSunday = today.nextWeekday (0, true);   // today if it is Sunday

    // Availability blocks, added first so the rotation can respect them.
    c.blocks.add (Block { "b_1", "p_greg", nextSunday.plusDays (-2).key(), nextSunday.plusDays (1).key(), "Family trip" });
    c.blocks.add (Block { "b_2", "p_marcus", nextSunday.plusDays (35).key(), nextSunday.plusDays (49).key(), "Family trip" });
    c.blocks.add (Block { "b_3", "p_jamie", nextSunday.plusDays (-1).key(), nextSunday.plusDays (0).key(), "Out of town" });


    auto holders = [&c] (const String& positionId)
    {
        StringArray ids;
        for (auto& p : c.people)
            if (p.positionIds.contains (positionId))
                ids.add (p.id);
        return ids;
    };

    // Rotates people through positions, never twice in one service.
    auto fillSlots = [&] (Service& s, int rotation, Response response, const String& requestedOn)
    {
        StringArray used;
        juce::HashMap<String, int> seen;
        for (auto& slot : s.slots)
        {
            auto who = holders (slot.positionId);
            const int n = seen.contains (slot.positionId) ? seen[slot.positionId] : 0;
            seen.set (slot.positionId, n + 1);
            for (int k = 0; k < who.size(); ++k)
            {
                const auto& candidate = who[(rotation + n + k) % who.size()];
                bool blocked = false;
                for (auto& bl : c.blocks)
                    if (bl.personId == candidate && dateInRange (s.date, bl.from, bl.to))
                        blocked = true;
                if (! used.contains (candidate) && ! blocked)
                {
                    slot.personId = candidate;
                    slot.response = response;
                    slot.requestedOn = requestedOn;
                    if (response != Response::Pending)
                        slot.respondedOn = requestedOn;
                    used.add (candidate);
                    break;
                }
            }
        }
    };

    auto slotIndex = [] (const Service& s, const String& positionId, int nth = 0)
    {
        for (int i = 0; i < s.slots.size(); ++i)
            if (s.slots[i].positionId == positionId && nth-- == 0)
                return i;
        return -1;
    };

    auto setSlot = [&] (Service& s, const String& positionId, int nth, const String& personId, Response r, const String& requestedOn, const String& note = {})
    {
        const int i = slotIndex (s, positionId, nth);
        if (i < 0)
            return;

        // Free this person from any other slot in the same service first.
        for (auto& other : s.slots)
            if (other.personId == personId && personId.isNotEmpty())
            {
                other.personId = {};
                other.response = Response::Pending;
            }

        auto& slot = s.slots.getReference (i);
        slot.personId = personId;
        slot.response = r;
        slot.requestedOn = requestedOn;
        slot.respondedOn = r == Response::Pending ? String() : requestedOn;
        slot.note = note;
    };

    auto makeWeekend = [&] (int weekOffset) -> Service&
    {
        const Date d = nextSunday.plusDays (7 * weekOffset);
        Service s;
        s.id = "svc_" + d.key();
        s.title = "Sunday Gathering";
        s.type = "Weekend";
        s.campus = "Downtown";
        s.date = d.key();
        s.location = "Main auditorium";
        s.times = { "9:00", "11:00" };
        s.order = weekendOrder;
        for (auto& pid : weekendSlots)
            s.slots.add (Slot { pid, {}, Response::Pending, {}, {}, {} });
        s.published = weekOffset <= 0;
        c.services.add (s);
        return c.services.getReference (c.services.size() - 1);
    };

    juce::Array<StringArray> pastSets;
    pastSets.add (StringArray { "s_ml", "s_sf", "s_od" });
    pastSets.add (StringArray { "s_atn", "s_hs", "s_hal" });
    pastSets.add (StringArray { "s_kc", "s_rog", "s_sf" });
    pastSets.add (StringArray { "s_od", "s_hs", "s_ml" });
    pastSets.add (StringArray { "s_hal", "s_kc", "s_atn" });
    pastSets.add (StringArray { "s_sf", "s_od", "s_hs" });

    auto setSongs = [&] (Service& s, const StringArray& songIds)
    {
        int n = 0;
        for (auto& item : s.order)
        {
            if (item.title.startsWith ("Song ") && n < songIds.size())
            {
                auto* song = c.song (songIds[n]);
                item.kind = OrderItem::Kind::Song;
                item.songId = songIds[n];
                item.title = song->title;
                item.key = song->arrangements[0].key;
                ++n;
            }
        }
    };

    // Twelve past Sundays, for history and reports.
    for (int w = -12; w <= -1; ++w)
    {
        auto& s = makeWeekend (w);
        s.series = w < -4 ? "Foundations" : "Rooted";
        setSongs (s, pastSets[(w + 12) % pastSets.size()]);
        fillSlots (s, w + 12, Response::Confirmed, s.day().plusDays (-10).key());

        // A realistic amount of churn: a few declines and late gaps on Production.
        if ((w + 12) % 3 == 0)
            setSlot (s, "pr_sound", 0, {}, Response::Pending, {});
        if ((w + 12) % 4 == 1)
        {
            const int i = slotIndex (s, "k_pre", 1);
            if (i >= 0)
            {
                s.slots.getReference (i).response = Response::Declined;
                s.slots.getReference (i).note = "Sick";
            }
        }
    }

    // This week: the scenario used across the app.
    {
        auto& s = makeWeekend (0);
        s.series = "Rooted, week 3";
        s.order.clear();
        s.order.add (Builder::header ("Pre-service"));
        s.order.add (Builder::item ("Countdown & walk-in music", "Production", 300, {}, { "SLIDES: Countdown video", "SOUND: Walk-in playlist at -20 dB" }));
        s.order.add (Builder::header ("Welcome"));
        s.order.add (Builder::item ("Welcome & call to worship", "Ana Ruiz", 180, "Host notes attached", { "LIGHTS: House to 30%", "STAGE: Host centre" }));
        s.order.add (Builder::header ("Worship"));
        s.order.add (b.songItem ("s_atn", "G", "Live arrangement", 300, { "LIGHTS: Warm wash, build on chorus 2", "SLIDES: Lyrics, 12 slides" }));
        s.order.add (b.songItem ("s_hs", "D", "Acoustic intro", 360, { "SOUND: Acoustic up front for the intro", "LIGHTS: Single spot on Leah" }));
        s.order.add (b.songItem ("s_kc", "A", "Full band", 330, { "LIGHTS: Full wash on chorus 1, blinders on final chorus",
                                                                  "SOUND: Drop click for band at bridge, back in at chorus",
                                                                  "SLIDES: Lyrics, 14 slides, bridge repeats x4",
                                                                  "STAGE: Host to stage left during final chorus" }));
        s.order.add (Builder::header ("Word"));
        s.order.add (Builder::item ("Announcements", "Ana Ruiz", 240, "Slides: 4. Thanksgiving food drive.", { "SLIDES: Announcement loop" }));
        s.order.add (Builder::item ("Offering", "Hospitality", 180));
        s.order.add (Builder::item ("Message · \"Rooted\", week 3"_u, "Pastor Sam Okafor", 2100, "Colossians 2:6-7", { "LIGHTS: Stage to 70%", "SLIDES: Scripture on cue" }));
        s.order.add (Builder::header ("Response"));
        s.order.add (b.songItem ("s_hs", "D", "Reprise, chorus only", 240));
        s.order.add (Builder::item ("Blessing & dismissal", "Pastor Sam Okafor", 180, {}, { "LIGHTS: House up", "SOUND: Walk-out playlist" }));

        fillSlots (s, 12, Response::Confirmed, today.plusDays (-6).key());
        setSlot (s, "w_eg", 0, "p_marcus", Response::Pending, today.plusDays (-2).key());
        setSlot (s, "pr_sound", 0, {}, Response::Pending, {});
        setSlot (s, "pr_mon", 0, "p_ray", Response::Confirmed, today.plusDays (-6).key());
        setSlot (s, "k_nursery", 0, "p_jamie", Response::Declined, today.plusDays (-6).key(), "Out of town that weekend");
    }

    // Upcoming weeks: drafts with replies coming in.
    for (int w = 1; w <= 3; ++w)
    {
        auto& s = makeWeekend (w);
        s.series = w == 1 ? "Thanksgiving" : "Advent " + String (w - 1);
        setSongs (s, pastSets[(w + 2) % pastSets.size()]);
        fillSlots (s, 12 + w, w == 1 ? Response::Confirmed : Response::Pending, today.plusDays (-1).key());
        if (w == 1)
        {
            setSlot (s, "w_eg", 0, "p_marcus", Response::Confirmed, today.plusDays (-1).key());
            setSlot (s, "pr_sound", 0, "p_rachel", Response::Confirmed, today.plusDays (-1).key());
        }
        if (w == 2)
        {
            setSlot (s, "pr_sound", 0, {}, Response::Pending, {});
            setSlot (s, "w_eg", 0, "p_jon", Response::Pending, today.plusDays (-1).key());
        }
        if (w == 3)
        {
            setSlot (s, "pr_sound", 0, "p_nate", Response::Pending, today.plusDays (-1).key());
            setSlot (s, "w_eg", 0, "p_marcus", Response::Pending, today.plusDays (-1).key());
        }
    }

    // Saturday rehearsal and a midweek prayer night around this Sunday.
    {
        Service r;
        r.id = "svc_reh_" + nextSunday.plusDays (-1).key();
        r.title = "Worship rehearsal";
        r.type = "Rehearsal";
        r.campus = "Downtown";
        r.date = nextSunday.plusDays (-1).key();
        r.location = "Main auditorium";
        r.times = { "10:00" };
        r.linkedServiceId = "svc_" + nextSunday.key();
        r.published = true;
        r.order.add (Builder::item ("Line check", "Production", 900));
        r.order.add (Builder::item ("Run the set", "Worship band", 3600));
        r.order.add (Builder::item ("Transitions & notes", "Leah Kim", 1800));
        if (auto* sunday = c.service (r.linkedServiceId))
            for (auto& slot : sunday->slots)
                if (slot.positionId.startsWith ("w_"))
                    r.slots.add (slot);
        c.services.add (r);

        for (int w = 0; w <= 1; ++w)
        {
            Service p;
            const Date d = nextSunday.plusDays (3 + 7 * w);
            p.id = "svc_pray_" + d.key();
            p.title = "Midweek Prayer";
            p.type = "Midweek";
            p.campus = "Downtown";
            p.date = d.key();
            p.location = "Chapel";
            p.times = { "19:00" };
            p.published = w == 0;
            p.order = c.templ ("tpl_prayer")->order;
            for (auto& pid : c.templ ("tpl_prayer")->positionIds)
                p.slots.add (Slot { pid, {}, Response::Pending, {}, {}, {} });
            fillSlots (p, 3 + w, w == 0 ? Response::Confirmed : Response::Pending, today.plusDays (-3).key());
            if (w == 1)
                for (int i = 0; i < 4; ++i)
                    p.slots.getReference (i).personId = {};
            c.services.add (p);
        }

        Service north;
        north.id = "svc_north_" + nextSunday.key();
        north.title = "Sunday Gathering";
        north.type = "Weekend";
        north.campus = "Northside";
        north.date = nextSunday.key();
        north.location = "Northside hall";
        north.times = { "10:00" };
        north.published = true;
        north.order = weekendOrder;
        c.services.add (north);
    }

    // --- Messages --------------------------------------------------------------------
    auto stamp = [&today] (int daysAgo, const String& clock)
    {
        return today.plusDays (-daysAgo).key() + "T" + clock + ":00";
    };

    {
        Thread t;
        t.id = "th_worship";
        t.title = "Worship band · "_u + nextSunday.pretty();
        t.kind = "team";
        t.teamId = "t_worship";
        t.serviceId = "svc_" + nextSunday.key();
        for (auto* p : c.membersOfTeam ("t_worship"))
            t.memberIds.add (p->id);
        t.memberIds.addIfNotAlreadyThere ("p_jordan");
        t.messages.add (Message { "p_leah", "Charts and the reference mix are up for Sunday. Please listen through before Saturday rehearsal, especially the new intro on Higher Still.", stamp (0, "09:32") });
        t.messages.add (Message { "p_tom", "Got it. Is Kingdom Come staying in A?", stamp (0, "09:38") });
        t.messages.add (Message { "p_jordan", "Yes, A for both services. Marcus, can you confirm your spot for Sunday when you get a moment?", stamp (0, "09:41") });
        t.readBy = { "p_jordan", "p_leah", "p_tom" };
        c.threads.add (t);
    }
    {
        Thread t;
        t.id = "th_prod";
        t.title = "Production · open sound"_u;
        t.kind = "team";
        t.teamId = "t_prod";
        for (auto* p : c.membersOfTeam ("t_prod"))
            t.memberIds.add (p->id);
        t.memberIds.addIfNotAlreadyThere ("p_jordan");
        t.messages.add (Message { "p_omar", "Anyone free to run sound on the 9:00 and 11:00 this Sunday? Kayla can shadow.", stamp (1, "18:05") });
        t.readBy = { "p_omar" };
        c.threads.add (t);
    }
    {
        Thread t;
        t.id = "th_jamie";
        t.title = "Jamie Park";
        t.kind = "direct";
        t.memberIds = { "p_jamie", "p_jordan" };
        t.messages.add (Message { "p_jamie", "Sorry, I'm out of town that weekend. Happy to take the 22nd instead.", stamp (2, "12:14") });
        t.readBy = { "p_jamie", "p_jordan" };
        c.threads.add (t);
    }
    {
        Thread t;
        t.id = "th_all";
        t.title = "All volunteers";
        t.kind = "all";
        for (auto& p : c.people)
            t.memberIds.add (p.id);
        t.messages.add (Message { "p_sam", "Volunteer dinner next Friday at 6:30 in the fellowship hall. Everyone welcome, bring your family.", stamp (3, "10:00") });
        t.readBy = { "p_sam", "p_jordan" };
        c.threads.add (t);
    }

    return c;
}
} // namespace hmd
