#pragma once

#include "../Model/Store.h"
#include "../Audio/AudioEngine.h"

namespace hmd
{
enum class Route
{
    Welcome,
    // Leader
    Today, Plans, Calendar, ServicePlan, Scheduling, Teams, TeamWorkspace, People, PersonProfile,
    Songs, SongDetail, Messages, Templates, Reports, Settings, RunView,
    // Studio
    StudioRecord, StudioParts, StudioMD,
    // Volunteer
    VHome, VSchedule, VAssignment, VAvailability, VRehearse, VInbox, VMe, VChartReader
};

struct Nav
{
    Route route = Route::Today;
    juce::String id;     // service, person, song, team, thread or template id
    int index = -1;      // slot, order item or tab, depending on the page
};

/** Shared state handed to every page. */
class AppContext
{
public:
    AppContext (Store& s, AudioEngine& a) : store (s), audio (a) {}

    Store& store;
    AudioEngine& audio;
    Date today = Date::today();
    bool volunteerMode = false;
    juce::String campus;                     // empty = all campuses

    std::function<void (Nav)> navigate;
    std::function<void()> back;
    std::function<void (const juce::String&)> toast;

    Church& church() { return store.data(); }
    const Church& church() const { return store.data(); }
    void changed() { store.changed(); }

    juce::String me() const { return store.data().currentUserId; }
    const Person* mePerson() const { return store.data().currentUser(); }
    bool isLeader() const
    {
        auto* p = mePerson();
        return p != nullptr && p->role != Role::Volunteer;
    }

    juce::File dataDir() const { return store.getFile().getParentDirectory(); }
    void go (Route r, const juce::String& id = {}, int index = -1) { if (navigate) navigate ({ r, id, index }); }
    void say (const juce::String& message) { if (toast) toast (message); }
};
} // namespace hmd
