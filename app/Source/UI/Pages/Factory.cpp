#include "PageList.h"

namespace hmd
{
std::unique_ptr<Page> createPage (AppContext& c, const Nav& n)
{
    switch (n.route)
    {
        case Route::Welcome:       return makeWelcome (c);
        case Route::Today:         return makeToday (c);
        case Route::Plans:         return makePlans (c, n.index);
        case Route::Calendar:      return makeCalendar (c);
        case Route::ServicePlan:   return makeServicePlan (c, n.id, n.index);
        case Route::Scheduling:    return makeScheduling (c, n.id, n.index);
        case Route::Teams:         return makeTeams (c);
        case Route::TeamWorkspace: return makeTeamWorkspace (c, n.id, n.index);
        case Route::People:        return makePeople (c);
        case Route::PersonProfile: return makePersonProfile (c, n.id);
        case Route::Songs:         return makeSongs (c, n.id);
        case Route::SongDetail:    return makeSongDetail (c, n.id);
        case Route::Messages:      return makeMessages (c, n.id);
        case Route::Templates:     return makeTemplates (c, n.id);
        case Route::Reports:       return makeReports (c);
        case Route::Settings:      return makeSettings (c, n.index);
        case Route::RunView:       return makeRunView (c, n.id, n.index);
        case Route::StudioRecord:  return makeStudioRecord (c, n.id);
        case Route::StudioParts:   return makeStudioParts (c, n.id);
        case Route::StudioMD:      return makeStudioMD (c, n.id);
        case Route::VHome:         return makeVHome (c);
        case Route::VSchedule:     return makeVSchedule (c);
        case Route::VAssignment:   return makeVAssignment (c, n.id, n.index);
        case Route::VAvailability: return makeVAvailability (c);
        case Route::VRehearse:     return makeVRehearse (c, n.id);
        case Route::VInbox:        return makeVInbox (c, n.id);
        case Route::VMe:           return makeVMe (c);
        case Route::VChartReader:  return makeVChartReader (c, n.id, n.index);
        case Route::SignIn:        return makeSignIn (c);
        case Route::Setlists:      return makeSetlists (c);
        case Route::Setlist:       return makeSetlist (c, n.id);
        case Route::TeamSongs:     return makeTeamSongs (c);
        case Route::Explore:       return makeExplore (c);
        case Route::CloudStudio:   return makeCloudStudio (c, n.id);
        case Route::TeamPage:      return makeTeamPage (c);
        case Route::Notices:       return makeNotices (c);
        case Route::CloudSong:     return makeCloudSong (c, n.id);
        case Route::ChoirNotes:    return makeChoirNotes (c, n.id);
        case Route::ChoirNotesList: return makeChoirNotesList (c);
    }
    return makeToday (c);
}
} // namespace hmd
