#include "UI/MainComponent.h"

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
        auto& ch = main.context().church();
        const auto* sunday = nextService (ch, main.context().today);
        const auto sid = sunday ? sunday->id : juce::String();
        int soundSlot = -1, songItem = -1;
        if (sunday != nullptr)
        {
            for (int i = 0; i < sunday->slots.size(); ++i) if (sunday->slots[i].positionId == "pr_sound") { soundSlot = i; break; }
            for (int i = 0; i < sunday->order.size(); ++i) if (sunday->order[i].kind == OrderItem::Kind::Song) { songItem = i; break; }
        }
        int marcusSlot = -1;
        if (sunday != nullptr)
            for (int i = 0; i < sunday->slots.size(); ++i) if (sunday->slots[i].personId == "p_marcus") marcusSlot = i;
        auto nextWeek = servicesBetween (ch, main.context().today.plusDays (7), main.context().today.plusDays (14), "Weekend");

        const int dw = 1440, dh = 900, pw = 430, ph = 932;
        shots = {
            { "01-today", { Route::Today }, dw, dh, "p_jordan" },
            { "02-plans", { Route::Plans }, dw, dh, "p_jordan" },
            { "03-calendar", { Route::Calendar }, dw, dh, "p_jordan" },
            { "04-service-plan", { Route::ServicePlan, sid }, dw, dh, "p_jordan" },
            { "05-service-plan-teams", { Route::ServicePlan, sid, 1 }, dw, dh, "p_jordan" },
            { "06-scheduling", { Route::Scheduling, sid, soundSlot }, dw, dh, "p_jordan" },
            { "07-teams", { Route::Teams }, dw, dh, "p_jordan" },
            { "08-team-workspace", { Route::TeamWorkspace, "t_prod" }, dw, dh, "p_jordan" },
            { "09-people", { Route::People }, dw, dh, "p_jordan" },
            { "10-person-profile", { Route::PersonProfile, "p_marcus" }, dw, dh, "p_jordan" },
            { "11-songs", { Route::Songs, "s_atn" }, dw, dh, "p_jordan" },
            { "12-song-detail", { Route::SongDetail, "s_atn" }, dw, dh, "p_jordan" },
            { "13-messages", { Route::Messages, "th_worship" }, dw, dh, "p_jordan" },
            { "14-templates", { Route::Templates }, dw, dh, "p_jordan" },
            { "15-run-view", { Route::RunView, sid }, dw, dh, "p_jordan" },
            { "16-reports", { Route::Reports }, dw, dh, "p_jordan" },
            { "17-settings", { Route::Settings, {}, 1 }, dw, dh, "p_jordan" },
            { "18-studio-record", { Route::StudioRecord, "s_atn" }, dw, dh, "p_jordan" },
            { "19-studio-parts", { Route::StudioParts, "s_rog" }, dw, dh, "p_dana" },
            { "20-studio-md", { Route::StudioMD, sid }, dw, dh, "p_leah" },
            { "21-v-home", { Route::VHome }, pw, ph, "p_marcus" },
            { "22-v-schedule", { Route::VSchedule }, pw, ph, "p_marcus" },
            { "23-v-assignment", { Route::VAssignment, nextWeek.isEmpty() ? sid : nextWeek[0]->id, -2 }, pw, ph, "p_marcus" },
            { "24-v-availability", { Route::VAvailability }, pw, ph, "p_marcus" },
            { "25-v-rehearse", { Route::VRehearse, sid }, pw, ph, "p_marcus" },
            { "26-v-inbox", { Route::VInbox }, pw, ph, "p_marcus" },
            { "27-v-me", { Route::VMe }, pw, ph, "p_marcus" },
            { "28-v-chart-reader", { Route::VChartReader, sid, songItem }, 1194, 834, "p_marcus" },
            { "29-welcome", { Route::Welcome }, dw, dh, "p_jordan" },
        };
        juce::ignoreUnused (marcusSlot);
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
            if (onDone) onDone();
            return;
        }
        auto& s = shots[(size_t) index++];
        auto& ctx = main.context();
        ctx.church().currentUserId = s.user;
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
        startTimer (350);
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

        audio = std::make_unique<hmd::AudioEngine>();
        if (shotIdx < 0)
        {
            audio->initialise (store->data().settings.audioDeviceState);
            audio->setLatencyMs (store->data().settings.latencyMs);
            audio->setSoftwareMonitoring (store->data().settings.softwareMonitoring);
        }

        window = std::make_unique<MainWindow> (getApplicationName(), *store, *audio);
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
        store = nullptr;
        juce::LookAndFeel::setDefaultLookAndFeel (nullptr);
        lookAndFeel = nullptr;
    }

    void systemRequestedQuit() override { quit(); }

private:
    class MainWindow : public juce::DocumentWindow
    {
    public:
        MainWindow (const juce::String& name, hmd::Store& store, hmd::AudioEngine& audio)
            : DocumentWindow (name, hmd::theme::bg, DocumentWindow::allButtons)
        {
            setUsingNativeTitleBar (true);
            main = new hmd::MainComponent (store, audio);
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
    std::unique_ptr<MainWindow> window;
    std::unique_ptr<hmd::ScreenshotRunner> screenshots;
};

START_JUCE_APPLICATION (HarmonieApplication)
