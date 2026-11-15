#pragma once

#include <juce_events/juce_events.h>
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

    /** Service order and RSVPs for one setlist. */
    void loadSetlistDetail (const juce::String& setlistId, Done = {});
    const juce::Array<ServiceItem>& serviceOrder (const juce::String& setlistId) const;
    const juce::Array<Attendance>& attendance (const juce::String& setlistId) const;
    const Attendance* myAttendance (const juce::String& setlistId) const;
    void respond (const juce::String& setlistId, const juce::String& status, Done = {});
    void markPracticed (const juce::String& setlistId, const juce::String& songId, Done = {});
    bool practiced (const juce::String& songId) const { return practicedSongs.contains (songId); }

    // --- Takes -----------------------------------------------------------------------
    void loadClips (const juce::String& songId, Done = {});
    bool clipsLoaded (const juce::String& songId) const { return clipsBySong.count (songId) > 0; }
    juce::Array<Clip> clips (const juce::String& songId) const;

    /** Local path of a clip's audio, downloading it first if needed. */
    void fetchAudio (const Clip&, std::function<void (juce::File, juce::String error)>);

    /** A take recorded on this machine: kept locally until saveTakes(). */
    Clip addLocalTake (const juce::String& songId, const juce::String& trackKey, const juce::File& wav,
                       double startSeconds, double durationSeconds, double headTrimSeconds, std::vector<float> peaks);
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
    bool takesColumns = true;
    bool demo = false;
};
} // namespace hmd::cloud
