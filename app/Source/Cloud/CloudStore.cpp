#include "CloudStore.h"
#include <juce_audio_formats/juce_audio_formats.h>

namespace hmd::cloud
{
namespace
{
    using juce::String;

    juce::Array<juce::var> rows (const Response& r)
    {
        juce::Array<juce::var> out;
        if (auto* a = r.json.getArray())
            out.addArray (*a);
        return out;
    }

    juce::var obj (std::initializer_list<std::pair<const char*, juce::var>> fields)
    {
        auto* o = new juce::DynamicObject();
        for (auto& f : fields)
            o->setProperty (f.first, f.second);
        return juce::var (o);
    }

    bool missingTakeColumns (const Response& r)
    {
        const auto m = r.message();
        return m.contains ("take_number") || m.contains ("is_active") || m.contains ("clip_offset") || m.containsIgnoreCase ("schema cache");
    }

    String eq (const String& v) { return "eq." + Client::enc (v); }
} // namespace

struct CloudStore::Loaded
{
    String error;
    State state = State::Ready;
    Team team;
    Member me;
    juce::Array<Member> members;
    juce::Array<Setlist> setlists;
    juce::Array<Song> library;
};

CloudStore::CloudStore (juce::File dataFolder) : folder (std::move (dataFolder))
{
    folder.createDirectory();
    loadPending();
}

CloudStore::~CloudStore()
{
    *alive = false;
    pool.removeAllJobs (true, 20000);
}

template <typename Result>
void CloudStore::run (std::function<Result()> work, std::function<void (Result)> done)
{
    auto flag = alive;
    pool.addJob ([work = std::move (work), done = std::move (done), flag]
    {
        auto result = std::make_shared<Result> (work());
        juce::MessageManager::callAsync ([done, result, flag]
        {
            if (*flag && done)
                done (*result);
        });
    });
}

void CloudStore::setState (State s, const String& error)
{
    currentState = s;
    errorText = error;
    sendChangeMessage();
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------
void CloudStore::saveSession()
{
    const auto f = folder.getChildFile ("cloud-session.json");
    const auto s = client.session();
    if (s.valid())
        f.replaceWithText (juce::JSON::toString (s.toVar()));
    else
        f.deleteFile();
}

void CloudStore::restore()
{
    const auto f = folder.getChildFile ("cloud-session.json");
    if (! f.existsAsFile())
        return;
    const auto s = Session::fromVar (juce::JSON::parse (f));
    if (! s.valid())
        return;
    client.setSession (s);
    reload();
}

void CloudStore::signIn (const String& email, const String& password, Done done)
{
    setState (State::Loading);
    run<std::pair<Response, std::shared_ptr<Loaded>>> ([this, email, password]
    {
        auto r = client.signIn (email, password);
        return std::make_pair (r, r.ok() ? fetchEverything (client) : nullptr);
    }, [this, done] (std::pair<Response, std::shared_ptr<Loaded>> res)
    {
        if (! res.first.ok())
        {
            setState (State::SignedOut, res.first.message());
            if (done) done (res.first.message());
            return;
        }
        saveSession();
        apply (*res.second);
        if (done) done (res.second->error);
    });
}

void CloudStore::signOut()
{
    client.signOut();
    saveSession();
    teamInfo = {};
    meInfo = {};
    memberList.clear();
    setlistList.clear();
    libraryList.clear();
    orderBySetlist.clear();
    attendanceBySetlist.clear();
    // Unsaved takes stay on this computer for the next sign-in.
    for (auto& [song, list] : clipsBySong)
        for (auto& c : list)
            if (c.local()) restoredLocal[song].add (c);
    clipsBySong.clear();
    dirtyActive.clear();
    setState (State::SignedOut);
}

void CloudStore::reload (Done done)
{
    if (! client.signedIn())
    {
        setState (State::SignedOut);
        if (done) done ("Not signed in.");
        return;
    }
    if (currentState != State::Ready)
        setState (State::Loading);
    run<std::shared_ptr<Loaded>> ([this] { return fetchEverything (client); }, [this, done] (std::shared_ptr<Loaded> l)
    {
        saveSession();   // the token may have been refreshed
        apply (*l);
        if (done) done (l->error);
    });
}

std::shared_ptr<CloudStore::Loaded> CloudStore::fetchEverything (Client& c)
{
    auto l = std::make_shared<Loaded>();
    c.ensureFresh();
    if (! c.signedIn())
    {
        l->state = State::SignedOut;
        l->error = "Your sign-in expired. Sign in again.";
        return l;
    }

    auto fail = [&l] (const Response& r)
    {
        l->state = State::Error;
        l->error = r.message();
        return l;
    };

    const auto uid = c.session().userId;
    auto m = c.select ("team_members?select=*,teams(id,name,join_code,plan)&user_id=" + eq (uid) + "&order=created_at");
    if (! m.ok()) return fail (m);

    // Prefer an approved membership, else the earliest (same as the web app).
    juce::var chosen;
    for (auto& r : rows (m))
        if (r["status"].toString() == "approved") { chosen = r; break; }
    if (chosen.isVoid() && ! rows (m).isEmpty())
        chosen = rows (m)[0];
    if (chosen.isVoid())
    {
        l->state = State::NoTeam;
        return l;
    }
    l->me = parseMember (chosen);
    l->team = parseTeam (chosen["teams"]);
    if (! l->me.approved())
    {
        l->state = State::Pending;
        return l;
    }

    const auto team = eq (l->team.id);
    auto members = c.select ("team_members?select=*&team_id=" + team + "&order=created_at");
    if (! members.ok()) return fail (members);
    for (auto& r : rows (members)) l->members.add (parseMember (r));

    auto setlists = c.select ("setlists?select=*&team_id=" + team + "&order=created_at.desc");
    if (! setlists.ok()) return fail (setlists);
    auto links = c.select ("setlist_songs?select=id,setlist_id,song_library_id,practiced_count,position&team_id=" + team + "&order=position");
    if (! links.ok()) return fail (links);
    for (auto& r : rows (setlists))
    {
        auto s = parseSetlist (r);
        for (auto& k : rows (links))
            if (k["setlist_id"].toString() == s.id)
                s.songs.add ({ k["song_library_id"].toString(), k["id"].toString(), (int) k["practiced_count"] });
        l->setlists.add (s);
    }

    auto library = c.select ("song_library?select=*&team_id=" + team + "&order=title");
    if (! library.ok()) return fail (library);
    auto withAudio = c.select ("audio_clips?select=song_id&team_id=" + team);
    juce::StringArray audioSongs;
    for (auto& r : rows (withAudio)) audioSongs.addIfNotAlreadyThere (r["song_id"].toString());
    for (auto& r : rows (library))
    {
        auto s = parseSong (r);
        s.hasAudio = audioSongs.contains (s.id);
        l->library.add (s);
    }
    return l;
}

void CloudStore::apply (const Loaded& l)
{
    teamInfo = l.team;
    meInfo = l.me;
    memberList = l.members;
    setlistList = l.setlists;
    libraryList = l.library;
    if (l.state == State::SignedOut)
    {
        client.signOut();
        saveSession();
    }
    setState (l.state, l.error);
}

const Member* CloudStore::member (const String& id) const
{
    for (auto& m : memberList) if (m.id == id) return &m;
    return nullptr;
}

// ---------------------------------------------------------------------------
// Setlists and songs
// ---------------------------------------------------------------------------
const Setlist* CloudStore::setlist (const String& id) const
{
    for (auto& s : setlistList) if (s.id == id) return &s;
    return nullptr;
}

const Song* CloudStore::song (const String& id) const
{
    for (auto& s : libraryList) if (s.id == id) return &s;
    for (auto& s : publicList) if (s.id == id) return &s;
    return nullptr;
}

bool CloudStore::songIsMine (const String& id) const
{
    for (auto& s : libraryList) if (s.id == id) return true;
    return false;
}

void CloudStore::loadPublicSongs (Done done)
{
    run<Response> ([this] { return client.select ("public_songs?select=*&order=title"); }, [this, done] (Response r)
    {
        if (r.ok())
        {
            publicList.clear();
            for (auto& v : rows (r))
            {
                auto s = parseSong (v);
                s.isPublic = true;
                s.hasAudio = true;
                publicList.add (s);
            }
            publicDone = true;
            sendChangeMessage();
        }
        if (done) done (r.ok() ? String() : r.message());
    });
}

void CloudStore::createSetlist (const String& title, const String& isoDate, Done done)
{
    auto row = obj ({ { "title", title }, { "date", isoDate }, { "description", "" }, { "status", "draft" }, { "team_id", teamInfo.id } });
    run<Response> ([this, row] { return client.insert ("setlists", row); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (r.message()); return; }
        reload (done);
    });
}

void CloudStore::setPublished (const String& setlistId, bool published, Done done)
{
    auto row = obj ({ { "status", published ? "published" : "draft" } });
    run<Response> ([this, setlistId, row] { return client.update ("setlists?id=" + eq (setlistId), row); }, [this, setlistId, published, done] (Response r)
    {
        if (r.ok())
            for (auto& s : setlistList)
                if (s.id == setlistId) s.status = published ? "published" : "draft";
        sendChangeMessage();
        if (done) done (r.ok() ? String() : r.message());
    });
}

void CloudStore::loadSetlistDetail (const String& setlistId, Done done)
{
    run<std::pair<Response, Response>> ([this, setlistId]
    {
        return std::make_pair (client.select ("setlist_items?select=*&setlist_id=" + eq (setlistId) + "&order=position"),
                               client.select ("setlist_attendance?select=id,member_id,status&setlist_id=" + eq (setlistId)));
    }, [this, setlistId, done] (std::pair<Response, Response> r)
    {
        auto& order = orderBySetlist[setlistId];
        order.clear();
        if (r.first.ok())
            for (auto& v : rows (r.first)) order.add (parseItem (v));
        auto& att = attendanceBySetlist[setlistId];
        att.clear();
        if (r.second.ok())
            for (auto& v : rows (r.second)) att.add (parseAttendance (v));
        sendChangeMessage();
        // The service order needs migration 008; a missing table isn't an error here.
        if (done) done (r.second.ok() ? String() : r.second.message());
    });
}

const juce::Array<ServiceItem>& CloudStore::serviceOrder (const String& setlistId) const
{
    static const juce::Array<ServiceItem> none;
    auto it = orderBySetlist.find (setlistId);
    return it == orderBySetlist.end() ? none : it->second;
}

const juce::Array<Attendance>& CloudStore::attendance (const String& setlistId) const
{
    static const juce::Array<Attendance> none;
    auto it = attendanceBySetlist.find (setlistId);
    return it == attendanceBySetlist.end() ? none : it->second;
}

const Attendance* CloudStore::myAttendance (const String& setlistId) const
{
    for (auto& a : attendance (setlistId))
        if (a.memberId == meInfo.id) return &a;
    return nullptr;
}

void CloudStore::respond (const String& setlistId, const String& status, Done done)
{
    const auto* mine = myAttendance (setlistId);
    const auto id = mine != nullptr ? mine->id : String();
    const auto row = obj ({ { "setlist_id", setlistId }, { "member_id", meInfo.id }, { "status", status }, { "team_id", teamInfo.id } });
    run<Response> ([this, id, row, status]
    {
        if (id.isNotEmpty())
            return client.update ("setlist_attendance?id=" + eq (id), obj ({ { "status", status } }));
        return client.upsert ("setlist_attendance", row, "setlist_id,member_id");
    }, [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (r.message()); return; }
        loadSetlistDetail (setlistId, done);
    });
}

void CloudStore::markPracticed (const String& setlistId, const String& songId, Done done)
{
    practicedSongs.addIfNotAlreadyThere (songId);
    sendChangeMessage();
    run<Response> ([this, setlistId, songId]
    {
        const auto filter = "setlist_songs?setlist_id=" + eq (setlistId) + "&song_library_id=" + eq (songId);
        auto cur = client.select (filter + "&select=practiced_count");
        if (! cur.ok()) return cur;
        const int n = rows (cur).isEmpty() ? 0 : (int) rows (cur)[0]["practiced_count"];
        return client.update (filter, obj ({ { "practiced_count", n + 1 } }));
    }, [this, setlistId, songId, done] (Response r)
    {
        if (r.ok())
            for (auto& s : setlistList)
                if (s.id == setlistId)
                    for (auto& x : s.songs)
                        if (x.songId == songId) ++x.practiced;
        sendChangeMessage();
        if (done) done (r.ok() ? String() : r.message());
    });
}

// ---------------------------------------------------------------------------
// Takes
// ---------------------------------------------------------------------------
juce::Array<Clip> CloudStore::clips (const String& songId) const
{
    auto it = clipsBySong.find (songId);
    return it == clipsBySong.end() ? juce::Array<Clip>() : it->second;
}

void CloudStore::loadClips (const String& songId, Done done)
{
    if (demo)
    {
        clipsBySong.try_emplace (songId);
        sendChangeMessage();
        if (done) done ({});
        return;
    }
    run<Response> ([this, songId] { return client.select ("audio_clips?select=*&song_id=" + eq (songId) + "&order=start_time"); },
                   [this, songId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (r.message()); return; }
        juce::Array<Clip> merged;
        const auto old = clips (songId);
        for (auto& v : rows (r))
        {
            auto c = parseClip (v);
            if (dirtyActive.count (c.id) > 0)
                for (auto& o : old) if (o.id == c.id) c.active = o.active;   // unsaved comping choice
            if (dirtyMuted.count (c.id) > 0)
                c.muted = true;                                                // mute waiting to be saved
            merged.add (c);
        }
        if (! rows (r).isEmpty() && ! rows (r)[0].hasProperty ("take_number"))
            takesColumns = false;
        for (auto& o : old) if (o.local()) merged.add (o);
        if (auto it = restoredLocal.find (songId); it != restoredLocal.end())
        {
            for (auto& c : it->second) merged.add (c);
            restoredLocal.erase (it);
        }
        clipsBySong[songId] = merged;
        sendChangeMessage();
        if (done) done ({});
    });
}

void CloudStore::fetchAudio (const Clip& clip, std::function<void (juce::File, String)> done)
{
    if (clip.local())
    {
        auto it = localFiles.find (clip.id);
        if (it != localFiles.end() && it->second.existsAsFile()) done (it->second, {});
        else done ({}, "This take's file is missing on this computer.");
        return;
    }
    const auto file = cacheFolder().getChildFile (clip.filePath);
    if (file.existsAsFile() && file.getSize() > 44)
    {
        done (file, {});
        return;
    }
    const auto path = clip.filePath;
    run<std::pair<Response, juce::File>> ([this, path, file]
    {
        juce::MemoryBlock mb;
        auto r = client.download ("audio-tracks", path, mb);
        if (r.ok() && mb.getSize() > 0)
        {
            file.getParentDirectory().createDirectory();
            auto tmp = file.getSiblingFile (file.getFileName() + ".part");
            if (tmp.replaceWithData (mb.getData(), mb.getSize()) && tmp.moveFileTo (file))
                return std::make_pair (r, file);
            r.error = "Couldn't save the audio to disk.";
        }
        else if (r.ok())
        {
            r.error = "The audio file is empty.";
        }
        return std::make_pair (r, juce::File());
    }, [done] (std::pair<Response, juce::File> res)
    {
        done (res.second, res.second == juce::File() ? res.first.message() : String());
    });
}

Clip CloudStore::addLocalTake (const String& songId, const String& trackKey, const juce::File& wav,
                               double startSeconds, double durationSeconds, double headTrimSeconds, std::vector<float> peaks)
{
    auto& list = clipsBySong[songId];
    Clip c;
    c.id = "local-" + String (juce::Time::currentTimeMillis()) + "-" + String (juce::Random::getSystemRandom().nextInt (100000));
    c.songId = songId;
    c.trackKey = trackKey;
    c.start = startSeconds;
    c.duration = durationSeconds;
    c.offset = headTrimSeconds;
    c.take = nextTakeNumber (list, trackKey);
    for (auto& o : list)
        if (! o.local() && o.trackKey == trackKey && o.active && o.overlaps (c))
            dirtyActive.insert (o.id);
    cloud::addTake (list, c);
    localFiles[c.id] = wav;
    localPeaks[c.id] = std::move (peaks);
    savePending();
    sendChangeMessage();
    return c;
}

void CloudStore::activateTake (const String& songId, const String& clipId)
{
    auto& list = clipsBySong[songId];
    const auto before = list;
    cloud::activateTake (list, clipId);
    for (int i = 0; i < list.size(); ++i)
        if (! list[i].local() && list[i].active != before[i].active)
            dirtyActive.insert (list[i].id);
    savePending();
    sendChangeMessage();
}

bool CloudStore::hasUnsaved (const String& songId) const
{
    for (auto& c : clips (songId))
        if (c.local() || dirtyActive.count (c.id) > 0 || dirtyMuted.count (c.id) > 0) return true;
    return false;
}

void CloudStore::muteClipOnSave (const String& songId, const String& clipId)
{
    for (auto& c : clipsBySong[songId])
        if (c.id == clipId && ! c.local())
        {
            c.muted = true;
            dirtyMuted.insert (clipId);
        }
    savePending();
    sendChangeMessage();
}

void CloudStore::saveTakes (const String& songId, Done done)
{
    struct Job { Clip clip; juce::File file; std::vector<float> peaks; };
    struct Result { std::vector<std::pair<String, Clip>> uploaded; juce::StringArray synced; String error; bool noTakes = false; };

    std::vector<Job> jobs;
    std::vector<Clip> flags;
    for (auto& c : clips (songId))
    {
        if (c.local()) jobs.push_back ({ c, localFiles[c.id], localPeaks[c.id] });
        else if (dirtyActive.count (c.id) > 0 || dirtyMuted.count (c.id) > 0) flags.push_back (c);
    }
    if (jobs.empty() && flags.empty()) { if (done) done ({}); return; }
    const auto mutedIds = dirtyMuted;

    const auto teamId = teamInfo.id;
    bool withTakes = takesColumns;
    run<Result> ([this, jobs, flags, teamId, withTakes, mutedIds]() mutable
    {
        Result res;
        for (auto& j : jobs)
        {
            juce::MemoryBlock data;
            if (! j.file.loadFileAsData (data) || data.getSize() <= 44)
            {
                res.error = "A take's audio file is missing.";
                continue;
            }
            auto c = j.clip;
            const auto ext = j.file.getFileExtension().isNotEmpty() ? j.file.getFileExtension().toLowerCase() : String (".wav");
            c.filePath = c.songId + "/" + c.trackKey + "-" + String (juce::Time::currentTimeMillis()) + ext;
            auto up = client.upload ("audio-tracks", c.filePath, data, ext == ".flac" ? "audio/flac" : ext == ".mp3" ? "audio/mpeg" : "audio/wav");
            if (! up.ok()) { res.error = "Upload failed: " + up.message(); continue; }

            auto ins = client.insert ("audio_clips", clipRow (c, teamId, j.peaks, withTakes));
            if (! ins.ok() && withTakes && missingTakeColumns (ins))
            {
                // Server without the takes columns: still save the audio.
                withTakes = false;
                res.noTakes = true;
                ins = client.insert ("audio_clips", clipRow (c, teamId, j.peaks, false));
            }
            if (! ins.ok() || rows (ins).isEmpty())
            {
                client.removeObject ("audio-tracks", c.filePath);
                res.error = "Saving the take failed: " + ins.message();
                continue;
            }
            auto saved = parseClip (rows (ins)[0]);
            saved.active = c.active;
            saved.take = c.take;
            saved.offset = c.offset;
            res.uploaded.push_back ({ j.clip.id, saved });
        }
        if (withTakes)
            for (auto& c : flags)
            {
                auto r = client.update ("audio_clips?id=" + eq (c.id), obj ({ { "is_active", c.active }, { "take_number", c.take } }));
                if (r.ok()) res.synced.add (c.id);
                else if (missingTakeColumns (r)) { res.noTakes = true; break; }
                else res.error = "Couldn't share which take is active: " + r.message();
            }
        // Clips the split replaced: mute them for everyone (needs migration 007, which is live).
        for (auto& id : mutedIds)
        {
            auto r = client.update ("audio_clips?id=" + eq (id), obj ({ { "muted", true } }));
            if (r.ok()) res.synced.add (id);
            else res.error = "Couldn't mute the original Song track: " + r.message();
        }
        return res;
    }, [this, songId, done] (Result res)
    {
        auto& list = clipsBySong[songId];
        for (auto& [localId, saved] : res.uploaded)
        {
            for (auto& c : list)
                if (c.id == localId)
                {
                    // Keep the file: it becomes the cached copy of the uploaded take.
                    const auto cached = cacheFolder().getChildFile (saved.filePath);
                    cached.getParentDirectory().createDirectory();
                    localFiles[localId].copyFileTo (cached);
                    localFiles.erase (localId);
                    localPeaks.erase (localId);
                    c = saved;
                }
        }
        for (auto& id : res.synced) { dirtyActive.erase (id); dirtyMuted.erase (id); }
        if (res.noTakes)
        {
            takesColumns = false;
            dirtyActive.clear();
        }
        savePending();
        for (auto& s : libraryList) if (s.id == songId && ! res.uploaded.empty()) s.hasAudio = true;
        sendChangeMessage();
        auto error = res.error;
        if (error.isEmpty() && res.noTakes)
            error = "Saved. Your server is missing the takes update, so only this computer knows which take is active.";
        if (done) done (error);
    });
}

// ---------------------------------------------------------------------------
// Demo data for screenshots
// ---------------------------------------------------------------------------
void CloudStore::loadDemo()
{
    teamInfo = { "t", "Grace Chapel Worship", "GRACE7", "pro" };
    meInfo = parseMember (juce::JSON::parse (R"({"id":"m1","name":"Ama Mensah","role":"md","status":"approved","part":"alto"})"));
    memberList.clear();
    memberList.add (meInfo);
    const char* people[][3] = { { "m2", "Kofi Boateng", "tenor" }, { "m3", "Esi Owusu", "soprano" }, { "m4", "Daniel Asare", "bass" },
                                { "m5", "Abena Ofori", "alto" }, { "m6", "Yaw Darko", "tenor" } };
    for (auto& p : people)
        memberList.add (parseMember (obj ({ { "id", p[0] }, { "name", p[1] }, { "part", p[2] }, { "role", "choir" }, { "status", "approved" } })));

    libraryList.clear();
    auto song = [this] (const char* id, const char* title, const char* key, int bpm, const char* chart, bool audio)
    {
        auto s = parseSong (obj ({ { "id", id }, { "title", title }, { "song_key", key }, { "bpm", bpm }, { "chart", chart }, { "sequence", "V1 C V2 C B C" } }));
        s.hasAudio = audio;
        libraryList.add (s);
    };
    song ("s1", "Thank You Lord", "G", 72, "# Verse 1\n[G]Thank you [D/F#]Lord for [Em]all you've [C]done\n[G]Every [D]morning [C]new\n\n# Chorus\n[C]Glory, [D]glory, [Em]hallelu[C]jah", true);
    song ("s2", "Glory Glory Lord", "D", 129, "# Chorus\n[D]Glory glory [A]Lord\n[Bm]You reign for[G]ever", true);
    song ("s3", "Our God", "A", 104, "", false);

    setlistList.clear();
    auto sl = parseSetlist (juce::JSON::parse (R"({"id":"l1","title":"Sunday Service","service_date":"2026-11-15","status":"published",
        "service_times":["9:00","11:00"],"call_time":"7:30","location":"Main auditorium","md_notes":"Altos, watch the bridge cut-off. Full run at 8:15."})"));
    sl.songs.add ({ "s1", "x1", 4 });
    sl.songs.add ({ "s2", "x2", 2 });
    sl.songs.add ({ "s3", "x3", 0 });
    setlistList.add (sl);
    auto sl2 = parseSetlist (juce::JSON::parse (R"({"id":"l2","title":"Youth Night","service_date":"2026-11-21","status":"draft","service_times":["18:30"]})"));
    sl2.songs.add ({ "s2", "x4", 0 });
    setlistList.add (sl2);

    auto& order = orderBySetlist["l1"];
    order.clear();
    order.add (parseItem (juce::JSON::parse (R"({"id":"i0","kind":"header","title":"Pre-service","length_sec":0})")));
    order.add (parseItem (juce::JSON::parse (R"({"id":"i1","kind":"item","title":"Welcome & call to worship","who":"Pastor James","length_sec":180})")));
    order.add (parseItem (juce::JSON::parse (R"({"id":"i2","kind":"header","title":"Worship","length_sec":0})")));
    order.add (parseItem (juce::JSON::parse (R"({"id":"i3","kind":"song","title":"Thank You Lord","who":"Worship team","song_key":"G","song_library_id":"s1","length_sec":300,"notes":"Acoustic intro","cues":["LIGHTS: warm wash"]})")));
    order.add (parseItem (juce::JSON::parse (R"({"id":"i4","kind":"song","title":"Glory Glory Lord","who":"Worship team","song_key":"D","song_library_id":"s2","length_sec":270})")));
    order.add (parseItem (juce::JSON::parse (R"({"id":"i5","kind":"item","title":"Message","who":"Pastor James","length_sec":1800})")));

    auto& att = attendanceBySetlist["l1"];
    att.clear();
    att.add ({ "a1", "m2", "confirmed" });
    att.add ({ "a2", "m3", "confirmed" });
    att.add ({ "a3", "m4", "invited" });
    att.add ({ "a4", "m5", "declined" });
    att.add ({ "a5", "m6", "confirmed" });

    publicList.clear();
    for (auto s : libraryList) { s.isPublic = true; s.hasAudio = true; s.teamName = teamInfo.name; s.avgRating = 4.6; s.ratingCount = 5; publicList.add (s); }
    publicDone = true;

    // Practice audio for the first song: a chord per part, written where downloads are cached.
    auto& clips = clipsBySong["s1"];
    clips.clear();
    const double rate = 48000.0, len = 24.0;
    struct Part { const char* key; double hz; double start; int take; bool active; };
    const Part parts[] = { { "song", 196.0, 0, 1, true }, { "soprano_l", 493.9, 2, 1, true }, { "soprano_r", 493.9, 2, 1, true },
                           { "alto_l", 392.0, 0, 1, false }, { "alto_l", 392.0, 4, 2, true }, { "alto_r", 392.0, 2, 1, true },
                           { "tenor_l", 293.7, 2, 1, true }, { "bass_l", 98.0, 2, 1, true }, { "bass_r", 98.0, 2, 1, true } };
    int n = 0;
    for (auto& p : parts)
    {
        Clip c;
        c.id = "demo-" + String (++n);
        c.songId = "s1"; c.trackKey = p.key; c.start = p.start; c.take = p.take; c.active = p.active;
        c.duration = String (p.key) == "song" ? len : len - 8.0;
        c.filePath = "demo/" + c.id + ".wav";
        const auto file = cacheFolder().getChildFile (c.filePath);
        if (! file.existsAsFile())
        {
            file.getParentDirectory().createDirectory();
            juce::AudioBuffer<float> b (1, (int) (c.duration * rate));
            for (int i = 0; i < b.getNumSamples(); ++i)
            {
                const double t = i / rate;
                const double phrase = 0.55 + 0.45 * std::sin (juce::MathConstants<double>::twoPi * t / (p.take == 2 ? 3.0 : 4.0));
                b.setSample (0, i, (float) (0.25 * phrase * std::sin (juce::MathConstants<double>::twoPi * p.hz * t)));
            }
            if (auto out = std::unique_ptr<juce::OutputStream> (file.createOutputStream()))
            {
                juce::WavAudioFormat wav;
                std::unique_ptr<juce::OutputStream> stream (std::move (out));
                auto opts = juce::AudioFormatWriterOptions().withSampleRate (rate).withNumChannels (1).withBitsPerSample (16);
                if (auto writer = wav.createWriterFor (stream, opts))
                    writer->writeFromAudioSampleBuffer (b, 0, b.getNumSamples());
            }
        }
        clips.add (c);
    }
    // For screenshots: stems made earlier (HMD_DEMO_STEMS=<folder>) show up as already split.
    if (auto src = juce::SystemStats::getEnvironmentVariable ("HMD_DEMO_STEMS", {}); src.isNotEmpty())
    {
        cacheFolder().getChildFile ("stems/demo-1").createDirectory();
        for (auto* f : { "instrumental.wav", "lead_vocal.wav", "backing_vocals.wav" })
            juce::File (src).getChildFile (f).copyFileTo (cacheFolder().getChildFile ("stems/demo-1").getChildFile (f));
    }
    demo = true;
    setState (State::Ready);
}

// ---------------------------------------------------------------------------
// Unsaved takes survive restarts
// ---------------------------------------------------------------------------
void CloudStore::savePending()
{
    juce::Array<juce::var> out;
    auto addClip = [&] (const Clip& c)
    {
        auto it = localFiles.find (c.id);
        if (it == localFiles.end()) return;
        juce::Array<juce::var> peaks;
        for (auto v : localPeaks[c.id]) peaks.add (v);
        out.add (obj ({ { "id", c.id }, { "song_id", c.songId }, { "track_key", c.trackKey }, { "start_time", c.start },
                        { "duration", c.duration }, { "clip_offset", c.offset }, { "take_number", c.take },
                        { "is_active", c.active }, { "file", it->second.getFullPathName() }, { "peaks", peaks } }));
    };
    for (auto& [song, list] : clipsBySong)
        for (auto& c : list)
            if (c.local()) addClip (c);
    for (auto& [song, list] : restoredLocal)
        for (auto& c : list) addClip (c);
    juce::Array<juce::var> mutes;
    for (auto& id : dirtyMuted) mutes.add (id);
    folder.getChildFile ("pending-takes.json").replaceWithText (juce::JSON::toString (obj ({ { "takes", out }, { "mutes", mutes } })));
}

void CloudStore::loadPending()
{
    const auto parsed = juce::JSON::parse (folder.getChildFile ("pending-takes.json"));
    const auto v = parsed.isArray() ? parsed : parsed["takes"];
    if (auto* m = parsed["mutes"].getArray())
        for (auto& id : *m) dirtyMuted.insert (id.toString());
    if (auto* a = v.getArray())
        for (auto& r : *a)
        {
            const juce::File f (r["file"].toString());
            if (! f.existsAsFile()) continue;
            auto c = parseClip (r);
            localFiles[c.id] = f;
            std::vector<float> peaks;
            if (auto* p = r["peaks"].getArray())
                for (auto& x : *p) peaks.push_back ((float) (double) x);
            localPeaks[c.id] = std::move (peaks);
            restoredLocal[c.songId].add (c);
        }
}
} // namespace hmd::cloud
