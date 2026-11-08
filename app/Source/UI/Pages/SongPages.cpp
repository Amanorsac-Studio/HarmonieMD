#include "PageList.h"

namespace hmd
{
using namespace ui;

namespace
{
    /** A play/pause row for a song's practice mix, shared by Songs and Song detail. */
    void practicePlayer (Canvas& c, AppContext& ctx, const Song& song, int arrangement, Rectangle<int> r, std::function<void()> refresh)
    {
        auto& engine = ctx.audio;
        const bool loaded = engine.loadedKey().startsWith (song.id + "#" + juce::String (arrangement));
        const bool playing = loaded && engine.isPlaying();
        c.card (r, surface, line, 10.0f);
        c.button ({ r.getX() + 12, r.getCentreY() - 22, 44, 44 }, {}, BtnStyle::Primary, [&ctx, sid = song.id, arrangement, refresh]
        {
            if (auto* so = ctx.church().song (sid))
            {
                studio::load (ctx, *so, arrangement, false);
                ctx.audio.togglePlay();
            }
            refresh();
        }, playing ? Icon::Pause : Icon::Play, true, playing ? "Pause practice mix" : "Play practice mix");
        const double len = loaded ? engine.lengthSeconds() : 0.0;
        const double pos = loaded ? engine.positionSeconds() : 0.0;
        c.text ("Practice mix", { r.getX() + 70, r.getY() + 12, r.getWidth() - 160, 22 }, sans (15.5f, Weight::Semibold), ink);
        juce::StringArray parts = song.stems;
        int recorded = 0;
        for (auto& p : parts) if (studio::isRecorded (ctx, song.id, p)) ++recorded;
        c.text (parts.isEmpty() ? juce::String ("Piano and guide vocal")
                                : (recorded > 0 ? plural (recorded, "recorded stem") + ", " : juce::String ("Generated from the chart: ")) + parts.joinIntoString (", "),
                { r.getX() + 70, r.getY() + 34, r.getWidth() - 160, 20 }, sans (13.0f), muted);
        c.progress ({ (float) r.getX() + 70.0f, (float) r.getBottom() - 18.0f, (float) r.getWidth() - 160.0f, 4.0f }, len > 0 ? (float) (pos / len) : 0.0f);
        c.text (loaded ? studio::timeText (pos) + " / " + studio::timeText (len) : juce::String(), { r.getRight() - 84, r.getY(), 72, r.getHeight() }, sans (14.0f), muted, juce::Justification::centredRight);
    }
} // namespace

// ===========================================================================
// Songs
// ===========================================================================
class SongsPage : public Page, private juce::Timer
{
public:
    SongsPage (AppContext& c, const juce::String& id) : Page (c), selected (id)
    {
        styleEditor (search, "Search title or lyric");
        search.onTextChange = [this] { refresh(); };
        if (selected.isEmpty() && ! c.church().songs.isEmpty())
            selected = c.church().songs[0].id;
        startTimerHz (5);
    }

    juce::String title() const override { return "Songs"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const bool side = c.width() >= 1050;
        const int sideW = side ? 400 : 0;
        const int W = c.width() - pad * 2 - (side ? sideW + 24 : 0);
        int y = 28;
        heading (c, "Songs", pad, y, W, 42.0f);
        const int ab = Canvas::buttonWidth ("Add song", Icon::Plus);
        c.button ({ pad + W - ab, y + 6, ab, 42 }, "Add song", BtnStyle::Primary, [this] { addSong(); }, Icon::Plus);
        y += 70;
        c.place (search, { pad + 30, y, juce::jmin (420, W - 40), 42 });
        c.icon (Icon::Search, { (float) pad + 2.0f, (float) y + 11.0f, 20.0f, 20.0f }, muted);
        y += 62;

        const auto q = search.getText().trim();
        const int cTitle = pad + 20, cArr = pad + (int) (W * 0.40), cKey = pad + (int) (W * 0.50), cLast = pad + (int) (W * 0.60), cRes = pad + (int) (W * 0.76);
        Rectangle<int> table (pad, y, W, 0);
        c.fill (Rectangle<int> (pad, y, W, 40), surface2);
        for (auto [x, l] : std::initializer_list<std::pair<int, const char*>> { { cTitle, "TITLE" }, { cArr, "ARR." }, { cKey, "KEY" }, { cLast, "LAST USED" }, { cRes, "RESOURCES" } })
            c.text (l, { x, y, 160, 40 }, sans (12.0f, Weight::Bold), muted);
        y += 40;
        for (auto& s : ch.songs)
        {
            if (q.isNotEmpty() && ! s.title.containsIgnoreCase (q))
            {
                bool inLyrics = false;
                for (auto& a : s.arrangements) if (a.chart.containsIgnoreCase (q)) inLyrics = true;
                if (! inLyrics) continue;
            }
            Rectangle<int> row (pad, y, W, 64);
            const bool sel = s.id == selected;
            c.fill (row, sel ? greenSoft : surface);
            if (sel) c.fill (Rectangle<int> (pad, y, 3, 64), green);
            c.hline (y, pad, pad + W);
            const auto& a = s.arrangements.isEmpty() ? Arrangement() : s.arrangements[0];
            c.text (s.title, { cTitle, y + 11, cArr - cTitle - 10, 22 }, sans (16.5f, Weight::Semibold), ink);
            c.text (juce::String (a.bpm) + " bpm · "_u + a.timeSig, { cTitle, y + 33, cArr - cTitle - 10, 20 }, sans (13.5f), muted);
            c.text (juce::String (s.arrangements.size()), { cArr, y, 60, 64 }, sans (15.0f), inkSoft);
            c.keyChip (cKey, y + 32, prettyChord (a.key));
            const auto last = lastUsed (ch, s.id, ctx.today.plusDays (1));
            juce::String usedLabel = "Never";
            for (auto& sv : ch.services)
                if (sv.day() > ctx.today)
                    for (auto& it : sv.order)
                        if (it.songId == s.id && usedLabel == "Never") usedLabel = sv.day().monthShort() + " " + juce::String (sv.day().day) + " · planned"_u;
            if (usedLabel == "Never" && last.isNotEmpty()) usedLabel = Date::fromKey (last).monthShort() + " " + juce::String (Date::fromKey (last).day);
            c.text (usedLabel, { cLast, y, cRes - cLast - 10, 64 }, sans (15.0f), usedLabel == "Never" ? muted : inkSoft);
            int rx = cRes;
            rx += c.badge (rx, y + 32, a.chart.isNotEmpty() ? Tone::Draft : Tone::Open, a.chart.isNotEmpty() ? "Chart" : "No chart") + 6;
            int recorded = 0;
            for (auto& st : s.stems) if (studio::isRecorded (ctx, s.id, st)) ++recorded;
            c.badge (rx, y + 32, s.stems.isEmpty() ? Tone::Open : recorded > 0 ? Tone::Info : Tone::Draft,
                     s.stems.isEmpty() ? "No stems" : recorded > 0 ? "Recorded" : "Practice");
            const auto sid = s.id;
            c.hit (row, s.title, [this, sid]
            {
                if (selected == sid) ctx.go (Route::SongDetail, sid);
                selected = sid;
                refresh();
            });
            y += 64;
        }
        table.setHeight (y - table.getY());
        c.outline (table.toFloat(), line, 12.0f);
        int bottom = y;

        if (side)
        {
            auto* s = ch.song (selected);
            Rectangle<int> panel (c.width() - sideW - pad, 28, sideW, 0);
            const int px = panel.getX() + 22, pw = sideW - 44;
            int py = panel.getY() + 22;
            if (s != nullptr)
            {
                const auto& a = s->arrangements.isEmpty() ? Arrangement() : s->arrangements[0];
                eyebrow (c, "Preview", px, py, pw);
                c.text (s->title, { px, py + 20, pw, 36 }, serif (28.0f), ink);
                c.text (a.name + " · "_u + prettyChord (a.key) + " · "_u + juce::String (a.bpm) + " bpm", { px, py + 58, pw, 22 }, sans (15.0f), muted);
                py += 94;
                Rectangle<int> chartBox (px, py, pw, 250);
                c.card (chartBox, juce::Colour (0xFFFDFCF9), line, 10.0f);
                if (c.painting())
                {
                    juce::Graphics::ScopedSaveState save (*c.g);
                    c.g->reduceClipRegion (chartBox.reduced (2));
                    chart (c, a.chart, px + 18, py + 16, pw - 36, 15.0f, false, 8);
                }
                py += 266;
                practicePlayer (c, ctx, *s, 0, { px, py, pw, 68 }, [this] { refresh(); });
                py += 84;
                eyebrow (c, "Used", px, py, pw);
                const int n = timesUsed (ch, s->id, ctx.today.plusDays (-365), ctx.today);
                const auto last = lastUsed (ch, s->id, ctx.today.plusDays (1));
                c.text (plural (n, "time") + " in the last year" + (last.isNotEmpty() ? " · last "_u + Date::fromKey (last).pretty() : juce::String()),
                        { px, py + 20, pw, 22 }, sans (15.5f), inkSoft);
                py += 60;
                const int bw = (pw - 10) / 2;
                const auto sid = s->id;
                c.button ({ px, py, bw, 44 }, "Open song", BtnStyle::Secondary, [this, sid] { ctx.go (Route::SongDetail, sid); });
                c.button ({ px + bw + 10, py, bw, 44 }, "Add to plan", BtnStyle::Primary, [this, sid] { addToPlan (sid); });
                py += 66;
            }
            panel.setHeight (py - panel.getY());
            c.outline (panel.toFloat(), line, 12.0f);
            bottom = juce::jmax (bottom, panel.getBottom());
        }
        c.setContentHeight (bottom + 40);
    }

private:
    void timerCallback() override
    {
        if (ctx.audio.isPlaying())
            repaint();
    }

    void addSong()
    {
        askText ("Add song", "You can paste the chart on the next screen.", { "Title", "Key", "Tempo (bpm)", "Time signature" }, { "", "G", "72", "4/4" }, "Add",
                 [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) return;
            auto& ch = ctx.church();
            Song s;
            s.id = ch.makeId ("s");
            s.title = v[0];
            Arrangement a;
            a.name = "Default";
            a.key = noteIndex (v[1]) >= 0 ? v[1] : juce::String ("C");
            a.bpm = juce::jlimit (30, 240, v[2].getIntValue() > 0 ? v[2].getIntValue() : 72);
            a.timeSig = v[3].containsChar ('/') ? v[3] : juce::String ("4/4");
            s.arrangements.add (a);
            s.stems = { "Drums", "Bass", "Keys", "Guitar", "Vocals" };
            ch.songs.add (s);
            ctx.changed();
            ctx.go (Route::SongDetail, s.id);
        });
    }

public:
    static void addToPlanImpl (AppContext& ctx, const juce::String& songId)
    {
        auto list = servicesBetween (ctx.church(), ctx.today, ctx.today.plusDays (60), "Weekend");
        if (list.isEmpty()) { ctx.say ("No upcoming plans"); return; }
        juce::StringArray labels;
        juce::StringArray ids;
        for (auto* s : list) { labels.add (s->day().pretty() + " · "_u + s->title + " · "_u + s->campus); ids.add (s->id); }
        choose (labels, [&ctx, songId, ids] (int i)
        {
            auto& ch = ctx.church();
            auto* s = ch.service (ids[i]);
            auto* song = ch.song (songId);
            if (s == nullptr || song == nullptr) return;
            OrderItem it;
            it.kind = OrderItem::Kind::Song;
            it.songId = song->id;
            it.title = song->title;
            it.key = song->arrangements.isEmpty() ? juce::String ("C") : song->arrangements[0].key;
            it.who = "Worship band";
            it.lengthSec = 300;
            int at = s->order.size();
            for (int k = s->order.size() - 1; k >= 0; --k)
                if (s->order[k].kind == OrderItem::Kind::Song) { at = k + 1; break; }
            s->order.insert (at, it);
            ctx.changed();
            ctx.say (song->title + " added to " + s->day().pretty());
        });
    }

private:
    void addToPlan (const juce::String& songId) { addToPlanImpl (ctx, songId); }

    juce::TextEditor search;
    juce::String selected;
};

// ===========================================================================
// Song detail
// ===========================================================================
class SongDetailPage : public Page, private juce::Timer
{
public:
    SongDetailPage (AppContext& c, const juce::String& id) : Page (c), songId (id)
    {
        styleEditor (editor, "Chart: \"# Verse 1\" for sections, [G] before a word for chords", true);
        editor.setFont (juce::Font (juce::FontOptions (juce::Font::getDefaultMonospacedFontName(), 16.0f, juce::Font::plain)));
        if (auto* s = c.church().song (id); s != nullptr && ! s->arrangements.isEmpty())
            viewKey = s->arrangements[0].key;
        startTimerHz (5);
    }

    juce::String title() const override { return ctx.church().song (songId) ? ctx.church().song (songId)->title : juce::String ("Song"); }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* s = ch.song (songId);
        const int W = c.width() - pad * 2;
        if (s == nullptr)
        {
            c.text ("This song is no longer in the library.", { pad, 40, W, 30 }, sans (18.0f), muted);
            return;
        }
        if (s->arrangements.isEmpty())
            s->arrangements.add (Arrangement());
        arr = juce::jlimit (0, s->arrangements.size() - 1, arr);
        const auto& a = s->arrangements.getReference (arr);
        if (noteIndex (viewKey) < 0) viewKey = a.key;

        int y = 24;
        c.button ({ pad - 8, y - 4, 70, 28 }, "Songs", BtnStyle::Link, [this] { ctx.go (Route::Songs, songId); });
        c.text ("/  "_u + s->title, { pad + 64, y - 4, 400, 28 }, sans (15.0f), muted);
        y += 30;
        heading (c, s->title, pad, y, W - 420, 40.0f);
        c.text (s->author + (s->ccli.isNotEmpty() ? " · CCLI "_u + s->ccli : juce::String()) + " · "_u + juce::String (a.bpm) + " bpm · "_u + a.timeSig,
                { pad, y + 52, W - 420, 22 }, sans (15.5f), muted);
        const int ab = Canvas::buttonWidth ("Add to plan"), eb = Canvas::buttonWidth ("Edit details");
        c.button ({ pad + W - ab, y + 4, ab, 42 }, "Add to plan", BtnStyle::Primary, [this] { SongsPage::addToPlanImpl (ctx, songId); });
        c.button ({ pad + W - ab - 10 - eb, y + 4, eb, 42 }, "Edit details", BtnStyle::Secondary, [this] { editDetails(); });
        y += 96;

        // Controls
        Rectangle<int> bar (pad, y, W, 64);
        c.card (bar);
        int bx = pad + 20;
        eyebrow (c, "Arrangement", bx, y + 24, 120);
        bx += 108;
        juce::StringArray arrNames;
        for (auto& ar : s->arrangements) arrNames.add (ar.name);
        bx += segmented (c, bx, y + 14, arrNames, arr, [this] (int i)
        {
            arr = i;
            if (auto* so = ctx.church().song (songId)) viewKey = so->arrangements[i].key;
            refresh();
        }) + 28;
        eyebrow (c, "Key", bx, y + 24, 40);
        bx += 40;
        const int kw = Canvas::buttonWidth (prettyChord (viewKey), Icon::ChevronDown);
        c.button ({ bx, y + 13, kw, 38 }, prettyChord (viewKey), BtnStyle::Secondary, [this]
        {
            auto keys = allKeys();
            choose (keys, [this, keys] (int i) { viewKey = keys[i]; refresh(); }, keys.indexOf (viewKey));
        }, Icon::ChevronDown, true, "Key: " + viewKey);
        bx += kw + 12;
        if (viewKey != a.key)
        {
            const int sb = Canvas::buttonWidth ("Save as arrangement key");
            c.button ({ bx, y + 13, sb, 38 }, "Save as arrangement key", BtnStyle::Ghost, [this]
            {
                if (auto* so = ctx.church().song (songId))
                {
                    auto& ar = so->arrangements.getReference (arr);
                    ar.chart = transposeChart (ar.chart, ar.key, viewKey);
                    ar.key = viewKey;
                    ctx.changed();
                    ctx.say ("Arrangement moved to " + viewKey);
                }
            });
            bx += sb + 12;
        }
        if (a.sequence.isNotEmpty())
            c.text ("Sequence: " + a.sequence, { bx, y, pad + W - bx - 20, 64 }, sans (15.0f), muted, juce::Justification::centredRight);
        y += 84;

        const bool two = W >= 1000;
        const int leftW = two ? (W - 24) * 6 / 10 : W;
        const auto shown = transposeChart (a.chart, a.key, viewKey);

        Rectangle<int> chartCard (pad, y, leftW, 0);
        int cy = y + 22;
        c.text (editing ? juce::String ("Edit chart") : "Chord chart · "_u + prettyChord (viewKey), { pad + 24, cy, leftW - 200, 28 }, serif (21.0f, false), ink);
        c.button ({ pad + leftW - 110, cy - 4, 90, 36 }, editing ? "Save" : "Edit", editing ? BtnStyle::Primary : BtnStyle::Secondary, [this]
        {
            if (editing)
            {
                if (auto* so = ctx.church().song (songId))
                {
                    auto& ar = so->arrangements.getReference (arr);
                    // Store in the arrangement's own key.
                    ar.chart = transposeChart (editor.getText(), viewKey, ar.key);
                    ctx.changed();
                }
                editing = false;
            }
            else
            {
                editor.setText (transposeChart (ctx.church().song (songId)->arrangements[arr].chart, ctx.church().song (songId)->arrangements[arr].key, viewKey), false);
                editing = true;
            }
            refresh();
        });
        cy += 50;
        if (editing)
        {
            c.place (editor, { pad + 20, cy, leftW - 40, 520 });
            cy += 540;
        }
        else if (shown.trim().isEmpty())
        {
            c.paragraph ("No chart yet. Choose Edit and paste one: lines starting with # are sections, and [G] puts a chord over the next word.",
                         pad + 24, cy, leftW - 48, sans (16.0f), muted);
            cy += 80;
        }
        else
            cy += chart (c, shown, pad + 24, cy, leftW - 48, 19.0f, false) + 20;
        chartCard.setHeight (cy - y);
        if (c.painting())
            c.outline (chartCard.toFloat(), line, 12.0f);
        int bottom = chartCard.getBottom();

        const int rx = two ? pad + leftW + 24 : pad;
        int ry = two ? y : bottom + 20;
        const int rw = two ? W - leftW - 24 : W;
        practicePlayer (c, ctx, *s, arr, { rx, ry, rw, 72 }, [this] { refresh(); });
        ry += 88;

        Rectangle<int> files (rx, ry, rw, 60 + s->stems.size() * 52 + 52);
        c.card (files);
        c.text ("Stems", { rx + 20, ry + 16, rw - 40, 26 }, sans (17.0f, Weight::Bold), ink);
        int fy = ry + 56;
        for (auto& st : s->stems)
        {
            c.hline (fy, rx, rx + rw);
            c.fill (juce::Rectangle<float> ((float) rx + 20.0f, (float) fy + 21.0f, 10.0f, 10.0f), partColour (st), 5.0f);
            c.text (st, { rx + 42, fy, rw - 200, 52 }, sans (15.5f), ink);
            const bool rec = studio::isRecorded (ctx, s->id, st);
            c.badge (rx + rw - 20 - Canvas::badgeWidth (rec ? "Recorded" : "Generated"), fy + 26, rec ? Tone::Info : Tone::Draft, rec ? "Recorded" : "Generated");
            fy += 52;
        }
        c.hline (fy, rx, rx + rw);
        c.button ({ rx + 16, fy + 8, rw - 32, 38 }, "Record or replace a part in Studio", BtnStyle::Ghost, [this] { ctx.go (Route::StudioRecord, songId); }, Icon::Mic);
        ry = files.getBottom() + 16;

        const int noteH = Canvas::paragraphHeight (a.notes.isNotEmpty() ? a.notes : "No notes yet.", rw - 40, sans (15.5f));
        Rectangle<int> notes (rx, ry, rw, 70 + noteH);
        c.card (notes);
        c.text ("Arrangement notes", { rx + 20, ry + 16, rw - 120, 26 }, sans (17.0f, Weight::Bold), ink);
        c.button ({ notes.getRight() - 76, ry + 12, 60, 34 }, "Edit", BtnStyle::Ghost, [this]
        {
            auto* so = ctx.church().song (songId);
            askText ("Arrangement notes", {}, { "Notes", "Sequence (e.g. V1 C V2 C B C)" }, { so->arrangements[arr].notes, so->arrangements[arr].sequence }, "Save",
                     [this] (juce::StringArray v)
            {
                if (auto* so2 = ctx.church().song (songId))
                {
                    so2->arrangements.getReference (arr).notes = v[0];
                    so2->arrangements.getReference (arr).sequence = v[1];
                    ctx.changed();
                }
            });
        });
        c.paragraph (a.notes.isNotEmpty() ? a.notes : "No notes yet.", rx + 20, ry + 54, rw - 40, sans (15.5f), a.notes.isNotEmpty() ? inkSoft : muted);
        ry = notes.getBottom() + 16;
        bottom = juce::jmax (bottom, ry);
        c.setContentHeight (bottom + 40);
    }

private:
    void timerCallback() override
    {
        if (ctx.audio.isPlaying())
            repaint();
    }

    void editDetails()
    {
        auto* s = ctx.church().song (songId);
        const auto& a = s->arrangements[arr];
        askText ("Song details", {}, { "Title", "Author", "CCLI number", "Arrangement name", "Tempo (bpm)", "Time signature" },
                 { s->title, s->author, s->ccli, a.name, juce::String (a.bpm), a.timeSig }, "Save", [this] (juce::StringArray v)
        {
            auto* so = ctx.church().song (songId);
            if (so == nullptr) return;
            if (v[0].isNotEmpty()) so->title = v[0];
            so->author = v[1];
            so->ccli = v[2];
            auto& ar = so->arrangements.getReference (arr);
            if (v[3].isNotEmpty()) ar.name = v[3];
            if (v[4].getIntValue() > 0) ar.bpm = juce::jlimit (30, 240, v[4].getIntValue());
            if (v[5].containsChar ('/')) ar.timeSig = v[5];
            ctx.changed();
        });
    }

    juce::String songId, viewKey;
    int arr = 0;
    bool editing = false;
    juce::TextEditor editor;
};

std::unique_ptr<Page> makeSongs (AppContext& c, const juce::String& id)      { return std::make_unique<SongsPage> (c, id); }
std::unique_ptr<Page> makeSongDetail (AppContext& c, const juce::String& id) { return std::make_unique<SongDetailPage> (c, id); }
} // namespace hmd
