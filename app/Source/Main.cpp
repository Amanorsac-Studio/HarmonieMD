#include "UI/MainComponent.h"
#include "UI/ChoirSheetImage.h"

namespace hmd
{
/** Renders every page to PNG files. Used for design review and CI:
    HarmonieMD --screenshots <folder> [--today YYYY-MM-DD] */
class ScreenshotRunner : private juce::Timer
{
public:
    ScreenshotRunner (MainComponent& m, juce::File dir) : main (m), folder (std::move (dir))
    {
        folder.createDirectory();
        const int dw = 1440, dh = 900;
        shots = {
            { "01-sign-in", { Route::SignIn, {} }, dw, dh, "" },
            { "02-explore-guest", { Route::Explore, {} }, dw, dh, "" },
            { "03-setlists", { Route::Setlists, {} }, dw, dh, "demo" },
            { "04-setlist", { Route::Setlist, "l1" }, dw, dh, "demo" },
            { "19-setlist-team", { Route::Setlist, "l1" }, dw, 1500, "demo" },
            { "05-songs", { Route::TeamSongs, {} }, dw, dh, "demo" },
            { "06-studio", { Route::CloudStudio, "s1|l1" }, dw, dh, "demo" },
            { "07-studio-chart", { Route::CloudStudio, "s1|l1|chart" }, dw, dh, "demo" },
            { "08-explore", { Route::Explore, {} }, dw, dh, "demo" },
            { "09-audio-settings", { Route::Settings, {}, 2 }, dw, dh, "demo" },
            { "20-about", { Route::Settings, {}, 4 }, dw, dh, "demo" },
            { "11-studio-mixer", { Route::CloudStudio, "s1|l1|mixer" }, dw, dh, "demo" },
            { "12-team", { Route::TeamPage, {} }, dw, dh, "demo" },
            { "13-notices", { Route::Notices, {} }, dw, dh, "demo" },
            { "14-song", { Route::CloudSong, "s1" }, dw, 1500, "demo" },
            { "15-choir-notes", { Route::ChoirNotes, "s1" }, dw, dh, "demo" },
            { "16-harmony-editor", { Route::CloudStudio, "s1|l1|notes" }, dw, dh, "demo" },
            { "17-choir-notes-list", { Route::ChoirNotesList, {} }, dw, dh, "demo" },
            { "18-choir-view", { Route::CloudStudio, "s1|l1|choir" }, dw, dh, "demo" },
            { "10-sign-in-small", { Route::SignIn, {} }, 820, 760, "demo" },
        };
        startTimer (50);
    }

    std::function<void()> onDone;

private:
    struct Shot { juce::String name; Nav nav; int w, h; juce::String user; };

    void timerCallback() override
    {
        stopTimer();
        if (index > 0)
            capture (shots[(size_t) index - 1]);
        if (index >= (int) shots.size())
        {
            // The in-app dialogs, to check how they look.
            if (juce::SystemStats::getEnvironmentVariable ("HMD_DIALOG_TEST", {}) == "1" && dialogStep < 2)
            {
                main.setSize (1440, 900);
                if (dialogStep == 0)
                {
                    main.navigate ({ Route::Setlist, "l1" }, false);
                    ui::askText ("New item", "Length in minutes (5) or minutes:seconds (5:30). Separate cues with a comma.",
                                 { "Title", "Who", "Length", "Notes for the team" }, { "Offering", "Pastor James", "5", "" }, "Save", [] (juce::StringArray) {});
                }
                else
                {
                    capture ({ "20-dialog-form", {}, 1440, 900, "demo" });
                    for (int i = main.getNumChildComponents(); --i >= 0;)
                        if (main.getChildComponent (i)->getTitle() == "New item") delete main.getChildComponent (i);
                    ui::confirm ("Delete Sunday Service?", "The setlist and its roster are removed for everyone. The songs stay in the library.", "Delete", [] {});
                }
                ++dialogStep;
                startTimer (500);
                return;
            }
            if (dialogStep == 2) { capture ({ "21-dialog-confirm", {}, 1440, 900, "demo" }); ++dialogStep; }
            // Drag-and-drop self-check: drag the 4th row of the service order up to 2nd place with real mouse events.
            if (juce::SystemStats::getEnvironmentVariable ("HMD_DRAG_TEST", {}) == "1" && ! dragTested)
            {
                dragTested = true;
                main.setSize (1440, 900);
                main.navigate ({ Route::Setlist, "l1" }, false);
                juce::Timer::callAfterDelay (500, [this]
                {
                    auto& cloud = main.context().cloud;
                    auto titles = [&cloud] { juce::StringArray t; for (auto& it : cloud.serviceOrder ("l1")) t.add (it.title); return t.joinIntoString (" | "); };
                    std::cout << "before drag: " << titles() << std::endl;
                    juce::Array<DragGrip*> grips;
                    for (auto* ch : main.currentPage()->getChildren())
                        if (auto* g = dynamic_cast<DragGrip*> (ch)) if (g->isVisible()) grips.add (g);
                    std::cout << "drag handles on the page: " << grips.size() << std::endl;
                    if (grips.size() > 3 && grips[3]->list != nullptr)
                    {
                        auto* g = grips[3];
                        auto src = juce::Desktop::getInstance().getMainMouseSource();
                        const auto targetY = (float) (g->list->rows[1].getY() + 4 - g->getY());
                        auto ev = [&] (float y, bool dragged)
                        {
                            return juce::MouseEvent (src, juce::Point<float> (10.0f, y), juce::ModifierKeys (juce::ModifierKeys::leftButtonModifier), 1.0f, 0.0f, 0.0f, 0.0f, 0.0f, g, g,
                                                     juce::Time::getCurrentTime(), juce::Point<float> (10.0f, 10.0f), juce::Time::getCurrentTime(), 1, dragged);
                        };
                        g->mouseDrag (ev (targetY, true));
                        std::cout << "while dragging: row " << g->list->dragging << " would land in slot " << g->list->target << std::endl;
                        capture ({ "19-dragging", {}, 1440, 900, "demo" });
                        g->mouseUp (ev (targetY, true));
                    }
                    std::cout << "after drag:  " << titles() << std::endl;
                    startTimer (400);
                });
                return;
            }
            // Also write the choir-notes phone pictures for the demo song, to check their layout.
            if (auto dir = juce::SystemStats::getEnvironmentVariable ("HMD_SHEET_OUT", {}); dir.isNotEmpty())
                if (auto* s = main.context().cloud.song ("s1"))
                    saveChoirSheetImages (*s, s->choirNotes, juce::File (dir));
            if (onDone) onDone();
            return;
        }
        auto& s = shots[(size_t) index++];
        auto& ctx = main.context();
        if (s.user == "demo" && ! ctx.cloud.signedIn())
            ctx.cloud.loadDemo();
        ctx.church().currentUserId = "p_jordan";
        if (s.nav.route == Route::VAssignment && s.nav.index == -2)
        {
            // Marcus's slot on that service.
            if (auto* sv = ctx.church().service (s.nav.id))
                for (int i = 0; i < sv->slots.size(); ++i)
                    if (sv->slots[i].personId == s.user) s.nav.index = i;
        }
        if (auto* top = main.getTopLevelComponent())
            top->setSize (s.w, s.h);
        main.setSize (s.w, s.h);
        main.navigate (s.nav, false);
        startTimer (s.nav.route == Route::CloudStudio || s.nav.route == Route::Explore ? 2500 : 400);
    }

    void capture (const Shot& s)
    {
        auto img = main.createComponentSnapshot (main.getLocalBounds(), true, 1.0f);
        auto file = folder.getChildFile (s.name + ".png");
        file.deleteFile();
        juce::FileOutputStream out (file);
        juce::PNGImageFormat png;
        png.writeImageToStream (img, out);
        std::cout << "Saved " << file.getFullPathName() << std::endl;
    }

    MainComponent& main;
    juce::File folder;
    std::vector<Shot> shots;
    int index = 0;
    bool dragTested = false;
    int dialogStep = 0;
};
} // namespace hmd

class HarmonieApplication : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override    { return JUCE_APPLICATION_NAME_STRING; }
    const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
    bool moreThanOneInstanceAllowed() override          { return false; }

    void initialise (const juce::String& commandLine) override
    {
        auto args = juce::StringArray::fromTokens (commandLine, true);
        args.trim();
        const int shotIdx = args.indexOf ("--screenshots");
        const int todayIdx = args.indexOf ("--today");
        const int dataIdx = args.indexOf ("--data");

        lookAndFeel = std::make_unique<hmd::theme::LookAndFeel>();
        juce::LookAndFeel::setDefaultLookAndFeel (lookAndFeel.get());

        if (dataIdx < 0 && shotIdx < 0)
            hmd::Store::migrateLegacyData();
        juce::File dataFile = hmd::Store::defaultFile();
        if (dataIdx >= 0)
            dataFile = juce::File::getCurrentWorkingDirectory().getChildFile (args[dataIdx + 1].unquoted());
        hmd::Date today = hmd::Date::today();
        if (todayIdx >= 0)
            today = hmd::Date::fromKey (args[todayIdx + 1]);

        if (shotIdx >= 0)
        {
            // Screenshots always use a fresh example church in a temporary file.
            dataFile = juce::File::createTempFile (".json");
            store = std::make_unique<hmd::Store> (dataFile);
            store->replace (hmd::makeExampleChurch (today));
        }
        else
        {
            store = std::make_unique<hmd::Store> (dataFile);
            juce::String error;
            if (store->exists() && ! store->load (error))
            {
                // Keep the unreadable file; never overwrite someone's data.
                dataFile.copyFileTo (dataFile.withFileExtension ("unreadable.json"));
                juce::AlertWindow::showMessageBoxAsync (juce::MessageBoxIconType::WarningIcon, "Couldn't open your church file",
                                                        error + "\nA copy was kept next to it as church.unreadable.json.");
            }
        }

        // The worship-team data shared with the web app. Kept next to the church file.
        cloud = std::make_unique<hmd::cloud::CloudStore> (shotIdx >= 0 ? juce::File::createTempFile ("cloud") : dataFile.getParentDirectory());
        if (shotIdx < 0)
            cloud->restore();

        audio = std::make_unique<hmd::AudioEngine>();
        if (shotIdx < 0)
        {
            audio->initialise (store->data().settings.audioDeviceState);
            audio->setLatencyMs (store->data().settings.latencyMs);
            audio->setSoftwareMonitoring (store->data().settings.softwareMonitoring);
        }

        window = std::make_unique<MainWindow> (getApplicationName(), *store, *audio, *cloud);
        window->main->context().today = today;

        if (shotIdx >= 0)
        {
            const auto dir = juce::File::getCurrentWorkingDirectory().getChildFile (args[shotIdx + 1].unquoted());
            screenshots = std::make_unique<hmd::ScreenshotRunner> (*window->main, dir);
            screenshots->onDone = [] { juce::JUCEApplication::quit(); };
        }
    }

    void shutdown() override
    {
        if (store != nullptr && audio != nullptr && screenshots == nullptr)
        {
            store->data().settings.audioDeviceState = audio->saveState();
            store->save();
        }
        screenshots = nullptr;
        window = nullptr;
        audio = nullptr;
        cloud = nullptr;
        store = nullptr;
        juce::LookAndFeel::setDefaultLookAndFeel (nullptr);
        lookAndFeel = nullptr;
    }

    void systemRequestedQuit() override { quit(); }

private:
    class MainWindow : public juce::DocumentWindow
    {
    public:
        MainWindow (const juce::String& name, hmd::Store& store, hmd::AudioEngine& audio, hmd::cloud::CloudStore& cloud)
            : DocumentWindow (name, hmd::theme::bg, DocumentWindow::allButtons)
        {
            setUsingNativeTitleBar (true);
            main = new hmd::MainComponent (store, audio, cloud);
            setContentOwned (main, false);
            setResizable (true, true);
            setResizeLimits (420, 640, 4000, 3000);
            centreWithSize (1440, 900);
            setVisible (true);
        }

        void closeButtonPressed() override { juce::JUCEApplication::getInstance()->systemRequestedQuit(); }

        hmd::MainComponent* main = nullptr;
    };

    std::unique_ptr<hmd::theme::LookAndFeel> lookAndFeel;
    std::unique_ptr<hmd::Store> store;
    std::unique_ptr<hmd::AudioEngine> audio;
    std::unique_ptr<hmd::cloud::CloudStore> cloud;
    std::unique_ptr<MainWindow> window;
    std::unique_ptr<hmd::ScreenshotRunner> screenshots;
};

START_JUCE_APPLICATION (HarmonieApplication)
