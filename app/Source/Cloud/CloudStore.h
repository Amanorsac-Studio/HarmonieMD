#pragma once

#include <juce_events/juce_events.h>
#include <juce_graphics/juce_graphics.h>
#include <map>
#include <set>
#include "Supabase.h"
#include "CloudTypes.h"

namespace hmd::cloud
{
/** The team's shared data from Supabase: the same team, setlists, songs and takes
    the web app shows. All state lives on the message thread; network calls run on a
    background pool and report back here. Listeners hear about every change. */
class CloudStore : public juce::ChangeBroadcaster
{
public:
    enum class State { SignedOut, Loading, Ready, NoTeam, Pending, Error };

    explicit CloudStore (juce::File dataFolder);
    ~CloudStore() override;

    using Done = std::function<void (juce::String error)>;   // empty error = success

    // --- Account -----------------------------------------------------------------
    /** Signs back in with the saved session, if there is one. */
    void restore();
    void signIn (const juce::String& email, const juce::String& password, Done);
    void signOut();
    void reload (Done = {});

    State state() const { return currentState; }
    /** True while anything is being loaded or saved. */
    bool busy() const { return busyCount > 0; }
    juce::String lastError() const { return errorText; }
    bool signedIn() const { return demo || client.signedIn(); }
    juce::String email() const { return demo ? juce::String ("ama@gracechapel.org") : client.session().email; }

    const Team& team() const { return teamInfo; }
    const Member* me() const { return meInfo.id.isNotEmpty() ? &meInfo : nullptr; }
    bool isMD() const { return meInfo.isMD() && meInfo.approved(); }
    bool canRecord() const { return meInfo.canRecord() && meInfo.approved(); }
    const juce::Array<Member>& members() const { return memberList; }
    const Member* member (const juce::String& id) const;

    // --- Setlists and songs --------------------------------------------------------
    const juce::Array<Setlist>& setlists() const { return setlistList; }
    const Setlist* setlist (const juce::String& id) const;
    const juce::Array<Song>& library() const { return libraryList; }
    const juce::Array<Song>& publicSongs() const { return publicList; }
    bool publicLoaded() const { return publicDone; }
    /** Looks in the team library, then public songs. */
    const Song* song (const juce::String& id) const;
    bool songIsMine (const juce::String& id) const;

    void loadPublicSongs (Done = {});
    void createSetlist (const juce::String& title, const juce::String& isoDate, Done);
    void setPublished (const juce::String& setlistId, bool published, Done = {});
    /** MD: title, date, service times ("9:00, 11:00"), call time, location, description and notes for the team. */
    void updateSetlist (const juce::String& setlistId, const juce::String& title, const juce::String& serviceDate,
                        const juce::String& times, const juce::String& callTime, const juce::String& location,
                        const juce::String& description, const juce::String& notes, Done);
    void deleteSetlist (const juce::String& setlistId, Done);

    /** Service order and RSVPs for one setlist. */
    void loadSetlistDetail (const juce::String& setlistId, Done = {});
    const juce::Array<ServiceItem>& serviceOrder (const juce::String& setlistId) const;
    const juce::Array<Attendance>& attendance (const juce::String& setlistId) const;
    const Attendance* myAttendance (const juce::String& setlistId) const;
    void respond (const juce::String& setlistId, const juce::String& status, Done = {});
    void markPracticed (const juce::String& setlistId, const juce::String& songId, Done = {});
    bool practiced (const juce::String& songId) const { return practicedSongs.contains (songId); }

    // --- Team (MD) -------------------------------------------------------------------
    int pendingCount() const;
    void approveMember (const juce::String& memberId, Done);
    void setAsstMd (const juce::String& memberId, bool on, Done);
    void removeMember (const juce::String& memberId, Done);

    // --- Songs (MD) ------------------------------------------------------------------
    /** Creates a library song; `done` gets the error (or empty) and the new song's id. */
    void createSong (const juce::String& title, const juce::String& key, double bpm, const juce::String& timeSig,
                     std::function<void (juce::String error, juce::String newId)> done);
    void updateSong (const juce::String& songId, const juce::String& title, const juce::String& key, double bpm,
                     const juce::String& timeSig, Done);
    void deleteSong (const juce::String& songId, Done);
    void setSongPublic (const juce::String& songId, bool isPublic, Done);
    void addSongToSetlist (const juce::String& setlistId, const juce::String& songId, Done);
    void removeSongFromSetlist (const juce::String& setlistSongId, Done);
    /** Uploads an audio file as the song's track for one lane (replacing what was there). */
    void uploadTrack (const juce::String& songId, const juce::String& trackKey, const juce::File& audio,
                      const std::function<void (float)>& progress, Done);
    void updateChart (const juce::String& songId, const juce::String& chart, const juce::String& timeSig,
                      const juce::String& sequence, const juce::String& arrangementNotes, Done);
    /** Saves generated harmony notes on the song for the whole team (MD). */
    void saveHarmony (const juce::String& songId, const juce::var& harmony, Done);
    void saveChoirNotes (const juce::String& songId, const ChoirNotes&, Done);

    // --- Covers ----------------------------------------------------------------------
    /** The song's cover art; null while it downloads (a change message follows) or if it has none. */
    juce::Image cover (const Song&);
    /** MD: crops the picture square, sizes it for the apps and shares it as the song's cover. */
    void setCover (const juce::String& songId, const juce::File& picture, Done);
    void removeCover (const juce::String& songId, Done);

    // --- Service order (MD) -------------------------------------------------------------
    /** Adds the item (empty id) or saves changes to it. */
    void saveServiceItem (const juce::String& setlistId, const ServiceItem&, Done);
    void deleteServiceItem (const juce::String& setlistId, const juce::String& itemId, Done);
    /** Moves a row; the new order shows at once and is saved in the background. */
    void moveServiceItem (const juce::String& setlistId, int from, int to, Done = {});
    void moveSetlistSong (const juce::String& setlistId, int from, int to, Done = {});

    // --- Scheduling ----------------------------------------------------------------------
    void invite (const juce::String& setlistId, const juce::String& memberId, Done);
    void removeFromSetlist (const juce::String& setlistId, const juce::String& attendanceId, Done);
    /** MD: what this person plays or sings at this service. Empty clears it. */
    void setPosition (const juce::String& setlistId, const juce::String& attendanceId, const juce::String& position, Done);
    /** MD: copies another service's order and team (with their positions) into this one. */
    void copyService (const juce::String& fromSetlistId, const juce::String& toSetlistId, Done);
    void loadAvailability (Done = {});
    const juce::Array<Away>& availability() const { return awayList; }
    /** True if the member has marked this date (yyyy-mm-dd) as away. */
    bool isAway (const juce::String& memberId, const juce::String& day) const;
    void addAway (const juce::String& from, const juce::String& to, const juce::String& note, Done);
    void removeAway (const juce::String& id, Done);

    // --- Notices ---------------------------------------------------------------------------
    void loadNotices (Done = {});
    const juce::Array<Notice>& notices() const { return noticeList; }
    void postNotice (const juce::String& title, const juce::String& body, const juce::String& priority, Done);
    void deleteNotice (const juce::String& id, Done);

    // --- Takes -----------------------------------------------------------------------
    void loadClips (const juce::String& songId, Done = {});
    bool clipsLoaded (const juce::String& songId) const { return clipsBySong.count (songId) > 0; }
    juce::Array<Clip> clips (const juce::String& songId) const;

    /** Local path of a clip's audio, downloading it first if needed. */
    void fetchAudio (const Clip&, std::function<void (juce::File, juce::String error)>);

    /** A take recorded on this machine: kept locally until saveTakes(). */
    Clip addLocalTake (const juce::String& songId, const juce::String& trackKey, const juce::File& wav,
                       double startSeconds, double durationSeconds, double headTrimSeconds, std::vector<float> peaks);
    /** Keeps a take whose recording ended after its screen closed: works out its length
        and waveform from the file, then adds it like any other unsaved take. */
    void keepFinishedTake (const juce::String& songId, const juce::String& trackKey, const juce::File& wav, double offsetSeconds);
    void activateTake (const juce::String& songId, const juce::String& clipId);
    bool hasUnsaved (const juce::String& songId) const;
    /** Mutes a song clip for everyone once takes are saved (used after splitting a Song track into stems). */
    void muteClipOnSave (const juce::String& songId, const juce::String& clipId);
    /** Uploads new takes and shares which take is active, exactly as the web app does. */
    void saveTakes (const juce::String& songId, Done);

    juce::File cacheFolder() const { return folder.getChildFile ("cloud-cache"); }
    juce::File takesFolder() const { return folder.getChildFile ("cloud-takes"); }

    Client& api() { return client; }

    /** Fills the store with an example team, for screenshots. Never touches the server. */
    void loadDemo();

private:
    template <typename Result>
    void run (std::function<Result()> work, std::function<void (Result)> done);

    /** Runs a write on the pool, then reloads the team's data so every screen is current. */
    void mutate (std::function<Response()> work, Done);
    static juce::String friendly (const Response&);
    void setState (State, const juce::String& error = {});
    void saveSession();
    void savePending();
    void loadPending();
    struct Loaded;
    static std::shared_ptr<Loaded> fetchEverything (Client&);
    void apply (const Loaded&);

    juce::File folder;
    Client client;
    juce::ThreadPool pool { 3 };
    std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>> (true);

    State currentState = State::SignedOut;
    juce::String errorText;
    Team teamInfo;
    Member meInfo;
    juce::Array<Member> memberList;
    juce::Array<Setlist> setlistList;
    juce::Array<Song> libraryList, publicList;
    bool publicDone = false;
    std::map<juce::String, juce::Array<ServiceItem>> orderBySetlist;
    std::map<juce::String, juce::Array<Attendance>> attendanceBySetlist;
    std::map<juce::String, juce::Array<Clip>> clipsBySong;
    std::map<juce::String, juce::File> localFiles;           // local clip id -> wav
    std::map<juce::String, std::vector<float>> localPeaks;   // local clip id -> waveform preview
    std::map<juce::String, juce::Array<Clip>> restoredLocal; // unsaved takes from last time, by song
    std::set<juce::String> dirtyActive;                       // cloud clip ids whose active flag changed
    std::set<juce::String> dirtyMuted;                        // cloud clip ids to mute on the next save
    juce::StringArray practicedSongs;
    juce::Array<Away> awayList;
    juce::Array<Notice> noticeList;
    std::map<juce::String, juce::Image> coverImages;   // cover URL -> decoded picture
    std::set<juce::String> coverFetching, coverFailed;
    std::set<juce::String> savingSongs;                       // songs whose takes are uploading now
    int busyCount = 0;
    bool takesColumns = true;
    bool demo = false;
};
} // namespace hmd::cloud
