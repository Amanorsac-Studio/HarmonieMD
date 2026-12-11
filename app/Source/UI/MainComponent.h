#pragma once

#include "Pages/Common.h"

namespace hmd
{
/** Leader sidebar. */
class Sidebar : public Page
{
public:
    explicit Sidebar (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Navigation"; }
    bool scrolls() const override { return false; }
    void render (Canvas&) override;
    void paint (juce::Graphics& g) override;
    Route active = Route::Today;
};

/** Volunteer bottom tabs. */
class TabBar : public Page
{
public:
    explicit TabBar (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Tabs"; }
    bool scrolls() const override { return false; }
    void render (Canvas&) override;
    Route active = Route::VHome;
};

/** Search results that drop down under the search box. */
class SearchResults : public Page
{
public:
    explicit SearchResults (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Search results"; }
    bool scrolls() const override { return false; }
    void render (Canvas&) override;
    void paint (juce::Graphics&) override;
    void setQuery (const juce::String& q);
    int preferredHeight() const;
    std::function<void()> onChosen;

private:
    struct Result { juce::String label, detail; Icon icon; Nav nav; };
    juce::Array<Result> results;
};

/** Top bar for leader pages. */
class TopBar : public Page
{
public:
    explicit TopBar (AppContext& c);
    juce::String title() const override { return "Top bar"; }
    bool scrolls() const override { return false; }
    void render (Canvas&) override;
    void paint (juce::Graphics&) override;
    juce::TextEditor search;
    std::function<void()> onSearchChanged;
};

class MainComponent : public juce::Component,
                      private juce::ChangeListener,
                      private juce::Timer
{
public:
    MainComponent (Store&, AudioEngine&, cloud::CloudStore&);
    ~MainComponent() override;

    void navigate (Nav, bool pushHistory = true);
    void goBack();
    AppContext& context() { return ctx; }
    Page* currentPage() { return page.get(); }

    void resized() override;
    void paint (juce::Graphics&) override;
    void paintOverChildren (juce::Graphics&) override;
    bool keyPressed (const juce::KeyPress&) override;

private:
    void changeListenerCallback (juce::ChangeBroadcaster*) override;
    void timerCallback() override;
    void showToast (const juce::String&);
    void layoutPage();
    void updateSearch();

    AppContext ctx;
    Sidebar sidebar { ctx };
    TabBar tabBar { ctx };
    TopBar topBar { ctx };
    SearchResults searchResults { ctx };
    juce::Viewport viewport;
    std::unique_ptr<Page> page;
    Nav current;
    juce::Array<Nav> history;

    juce::String toastText;
    juce::uint32 toastUntil = 0;
    bool wasBusy = false;
};
} // namespace hmd
