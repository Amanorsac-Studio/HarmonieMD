#include "Cloud/CloudTypes.h"
#include "Cloud/Supabase.h"

namespace hmd::cloud
{
struct CloudTests : juce::UnitTest
{
    CloudTests() : juce::UnitTest ("Cloud", "HarmonieMD") {}

    static Clip clip (const juce::String& id, const juce::String& track, double start, double dur, int take, bool active = true)
    {
        Clip c;
        c.id = id; c.trackKey = track; c.start = start; c.duration = dur; c.take = take; c.active = active;
        return c;
    }

    void runTest() override
    {
        beginTest ("tracks match the web app");
        expectEquals (trackKeys().size(), 9);
        expectEquals (trackLabel ("soprano_l"), juce::String ("Soprano L"));
        expectEquals (trackLabel ("song"), juce::String ("Song"));
        expectWithinAbsoluteError (trackPan ("soprano_l"), -0.7f, 0.001f);
        expectWithinAbsoluteError (trackPan ("bass_r"), 0.4f, 0.001f);
        expectEquals (trackPan ("song"), 0.0f);

        beginTest ("parse rows");
        auto row = juce::JSON::parse (R"({"id":"c1","song_id":"s1","track_key":"alto_r","file_path":"s1/alto_r-1.wav",
            "start_time":"1.5","duration":3,"clip_offset":0.25,"gain":0.8,"muted":false,"is_active":false,"take_number":3})");
        auto c = parseClip (row);
        expectEquals (c.start, 1.5);
        expectEquals (c.offset, 0.25);
        expectEquals (c.take, 3);
        expect (! c.active);
        auto old = parseClip (juce::JSON::parse (R"({"id":"c2","start_time":0,"duration":1})"));
        expect (old.active, "rows from before the takes update are active");
        expectEquals (old.take, 1);
        expectEquals (old.gain, 1.0);

        auto sl = parseSetlist (juce::JSON::parse (R"({"id":"x","title":"Sunday","service_date":"2026-11-15","service_times":["9:00","11:00"],"status":"published"})"));
        expectEquals (sl.serviceTimes.size(), 2);
        expect (sl.published());
        expectEquals (sl.when(), juce::String ("Sun, Nov 15"));

        auto m = parseMember (juce::JSON::parse (R"({"id":"m","name":"Ama Mensah","role":"amd","status":"approved"})"));
        expectEquals (m.initials, juce::String ("AM"));
        expect (m.canRecord());
        expect (! m.isMD());

        beginTest ("comping keeps every take");
        juce::Array<Clip> list { clip ("a", "song", 0, 10, 1), clip ("b", "alto_l", 0, 10, 1) };
        auto t = clip ("n", "song", 5, 10, nextTakeNumber (list, "song"));
        expectEquals (t.take, 2);
        addTake (list, t);
        expectEquals (list.size(), 3);
        expect (! list[0].active, "overlapped take steps aside");
        expect (list[1].active, "other lanes untouched");
        expect (list[2].active);
        activateTake (list, "a");
        expect (list[0].active);
        expect (! list[2].active);
        addTake (list, clip ("far", "song", 30, 5, 3));
        expect (list[0].active, "a take that doesn't overlap leaves others alone");

        beginTest ("clip row");
        auto saved = clip ("local-1", "tenor_r", 2.0, 4.0, 2);
        saved.songId = "s"; saved.filePath = "s/tenor_r-9.wav"; saved.offset = 0.1;
        auto r = clipRow (saved, "team", { 0.5f, 0.25f }, true);
        expectEquals (r["track_key"].toString(), juce::String ("tenor_r"));
        expectEquals ((int) r["take_number"], 2);
        expect (r.hasProperty ("is_active"));
        expect (! clipRow (saved, "team", {}, false).hasProperty ("take_number"));

        beginTest ("peaks");
        std::vector<float> data (48000, 0.0f);
        data[100] = 0.9f;
        auto p = webPeaks (data.data(), (int) data.size());
        expectEquals ((int) p.size(), 1500);
        expectWithinAbsoluteError (p[3], 0.9f, 0.0001f);

        beginTest ("choir notes: same JSON and same copied text as the web app");
        {
            auto raw = juce::JSON::parse (R"({"id":"s","title":"Thank You Lord","song_key":"G","bpm":72,"time_sig":"4/4",
                "choir_notes":{"lead":"Abena","artist":"Grace Chapel","rows":[
                  {"sec":"Intro","times":1,"half":false,"parts":"Band only","notes":"Keys pad, no drums"},
                  {"sec":"Tag","times":2,"half":true,"parts":"All","notes":""}]}})");
            auto song = parseSong (raw);
            expectEquals (song.choirNotes.rows.size(), 2);
            expect (song.choirNotes.rows[1].half);
            expectEquals (song.choirNotes.lead, juce::String ("Abena"));
            // Byte-for-byte what web/src/lib/choirNotes.js sheetText() produces for the same song.
            const auto expected = juce::String::fromUTF8 ("THANK YOU LORD\nKey G \xc2\xb7 72 bpm \xc2\xb7 4/4 \xc2\xb7 Lead: Abena \xc2\xb7 Grace Chapel\n\n"
                                                         "1. Intro  \xc3\x97" "1  [Band only]  \xe2\x80\x94 Keys pad, no drums\n"
                                                         "2. Tag  \xc3\x97" "2\xc2\xbd  [All]\n\namanorsac.studio/choir-notes");
            expectEquals (choirSheetText (song), expected);
            // Round trip, and rows are clamped to what the sheet allows.
            auto again = parseChoirNotes (choirNotesToVar (song.choirNotes));
            expectEquals (again.rows.size(), 2);
            expectEquals (again.rows[0].notes, juce::String ("Keys pad, no drums"));
            auto odd = parseChoirNotes (juce::JSON::parse (R"({"rows":[{"sec":"Verse","times":99,"parts":"Lead"}]})"));
            expectEquals (odd.rows[0].times, 8);
            expect (parseChoirNotes (juce::var()).empty(), "no sheet yet");
        }

        beginTest ("availability and notices");
        {
            auto a = parseAway (juce::JSON::parse (R"({"id":"a","member_id":"m","from_date":"2026-12-24","to_date":"2026-12-26","note":"Trip"})"));
            expect (a.covers ("2026-12-24") && a.covers ("2026-12-25") && a.covers ("2026-12-26"));
            expect (! a.covers ("2026-12-23") && ! a.covers ("2026-12-27"));
            auto n = parseNotice (juce::JSON::parse (R"({"id":"n","title":"T","body":"B","priority":"important","created_at":"2026-11-12T18:00:00Z","team_members":{"name":"Ama"}})"));
            expectEquals (n.createdBy, juce::String ("Ama"));
            expectEquals (n.priority, juce::String ("important"));
        }

        if (juce::SystemStats::getEnvironmentVariable ("HMD_LIVE", {}) == "1")
        {
            beginTest ("live: guests see public songs and their audio");
            Client client;
            auto songs = client.select ("public_songs?select=id,title,song_key,bpm&order=title");
            expect (songs.ok(), songs.message());
            expect (songs.json.size() > 0, "there are public songs");
            logMessage ("public songs: " + juce::String (songs.json.size()));
            if (songs.json.size() > 0)
            {
                auto clips = client.select ("audio_clips?select=*&song_id=eq." + songs.json[0]["id"].toString());
                expect (clips.ok(), clips.message());
                logMessage ("clips visible to a guest for '" + songs.json[0]["title"].toString() + "': " + juce::String (clips.json.size()));
                if (clips.json.size() > 0)
                {
                    juce::MemoryBlock mb;
                    auto d = client.download ("audio-tracks", clips.json[0]["file_path"].toString(), mb);
                    logMessage ("download: " + juce::String (d.status) + ", " + juce::String ((int) mb.getSize()) + " bytes");
                    expect (d.ok() && mb.getSize() > 1000, d.message());
                }
            }
            auto setlists = client.select ("setlists?select=id");
            logMessage ("setlists a guest can read: " + juce::String (setlists.json.size()));
            auto bad = client.signIn ("nobody@example.invalid", "wrong-password");
            expect (! bad.ok());
            logMessage ("bad sign-in says: " + bad.message());
        }
    }
};

static CloudTests cloudTests;
} // namespace hmd::cloud
