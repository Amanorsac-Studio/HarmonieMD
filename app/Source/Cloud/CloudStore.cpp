#include "CloudStore.h"
#include "UploadPrep.h"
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
    // Tokens are refreshed on pool threads; save each new one straight away, or the
    // next launch tries a refresh token that has already been used and signs out.
    client.onSessionChanged = [this, flag = alive] (const Session& s)
    {
        juce::MessageManager::callAsync ([this, flag, valid = s.valid()]
        {
            if (! *flag || demo) return;
            saveSession();
            if (! valid && currentState != State::SignedOut)   // a refresh was refused: say so, don't carry on half signed in
                setState (State::SignedOut, "Your sign-in has expired. Please sign in again.");
        });
    };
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
    ++busyCount;
    pool.addJob ([this, work = std::move (work), done = std::move (done), flag]
    {
        // A job that throws (out of memory on a huge file, a decoder error) becomes an
        // error message instead of ending the app.
        std::shared_ptr<Result> result;
        try { result = std::make_shared<Result> (work()); }
        catch (const std::exception& e)
        {
            result = std::make_shared<Result>();
            if constexpr (requires (Result& r) { r.error = juce::String(); })
                result->error = "Something went wrong: " + juce::String (e.what()) + ". Please try again.";
        }
        catch (...)
        {
            result = std::make_shared<Result>();
            if constexpr (requires (Result& r) { r.error = juce::String(); })
                result->error = "Something went wrong. Please try again.";
        }
        juce::MessageManager::callAsync ([this, done, result, flag]
        {
            if (! *flag) return;
            --busyCount;
            if (done) done (*result);
            if (busyCount == 0) sendChangeMessage();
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
    currentState = State::SignedOut;   // before the client clears the session, so this isn't reported as an expiry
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
    if (demo) { sendChangeMessage(); if (done) done ({}); return; }
    run<std::pair<Response, Response>> ([this, setlistId]
    {
        return std::make_pair (client.select ("setlist_items?select=*&setlist_id=" + eq (setlistId) + "&order=position"),
                               client.select ("setlist_attendance?select=*&setlist_id=" + eq (setlistId)));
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
    if (demo)
    {
        practicedSongs.addIfNotAlreadyThere (songId);
        sendChangeMessage();
        if (done) done ({});
        return;
    }
    // Singers can't write setlist_songs; a database function checks they're on the
    // team and counts it (migration 014). Shown as done only once it's saved.
    run<Response> ([this, setlistId, songId]
    {
        return client.rpc ("hmd_mark_practiced", obj ({ { "p_setlist", setlistId }, { "p_song", songId } }));
    }, [this, setlistId, songId, done] (Response r)
    {
        if (r.ok())
        {
            practicedSongs.addIfNotAlreadyThere (songId);
            for (auto& s : setlistList)
                if (s.id == setlistId)
                    for (auto& x : s.songs)
                        if (x.songId == songId) x.practiced = r.json.isInt() || r.json.isDouble() ? (int) r.json : x.practiced + 1;
        }
        sendChangeMessage();
        if (done) done (r.ok() ? String() : String ("Couldn't save that. Check your connection and try again."));
    });
}


// ---------------------------------------------------------------------------
// Writes (MD tools, scheduling, notices)
// ---------------------------------------------------------------------------
// Stores one song or part: HarmonieMD's own R2 bucket first (through the
// website, migration 017), Supabase storage only if the website can't take
// files at all, so a recording is never lost. Sets c.filePath to where it went.
// A refusal (permission, storage full, too large) is returned, not retried.
static Response storeAudio (Client& client, const juce::String& teamId, Clip& c, const PreparedAudio& ready)
{
    const auto name = c.trackKey + "-" + juce::String (juce::Time::currentTimeMillis()) + ready.ext;
    Response up;
    if (teamId.isNotEmpty())
    {
        c.filePath = "r2/" + teamId + "/" + c.songId + "/" + name;
        for (int attempt = 0; attempt < 3; ++attempt)
        {
            up = client.upload ("audio-tracks", c.filePath, ready.data, ready.contentType);
            if (up.ok() || (up.status >= 400 && up.status < 500)) break;
            juce::Thread::sleep (1500 * (attempt + 1));
        }
        const bool unavailable = up.status == 0 || up.status == 404 || up.status == 405 || up.status >= 500;
        if (up.ok() || ! unavailable) return up;
    }
    c.filePath = c.songId + "/" + name;
    for (int attempt = 0; attempt < 3; ++attempt)   // a dropped connection gets two more tries
    {
        up = client.upload ("audio-tracks", c.filePath, ready.data, ready.contentType);
        if (up.ok() || (up.status >= 400 && up.status < 500)) break;
        juce::Thread::sleep (1500 * (attempt + 1));
    }
    return up;
}

String CloudStore::friendly (const Response& r)
{
    const auto m = r.message();
    if (m.contains ("STORAGE_FULL")) return "Your team's storage is full. Remove old songs, or add storage on the Team page of the web app.";
    if (m.contains ("TOO_LARGE") || r.status == 413) return "That file is too large to store.";
    if (r.status == 401) return "Your sign-in has expired. Sign out and back in, then try again.";
    if (m.contains ("MEMBER_LIMIT_REACHED")) return "Your plan's member limit is reached. Upgrade the plan in the web app to approve more people.";
    if (m.containsIgnoreCase ("row-level security") || r.status == 403)
        return "This was refused. Either your team's storage is full (see the Team page on the web app) or you don't have permission for it.";
    if (m.contains ("harmony")) return "Sharing harmony notes needs a database update: run supabase/apply-to-live-4.sql in the Supabase SQL editor.";
    if (m.contains ("choir_notes")) return "Choir notes need a database update: run supabase/apply-to-live-3.sql in the Supabase SQL editor.";
    return m;
}

void CloudStore::mutate (std::function<Response()> work, Done done)
{
    run<Response> (std::move (work), [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        reload (done);
    });
}

int CloudStore::pendingCount() const
{
    int n = 0;
    for (auto& m : memberList) if (m.status == "pending") ++n;
    return n;
}

void CloudStore::approveMember (const String& id, Done done)
{
    mutate ([this, id] { return client.update ("team_members?id=" + eq (id), obj ({ { "status", "approved" } })); }, done);
}

void CloudStore::setAsstMd (const String& id, bool on, Done done)
{
    mutate ([this, id, on] { return client.update ("team_members?id=" + eq (id), obj ({ { "role", on ? "amd" : "choir" } })); }, done);
}

void CloudStore::removeMember (const String& id, Done done)
{
    mutate ([this, id] { return client.remove ("team_members?id=" + eq (id)); }, done);
}

void CloudStore::createSong (const String& title, const String& key, double bpm, const String& timeSig,
                             std::function<void (String, String)> done)
{
    // bpm is an integer column: a JSON 72.0 is rejected ("invalid input syntax for type integer").
    auto row = obj ({ { "title", title.trim() }, { "song_key", key.trim() }, { "bpm", juce::roundToInt (bpm) }, { "time_sig", timeSig },
                      { "team_id", teamInfo.id }, { "created_by_name", meInfo.name } });
    run<Response> ([this, row] { return client.insert ("song_library", row); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r), {}); return; }
        const auto id = rows (r).isEmpty() ? String() : rows (r)[0]["id"].toString();
        reload ([done, id] (String e) { if (done) done (e, id); });
    });
}

void CloudStore::updateSong (const String& songId, const String& title, const String& key, double bpm, const String& timeSig, Done done)
{
    auto row = obj ({ { "title", title.trim() }, { "song_key", key.trim() }, { "bpm", juce::roundToInt (bpm) }, { "time_sig", timeSig } });
    mutate ([this, songId, row] { return client.update ("song_library?id=" + eq (songId), row); }, done);
}

void CloudStore::deleteSong (const String& songId, Done done)
{
    mutate ([this, songId] { return client.remove ("song_library?id=" + eq (songId)); }, [this, songId, done] (String e)
    {
        if (e.isEmpty() && songIsMine (songId)) e = "The song wasn't deleted. Only the music director can delete songs.";
        clipsBySong.erase (songId);
        if (done) done (e);
    });
}

void CloudStore::setSongPublic (const String& songId, bool isPublic, Done done)
{
    mutate ([this, songId, isPublic] { return client.update ("song_library?id=" + eq (songId), obj ({ { "is_public", isPublic } })); }, done);
}

void CloudStore::addSongToSetlist (const String& setlistId, const String& songId, Done done)
{
    int position = 1;
    if (auto* s = setlist (setlistId)) position = s->songs.size() + 1;
    auto row = obj ({ { "setlist_id", setlistId }, { "song_library_id", songId }, { "position", position }, { "team_id", teamInfo.id } });
    mutate ([this, row] { return client.upsert ("setlist_songs", row, "setlist_id,song_library_id"); }, done);
}

void CloudStore::removeSongFromSetlist (const String& setlistSongId, Done done)
{
    mutate ([this, setlistSongId] { return client.remove ("setlist_songs?id=" + eq (setlistSongId)); }, done);
}

// ---------------------------------------------------------------------------
// Covers
// ---------------------------------------------------------------------------
namespace
{
    /** Centre-crops to a square and scales down to at most `size` px. */
    juce::Image squareCover (const juce::Image& src, int size)
    {
        const int side = juce::jmin (src.getWidth(), src.getHeight());
        auto crop = src.getClippedImage ({ (src.getWidth() - side) / 2, (src.getHeight() - side) / 2, side, side });
        const int out = juce::jmin (size, side);
        return crop.rescaled (out, out, juce::Graphics::highResamplingQuality);
    }
}

juce::Image CloudStore::cover (const Song& s)
{
    const auto url = s.coverUrl;
    if (url.isEmpty()) return {};
    if (auto it = coverImages.find (url); it != coverImages.end()) return it->second;
    if (coverFetching.count (url) > 0 || coverFailed.count (url) > 0) return {};
    coverFetching.insert (url);
    const auto file = cacheFolder().getChildFile ("covers").getChildFile (juce::String::toHexString (url.hashCode64()) + ".img");
    run<juce::Image> ([url, file]
    {
        juce::MemoryBlock data;
        if (url.startsWith ("/") || url.startsWith ("file:"))   // a local picture (demo data)
            juce::File (url.fromFirstOccurrenceOf ("file://", false, false).isNotEmpty() ? url.fromFirstOccurrenceOf ("file://", false, false) : url).loadFileAsData (data);
        else if (file.existsAsFile())
            file.loadFileAsData (data);
        else if (auto in = juce::URL (url).createInputStream (juce::URL::InputStreamOptions (juce::URL::ParameterHandling::inAddress).withConnectionTimeoutMs (15000)))
        {
            in->readIntoMemoryBlock (data);
            if (data.getSize() > 0)
            {
                file.getParentDirectory().createDirectory();
                file.replaceWithData (data.getData(), data.getSize());
            }
        }
        auto img = data.getSize() > 0 ? juce::ImageFileFormat::loadFrom (data.getData(), data.getSize()) : juce::Image();
        return img.isValid() ? squareCover (img, 512) : img;
    }, [this, url] (juce::Image img)
    {
        coverFetching.erase (url);
        if (img.isValid()) coverImages[url] = img;
        else coverFailed.insert (url);   // not retried this session (a WebP, a missing file...)
        sendChangeMessage();
    });
    return {};
}

void CloudStore::setCover (const String& songId, const juce::File& picture, Done done)
{
    struct Result { String error, url; juce::Image image; };
    const auto teamId = teamInfo.id;
    run<Result> ([this, songId, picture, teamId]
    {
        Result res;
        auto img = juce::ImageFileFormat::loadFrom (picture);
        if (! img.isValid()) { res.error = "That file isn't a picture HarmonieMD can read. Use a JPG or PNG."; return res; }
        res.image = squareCover (img, 800);
        juce::MemoryOutputStream jpeg;
        juce::JPEGImageFormat fmt;
        fmt.setQuality (0.86f);
        if (! fmt.writeImageToStream (res.image, jpeg)) { res.error = "Couldn't prepare the picture."; return res; }
        const auto path = teamId + "/" + songId + "-" + String (juce::Time::currentTimeMillis()) + ".jpg";
        auto up = client.upload ("song-covers", path, jpeg.getMemoryBlock(), "image/jpeg");
        if (! up.ok()) { res.error = friendly (up); return res; }
        res.url = client.publicUrl ("song-covers", path);
        auto r = client.update ("song_library?id=" + eq (songId), obj ({ { "cover_image_url", res.url } }));
        if (! r.ok()) res.error = friendly (r);
        return res;
    }, [this, done] (Result res)
    {
        if (res.error.isNotEmpty()) { if (done) done (res.error); return; }
        coverImages[res.url] = squareCover (res.image, 512);   // show it at once, no download
        reload (done);
    });
}

void CloudStore::removeCover (const String& songId, Done done)
{
    mutate ([this, songId] { return client.update ("song_library?id=" + eq (songId), obj ({ { "cover_image_url", juce::var() } })); }, done);
}

void CloudStore::updateChart (const String& songId, const String& chart, const String& timeSig, const String& sequence,
                              const String& arrangementNotes, Done done)
{
    auto row = obj ({ { "chart", chart }, { "time_sig", timeSig }, { "sequence", sequence }, { "arrangement_notes", arrangementNotes } });
    mutate ([this, songId, row] { return client.update ("song_library?id=" + eq (songId), row); }, done);
}

void CloudStore::updateSetlist (const String& id, const String& title, const String& serviceDate, const String& times,
                                const String& callTime, const String& location, const String& description, const String& notes, Done done)
{
    juce::Array<juce::var> t;
    for (auto& x : juce::StringArray::fromTokens (times, ",; ", {}))
        if (x.trim().isNotEmpty()) t.add (x.trim());
    auto row = obj ({ { "title", title }, { "service_date", serviceDate.isEmpty() ? juce::var() : juce::var (serviceDate) },
                      { "service_times", t }, { "call_time", callTime }, { "location", location },
                      { "description", description }, { "md_notes", notes } });
    mutate ([this, id, row] { return client.update ("setlists?id=" + eq (id), row); }, done);
}

void CloudStore::deleteSetlist (const String& id, Done done)
{
    mutate ([this, id] { return client.remove ("setlists?id=" + eq (id)); }, [this, id, done] (String e)
    {
        if (e.isEmpty() && setlist (id) != nullptr) e = "The setlist wasn't deleted. Only the music director can delete setlists.";
        if (done) done (e);
    });
}

void CloudStore::saveHarmony (const String& songId, const juce::var& harmony, Done done)
{
    for (auto& s : libraryList) if (s.id == songId) s.harmony = harmony;
    auto row = obj ({ { "harmony", harmony } });
    run<Response> ([this, songId, row] { return client.update ("song_library?id=" + eq (songId), row); }, [done] (Response r)
    {
        if (done) done (r.ok() ? String() : friendly (r));
    });
}

void CloudStore::saveChoirNotes (const String& songId, const ChoirNotes& notes, Done done)
{
    for (auto& s : libraryList) if (s.id == songId) s.choirNotes = notes;
    sendChangeMessage();
    auto row = obj ({ { "choir_notes", choirNotesToVar (notes) } });
    run<Response> ([this, songId, row] { return client.update ("song_library?id=" + eq (songId), row); }, [done] (Response r)
    {
        if (done) done (r.ok() ? String() : friendly (r));
    });
}

void CloudStore::uploadTrack (const String& songId, const String& trackKey, const juce::File& audio,
                              const std::function<void (float)>& progress, Done done)
{
    struct Result { String error; };
    const auto teamId = teamInfo.id;
    auto report = [progress] (float f)
    {
        if (! progress) return;
        juce::MessageManager::callAsync ([progress, f] { progress (f); });
    };
    run<Result> ([this, songId, trackKey, audio, teamId, report]
    {
        Result res;
        report (0.05f);
        // Streams the file: kept as-is if it already fits, else re-saved as FLAC.
        auto ready = prepareForUpload (audio, trackKey);
        if (ready.error.isNotEmpty()) { res.error = ready.error; return res; }
        Clip c;
        c.songId = songId;
        c.trackKey = trackKey;
        c.duration = ready.duration;
        const auto peaks = ready.peaks;
        report (0.3f);

        // What is on this lane now; removed once the new one is safely saved.
        auto old = client.select ("audio_clips?select=id,file_path&song_id=" + eq (songId) + "&track_key=" + eq (trackKey));

        auto up = storeAudio (client, teamId, c, ready);
        ready.data.reset();
        if (! up.ok()) { res.error = "Upload failed: " + friendly (up); return res; }
        report (0.8f);

        auto ins = client.insert ("audio_clips", clipRow (c, teamId, peaks, true));
        if (! ins.ok() && missingTakeColumns (ins))
            ins = client.insert ("audio_clips", clipRow (c, teamId, peaks, false));
        if (! ins.ok())
        {
            client.removeObject ("audio-tracks", c.filePath);
            res.error = "Saving the track failed: " + friendly (ins);
            return res;
        }
        const auto newId = rows (ins).isEmpty() ? String() : rows (ins)[0]["id"].toString();
        for (auto& o : rows (old))
            if (o["id"].toString() != newId)
            {
                client.remove ("audio_clips?id=" + eq (o["id"].toString()));
                client.removeObject ("audio-tracks", o["file_path"].toString());
            }
        report (1.0f);
        return res;
    }, [this, songId, done] (Result res)
    {
        if (res.error.isNotEmpty()) { if (done) done (res.error); return; }
        for (auto& s : libraryList) if (s.id == songId) s.hasAudio = true;
        clipsBySong.erase (songId);
        loadClips (songId, done);
    });
}

void CloudStore::saveServiceItem (const String& setlistId, const ServiceItem& it, Done done)
{
    juce::Array<juce::var> cues;
    for (auto& c : it.cues) cues.add (c);
    const auto nul = juce::var();
    auto row = obj ({ { "setlist_id", setlistId }, { "team_id", teamInfo.id }, { "kind", it.kind.isEmpty() ? String ("item") : it.kind },
                      { "title", it.title }, { "who", it.who.isEmpty() ? nul : juce::var (it.who) }, { "length_sec", it.lengthSec },
                      { "song_library_id", it.songId.isEmpty() ? nul : juce::var (it.songId) }, { "song_key", it.key.isEmpty() ? nul : juce::var (it.key) },
                      { "notes", it.notes.isEmpty() ? nul : juce::var (it.notes) }, { "cues", cues },
                      { "position", it.id.isEmpty() ? serviceOrder (setlistId).size() : it.position } });
    const auto id = it.id;
    run<Response> ([this, id, row] { return id.isEmpty() ? client.insert ("setlist_items", row) : client.update ("setlist_items?id=" + eq (id), row); },
                   [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadSetlistDetail (setlistId, done);
    });
}

void CloudStore::deleteServiceItem (const String& setlistId, const String& itemId, Done done)
{
    run<Response> ([this, itemId] { return client.remove ("setlist_items?id=" + eq (itemId)); }, [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadSetlistDetail (setlistId, done);
    });
}

void CloudStore::moveServiceItem (const String& setlistId, int from, int to, Done done)
{
    auto& items = orderBySetlist[setlistId];
    if (! juce::isPositiveAndBelow (from, items.size()) || ! juce::isPositiveAndBelow (to, items.size()) || from == to) return;
    items.move (from, to);
    juce::StringArray ids;
    for (int i = 0; i < items.size(); ++i) { items.getReference (i).position = i; ids.add (items[i].id); }
    sendChangeMessage();
    if (demo) return;
    run<Response> ([this, ids]
    {
        Response last;
        last.status = 200;
        for (int i = 0; i < ids.size(); ++i)
        {
            auto r = client.update ("setlist_items?id=" + eq (ids[i]), obj ({ { "position", i } }));
            if (! r.ok()) last = r;
        }
        return last;
    }, [this, setlistId, done] (Response r)
    {
        if (! r.ok()) loadSetlistDetail (setlistId);   // show what the server really has
        if (done) done (r.ok() ? String() : friendly (r));
    });
}

void CloudStore::moveSetlistSong (const String& setlistId, int from, int to, Done done)
{
    for (auto& sl : setlistList)
    {
        if (sl.id != setlistId) continue;
        if (! juce::isPositiveAndBelow (from, sl.songs.size()) || ! juce::isPositiveAndBelow (to, sl.songs.size()) || from == to) return;
        sl.songs.move (from, to);
        juce::StringArray ids;
        for (auto& x : sl.songs) ids.add (x.setlistSongId);
        sendChangeMessage();
        if (demo) return;
        run<Response> ([this, ids]
        {
            Response last;
            last.status = 200;
            for (int i = 0; i < ids.size(); ++i)
            {
                auto r = client.update ("setlist_songs?id=" + eq (ids[i]), obj ({ { "position", i + 1 } }));
                if (! r.ok()) last = r;
            }
            return last;
        }, [this, done] (Response r)
        {
            if (! r.ok()) reload();
            if (done) done (r.ok() ? String() : friendly (r));
        });
        return;
    }
}

void CloudStore::invite (const String& setlistId, const String& memberId, Done done)
{
    auto row = obj ({ { "setlist_id", setlistId }, { "member_id", memberId }, { "status", "invited" }, { "team_id", teamInfo.id } });
    run<Response> ([this, row] { return client.upsert ("setlist_attendance", row, "setlist_id,member_id"); }, [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadSetlistDetail (setlistId, done);
    });
}

void CloudStore::setPosition (const String& setlistId, const String& attendanceId, const String& position, Done done)
{
    auto& att = attendanceBySetlist[setlistId];
    for (auto& a : att)
        if (a.id == attendanceId) a.position = position.trim();
    sendChangeMessage();
    if (demo) { if (done) done ({}); return; }
    const auto value = position.trim().isEmpty() ? juce::var() : juce::var (position.trim());
    run<Response> ([this, attendanceId, value] { return client.update ("setlist_attendance?id=" + eq (attendanceId), obj ({ { "position", value } })); },
                   [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { loadSetlistDetail (setlistId); if (done) done (friendly (r)); return; }
        if (done) done ({});
    });
}

void CloudStore::copyService (const String& fromId, const String& toId, Done done)
{
    if (demo) { if (done) done ({}); return; }
    const auto teamId = teamInfo.id;
    run<Response> ([this, fromId, toId, teamId]
    {
        auto items  = client.select ("setlist_items?select=*&setlist_id=" + eq (fromId) + "&order=position");
        if (! items.ok()) return items;
        auto people = client.select ("setlist_attendance?select=*&setlist_id=" + eq (fromId));
        if (! people.ok()) return people;
        auto mineItems  = client.select ("setlist_items?select=id&setlist_id=" + eq (toId));
        auto minePeople = client.select ("setlist_attendance?select=member_id&setlist_id=" + eq (toId));
        if (! mineItems.ok()) return mineItems;
        if (! minePeople.ok()) return minePeople;

        int next = rows (mineItems).size();
        juce::Array<juce::var> newItems;
        for (auto& v : rows (items))
            newItems.add (obj ({ { "setlist_id", toId }, { "team_id", teamId }, { "kind", v["kind"] }, { "title", v["title"] }, { "who", v["who"] },
                                 { "length_sec", v["length_sec"] }, { "song_library_id", v["song_library_id"] }, { "song_key", v["song_key"] },
                                 { "notes", v["notes"] }, { "cues", v["cues"] }, { "position", next++ } }));
        if (! newItems.isEmpty())
            if (auto r = client.insert ("setlist_items", juce::var (newItems)); ! r.ok()) return r;

        juce::StringArray already;
        for (auto& v : rows (minePeople)) already.add (v["member_id"].toString());
        juce::Array<juce::var> newPeople;
        for (auto& v : rows (people))
            if (! already.contains (v["member_id"].toString()))
                newPeople.add (obj ({ { "setlist_id", toId }, { "team_id", teamId }, { "member_id", v["member_id"] },
                                      { "status", "invited" }, { "position", v["position"] } }));
        if (! newPeople.isEmpty())
            return client.insert ("setlist_attendance", juce::var (newPeople));
        Response fine;
        fine.status = 200;
        return fine;
    }, [this, toId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadSetlistDetail (toId, done);
    });
}

void CloudStore::removeFromSetlist (const String& setlistId, const String& attendanceId, Done done)
{
    run<Response> ([this, attendanceId] { return client.remove ("setlist_attendance?id=" + eq (attendanceId)); }, [this, setlistId, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadSetlistDetail (setlistId, done);
    });
}

void CloudStore::loadAvailability (Done done)
{
    if (demo) { sendChangeMessage(); if (done) done ({}); return; }
    run<Response> ([this, teamId = teamInfo.id] { return client.select ("member_availability?select=*&team_id=" + eq (teamId) + "&order=from_date"); }, [this, done] (Response r)
    {
        if (r.ok())
        {
            awayList.clear();
            for (auto& v : rows (r)) awayList.add (parseAway (v));
            sendChangeMessage();
        }
        if (done) done (r.ok() ? String() : friendly (r));
    });
}

bool CloudStore::isAway (const String& memberId, const String& day) const
{
    if (day.length() < 10) return false;
    for (auto& a : awayList)
        if (a.memberId == memberId && a.covers (day.substring (0, 10))) return true;
    return false;
}

void CloudStore::addAway (const String& from, const String& to, const String& note, Done done)
{
    auto row = obj ({ { "team_id", teamInfo.id }, { "member_id", meInfo.id }, { "from_date", from }, { "to_date", to.isEmpty() ? from : to },
                      { "note", note.isEmpty() ? juce::var() : juce::var (note) } });
    run<Response> ([this, row] { return client.insert ("member_availability", row); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadAvailability (done);
    });
}

void CloudStore::removeAway (const String& id, Done done)
{
    run<Response> ([this, id] { return client.remove ("member_availability?id=" + eq (id)); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadAvailability (done);
    });
}

void CloudStore::loadNotices (Done done)
{
    if (demo) { sendChangeMessage(); if (done) done ({}); return; }
    run<Response> ([this, teamId = teamInfo.id] { return client.select ("announcements?select=*,team_members(name)&team_id=" + eq (teamId) + "&order=created_at.desc"); },
                   [this, done] (Response r)
    {
        if (r.ok())
        {
            noticeList.clear();
            for (auto& v : rows (r)) noticeList.add (parseNotice (v));
            sendChangeMessage();
        }
        if (done) done (r.ok() ? String() : friendly (r));
    });
}

void CloudStore::postNotice (const String& title, const String& body, const String& priority, Done done)
{
    auto row = obj ({ { "title", title }, { "body", body }, { "priority", priority.isEmpty() ? String ("normal") : priority },
                      { "team_id", teamInfo.id }, { "created_by", meInfo.id } });
    run<Response> ([this, row] { return client.insert ("announcements", row); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadNotices (done);
    });
}

void CloudStore::deleteNotice (const String& id, Done done)
{
    run<Response> ([this, id] { return client.remove ("announcements?id=" + eq (id)); }, [this, done] (Response r)
    {
        if (! r.ok()) { if (done) done (friendly (r)); return; }
        loadNotices (done);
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

void CloudStore::keepFinishedTake (const String& songId, const String& trackKey, const juce::File& wav, double offsetSeconds)
{
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (wav));
    if (reader == nullptr || reader->lengthInSamples < reader->sampleRate * 0.2)
    {
        wav.deleteFile();
        return;
    }
    const double rate = reader->sampleRate;
    const auto len = (int) juce::jmin<juce::int64> (reader->lengthInSamples, std::numeric_limits<int>::max());
    juce::AudioBuffer<float> buf (1, len);
    reader->read (&buf, 0, len, 0, true, false);
    const double trim = offsetSeconds < 0 ? -offsetSeconds : 0.0;   // same alignment rule as the studio
    const int from = juce::jmin (len - 1, (int) (trim * rate));
    addLocalTake (songId, trackKey, wav, juce::jmax (0.0, offsetSeconds), (double) len / rate - trim, trim,
                  webPeaks (buf.getReadPointer (0) + from, len - from));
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
    if (savingSongs.count (songId) > 0) { if (done) done ("Already saving this song. Wait for it to finish."); return; }
    savingSongs.insert (songId);
    const auto mutedIds = dirtyMuted;

    const auto teamId = teamInfo.id;
    bool withTakes = takesColumns;
    run<Result> ([this, jobs, flags, teamId, withTakes, mutedIds]() mutable
    {
        Result res;
        for (auto& j : jobs)
        {
            if (! j.file.existsAsFile() || j.file.getSize() <= 44)
            {
                res.error = "A take's audio file is missing.";
                continue;
            }
            auto c = j.clip;
            auto ready = prepareForUpload (j.file, c.trackKey);   // long takes are re-saved as FLAC to fit
            if (ready.error.isNotEmpty()) { res.error = ready.error; continue; }
            auto up = storeAudio (client, teamId, c, ready);
            if (! up.ok()) { res.error = "Upload failed: " + friendly (up); continue; }
            if (ready.converted)   // cache what was stored, under its own name
            {
                const auto cached = cacheFolder().getChildFile (c.filePath);
                cached.getParentDirectory().createDirectory();
                cached.replaceWithData (ready.data.getData(), ready.data.getSize());
            }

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
        savingSongs.erase (songId);
        auto& list = clipsBySong[songId];
        for (auto& [localId, saved] : res.uploaded)
        {
            for (auto& c : list)
                if (c.id == localId)
                {
                    // Keep the file: it becomes the cached copy of the uploaded take.
                    const auto cached = cacheFolder().getChildFile (saved.filePath);
                    cached.getParentDirectory().createDirectory();
                    if (! cached.existsAsFile()) localFiles[localId].copyFileTo (cached);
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
    att.add ({ "a1", "m2", "confirmed", "Worship leader" });
    att.add ({ "a2", "m3", "confirmed", "Keys" });
    att.add ({ "a3", "m4", "invited", "Alto" });
    att.add ({ "a4", "m5", "declined", "Drums" });
    att.add ({ "a5", "m6", "confirmed", {} });

    memberList.add (parseMember (obj ({ { "id", "m7" }, { "name", "Naa Adjei" }, { "part", "soprano" }, { "role", "choir" }, { "status", "pending" } })));
    memberList.getReference (4).role = "amd";
    awayList.clear();
    awayList.add ({ "w1", "m4", "2026-11-14", "2026-11-16", "Family trip" });
    awayList.add ({ "w2", "m1", "2026-12-24", "2026-12-26", "Christmas travel" });
    noticeList.clear();
    noticeList.add ({ "n1", "Rehearsal moved to 6:30", "Thursday rehearsal starts at 6:30 this week because of the youth event. Please bring your choir notes.", "important", "2026-11-12T18:00:00Z", "Ama Mensah" });
    noticeList.add ({ "n2", "New song: Thank You Lord", "It's in the library with all four parts. Learn your part before Sunday.", "normal", "2026-11-09T10:00:00Z", "Ama Mensah" });
    {
        auto& n = libraryList.getReference (0).choirNotes;
        n.lead = "Abena"; n.artist = "Grace Chapel";
        auto row = [] (const char* sec, int t, bool h, const char* parts, const char* note)
        { ChoirRow r; r.sec = sec; r.times = t; r.half = h; r.parts = parts; r.notes = String::fromUTF8 (note); return r; };
        n.rows.add (row ("Intro", 1, false, "Band only", "Keys pad, no drums"));
        n.rows.add (row ("Verse", 2, false, "Lead", "Soft \xc2\xb7 breathe after line 2"));
        n.rows.add (row ("Chorus", 2, false, "All", "Build \xc2\xb7 sopranos on the high line second time"));
        n.rows.add (row ("Bridge", 4, false, "Call & response", "Lead ad-lib \xc2\xb7 band out on the 3rd"));
        n.rows.add (row ("Tag", 2, true, "All", "Hold last note"));
    }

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
    // For screenshots: HMD_DEMO_COVERS=<folder> with <song id>.jpg files gives those songs covers.
    if (auto dir = juce::SystemStats::getEnvironmentVariable ("HMD_DEMO_COVERS", {}); dir.isNotEmpty())
        for (auto* list : { &libraryList, &publicList })
            for (auto& song : *list)
                if (auto f = juce::File (dir).getChildFile (song.id + ".jpg"); f.existsAsFile())
                    song.coverUrl = f.getFullPathName();
    if (auto h = juce::SystemStats::getEnvironmentVariable ("HMD_DEMO_HARMONY", {}); h.isNotEmpty())
        libraryList.getReference (0).harmony = juce::JSON::parse (juce::File (h));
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
