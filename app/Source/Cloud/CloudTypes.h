#pragma once

#include <juce_core/juce_core.h>

namespace hmd::cloud
{
/** The nine lanes every song has, same keys as the web app. */
inline const juce::StringArray& trackKeys()
{
    static const juce::StringArray k { "song", "soprano_l", "soprano_r", "alto_l", "alto_r", "tenor_l", "tenor_r", "bass_l", "bass_r" };
    return k;
}
juce::String trackLabel (const juce::String& key);       // "soprano_l" -> "Soprano L"
juce::String trackPart (const juce::String& key);        // "soprano_l" -> "soprano"
float trackPan (const juce::String& key);                 // -1..1, same angles as the web mixer

struct Team { juce::String id, name, joinCode, plan; };

struct Member
{
    juce::String id, userId, name, initials, part, role, status;
    bool isMD() const { return role == "md"; }
    bool canRecord() const { return role == "md" || role == "amd"; }
    bool approved() const { return status == "approved"; }
    juce::String roleLabel() const;
};

struct Song
{
    juce::String id, title, key, timeSig { "4/4" }, chart, sequence, arrangementNotes, category, teamName, createdBy;
    double bpm = 0;
    bool isPublic = false, hasAudio = false;
    double avgRating = 0; int ratingCount = 0;
};

struct SetlistSong { juce::String songId, setlistSongId; int practiced = 0; };

struct Setlist
{
    juce::String id, title, date, status, description, notes, serviceDate, callTime, location;
    juce::StringArray serviceTimes;
    juce::Array<SetlistSong> songs;
    bool published() const { return status == "published"; }
    /** "Sun, Nov 16" from the service date, else the plain date. */
    juce::String when() const;
};

struct ServiceItem
{
    juce::String id, kind, title, who, songId, key, notes;
    int position = 0, lengthSec = 0;
    juce::StringArray cues;
};

struct Attendance { juce::String id, memberId, status; };

struct Clip
{
    juce::String id, songId, trackKey, filePath;
    double start = 0, duration = 0, offset = 0, gain = 1;
    bool muted = false, active = true;
    int take = 1;
    bool local() const { return id.startsWith ("local-"); }
    double end() const { return start + duration; }
    bool overlaps (const Clip& o) const { return ! (o.end() <= start || o.start >= end()); }
};

// Parsing rows from PostgREST JSON (pure; unit tested).
Team parseTeam (const juce::var&);
Member parseMember (const juce::var&);
Song parseSong (const juce::var&);
Setlist parseSetlist (const juce::var&);
ServiceItem parseItem (const juce::var&);
Attendance parseAttendance (const juce::var&);
Clip parseClip (const juce::var&);

/** The audio_clips row the web app writes for a recorded take. */
juce::var clipRow (const Clip&, const juce::String& teamId, const std::vector<float>& peaks, bool withTakes);

/** Comping, as on the web: a new take becomes active and any active take it overlaps steps aside. */
void addTake (juce::Array<Clip>& clips, Clip take);
/** Makes one take the one you hear for its region. */
void activateTake (juce::Array<Clip>& clips, const juce::String& clipId);
int nextTakeNumber (const juce::Array<Clip>& clips, const juce::String& trackKey);

/** 1500 peak values, same as the web app's waveform previews. */
std::vector<float> webPeaks (const float* data, int numSamples);
} // namespace hmd::cloud
