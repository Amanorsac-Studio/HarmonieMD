#include "MainComponent.h"

namespace hmd
{
using namespace ui;

namespace
{
    Route sidebarGroup (Route r)
    {
        if (r == Route::ServicePlan || r == Route::RunView) return Route::Plans;
        if (r == Route::TeamWorkspace) return Route::Teams;
        if (r == Route::PersonProfile) return Route::People;
        if (r == Route::SongDetail)    return Route::Songs;
        if (r == Route::Setlist)       return Route::Setlists;
        if (r == Route::CloudSong) return Route::TeamSongs;
        if (r == Route::ChoirNotes) return Route::ChoirNotesList;
        return r;
    }

    Route tabGroup (Route r)
    {
        if (r == Route::VAssignment || r == Route::VAvailability) return Route::VSchedule;
        if (r == Route::VChartReader) return Route::VRehearse;
        return r;
    }

    bool isVolunteerRoute (Route r)
    {
        return r >= Route::VHome && r <= Route::VChartReader;
    }
} // namespace

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------
void Sidebar::paint (juce::Graphics& g)
{
    // A quiet rail: navigation should recede once it has done its job, so the page leads.
    g.fillAll (theme::rail);
    g.setColour (theme::line);
    g.fillRect (getWidth() - 1, 0, 1, getHeight());
    Canvas c (*this, &g);
    render (c);
}

void Sidebar::render (Canvas& c)
{
    // Worship-team navigation. The older planner pages are still in the code but not listed.
    const int w = c.width() - 1;
    auto& cloud = ctx.cloud;
    c.fill (juce::Rectangle<float> (20.0f, 20.0f, 28.0f, 28.0f), green, 7.0f);
    c.icon (Icon::Logo, { 24.0f, 24.0f, 20.0f, 20.0f }, juce::Colours::white, 1.6f);
    c.text ("HarmonieMD", { 58, 18, w - 64, 18 }, sans (15.0f, Weight::Bold), ink);
    const bool member = cloud.state() == cloud::CloudStore::State::Ready;
    c.text (member && cloud.team().name.isNotEmpty() ? cloud.team().name : juce::String ("Worship team"),
            { 58, 35, w - 64, 16 }, sans (12.5f), muted);
    c.hit ({ 12, 14, w - 24, 42 }, "Setlists", [this] { ctx.go (cloud::CloudStore::State::Ready == ctx.cloud.state() ? Route::Setlists : Route::Explore); }, false, 6.0f);

    int y = 76;
    auto item = [&] (Route r, Icon ic, const juce::String& label, int index = -1)
    {
        Rectangle<int> row (12, y, w - 24, 34);
        const bool on = sidebarGroup (active) == r;
        if (on)
        {
            c.fill (row.toFloat().translated (0.0f, 1.0f), juce::Colour (0x0C1B2620), 6.0f);
            c.fill (row.toFloat(), surface, 6.0f);
            c.outline (row.toFloat(), line, 6.0f);
        }
        else if (c.hovered (row))
            c.fill (row.toFloat(), juce::Colour (0x0A202724), 6.0f);
        c.icon (ic, { (float) row.getX() + 10.0f, (float) row.getCentreY() - 8.5f, 17.0f, 17.0f }, on ? green : faint, 1.8f);
        c.text (label, row.withTrimmedLeft (38), sans (14.5f, on ? Weight::Semibold : Weight::Regular), on ? ink : inkSoft);
        c.hit (row, label, [this, r, index] { ctx.go (r, {}, index); }, false, 6.0f);
        y += 36;
    };
    auto group = [&] (const juce::String& label)
    {
        c.text (label, { 22, y + 8, w - 40, 16 }, sans (12.0f, Weight::Semibold), faint);
        y += 30;
    };

    if (member)
    {
        group ("Plan");
        item (Route::Setlists, Icon::Plans, "Setlists");
        item (Route::TeamSongs, Icon::Music, "Songs");
        item (Route::ChoirNotesList, Icon::File, "Choir notes");
        y += 6;
        group ("People");
        {
            const int pend = cloud.isMD() ? cloud.pendingCount() : 0;
            const int rowY = y;
            item (Route::TeamPage, Icon::Teams, "Team");
            if (pend > 0 && c.painting())
            {
                c.fill (juce::Rectangle<float> ((float) w - 44.0f, (float) rowY + 9.0f, 20.0f, 16.0f), amberBg, 4.0f);
                c.text (juce::String (pend), { w - 44, rowY + 9, 20, 16 }, sans (11.5f, Weight::Bold), amberText, juce::Justification::centred);
            }
        }
        item (Route::Notices, Icon::Message, "Notices");
        y += 6;
        group ("Discover");
    }
    item (Route::Explore, Icon::Search, "Explore");

    y = juce::jmax (y + 16, c.height() - 64 - 44);
    item (Route::Settings, Icon::Gear, "Audio settings", 2);

    const int fy = c.height() - 62;
    c.hline (fy, 12, w - 12, line);
    if (cloud.signedIn())
    {
        const auto* me = cloud.me();
        const auto name = me != nullptr && me->name.isNotEmpty() ? me->name : cloud.email();
        const auto initials = me != nullptr && me->initials.isNotEmpty() ? me->initials : name.substring (0, 1).toUpperCase();
        Rectangle<int> who (12, fy + 9, w - 24, 44);
        if (c.hovered (who)) c.fill (who.toFloat(), juce::Colour (0x0A202724), 6.0f);
        c.avatar ({ 20.0f, (float) fy + 17.0f, 28.0f, 28.0f }, initials, greenSoft, green);
        c.text (name, { 56, fy + 13, w - 68, 18 }, sans (14.0f, Weight::Semibold), ink);
        c.text (me != nullptr ? me->roleLabel() : juce::String ("Signed in"), { 56, fy + 31, w - 68, 16 }, sans (12.5f), muted);
        c.icon (Icon::ChevronDown, { (float) w - 34.0f, (float) fy + 23.0f, 14.0f, 14.0f }, faint, 1.8f);
        c.hit (who, name + " menu", [this]
        {
            choose ({ "Refresh", "Sign out" }, [this] (int i)
            {
                if (i == 0) ctx.cloud.reload ([this] (juce::String e) { if (e.isNotEmpty()) ctx.say (e); });
                if (i == 1) { ctx.cloud.signOut(); ctx.go (Route::SignIn); }
            });
        }, false, 6.0f);
    }
    else
    {
        c.button ({ 12, fy + 12, w - 24, 38 }, "Sign in", BtnStyle::Primary, [this] { ctx.go (Route::SignIn); });
    }
}

// ---------------------------------------------------------------------------
// Tab bar
// ---------------------------------------------------------------------------
void TabBar::render (Canvas& c)
{
    c.fill (Rectangle<int> (0, 0, c.width(), c.height()), surface);
    c.hline (0, 0, c.width(), line);
    struct T { Route r; Icon i; const char* label; };
    const T items[] = { { Route::VHome, Icon::Home, "Home" }, { Route::VSchedule, Icon::Calendar, "Schedule" },
                        { Route::VRehearse, Icon::Music, "Rehearse" }, { Route::VInbox, Icon::Inbox, "Inbox" },
                        { Route::VMe, Icon::Person, "Me" } };
    const int maxW = juce::jmin (c.width(), 640);
    const int x0 = (c.width() - maxW) / 2;
    const int w = maxW / 5;
    for (int i = 0; i < 5; ++i)
    {
        Rectangle<int> r (x0 + i * w, 6, w, c.height() - 12);
        const bool on = tabGroup (active) == items[i].r;
        const auto col = on ? green : muted;
        c.icon (items[i].i, { (float) r.getCentreX() - 12.0f, (float) r.getY() + 6.0f, 24.0f, 24.0f }, col, 1.8f);
        c.text (items[i].label, { r.getX(), r.getY() + 32, r.getWidth(), 18 }, sans (13.0f, on ? Weight::Bold : Weight::Regular), col, juce::Justification::centred);
        const auto route = items[i].r;
        c.hit (r, items[i].label, [this, route] { ctx.go (route); }, false, 10.0f);
    }
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
void SearchResults::setQuery (const juce::String& q)
{
    results.clear();
    const auto query = q.trim();
    if (query.length() < 2)
        return;

    auto& ch = ctx.church();
    for (auto& p : ch.people)
        if (p.name.containsIgnoreCase (query) || p.email.containsIgnoreCase (query))
            results.add ({ p.name, "Person · "_u + ch.teamsOfPerson (p.id).joinIntoString (", "), Icon::Person, { Route::PersonProfile, p.id } });
    for (auto& t : ch.teams)
        if (t.name.containsIgnoreCase (query) || t.ministry.containsIgnoreCase (query))
            results.add ({ t.name, "Team · "_u + t.ministry, Icon::Teams, { Route::TeamWorkspace, t.id } });
    for (auto& s : ch.songs)
        if (s.title.containsIgnoreCase (query))
            results.add ({ s.title, "Song · "_u + (s.arrangements.isEmpty() ? juce::String() : s.arrangements[0].key), Icon::Music, { Route::SongDetail, s.id } });
    for (auto& s : ch.services)
        if (s.title.containsIgnoreCase (query) && s.day() >= ctx.today)
            results.add ({ s.title, s.day().pretty() + " · "_u + s.campus, Icon::Calendar, { Route::ServicePlan, s.id } });

    while (results.size() > 8)
        results.removeLast();
}

int SearchResults::preferredHeight() const
{
    return results.isEmpty() ? 0 : 12 + results.size() * 52;
}

void SearchResults::paint (juce::Graphics& g)
{
    g.setColour (surface);
    g.fillRoundedRectangle (getLocalBounds().toFloat(), 10.0f);
    g.setColour (line);
    g.drawRoundedRectangle (getLocalBounds().toFloat().reduced (0.5f), 10.0f, 1.0f);
    Canvas c (*this, &g);
    render (c);
}

void SearchResults::render (Canvas& c)
{
    int y = 6;
    for (auto& r : results)
    {
        Rectangle<int> row (6, y, c.width() - 12, 52);
        if (c.hovered (row))
            c.fill (row.toFloat(), greenSoft, 8.0f);
        c.icon (r.icon, { 18.0f, (float) y + 16.0f, 20.0f, 20.0f }, muted);
        c.text (r.label, { 50, y + 7, row.getWidth() - 50, 20 }, sans (15.5f, Weight::Semibold), ink);
        c.text (r.detail, { 50, y + 27, row.getWidth() - 50, 18 }, sans (13.5f), muted);
        auto nav = r.nav;
        c.hit (row, r.label, [this, nav]
        {
            if (onChosen) onChosen();
            ctx.navigate (nav);
        }, false, 8.0f);
        y += 52;
    }
}

// ---------------------------------------------------------------------------
// Top bar
// ---------------------------------------------------------------------------
TopBar::TopBar (AppContext& c) : Page (c)
{
    styleEditor (search, "Search people, teams, songs…"_u);
    search.onTextChange = [this] { if (onSearchChanged) onSearchChanged(); };
    search.onEscapeKey = [this] { search.clear(); if (onSearchChanged) onSearchChanged(); };
}

void TopBar::paint (juce::Graphics& g)
{
    g.fillAll (bg);
    Canvas c (*this, &g);
    render (c);
}

void TopBar::render (Canvas& c)
{
    const int w = c.width();
    c.hline (c.height() - 1, 0, w, line);

    // Campus filter
    auto& ch = ctx.church();
    const auto campusLabel = ctx.campus.isEmpty() ? juce::String ("All campuses") : ctx.campus;
    Rectangle<int> campus (32, 14, Canvas::measure (campusLabel, sans (15.0f, Weight::Semibold)) + 64, 38);
    c.button (campus, campusLabel, BtnStyle::Secondary, [this, &ch]
    {
        juce::StringArray items { "All campuses" };
        items.addArray (ch.campuses);
        choose (items, [this, items] (int i)
        {
            ctx.campus = i == 0 ? juce::String() : items[i];
            ctx.changed();
        }, ctx.campus.isEmpty() ? 0 : items.indexOf (ctx.campus));
    }, Icon::Pin, true, "Campus: " + campusLabel);

    const int searchW = juce::jmin (380, w - campus.getRight() - 160);
    Rectangle<int> sr (w - 32 - 44 - 12 - 44 - 16 - searchW, 13, searchW, 40);
    if (searchW > 120)
    {
        c.place (search, sr);
        c.icon (Icon::Search, { (float) sr.getX() - 26.0f, (float) sr.getCentreY() - 9.0f, 18.0f, 18.0f }, muted);
    }

    // Notifications: everything that needs attention this week.
    int count = 0;
    if (auto* s = nextService (ch, ctx.today, ctx.campus))
        count = needsAttention (ch, *s, ctx.today).size();
    Rectangle<int> bell (w - 32 - 44 - 12 - 44, 11, 44, 44);
    c.iconButton (bell, Icon::Bell, count > 0 ? "Needs attention: " + juce::String (count) : "Notifications", [this] { ctx.go (Route::Today); });
    if (count > 0 && c.painting())
    {
        c.fill (juce::Rectangle<float> ((float) bell.getRight() - 16.0f, (float) bell.getY() + 8.0f, 16.0f, 16.0f), red, 8.0f);
        c.text (juce::String (count), { bell.getRight() - 16, bell.getY() + 8, 16, 16 }, sans (11.0f, Weight::Bold), juce::Colours::white, juce::Justification::centred);
    }

    if (auto* me = ctx.mePerson())
    {
        Rectangle<int> av (w - 32 - 44, 11, 44, 44);
        c.avatar (av.toFloat().reduced (2.0f), me->initials(), green, juce::Colours::white);
        c.hit (av, me->name + " menu", [this]
        {
            choose ({ "My profile", "Volunteer view", "Settings" }, [this] (int i)
            {
                if (i == 0) ctx.go (Route::PersonProfile, ctx.me());
                if (i == 1) { ctx.volunteerMode = true; ctx.go (Route::VHome); }
                if (i == 2) ctx.go (Route::Settings);
            });
        }, false, 22.0f);
    }
}

// ---------------------------------------------------------------------------
// MainComponent
// ---------------------------------------------------------------------------
MainComponent::MainComponent (Store& store, AudioEngine& audio, cloud::CloudStore& cloudStore) : ctx (store, audio, cloudStore)
{
    ctx.navigate = [this] (Nav n) { navigate (n); };
    ctx.back = [this] { goBack(); };
    ctx.toast = [this] (const juce::String& s) { showToast (s); };
    ui::setDialogHost (this);

    viewport.setScrollBarsShown (true, false);
    viewport.setScrollBarThickness (10);
    addAndMakeVisible (viewport);
    addAndMakeVisible (sidebar);
    addAndMakeVisible (topBar);
    addAndMakeVisible (tabBar);
    addChildComponent (searchResults);

    topBar.onSearchChanged = [this] { updateSearch(); };
    searchResults.onChosen = [this] { topBar.search.clear(); updateSearch(); };

    store.addChangeListener (this);
    cloudStore.addChangeListener (this);
    setWantsKeyboardFocus (true);

    navigate ({ cloudStore.signedIn() ? Route::Setlists : Route::SignIn, {} }, false);

    startTimerHz (30);
}

MainComponent::~MainComponent()
{
    ctx.store.removeChangeListener (this);
    ctx.cloud.removeChangeListener (this);
}

void MainComponent::navigate (Nav n, bool pushHistory)
{
    if (n.route == Route::Welcome && ! ctx.church().people.isEmpty() && pushHistory)
        n.route = Route::Today;

    if (! isVolunteerRoute (n.route) && ! isCloudRoute (n.route) && n.route != Route::Settings && n.route != Route::Welcome && ! ctx.isLeader())
        n.route = Route::VHome;

    if (isVolunteerRoute (n.route))
        ctx.volunteerMode = true;
    else if (n.route != Route::Welcome && n.route != Route::StudioRecord && n.route != Route::StudioParts && n.route != Route::StudioMD)
        ctx.volunteerMode = false;

    if (pushHistory && page != nullptr)
        history.add (current);
    while (history.size() > 50)
        history.remove (0);

    current = n;
    sidebar.active = n.route;
    tabBar.active = n.route;

    viewport.setViewedComponent (nullptr, false);
    page = createPage (ctx, n);
    page->onContentHeight = [this] (int) { layoutPage(); };
    viewport.setViewedComponent (page.get(), false);

    topBar.search.clear();
    searchResults.setVisible (false);
    resized();
    viewport.setViewPosition (0, 0);
    sidebar.refresh();
    tabBar.refresh();
    topBar.refresh();
    page->setTitle (page->title());
    if (auto* top = getTopLevelComponent())
        top->setTitle ("HarmonieMD · "_u + page->title());
}

void MainComponent::goBack()
{
    if (history.isEmpty())
    {
        navigate ({ ctx.cloud.signedIn() ? Route::Setlists : Route::Explore, {} }, false);
        return;
    }
    auto n = history.getLast();
    history.removeLast();
    navigate (n, false);
}

void MainComponent::layoutPage()
{
    if (page == nullptr)
        return;
    const int vw = viewport.getMaximumVisibleWidth();
    const int vh = viewport.getHeight();
    if (page->scrolls())
    {
        const int w = viewport.getWidth() - (page->getContentHeight() > vh ? viewport.getScrollBarThickness() : 0);
        const int h = juce::jmax (vh, page->getContentHeight());
        if (page->getWidth() != w || page->getHeight() != h)
            page->setSize (w, h);
    }
    else
    {
        page->setSize (juce::jmax (vw, viewport.getWidth()), vh);
    }
}

void MainComponent::resized()
{
    auto r = getLocalBounds();
    const bool full = page != nullptr && page->fullScreen();
    const bool vol = ctx.volunteerMode && ! full;
    const bool leader = ! ctx.volunteerMode && ! full;

    sidebar.setVisible (leader && r.getWidth() >= 900);
    topBar.setVisible (leader && ! isCloudRoute (current.route) && current.route != Route::Settings);
    tabBar.setVisible (vol);

    if (sidebar.isVisible())
        sidebar.setBounds (r.removeFromLeft (224));
    if (topBar.isVisible())
        topBar.setBounds (r.removeFromTop (66));
    if (tabBar.isVisible())
        tabBar.setBounds (r.removeFromBottom (74));

    if (vol && r.getWidth() > 720)
        r = r.withSizeKeepingCentre (720, r.getHeight());

    viewport.setBounds (r);
    layoutPage();

    if (searchResults.isVisible())
    {
        auto sb = topBar.search.getBounds();
        searchResults.setBounds (topBar.getX() + sb.getX() - 30, topBar.getBottom() - 4, sb.getWidth() + 60, searchResults.preferredHeight());
    }
}

void MainComponent::paint (juce::Graphics& g)
{
    g.fillAll (page != nullptr && page->dark() ? theme::dBg : theme::bg);
}

void MainComponent::paintOverChildren (juce::Graphics& g)
{
    // Loading or saving: a thin bar that sweeps along the top of the page area.
    if (ctx.cloud.busy())
    {
        const int x0 = sidebar.isVisible() ? sidebar.getRight() : 0, w = getWidth() - x0;
        const float phase = (float) std::fmod (juce::Time::getMillisecondCounterHiRes() / 1100.0, 1.0);
        const float bw = (float) w * 0.3f;
        g.setColour (theme::green.withAlpha (0.14f));
        g.fillRect (x0, 0, w, 3);
        g.setColour (theme::green);
        g.saveState();
        g.reduceClipRegion (x0, 0, w, 3);
        g.fillRect ((float) x0 - bw + phase * ((float) w + bw), 0.0f, bw, 3.0f);
        g.restoreState();
    }
    if (toastText.isEmpty())
        return;
    const auto font = sans (16.0f, Weight::Semibold);
    const int w = juce::jmin (getWidth() - 40, Canvas::measure (toastText, font) + 48);
    juce::Rectangle<float> r ((float) (getWidth() - w) / 2.0f, (float) getHeight() - (tabBar.isVisible() ? 140.0f : 84.0f), (float) w, 48.0f);
    g.setColour (ink.withAlpha (0.95f));
    g.fillRoundedRectangle (r, 10.0f);
    g.setColour (juce::Colours::white);
    g.setFont (font);
    g.drawText (toastText, r.toNearestInt(), juce::Justification::centred, true);
}

bool MainComponent::keyPressed (const juce::KeyPress& k)
{
    if (k == juce::KeyPress (juce::KeyPress::escapeKey) && page != nullptr && page->fullScreen())
    {
        goBack();
        return true;
    }
    if (k == juce::KeyPress ('f', juce::ModifierKeys::commandModifier, 0) && topBar.isVisible())
    {
        topBar.search.grabKeyboardFocus();
        return true;
    }
    return false;
}

void MainComponent::updateSearch()
{
    searchResults.setQuery (topBar.search.getText());
    const bool show = searchResults.preferredHeight() > 0 && topBar.isVisible();
    searchResults.setVisible (show);
    if (show)
    {
        searchResults.toFront (false);
        resized();
        searchResults.refresh();
    }
}

void MainComponent::changeListenerCallback (juce::ChangeBroadcaster*)
{
    if (page != nullptr)
        page->dataChanged();
    sidebar.refresh();
    topBar.refresh();
    tabBar.refresh();
}

void MainComponent::showToast (const juce::String& s)
{
    toastText = s;
    toastUntil = juce::Time::getMillisecondCounter() + 3200;
    repaint();
}

void MainComponent::timerCallback()
{
    if (ctx.cloud.busy() || wasBusy)
        repaint (0, 0, getWidth(), 4);
    wasBusy = ctx.cloud.busy();
    if (toastText.isNotEmpty() && juce::Time::getMillisecondCounter() > toastUntil)
    {
        toastText = {};
        repaint();
    }
}
} // namespace hmd
