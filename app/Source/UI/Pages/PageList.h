#pragma once

#include "Common.h"
#include "../Studio.h"
#include <juce_audio_utils/juce_audio_utils.h>

namespace hmd
{
std::unique_ptr<Page> makeWelcome (AppContext&);
std::unique_ptr<Page> makeToday (AppContext&);
std::unique_ptr<Page> makePlans (AppContext&, int tab);
std::unique_ptr<Page> makeCalendar (AppContext&);
std::unique_ptr<Page> makeServicePlan (AppContext&, const juce::String& serviceId, int tab);
std::unique_ptr<Page> makeScheduling (AppContext&, const juce::String& serviceId, int slot);
std::unique_ptr<Page> makeTemplates (AppContext&, const juce::String& templateId);
std::unique_ptr<Page> makeRunView (AppContext&, const juce::String& serviceId, int timeIndex);
std::unique_ptr<Page> makeTeams (AppContext&);
std::unique_ptr<Page> makeTeamWorkspace (AppContext&, const juce::String& teamId, int tab);
std::unique_ptr<Page> makePeople (AppContext&);
std::unique_ptr<Page> makePersonProfile (AppContext&, const juce::String& personId);
std::unique_ptr<Page> makeSongs (AppContext&, const juce::String& selectedSongId);
std::unique_ptr<Page> makeSongDetail (AppContext&, const juce::String& songId);
std::unique_ptr<Page> makeMessages (AppContext&, const juce::String& threadId);
std::unique_ptr<Page> makeReports (AppContext&);
std::unique_ptr<Page> makeSettings (AppContext&, int section);
std::unique_ptr<Page> makeStudioRecord (AppContext&, const juce::String& songId);
std::unique_ptr<Page> makeStudioParts (AppContext&, const juce::String& songId);
std::unique_ptr<Page> makeStudioMD (AppContext&, const juce::String& serviceId);
std::unique_ptr<Page> makeVHome (AppContext&);
std::unique_ptr<Page> makeVSchedule (AppContext&);
std::unique_ptr<Page> makeVAssignment (AppContext&, const juce::String& serviceId, int slot);
std::unique_ptr<Page> makeVAvailability (AppContext&);
std::unique_ptr<Page> makeVRehearse (AppContext&, const juce::String& serviceId);
std::unique_ptr<Page> makeVInbox (AppContext&, const juce::String& threadId);
std::unique_ptr<Page> makeVMe (AppContext&);
std::unique_ptr<Page> makeVChartReader (AppContext&, const juce::String& serviceId, int itemIndex);
std::unique_ptr<Page> makeSignIn (AppContext&);
std::unique_ptr<Page> makeSetlists (AppContext&);
std::unique_ptr<Page> makeSetlist (AppContext&, const juce::String& setlistId);
std::unique_ptr<Page> makeTeamSongs (AppContext&);
std::unique_ptr<Page> makeExplore (AppContext&);
/** `id` is "songId" or "songId|setlistId". */
std::unique_ptr<Page> makeCloudStudio (AppContext&, const juce::String& id);
std::unique_ptr<Page> makeTeamPage (AppContext&);
std::unique_ptr<Page> makeNotices (AppContext&);
std::unique_ptr<Page> makeCloudSong (AppContext&, const juce::String& songId);
std::unique_ptr<Page> makeChoirNotes (AppContext&, const juce::String& songId);
std::unique_ptr<Page> makeChoirNotesList (AppContext&);
} // namespace hmd
