#include "PageList.h"

namespace hmd
{
using namespace ui;

namespace
{
    /** The song a Studio page opens with: the requested one, else the first song of the next service. */
    juce::String defaultSong (AppContext& ctx, const juce::String& requested)
    {
        auto& ch = ctx.church();
        if (ch.song (requested) != nullptr)
            return requested;
        if (auto* s = nextService (ch, ctx.today))
            for (auto& it : s->order)
                if (it.kind == OrderItem::Kind::Song && ch.song (it.songId) != nullptr)
                    return it.songId;
        return ch.songs.isEmpty() ? juce::String() : ch.songs[0].id;
    }

    void chooseSong (AppContext& ctx, std::function<void (juce::String)> onPick)
    {
        juce::StringArray names, ids;
        for (auto& s : ctx.church().songs) { names.add (s.title); ids.add (s.id); }
        choose (names, [onPick, ids] (int i) { onPick (ids[i]); });
    }

    void transportTime (Canvas& c, AppContext& ctx, Rectangle<int> r, bool dark)
    {
        auto& e = ctx.audio;
        c.fill (r.toFloat(), dark ? dRaised : ink, 10.0f);
        const bool countIn = e.isPlaying() && e.inCountIn();
        const auto [bar, beat] = e.barBeat();
        c.text (countIn ? juce::String ("Count-in") : studio::timeText (e.positionSeconds(), true), { r.getX(), r.getY() + 6, r.getWidth(), 26 },
                sans (22.0f, Weight::Bold), juce::Colours::white, juce::Justification::centred);
        c.text ("bar " + juce::String (bar) + " · beat "_u + juce::String (beat), { r.getX(), r.getY() + 32, r.getWidth(), 18 },
                sans (12.5f), juce::Colour (0xFFC9D1CC), juce::Justification::centred);
    }
} // namespace

// ===========================================================================
// Studio · Record
// ===========================================================================
class StudioRecordPage : public Page, private juce::Timer
{
public:
    StudioRecordPage (AppContext& c, const juce::String& id) : Page (c), songId (defaultSong (c, id))
    {
        reload (false);
        startTimerHz (20);
    }

    ~StudioRecordPage() override
    {
        if (ctx.audio.isRecording())
            ctx.audio.stopRecording();
        ctx.audio.onTakeFinished = nullptr;
    }

    juce::String title() const override { return "Studio · Record"_u; }
    bool scrolls() const override { return false; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto& e = ctx.audio;
        auto* song = ch.song (songId);
        const int W = c.width();
        if (song == nullptr)
        {
            c.text ("Add a song to the library to start recording.", { 40, 40, W - 80, 30 }, sans (18.0f), muted);
            return;
        }
        const auto& a = song->arrangements.isEmpty() ? Arrangement() : song->arrangements[0];

        // Header and transport
        c.fill (Rectangle<int> (0, 0, W, 84), bg);
        c.hline (83, 0, W, line);
        eyebrow (c, "Studio · "_u + prettyChord (a.key) + " · "_u + juce::String (a.bpm) + " bpm · "_u + a.timeSig, 28, 14, 400);
        const int tw = Canvas::measure (song->title, serif (24.0f)) + 34;
        c.text (song->title, { 28, 34, tw, 36 }, serif (24.0f), ink);
        c.icon (Icon::ChevronDown, { (float) 28 + tw - 26.0f, 44.0f, 18.0f, 18.0f }, muted);
        c.hit ({ 24, 32, tw + 8, 40 }, "Choose song: " + song->title, [this]
        {
            chooseSong (ctx, [this] (juce::String id) { songId = id; reload (false); refresh(); });
        }, false, 8.0f);

        int x = W - 28;
        const auto countLabel = "Count-in: "_u + (e.countInBarsValue() == 0 ? juce::String ("off") : plural (e.countInBarsValue(), "bar"));
        const int cw = Canvas::buttonWidth (countLabel) - 8;
        x -= cw;
        c.button ({ x, 22, cw, 40 }, countLabel, BtnStyle::Chip, [this] { ctx.audio.setCountInBars ((ctx.audio.countInBarsValue() + 1) % 3); refresh(); });
        const auto clickLabel = e.clickEnabled() ? juce::String ("Click: on") : juce::String ("Click: off");
        const int kw = Canvas::buttonWidth (clickLabel, Icon::Metronome) - 8;
        x -= kw + 8;
        c.button ({ x, 22, kw, 40 }, clickLabel, e.clickEnabled() ? BtnStyle::ChipOn : BtnStyle::Chip, [this]
        {
            ctx.audio.setClick (! ctx.audio.clickEnabled(), ctx.audio.clickBpm(), ctx.audio.beatsPerBar());
            refresh();
        }, Icon::Metronome);
        x -= 140 + 14;
        transportTime (c, ctx, { x, 16, 140, 54 }, false);
        x -= 14 + 52;
        const bool rec = e.isRecording();
        c.button ({ x, 18, 50, 50 }, {}, rec ? BtnStyle::Danger : BtnStyle::Secondary, [this] { toggleRecord(); }, rec ? Icon::Stop : Icon::Record, true,
                  rec ? "Stop recording" : "Record a take");
        if (c.painting() && ! rec)
            c.icon (Icon::Record, { (float) x + 15.0f, 33.0f, 20.0f, 20.0f }, red);
        x -= 58;
        c.button ({ x, 18, 50, 50 }, {}, BtnStyle::Primary, [this] { ctx.audio.togglePlay(); refresh(); }, e.isPlaying() ? Icon::Pause : Icon::Play, true,
                  e.isPlaying() ? "Pause" : "Play");
        x -= 58;
        c.button ({ x, 18, 50, 50 }, {}, BtnStyle::Secondary, [this] { ctx.audio.setPositionSeconds (0); refresh(); }, Icon::SkipBack, true, "Back to start");

        // Tracks
        const int top = 84;
        const int footH = 86;
        const int headW = 270;
        const int n = e.numTracks();
        const double total = juce::jmax (e.lengthSeconds(), e.positionSeconds() + 8.0, 30.0);
        const int laneX = headW, laneW = W - headW;

        // Ruler
        c.fill (Rectangle<int> (0, top, W, 30), surface2);
        c.hline (top + 29, 0, W, line);
        c.text (plural (n, "track"), { 16, top, headW - 20, 30 }, sans (12.0f, Weight::Bold), muted);
        const double barLen = studio::barSeconds (a);
        const int barsTotal = (int) (total / barLen);
        const int stepBars = juce::jmax (1, barsTotal / 12);
        for (int b = 0; b <= barsTotal; b += stepBars)
        {
            const int bxp = laneX + (int) (b * barLen / total * laneW);
            c.vline (bxp, top + 18, top + 29, line);
            c.text (juce::String (b + 1), { bxp + 4, top, 40, 30 }, sans (12.0f), muted);
        }
        c.hit ({ laneX, top, laneW, 30 }, "Timeline ruler", {}, false);

        const int avail = c.height() - top - 30 - footH;
        const int rowH = juce::jlimit (56, 96, n > 0 ? avail / n : 80);
        int y = top + 30;
        for (int i = 0; i < n; ++i)
        {
            const auto info = e.trackInfo (i);
            Rectangle<int> head (0, y, headW, rowH), lane (laneX, y, laneW, rowH);
            c.fill (head, info.isTake ? juce::Colour (0xFFFDF3F1) : surface);
            c.fill (lane, juce::Colours::white);
            c.hline (y + rowH - 1, 0, W, line);
            c.vline (headW, y, y + rowH, line);
            c.fill (juce::Rectangle<float> (16.0f, (float) y + 16.0f, 10.0f, 10.0f), info.colour, 5.0f);
            c.text (info.name, { 34, y + 8, headW - 140, 24 }, sans (15.5f, Weight::Semibold), ink);
            const juce::String kind = info.isTake ? "Take · line up "_u + juce::String (ctx.church().settings.latencyMs, 1) + " ms"
                                                  : studio::isRecorded (ctx, songId, info.name) ? juce::String ("Recorded stem") : juce::String ("Generated from chart");
            c.text (kind, { 34, y + 30, headW - 140, 18 }, sans (12.5f), muted);
            // Mute / solo
            const int bxm = headW - 100;
            c.button ({ bxm, y + 10, 40, 30 }, "M", info.mute ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i, m = info.mute] { ctx.audio.setMute (i, ! m); refresh(); },
                      Icon::None, true, (info.mute ? "Unmute " : "Mute ") + info.name);
            c.button ({ bxm + 46, y + 10, 40, 30 }, "S", info.solo ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i, s = info.solo] { ctx.audio.setSolo (i, ! s); refresh(); },
                      Icon::None, true, (info.solo ? "Unsolo " : "Solo ") + info.name);
            if (info.isTake && rowH >= 70)
            {
                const auto file = info.file;
                c.button ({ 30, y + rowH - 34, headW - 50, 28 }, "Use as a part…"_u, BtnStyle::Link, [this, file] { promote (file); });
            }
            // Clip
            const double start = (double) info.offset / e.sampleRate();
            const double len = (double) info.length / e.sampleRate();
            auto clip = juce::Rectangle<float> (laneX + (float) (start / total * laneW), (float) y + 8.0f, (float) (len / total * laneW), (float) rowH - 16.0f);
            c.fill (clip, info.colour.withAlpha (0.12f), 6.0f);
            c.outline (clip, info.colour.withAlpha (0.45f), 6.0f);
            c.waveform (clip.reduced (4.0f, 2.0f), info.peaks, info.colour.withAlpha (info.mute ? 0.3f : 0.85f));
            c.hit (lane, info.name + " lane: click to move the playhead", [this, laneX, laneW, total]
            {
                const auto mouse = getMouseXYRelative();
                ctx.audio.setPositionSeconds (juce::jlimit (0.0, total, (mouse.x - laneX) / (double) laneW * total));
                refresh();
            });
            y += rowH;
        }

        // Live take while recording
        if (e.isRecording())
        {
            Rectangle<int> head (0, y, headW, rowH);
            c.fill (head, juce::Colour (0xFFFDF3F1));
            c.fill (Rectangle<int> (laneX, y, laneW, rowH), juce::Colours::white);
            c.text ("Recording…"_u, { 34, y + 8, headW - 60, 24 }, sans (15.5f, Weight::Semibold), redText);
            c.fill (juce::Rectangle<float> (16.0f, (float) y + 16.0f, 10.0f, 10.0f), red, 5.0f);
            const double s0 = recordStartedAt;
            const double s1 = e.positionSeconds();
            c.fill (juce::Rectangle<float> (laneX + (float) (s0 / total * laneW), (float) y + 8.0f, (float) juce::jmax (2.0, (s1 - s0) / total * laneW), (float) rowH - 16.0f),
                    red.withAlpha (0.2f), 6.0f);
            y += rowH;
        }

        // Playhead
        const int px = laneX + (int) (e.positionSeconds() / total * laneW);
        c.fill (Rectangle<int> (px - 1, top, 2, y - top), red);

        // Footer
        const int fy = c.height() - footH;
        c.fill (Rectangle<int> (0, fy, W, footH), surface);
        c.hline (fy, 0, W, line);
        eyebrow (c, "Input", 28, fy + 18, 200);
        c.text (e.hasInput() ? juce::String ("Input 1 · mono"_u) : juce::String ("No input. Choose one in Settings › Audio"_u), { 28, fy + 38, 300, 22 }, sans (15.0f), e.hasInput() ? ink : amberText);
        eyebrow (c, "Level", 340, fy + 18, 100);
        const float lvl = e.inputLevel();
        c.progress ({ 340.0f, (float) fy + 46.0f, 170.0f, 10.0f }, juce::jlimit (0.0f, 1.0f, lvl * 1.4f), lvl > 0.9f ? red : dGreen);
        const auto& st = ctx.church().settings;
        eyebrow (c, "Latency", 540, fy + 18, 200);
        c.text (st.latencyCalibrated ? juce::String (juce::CharPointer_UTF8 ("\xe2\x9c\x93 ")) + juce::String (st.latencyMs, 1) + " ms · takes line up"
                                     : juce::String ("Not measured"), { 540, fy + 38, 220, 22 }, sans (15.0f, Weight::Semibold), st.latencyCalibrated ? okText : amberText);
        if (! st.latencyCalibrated)
            c.button ({ 700, fy + 34, 110, 30 }, "Measure", BtnStyle::Link, [this] { ctx.go (Route::Settings, {}, 2); });
        Rectangle<int> tip (830, fy + 16, W - 830 - 28, 54);
        if (tip.getWidth() > 200)
        {
            c.fill (tip.toFloat(), sunken, 10.0f);
            c.paragraph ("Listening through the computer adds delay. For zero-latency monitoring, use your interface's direct monitor.",
                         tip.getX() + 14, tip.getY() + 8, tip.getWidth() - 28, sans (14.0f), inkSoft, 2);
        }
    }

private:
    void reload (bool force)
    {
        if (auto* s = ctx.church().song (songId))
            studio::load (ctx, *s, 0, true, force);
        ctx.audio.setLatencyMs (ctx.church().settings.latencyMs);
    }

    void toggleRecord()
    {
        auto& e = ctx.audio;
        if (e.isRecording())
        {
            e.stopRecording();
            e.stop();
            refresh();
            return;
        }
        auto file = studio::nextTakeFile (ctx, songId);
        e.onTakeFinished = [this, safe = juce::Component::SafePointer<StudioRecordPage> (this)] (juce::File f, juce::int64 offset)
        {
            f.withFileExtension ("offset").replaceWithText (juce::String (offset));
            if (safe == nullptr) return;
            reload (true);
            ctx.say (f.getFileNameWithoutExtension() + " saved");
            refresh();
        };
        juce::String error;
        recordStartedAt = e.positionSeconds();
        if (! e.startRecording (file, error))
            ctx.say (error);
        refresh();
    }

    void promote (const juce::File& take)
    {
        auto* s = ctx.church().song (songId);
        if (s == nullptr) return;
        auto parts = s->stems;
        if (parts.isEmpty()) parts = { "Piano", "Vocals" };
        choose (parts, [this, take, parts] (int i)
        {
            if (studio::promoteTake (ctx, take, songId, parts[i]))
            {
                ctx.say (take.getFileNameWithoutExtension() + " is now the " + parts[i] + " part");
                reload (true);
                refresh();
            }
        });
    }

    void timerCallback() override
    {
        if (ctx.audio.isPlaying() || ctx.audio.isRecording() || ctx.audio.inputLevel() > 0.001f)
            repaint();
    }

    juce::String songId;
    double recordStartedAt = 0.0;
};

// ===========================================================================
// Studio · Part practice
// ===========================================================================
class StudioPartsPage : public Page, private juce::Timer
{
public:
    StudioPartsPage (AppContext& c, const juce::String& id) : Page (c), songId (defaultSong (c, id))
    {
        load();
        startTimerHz (15);
    }

    juce::String title() const override { return "Studio · Part practice"_u; }
    bool scrolls() const override { return true; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto& e = ctx.audio;
        auto* song = ch.song (songId);
        const int W = c.width() - 64;
        const int x0 = 32;
        if (song == nullptr)
        {
            c.text ("Add a song to the library to practise.", { 40, 40, W, 30 }, sans (18.0f), muted);
            return;
        }
        const auto& a = song->arrangements.isEmpty() ? Arrangement() : song->arrangements[0];
        int y = 26;
        eyebrow (c, "Studio · Part practice"_u, x0, y, 400);
        const int tw = Canvas::measure (song->title, serif (36.0f)) + 34;
        c.text (song->title, { x0, y + 18, tw, 46 }, serif (36.0f), ink);
        c.icon (Icon::ChevronDown, { (float) x0 + tw - 26.0f, (float) y + 34.0f, 18.0f, 18.0f }, muted);
        c.hit ({ x0 - 4, y + 18, tw + 8, 46 }, "Choose song: " + song->title, [this]
        {
            chooseSong (ctx, [this] (juce::String id) { songId = id; myPart = {}; load(); refresh(); });
        }, false, 8.0f);
        c.text (a.name + " · "_u + prettyChord (a.key) + " · "_u + juce::String (a.bpm) + " bpm · "_u + a.timeSig, { x0, y + 66, W - 420, 22 }, sans (15.5f), muted);

        // My part
        const auto partLabel = myPart.isEmpty() ? juce::String ("Choose my part") : "My part: " + myPart;
        const int pw = Canvas::buttonWidth (partLabel, Icon::ChevronDown);
        c.button ({ x0 + W - pw, y + 24, pw, 42 }, partLabel, BtnStyle::Secondary, [this]
        {
            auto* s = ctx.church().song (songId);
            if (s == nullptr) return;
            auto parts = s->stems;
            if (parts.isEmpty()) parts = { "Piano", "Vocals" };
            choose (parts, [this, parts] (int i) { myPart = parts[i]; applyMyPart(); refresh(); }, parts.indexOf (myPart));
        }, Icon::ChevronDown);
        y += 108;

        // Transport and sections
        const auto secs = studio::sections (a);
        Rectangle<int> tr (x0, y, W, 160);
        c.card (tr);
        c.button ({ x0 + 18, y + 18, 54, 54 }, {}, BtnStyle::Primary, [this] { ctx.audio.togglePlay(); refresh(); }, e.isPlaying() ? Icon::Pause : Icon::Play, true,
                  e.isPlaying() ? "Pause" : "Play");
        transportTime (c, ctx, { x0 + 84, y + 18, 130, 54 }, false);
        const double len = juce::jmax (1.0, e.lengthSeconds());
        int sx = x0 + 232;
        const int sw = W - (sx - x0) - 18;
        const auto [ls, le] = e.loopRange();
        double tot = 0;
        for (auto& s : secs) tot = juce::jmax (tot, s.end);
        if (tot <= 0) tot = len;
        for (int i = 0; i < secs.size(); ++i)
        {
            const auto& s = secs.getReference (i);
            const int bx = sx + (int) (s.start / tot * sw);
            const int bw = juce::jmax (40, (int) ((s.end - s.start) / tot * sw) - 4);
            Rectangle<int> tile (bx, y + 18, bw, 54);
            const bool looping = e.isLooping() && std::abs (ls - s.start) < 0.01 && std::abs (le - s.end) < 0.01;
            const bool here = e.positionSeconds() >= s.start && e.positionSeconds() < s.end;
            c.fill (tile.toFloat(), looping ? greenSoft : here ? surface2 : surface, 8.0f);
            c.outline (tile.toFloat(), looping ? green : line, 8.0f, looping ? 2.0f : 1.0f);
            c.text (s.name, { bx + 10, y + 24, bw - 14, 20 }, sans (14.0f, Weight::Bold), ink);
            c.text (looping ? "Looping " + studio::timeText (s.start) + "–"_u + studio::timeText (s.end) : studio::timeText (s.start),
                    { bx + 10, y + 46, bw - 14, 18 }, sans (12.5f), looping ? okText : muted);
            const double st = s.start, en = s.end;
            c.hit (tile, (looping ? "Stop looping " : "Loop ") + s.name, [this, st, en, looping]
            {
                if (looping) ctx.audio.clearLoop();
                else { ctx.audio.setLoop (st, en); ctx.audio.setPositionSeconds (st); }
                refresh();
            }, false, 8.0f);
        }
        // Progress
        c.progress ({ (float) x0 + 18.0f, (float) y + 92.0f, (float) W - 36.0f, 6.0f }, (float) (e.positionSeconds() / len));
        c.hit ({ x0 + 18, y + 84, W - 36, 22 }, "Position", [this, x0, W, len]
        {
            const auto m = getMouseXYRelative();
            ctx.audio.setPositionSeconds (juce::jlimit (0.0, len, (m.x - x0 - 18) / (double) (W - 36) * len));
            refresh();
        });
        // Options
        int ox = x0 + 18;
        const auto clickLabel = e.clickEnabled() ? juce::String ("Click: on") : juce::String ("Click: off");
        const int cw = Canvas::buttonWidth (clickLabel, Icon::Metronome) - 8;
        c.button ({ ox, y + 112, cw, 34 }, clickLabel, e.clickEnabled() ? BtnStyle::ChipOn : BtnStyle::Chip, [this]
        {
            ctx.audio.setClick (! ctx.audio.clickEnabled(), ctx.audio.clickBpm(), ctx.audio.beatsPerBar());
            refresh();
        }, Icon::Metronome);
        ox += cw + 8;
        const auto countLabel = "Count-in: "_u + (e.countInBarsValue() == 0 ? juce::String ("off") : plural (e.countInBarsValue(), "bar"));
        const int kw = Canvas::buttonWidth (countLabel) - 8;
        c.button ({ ox, y + 112, kw, 34 }, countLabel, BtnStyle::Chip, [this] { ctx.audio.setCountInBars ((ctx.audio.countInBarsValue() + 1) % 3); refresh(); });
        ox += kw + 8;
        if (myPart.isNotEmpty())
        {
            const auto singLabel = singAlong ? "Sing along: " + myPart + " muted" : juce::String ("Sing along");
            const int sw2 = Canvas::buttonWidth (singLabel) - 8;
            c.button ({ ox, y + 112, sw2, 34 }, singLabel, singAlong ? BtnStyle::ChipOn : BtnStyle::Chip, [this] { singAlong = ! singAlong; applyMyPart(); refresh(); });
        }
        y = tr.getBottom() + 24;

        // Faders
        const int n = e.numTracks();
        const int cols = juce::jmax (1, n);
        const int fw = juce::jmin (180, (W - (cols - 1) * 14) / cols);
        const int fh = 420;
        for (int i = 0; i < n; ++i)
        {
            const auto info = e.trackInfo (i);
            const bool mine = info.name == myPart;
            Rectangle<int> card (x0 + i * (fw + 14), y, fw, fh);
            c.card (card, mine ? greenTint : surface, mine ? green : line, 14.0f);
            if (mine) c.outline (card.toFloat(), green, 14.0f, 2.0f);
            c.text (info.name, { card.getX(), y + 14, fw, 24 }, sans (16.0f, Weight::Bold), ink, juce::Justification::centred);
            c.text (mine ? juce::String ("My part") : studio::isRecorded (ctx, songId, info.name) ? juce::String ("Recorded") : juce::String ("Generated"),
                    { card.getX(), y + 38, fw, 18 }, sans (13.0f), mine ? okText : muted, juce::Justification::centred);
            auto* slider = sliderFor (i);
            slider->setColour (juce::Slider::trackColourId, info.colour);
            slider->setValue (info.gain, juce::dontSendNotification);
            slider->setTitle (info.name + " volume");
            c.place (*slider, { card.getCentreX() - 30, y + 68, 60, 260 });
            const float db = juce::Decibels::gainToDecibels (info.gain, -60.0f);
            c.text (info.mute ? juce::String ("Muted") : info.gain <= 0.001f ? juce::String ("Off") : (db >= 0 ? "+" : "") + juce::String (juce::roundToInt (db)) + " dB",
                    { card.getX(), y + 336, fw, 22 }, sans (15.0f, Weight::Bold), ink, juce::Justification::centred);
            c.button ({ card.getCentreX() - 46, y + 368, 44, 34 }, "M", info.mute ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i, m = info.mute] { ctx.audio.setMute (i, ! m); refresh(); },
                      Icon::None, true, (info.mute ? "Unmute " : "Mute ") + info.name);
            c.button ({ card.getCentreX() + 2, y + 368, 44, 34 }, "S", info.solo ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i, s = info.solo] { ctx.audio.setSolo (i, ! s); refresh(); },
                      Icon::None, true, (info.solo ? "Unsolo " : "Solo ") + info.name);
        }
        y += fh + 16;
        if (myPart.isNotEmpty())
            c.text ("Your part is a little louder than the rest. Turn on Sing along to mute it and sing it yourself.", { x0, y, W, 22 }, sans (15.0f), muted);
        c.setContentHeight (y + 50);
    }

private:
    juce::Slider* sliderFor (int i)
    {
        while (sliders.size() <= i)
        {
            auto* s = sliders.add (new juce::Slider (juce::Slider::LinearVertical, juce::Slider::NoTextBox));
            s->setRange (0.0, 1.5, 0.01);
            s->setSkewFactor (0.6);
            const int idx = sliders.size() - 1;
            s->onValueChange = [this, idx] { ctx.audio.setGain (idx, (float) sliders[idx]->getValue()); repaint(); };
        }
        return sliders[i];
    }

    void load()
    {
        auto* s = ctx.church().song (songId);
        if (s == nullptr) return;
        studio::load (ctx, *s, 0, false);
        if (myPart.isEmpty())
            if (auto* me = ctx.mePerson())
                for (auto& pid : me->positionIds)
                {
                    const auto stem = studio::stemForPosition (ctx.church().positionName (pid));
                    if (s->stems.contains (stem)) { myPart = stem; break; }
                }
        applyMyPart();
    }

    void applyMyPart()
    {
        auto& e = ctx.audio;
        for (int i = 0; i < e.numTracks(); ++i)
        {
            const bool mine = e.trackInfo (i).name == myPart;
            e.setGain (i, mine ? (singAlong ? 0.0f : 1.3f) : 0.8f);
            e.setMute (i, false);
        }
    }

    void timerCallback() override
    {
        if (ctx.audio.isPlaying())
            repaint();
    }

    juce::String songId, myPart;
    bool singAlong = false;
    juce::OwnedArray<juce::Slider> sliders;
};

// ===========================================================================
// Studio · MD mode
// ===========================================================================
class StudioMDPage : public Page, private juce::Timer
{
public:
    StudioMDPage (AppContext& c, const juce::String& id) : Page (c)
    {
        auto& ch = ctx.church();
        const Service* s = ch.service (id);
        if (s == nullptr) s = nextService (ch, ctx.today);
        if (s != nullptr)
        {
            serviceId = s->id;
            for (auto& it : s->order)
                if (it.kind == OrderItem::Kind::Song && ch.song (it.songId) != nullptr)
                    setlist.addIfNotAlreadyThere (it.songId);
        }
        if (setlist.isEmpty())
            for (auto& song : ch.songs) { setlist.add (song.id); if (setlist.size() == 3) break; }
        loadCurrent();
        startTimerHz (10);
    }

    juce::String title() const override { return "MD mode"; }
    bool fullScreen() const override { return true; }
    bool dark() const override { return true; }
    bool scrolls() const override { return false; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto& e = ctx.audio;
        const int W = c.width();
        c.fill (Rectangle<int> (0, 0, W, 72), dBg);
        c.hline (71, 0, W, dLine);
        c.button ({ 24, 16, 120, 40 }, "Exit", BtnStyle::Dark, [this] { ctx.audio.stop(); ctx.back(); }, Icon::Cross, true, "Exit MD mode");
        auto* svc = ch.service (serviceId);
        c.text ("MD mode" + (svc ? " · "_u + svc->title + ", " + svc->day().pretty() : juce::String()), { 160, 14, 600, 24 }, sans (17.0f, Weight::Bold), dText);
        c.text ("Drive the band from here: start the click and guide, loop sections, and flash cues on this screen.", { 160, 38, W - 500, 20 }, sans (14.0f), dMuted);
        transportTime (c, ctx, { W - 184, 10, 160, 52 }, true);

        auto* song = ch.song (setlist[current]);
        const int sideW = 300;
        Rectangle<int> side (24, 96, sideW, c.height() - 120);
        c.card (side, dPanel, dLine, 14.0f);
        c.text ("SETLIST", { 44, 112, 200, 20 }, sans (12.5f, Weight::Bold), dMuted);
        int y = 142;
        for (int i = 0; i < setlist.size(); ++i)
        {
            auto* s = ch.song (setlist[i]);
            if (s == nullptr) continue;
            Rectangle<int> row (24, y, sideW, 56);
            if (i == current) { c.fill (row, juce::Colour (0xFF1F2B26)); c.fill (Rectangle<int> (24, y, 3, 56), dGreen); }
            c.hline (y, 24, 24 + sideW, dLine);
            c.text (juce::String (i + 1), { 44, y, 20, 56 }, sans (15.0f), dMuted);
            c.text (s->title, { 70, y, sideW - 120, 56 }, sans (16.0f, i == current ? Weight::Bold : Weight::Regular), dText);
            c.keyChip (24 + sideW - 50, y + 28, prettyChord (s->arrangements.isEmpty() ? juce::String() : s->arrangements[0].key), true);
            c.hit (row, s->title, [this, i] { current = i; nowSection = 0; cuedSection = -1; loadCurrent(); refresh(); }, true);
            y += 56;
        }
        // Click controls
        const int cy = side.getBottom() - 150;
        c.hline (cy, 24, 24 + sideW, dLine);
        c.text ("CLICK & GUIDE", { 44, cy + 16, 200, 20 }, sans (12.5f, Weight::Bold), dMuted);
        c.text (juce::String (e.clickBpm(), 0) + " bpm · "_u + juce::String (e.beatsPerBar()) + " beats", { 44, cy + 40, sideW - 40, 26 }, sans (20.0f, Weight::Bold), dText);
        const auto clickLabel = e.clickEnabled() ? juce::String ("Click on") : juce::String ("Click off");
        c.button ({ 44, cy + 82, (sideW - 52) / 2, 44 }, clickLabel, e.clickEnabled() ? BtnStyle::DarkChipOn : BtnStyle::DarkChip, [this]
        {
            ctx.audio.setClick (! ctx.audio.clickEnabled(), ctx.audio.clickBpm(), ctx.audio.beatsPerBar());
            refresh();
        });
        c.button ({ 44 + (sideW - 52) / 2 + 8, cy + 82, (sideW - 52) / 2, 44 }, clickOnly ? juce::String ("Click only") : juce::String ("Click + guide"),
                  clickOnly ? BtnStyle::DarkChipOn : BtnStyle::DarkChip, [this] { clickOnly = ! clickOnly; applyMix(); refresh(); });

        // Main
        const int mx = 24 + sideW + 20, mw = W - mx - 24;
        Rectangle<int> main (mx, 96, mw, c.height() - 120);
        c.card (main, dPanel, dLine, 14.0f);
        if (song == nullptr)
        {
            c.text ("No songs in this service yet.", main.reduced (30), sans (18.0f), dMuted, juce::Justification::centred);
            return;
        }
        const auto& a = song->arrangements.isEmpty() ? Arrangement() : song->arrangements[0];
        c.text (song->title, { mx + 28, 116, mw - 300, 54 }, serif (44.0f), dText);
        c.keyChip (mx + 28 + Canvas::measure (song->title, serif (44.0f)) + 16, 146, prettyChord (a.key), true);
        c.text (a.name + " · "_u + juce::String (a.bpm) + " bpm · "_u + a.timeSig + (a.sequence.isNotEmpty() ? " · "_u + a.sequence : juce::String()),
                { mx + 28, 172, mw - 60, 22 }, sans (15.0f), dMuted);
        c.button ({ main.getRight() - 160, 116, 136, 52 }, e.isPlaying() ? "Stop" : "Start", e.isPlaying() ? BtnStyle::Dark : BtnStyle::DarkPrimary,
                  [this] { ctx.audio.togglePlay(); refresh(); }, e.isPlaying() ? Icon::Stop : Icon::Play);

        // Cue banner
        const bool showCue = cueText.isNotEmpty() && juce::Time::getMillisecondCounter() < cueUntil;
        if (showCue)
        {
            Rectangle<int> banner (mx + 28, 206, mw - 56, 64);
            c.fill (banner.toFloat(), dAmber, 12.0f);
            c.text (cueText.toUpperCase(), banner, sans (30.0f, Weight::Bold), dBg, juce::Justification::centred);
        }

        // Section tiles
        const auto secs = studio::sections (a);
        c.text ("SECTIONS · TAP TO GO THERE, TAP AGAIN TO LOOP"_u, { mx + 28, 290, mw - 56, 20 }, sans (12.5f, Weight::Bold), dMuted);
        const int cols = 4;
        const int tw = (mw - 56 - (cols - 1) * 12) / cols;
        const int th = 112;
        const double pos = e.positionSeconds();
        const auto [ls, le] = e.loopRange();
        for (int i = 0; i < secs.size(); ++i)
        {
            Rectangle<int> tile (mx + 28 + (i % cols) * (tw + 12), 318 + (i / cols) * (th + 12), tw, th);
            const auto& s = secs.getReference (i);
            const bool playingHere = e.isPlaying() && pos >= s.start && pos < s.end;
            const bool isNow = playingHere || (! e.isPlaying() && i == nowSection);
            const bool looping = e.isLooping() && std::abs (ls - s.start) < 0.01;
            const bool done = e.isPlaying() && pos >= s.end;
            c.fill (tile.toFloat(), isNow ? dGreenBg : dRaised, 14.0f);
            if (i == cuedSection) c.dashed (tile.toFloat(), dAmber, 14.0f);
            else c.outline (tile.toFloat(), isNow ? dGreen : dControl, 14.0f);
            c.text (s.name, { tile.getX() + 18, tile.getY() + 16, tw - 36, 32 }, serif (24.0f), done ? dMuted : dText);
            const int bars = juce::roundToInt ((s.end - s.start) / studio::barSeconds (a));
            juce::String sub = plural (bars, "bar");
            if (looping) sub = "Looping";
            else if (isNow) sub = "Now";
            else if (i == cuedSection) sub = "Next · cued"_u;
            else if (done) sub << " · done"_u;
            c.text (sub, { tile.getX() + 18, tile.getBottom() - 34, tw - 36, 20 }, sans (13.5f, Weight::Semibold), isNow ? dAccent : i == cuedSection ? dAmber : dMuted);
            const double st = s.start, en = s.end;
            c.hit (tile, s.name + ": " + sub, [this, i, st, en]
            {
                auto& en2 = ctx.audio;
                if (nowSection == i && en2.isPlaying())
                {
                    if (en2.isLooping()) en2.clearLoop(); else en2.setLoop (st, en);
                }
                else
                {
                    nowSection = i;
                    cuedSection = -1;
                    en2.setPositionSeconds (st);
                }
                refresh();
            }, true, 14.0f);
        }

        // Quick cues
        const int qy = main.getBottom() - 92;
        c.text ("FLASH A CUE ON THIS SCREEN", { mx + 28, qy - 28, mw - 56, 20 }, sans (12.5f, Weight::Bold), dMuted);
        const juce::StringArray cues { "Repeat", "Build", "Drop to keys", "A cappella", "Hold", "End" };
        const int qw = (mw - 56 - 5 * 10) / 6;
        for (int i = 0; i < cues.size(); ++i)
        {
            const auto cue = cues[i];
            c.button ({ mx + 28 + i * (qw + 10), qy, qw, 58 }, cue, BtnStyle::Dark, [this, cue]
            {
                cueText = cue;
                cueUntil = juce::Time::getMillisecondCounter() + 4000;
                refresh();
            });
        }
    }

private:
    void loadCurrent()
    {
        if (auto* s = ctx.church().song (setlist[current]))
            studio::load (ctx, *s, 0, false);
        applyMix();
    }

    void applyMix()
    {
        auto& e = ctx.audio;
        for (int i = 0; i < e.numTracks(); ++i)
        {
            const auto name = e.trackInfo (i).name;
            const bool guide = name == "Vocals" || name == "Keys" || name == "Piano";
            e.setMute (i, clickOnly || ! guide);
            e.setGain (i, 0.9f);
        }
    }

    void timerCallback() override
    {
        // Advance the cued section once playback reaches it.
        repaint();
    }

    juce::String serviceId;
    juce::StringArray setlist;
    int current = 0, nowSection = 0, cuedSection = -1;
    bool clickOnly = false;
    juce::String cueText;
    juce::uint32 cueUntil = 0;
};

std::unique_ptr<Page> makeStudioRecord (AppContext& c, const juce::String& id) { return std::make_unique<StudioRecordPage> (c, id); }
std::unique_ptr<Page> makeStudioParts (AppContext& c, const juce::String& id)  { return std::make_unique<StudioPartsPage> (c, id); }
std::unique_ptr<Page> makeStudioMD (AppContext& c, const juce::String& id)     { return std::make_unique<StudioMDPage> (c, id); }
} // namespace hmd
