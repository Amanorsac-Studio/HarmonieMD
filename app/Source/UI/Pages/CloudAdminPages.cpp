#include "PageList.h"
#include "CloudCommon.h"
#include "../ChoirSheetImage.h"

// Team, notices, song details and choir notes: the music director's tools, on the same
// Supabase data as the web app.

namespace hmd
{
using namespace cloudui;
using cloud::CloudStore;
using juce::Component;

namespace
{
    template <typename P>
    auto toast (P* page)
    {
        return [safe = Component::SafePointer<P> (page)] (juce::String error, const juce::String& ok)
        {
            if (safe == nullptr) return;
            safe->say (error.isNotEmpty() ? error : ok);
            safe->refresh();
        };
    }

    juce::String planName (const juce::String& p) { return p.isEmpty() ? juce::String ("free") : p; }
    int planCap (const juce::String& p) { return p == "team" ? 30 : p == "pro" ? 15 : 5; }

    juce::String shortDate (const juce::String& iso)
    {
        if (iso.length() < 10) return iso;
        const auto d = Date::fromKey (iso.substring (0, 10));
        return d.year > 1970 ? d.pretty() : iso;
    }

    bool validDay (const juce::String& s)
    {
        if (s.length() != 10 || s[4] != '-' || s[7] != '-') return false;
        const auto d = Date::fromKey (s);
        return d.year > 1970 && d.month >= 1 && d.month <= 12 && d.day >= 1 && d.day <= 31;
    }
}

// ===========================================================================
// Team
// ===========================================================================
class TeamPageImpl : public Page
{
public:
    explicit TeamPageImpl (AppContext& c) : Page (c) { ctx.cloud.loadAvailability(); }

    String title() const override { return "Team"; }
    void say (const String& s) { ctx.say (s); }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        eyebrow (c, cloud.team().name, x, y, w);
        y = heading (c, "Team", x, y + 18, w) + 18;
        if (teamStateMessage (c, ctx, x, y, w)) return;

        const bool md = cloud.isMD();
        const auto today = Date::today().key();

        int approved = 0;
        for (auto& m : cloud.members()) if (m.approved()) ++approved;

        // Join code
        if (md)
        {
            c.card ({ x, y, w, 96 });
            eyebrow (c, "Join code", x + 24, y + 18, 200);
            c.text (cloud.team().joinCode.isEmpty() ? String ("-") : cloud.team().joinCode, { x + 24, y + 38, 260, 44 }, sans (30.0f, Weight::Bold), green);
            c.paragraph ("People enter this code in HarmonieMD to ask to join. You approve them below.", x + 300, y + 22, w - 460, sans (15.0f), muted, 3);
            c.button ({ x + w - 130, y + 28, 106, 40 }, "Copy", BtnStyle::Secondary, [this]
            {
                juce::SystemClipboard::copyTextToClipboard (ctx.cloud.team().joinCode);
                ctx.say ("Join code copied");
            }, Icon::File);
            y += 116;
            const auto plan = planName (cloud.team().plan);
            c.text (String (approved) + " of " + String (planCap (plan)) + " members on the " + plan + " plan", { x, y, w, 22 }, sans (14.5f), muted);
            y += 36;
        }

        // Needs approval
        if (md)
        {
            int pending = 0;
            for (auto& m : cloud.members()) if (m.status == "pending") ++pending;
            if (pending > 0)
            {
                sectionTitle (c, "Needs your approval", x, y, w);
                y += 46;
                for (auto& m : cloud.members())
                {
                    if (m.status != "pending") continue;
                    Rectangle<int> row (x, y, w, 68);
                    c.card (row, amberTint, amberLine);
                    c.avatar ({ (float) x + 16.0f, (float) y + 14.0f, 40.0f, 40.0f }, m.initials, amberBg, amberText);
                    c.text (m.name, { x + 70, y + 12, w - 340, 24 }, sans (16.5f, Weight::Semibold), ink);
                    c.text (m.part.isNotEmpty() ? "Sings " + m.part : String ("No part chosen"), { x + 70, y + 36, w - 340, 20 }, sans (14.0f), muted);
                    const auto id = m.id;
                    c.button ({ x + w - 250, y + 14, 110, 40 }, "Approve", BtnStyle::Primary, [this, id]
                    {
                        ctx.cloud.approveMember (id, toastTo ("Approved"));
                    }, Icon::Check);
                    c.button ({ x + w - 130, y + 14, 110, 40 }, "Decline", BtnStyle::Secondary, [this, id]
                    {
                        confirm ("Decline this request?", "They'll be removed from the pending list.", "Decline", [this, id] { ctx.cloud.removeMember (id, toastTo ("Removed")); });
                    });
                    y += 80;
                }
                y += 14;
            }
        }

        // Members
        sectionTitle (c, "Members", x, y, w);
        y += 46;
        for (auto& m : cloud.members())
        {
            if (! m.approved()) continue;
            const bool me = cloud.me() != nullptr && cloud.me()->id == m.id;
            Rectangle<int> row (x, y, w, 68);
            c.card (row);
            c.avatar ({ (float) x + 16.0f, (float) y + 14.0f, 40.0f, 40.0f }, m.initials, m.isMD() ? green : greenSoft, m.isMD() ? juce::Colours::white : green);
            c.text (m.name + (me ? "  (you)" : ""), { x + 70, y + 12, w - 420, 24 }, sans (16.5f, Weight::Semibold), ink);
            c.text (m.roleLabel() + (m.part.isNotEmpty() && m.role != "choir" ? " · sings "_u + m.part : ""), { x + 70, y + 36, w - 420, 20 }, sans (14.0f), muted);
            int bx = x + w - 20;
            if (cloud.isAway (m.id, today))
            {
                bx -= Canvas::badgeWidth ("Away today");
                c.badge (bx, y + 34, Tone::Pending, "Away today");
                bx -= 14;
            }
            if (md && ! m.isMD() && ! me)
            {
                const auto id = m.id;
                const bool amd = m.role == "amd";
                bx -= 84;
                c.button ({ bx, y + 14, 84, 40 }, "Remove", BtnStyle::Ghost, [this, id, name = m.name]
                {
                    confirm ("Remove " + name + "?", "They lose access to the team's setlists and songs.", "Remove", [this, id] { ctx.cloud.removeMember (id, toastTo ("Removed")); });
                });
                bx -= 150;
                c.button ({ bx, y + 14, 140, 40 }, amd ? "Asst. MD: on" : "Make Asst. MD", amd ? BtnStyle::ChipOn : BtnStyle::Chip, [this, id, amd]
                {
                    ctx.cloud.setAsstMd (id, ! amd, toastTo (amd ? "Now a regular member" : "Now an assistant MD"));
                });
            }
            y += 78;
        }
        y += 16;

        // My availability
        sectionTitle (c, "My availability", x, y, w);
        y += 46;
        const auto* me = cloud.me();
        juce::Array<cloud::Away> mine;
        for (auto& a : cloud.availability())
            if (me != nullptr && a.memberId == me->id && a.to >= today) mine.add (a);
        const int cardH = 18 + 50 + (mine.isEmpty() ? 34 : mine.size() * 52) + 6;
        c.card ({ x, y, w, cardH });
        int ay = y + 18;
        c.paragraph ("Dates you can't serve. Your music director sees these when scheduling.", x + 24, ay, w - 230, sans (15.0f), muted, 2);
        c.button ({ x + w - 190, ay - 4, 166, 40 }, "Add dates", BtnStyle::Primary, [this] { addAway(); }, Icon::Plus);
        ay += 50;
        for (auto& a : mine)
        {
            const auto when = a.from == a.to ? shortDate (a.from) : shortDate (a.from) + " to " + shortDate (a.to);
            Rectangle<int> row (x + 24, ay, w - 48, 44);
            c.fill (row.toFloat(), sunken, 8.0f);
            c.text (when + (a.note.isNotEmpty() ? "  ·  "_u + a.note : ""), { row.getX() + 14, ay, row.getWidth() - 130, 44 }, sans (15.0f, Weight::Semibold), ink);
            const auto id = a.id;
            c.button ({ row.getRight() - 104, ay + 4, 96, 36 }, "Remove", BtnStyle::Ghost, [this, id] { ctx.cloud.removeAway (id, toastTo ("Removed")); });
            ay += 52;
        }
        if (mine.isEmpty())
            c.text ("No dates blocked.", { x + 24, ay, w - 48, 24 }, sans (15.0f), faint);
        c.setContentHeight (y + cardH + 60);
    }

private:
    std::function<void (String)> toastTo (const String& ok)
    {
        return [safe = Component::SafePointer<TeamPageImpl> (this), ok] (String e)
        {
            if (safe == nullptr) return;
            safe->ctx.say (e.isNotEmpty() ? e : ok);
            safe->refresh();
        };
    }

    void addAway()
    {
        askText ("Dates you can't serve", "Use the format 2026-12-25. Leave the end date blank for one day.", { "From", "To (optional)", "Note (optional)" },
                 { Date::today().plusDays (7).key(), "", "" }, "Block these dates", [this] (juce::StringArray v)
        {
            if (! validDay (v[0])) { ctx.say ("Enter the start date like 2026-12-25."); return; }
            if (v[1].isNotEmpty() && (! validDay (v[1]) || v[1] < v[0])) { ctx.say ("The end date must be a date like 2026-12-27, on or after the start."); return; }
            ctx.cloud.addAway (v[0], v[1], v[2], toastTo ("Dates blocked"));
        });
    }
};

// ===========================================================================
// Notices
// ===========================================================================
class NoticesPageImpl : public Page
{
public:
    explicit NoticesPageImpl (AppContext& c) : Page (c) { ctx.cloud.loadNotices(); }
    String title() const override { return "Notices"; }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        eyebrow (c, cloud.team().name, x, y, w);
        y = heading (c, "Notices", x, y + 18, w - 200) + 18;
        if (cloud.isMD())
        {
            const int bw = Canvas::buttonWidth ("Post a notice", Icon::Plus);
            c.button ({ x + w - bw, 50, bw, 44 }, "Post a notice", BtnStyle::Primary, [this] { post(); }, Icon::Plus);
        }
        if (teamStateMessage (c, ctx, x, y, w)) return;

        if (cloud.notices().isEmpty())
        {
            c.card ({ x, y, w, 100 });
            c.paragraph (cloud.isMD() ? "No notices yet. Post one to tell the whole team something." : "Nothing posted yet.", x + 24, y + 28, w - 48, sans (16.0f), muted, 2);
            c.setContentHeight (y + 140);
            return;
        }
        for (auto& n : cloud.notices())
        {
            const int bodyH = Canvas::paragraphHeight (n.body, w - 56, sans (15.5f));
            const int h = 64 + bodyH + 20;
            const bool urgent = n.priority == "important" || n.priority == "urgent" || n.priority == "high";
            c.card ({ x, y, w, h }, urgent ? amberTint : surface, urgent ? amberLine : line);
            c.text (n.title, { x + 24, y + 16, w - 200, 28 }, sans (16.0f, Weight::Semibold), ink);
            if (urgent) c.badge (x + w - 24 - Canvas::badgeWidth ("Important"), y + 30, Tone::Pending, "Important");
            const String by = (n.createdBy.isNotEmpty() ? n.createdBy + " · "_u : String()) + shortDate (n.createdAt);
            c.text (by, { x + 24, y + 42, w - 100, 20 }, sans (13.5f), faint);
            c.paragraph (n.body, x + 24, y + 70, w - 56, sans (15.5f), inkSoft);
            if (cloud.isMD())
            {
                const auto id = n.id;
                c.iconButton ({ x + w - 52 - (urgent ? 110 : 0), y + 10, 36, 36 }, Icon::Trash, "Delete notice", [this, id]
                {
                    confirm ("Delete this notice?", "It disappears for the whole team.", "Delete", [this, id]
                    {
                        ctx.cloud.deleteNotice (id, [safe = Component::SafePointer<NoticesPageImpl> (this)] (String e)
                        {
                            if (safe == nullptr) return;
                            if (e.isNotEmpty()) safe->ctx.say (e);
                            safe->refresh();
                        });
                    });
                }, muted);
            }
            y += h + 14;
        }
        c.setContentHeight (y + 40);
    }

private:
    void post()
    {
        askText ("Post a notice", "Everyone on the team sees it.", { "Title", "Message" }, { "", "" }, "Next", [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) return;
            choose ({ "Normal", "Important" }, [this, v] (int i)
            {
                ctx.cloud.postNotice (v[0], v[1], i == 1 ? "important" : "normal", [safe = Component::SafePointer<NoticesPageImpl> (this)] (String e)
                {
                    if (safe == nullptr) return;
                    safe->ctx.say (e.isNotEmpty() ? e : String ("Posted"));
                    safe->refresh();
                });
            });
        });
    }
};

// ===========================================================================
// Song details: edit, upload tracks, chart, share, delete
// ===========================================================================
class CloudSongPage : public Page
{
public:
    CloudSongPage (AppContext& c, const String& id) : Page (c), songId (id)
    {
        ctx.cloud.loadClips (songId, [safe = Component::SafePointer<CloudSongPage> (this)] (String) { if (safe != nullptr) safe->refresh(); });
        styleEditor (chartEditor, "[G]Amazing [D/F#]grace", true);
        styleEditor (timeEditor, "4/4");
        styleEditor (seqEditor, "V1 C V2 C B C");
        styleEditor (notesEditor, "Acoustic intro, drop to keys on the bridge…"_u, true);
        chartEditor.setFont (juce::Font (juce::FontOptions (juce::Font::getDefaultMonospacedFontName(), 15.0f, juce::Font::plain)));
    }

    String title() const override
    {
        auto* s = ctx.cloud.song (songId);
        return s != nullptr ? s->title : String ("Song");
    }
    void say (const String& s) { ctx.say (s); }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 26;
        c.button ({ x - 10, y, 120, 32 }, "Songs", BtnStyle::Link, [this] { ctx.go (Route::TeamSongs); }, Icon::ChevronLeft);
        y += 44;
        auto* s = cloud.song (songId);
        if (s == nullptr)
        {
            if (! teamStateMessage (c, ctx, x, y, w))
                c.text ("This song isn't available.", { x, y, w, 30 }, sans (17.0f), muted);
            return;
        }
        const bool md = cloud.isMD() && cloud.songIsMine (songId);
        const bool rec = cloud.canRecord() && cloud.songIsMine (songId);

        // Album-style header: the cover on the left, the song and its actions beside it
        const int top = y;
        const Rectangle<int> art (x, top, 176, 176);
        coverTile (c, ctx, *s, art.toFloat(), 8.0f);
        if (md)
        {
            const bool has = s->coverUrl.isNotEmpty();
            if (c.hovered (art) || ! has)
            {
                const auto band = art.withTrimmedTop (art.getHeight() - 34).toFloat();
                if (has || c.hovered (art))
                {
                    juce::Path p; p.addRoundedRectangle (band.getX(), band.getY(), band.getWidth(), band.getHeight(), 8.0f, 8.0f, false, false, true, true);
                    if (c.painting()) { c.g->setColour (juce::Colours::black.withAlpha (0.45f)); c.g->fillPath (p); }
                }
                c.text (has ? "Change cover" : "Add cover", band.toNearestInt(), sans (13.0f, Weight::Semibold),
                        has || c.hovered (art) ? juce::Colours::white : green, juce::Justification::centred);
            }
            c.hit (art, has ? "Change or remove the cover" : "Add a cover picture", [this, has] { coverMenu (has); }, false, 8.0f);
        }
        const int tx = x + 200, tw = w - 200;
        eyebrow (c, s->createdBy.isNotEmpty() ? "Added by " + s->createdBy : String ("Song"), tx, top + 4, tw);
        y = heading (c, s->title, tx, top + 22, tw, 32.0f) + 6;
        int cx = tx;
        auto chip = [&] (const String& t)
        {
            const int cw = Canvas::measure (t, sans (13.5f)) + 20;
            c.fill (Rectangle<int> (cx, y, cw, 26).toFloat(), sunken, 5.0f);
            c.text (t, { cx, y, cw, 26 }, sans (13.5f), inkSoft, juce::Justification::centred);
            cx += cw + 6;
        };
        if (s->key.isNotEmpty() && s->key != "?") chip ("Key " + prettyChord (s->key));
        if (s->bpm > 0) chip (String ((int) s->bpm) + " bpm");
        chip (s->timeSig);
        if (s->isPublic) chip ("On Explore");
        y += 42;

        // Actions (wrap onto a second line when the window is narrow)
        {
            int bx = tx;
            auto action = [&] (const String& label, BtnStyle st, Icon ic, std::function<void()> fn, bool enabled = true)
            {
                const int bw = Canvas::buttonWidth (label, ic);
                if (bx + bw > tx + tw) { bx = tx; y += 42; }
                c.button ({ bx, y, bw, 34 }, label, st, std::move (fn), ic, enabled);
                bx += bw + 8;
            };
            action ("Open studio", BtnStyle::Primary, Icon::Sliders, [this] { ctx.go (Route::CloudStudio, songId); });
            action ("Choir notes", BtnStyle::Secondary, Icon::File, [this] { ctx.go (Route::ChoirNotes, songId); });
            if (rec)
                action ("Split stems", BtnStyle::Secondary, Icon::Sliders, [this] { ctx.go (Route::CloudStudio, songId + "||split"); });
            if (md)
            {
                action ("Edit details", BtnStyle::Secondary, Icon::Edit, [this] { editDetails(); });
                action ("Add to setlist", BtnStyle::Secondary, Icon::Plus, [this] { addToSetlist(); });
                action (s->isPublic ? "Remove from Explore" : "Share on Explore", BtnStyle::Secondary, Icon::Upload, [this, pub = s->isPublic]
                {
                    ctx.cloud.setSongPublic (songId, ! pub, toastTo (pub ? "No longer on Explore" : "Shared on Explore"));
                });
            }
            y += 34;
        }
        y = juce::jmax (y, top + 176) + 32;

        // Tracks
        sectionTitle (c, "Tracks", x, y, w);
        y += 42;
        c.paragraph (rec ? "Upload an audio file for each part. It replaces what's there and the whole team hears it."
                         : "The parts your music director has uploaded.", x, y, w, sans (15.0f), muted, 2);
        y += 40;
        const auto clips = cloud.clips (songId);
        for (auto& key : cloud::trackKeys())
        {
            int count = 0;
            double dur = 0;
            for (auto& cl : clips) if (cl.trackKey == key && cl.active) { ++count; dur = juce::jmax (dur, cl.end()); }
            Rectangle<int> row (x, y, w, 56);
            c.card (row);
            c.fill (juce::Rectangle<float> ((float) x + 18.0f, (float) y + 23.0f, 10.0f, 10.0f), laneColour (key), 5.0f);
            c.text (cloud::trackLabel (key), { x + 40, y, 200, 56 }, sans (16.0f, Weight::Semibold), ink);
            const bool busy = uploadKey == key;
            c.text (busy ? "Uploading " + String (juce::roundToInt (uploadFraction * 100.0f)) + "%"
                         : count > 0 ? "Ready · "_u + studio::timeText (dur) : String ("No audio yet"),
                    { x + 240, y, 240, 56 }, sans (14.5f), busy ? amberText : count > 0 ? okText : faint);
            if (rec)
            {
                const auto label = count > 0 ? String ("Replace…"_u) : String ("Upload…"_u);
                c.button ({ x + w - 150, y + 8, 134, 40 }, label, BtnStyle::Chip, [this, key] { pickFile (key); }, Icon::Upload, uploadKey.isEmpty());
            }
            y += 64;
        }
        y += 16;

        // Chart
        sectionTitle (c, "Chord chart", x, y, w);
        if (md && ! editingChart)
            c.button ({ x + w - 150, y - 4, 150, 40 }, s->chart.isEmpty() ? "Add a chart" : "Edit chart", BtnStyle::Secondary, [this, s] { startChart (*s); }, Icon::Edit);
        y += 48;
        if (editingChart && md)
        {
            c.paragraph ("Start a line with # for a section (# Verse 1). Put a chord in brackets before the word it lands on: [G]Amazing [D/F#]grace.",
                         x, y, w, sans (14.5f), muted, 3);
            y += 56;
            c.place (chartEditor, { x, y, w, 300 });
            y += 316;
            eyebrow (c, "Time signature", x, y, 200);
            eyebrow (c, "Sequence", x + 180, y, 300);
            c.place (timeEditor, { x, y + 22, 160, 42 });
            c.place (seqEditor, { x + 180, y + 22, w - 180, 42 });
            y += 80;
            eyebrow (c, "Arrangement notes", x, y, 300);
            c.place (notesEditor, { x, y + 22, w, 90 });
            y += 128;
            c.button ({ x + w - 270, y, 120, 44 }, "Cancel", BtnStyle::Secondary, [this] { editingChart = false; refresh(); });
            c.button ({ x + w - 140, y, 140, 44 }, "Save chart", BtnStyle::Primary, [this] { saveChart(); });
            y += 64;
        }
        else if (s->chart.trim().isEmpty())
        {
            c.paragraph (md ? "No chart yet. Choose Add a chart." : "No chart for this song yet.", x, y, w, sans (15.5f), muted);
            y += 40;
        }
        else
        {
            c.card ({ x, y, w, 20 });
            const int h = chart (c, s->chart, x + 24, y + 22, w - 48, 17.0f, false);
            if (c.painting())
                c.card ({ x, y, w, h + 44 });
            if (c.painting())
                chart (c, s->chart, x + 24, y + 22, w - 48, 17.0f, false);
            y += h + 60;
        }

        if (md)
        {
            y += 10;
            c.button ({ x, y, 160, 44 }, "Delete song", BtnStyle::Danger, [this, t = s->title]
            {
                confirm ("Delete " + t + "?", "This removes the song, its audio and its place in every setlist, for the whole team.", "Delete", [this]
                {
                    ctx.cloud.deleteSong (songId, [safe = Component::SafePointer<CloudSongPage> (this)] (String e)
                    {
                        if (safe == nullptr) return;
                        if (e.isNotEmpty()) { safe->ctx.say (e); return; }
                        safe->ctx.say ("Song deleted");
                        safe->ctx.go (Route::TeamSongs);
                    });
                });
            }, Icon::Trash);
            y += 60;
        }
        c.setContentHeight (y + 40);
    }

    void coverMenu (bool has)
    {
        if (! has) { pickCover(); return; }
        choose ({ "Change cover", "Remove cover" }, [this] (int i)
        {
            if (i == 0) pickCover();
            else ctx.cloud.removeCover (songId, toastTo ("Cover removed"));
        });
    }

    void pickCover()
    {
        chooser = std::make_unique<juce::FileChooser> ("Choose a cover picture (square works best)", juce::File(), "*.jpg;*.jpeg;*.png");
        chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles,
                              [this, safe = Component::SafePointer<CloudSongPage> (this)] (const juce::FileChooser& fc)
        {
            if (safe == nullptr || fc.getResult() == juce::File()) return;
            ctx.say ("Saving the cover\xe2\x80\xa6"_u);
            ctx.cloud.setCover (songId, fc.getResult(), toastTo ("Cover saved. Everyone sees it in the library and on Explore."));
        });
    }

private:
    std::function<void (String)> toastTo (const String& ok)
    {
        return [safe = Component::SafePointer<CloudSongPage> (this), ok] (String e)
        {
            if (safe == nullptr) return;
            safe->ctx.say (e.isNotEmpty() ? e : ok);
            safe->refresh();
        };
    }

    void editDetails()
    {
        auto* s = ctx.cloud.song (songId);
        if (s == nullptr) return;
        askText ("Song details", {}, { "Title", "Key (like G or Bb)", "BPM", "Time signature" },
                 { s->title, s->key, s->bpm > 0 ? String ((int) s->bpm) : String(), s->timeSig }, "Save", [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) { ctx.say ("A song needs a title."); return; }
            ctx.cloud.updateSong (songId, v[0], v[1], v[2].getDoubleValue(), v[3].isEmpty() ? String ("4/4") : v[3], toastTo ("Saved"));
        });
    }

    void addToSetlist()
    {
        juce::StringArray names, ids;
        for (auto& sl : ctx.cloud.setlists())
        {
            bool has = false;
            for (auto& x : sl.songs) has = has || x.songId == songId;
            if (has) continue;
            names.add (sl.title + (sl.serviceDate.isNotEmpty() ? "  ·  "_u + shortDate (sl.serviceDate) : String()));
            ids.add (sl.id);
        }
        if (names.isEmpty()) { ctx.say ("It's already on every setlist, or there are no setlists yet."); return; }
        choose (names, [this, ids] (int i) { ctx.cloud.addSongToSetlist (ids[i], songId, toastTo ("Added to the setlist")); });
    }

    void pickFile (const String& key)
    {
        chooser = std::make_unique<juce::FileChooser> ("Choose the audio for " + cloud::trackLabel (key), juce::File(), 
                                                      #if JUCE_MAC
                                                       "*.mp3;*.wav;*.flac;*.aif;*.aiff;*.m4a");
                                                      #else
                                                       "*.mp3;*.wav;*.flac;*.aif;*.aiff");   // M4A only decodes on macOS
                                                      #endif
        chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles,
                              [this, key, safe = Component::SafePointer<CloudSongPage> (this)] (const juce::FileChooser& fc)
        {
            if (safe == nullptr) return;
            const auto file = fc.getResult();
            if (file == juce::File()) return;
            uploadKey = key;
            uploadFraction = 0.0f;
            refresh();
            ctx.cloud.uploadTrack (songId, key, file,
                                   [safe] (float f) { if (safe != nullptr) { safe->uploadFraction = f; safe->repaint(); } },
                                   [safe, key] (String e)
            {
                if (safe == nullptr) return;
                safe->uploadKey = {};
                safe->ctx.say (e.isNotEmpty() ? e : cloud::trackLabel (key) + " uploaded");
                safe->refresh();
            });
        });
    }

    void startChart (const cloud::Song& s)
    {
        chartEditor.setText (s.chart, false);
        timeEditor.setText (s.timeSig, false);
        seqEditor.setText (s.sequence, false);
        notesEditor.setText (s.arrangementNotes, false);
        editingChart = true;
        refresh();
    }

    void saveChart()
    {
        ctx.cloud.updateChart (songId, chartEditor.getText(), timeEditor.getText().isEmpty() ? String ("4/4") : timeEditor.getText(),
                               seqEditor.getText(), notesEditor.getText(), [safe = Component::SafePointer<CloudSongPage> (this)] (String e)
        {
            if (safe == nullptr) return;
            safe->ctx.say (e.isNotEmpty() ? e : String ("Chart saved"));
            if (e.isEmpty()) safe->editingChart = false;
            safe->refresh();
        });
    }

    String songId, uploadKey;
    float uploadFraction = 0.0f;
    bool editingChart = false;
    juce::TextEditor chartEditor, timeEditor, seqEditor, notesEditor;
    std::unique_ptr<juce::FileChooser> chooser;
};

// ===========================================================================
// Choir notes: the rehearsal sheet for a song
// ===========================================================================
class ChoirNotesPage : public Page, private juce::Timer
{
public:
    ChoirNotesPage (AppContext& c, const String& id) : Page (c), songId (id)
    {
        if (auto* s = ctx.cloud.song (songId)) notes = s->choirNotes;
        styleEditor (leadEditor, "Who leads");
        styleEditor (artistEditor, "Original artist or arranger");
        leadEditor.setText (notes.lead, false);
        artistEditor.setText (notes.artist, false);
        leadEditor.onTextChange = [this] { notes.lead = leadEditor.getText(); edited(); };
        artistEditor.onTextChange = [this] { notes.artist = artistEditor.getText(); edited(); };
        buildEditors();
    }

    ~ChoirNotesPage() override
    {
        stopTimer();
        if (dirty) flush();
    }

    String title() const override
    {
        auto* s = ctx.cloud.song (songId);
        return s != nullptr ? "Choir notes · "_u + s->title : String ("Choir notes");
    }

    void say (const String& s) { ctx.say (s); }

    static const juce::StringArray& sections()
    {
        static const juce::StringArray v { "Intro", "Verse", "Verse 1", "Verse 2", "Verse 3", "Pre-Chorus", "Chorus", "Bridge", "Vamp", "Drive", "Tag", "Special",
                                           "Interlude", "Instrumental", "Breakdown", "Reprise", "Modulation", "Outro", "Ending" };
        return v;
    }
    static const juce::StringArray& partsList()
    {
        static const juce::StringArray v { "All", "Lead", "Unison", "Soprano", "Alto", "Tenor", "Bass", "Sop + Alto", "Ten + Bass", "Alto + Tenor", "Ladies", "Men",
                                           "Choir only", "Band only", "Call & response" };
        return v;
    }
    static const juce::StringArray& chips()
    {
        static const juce::StringArray v { "Build", "Soft", "Big", "A cappella", "Band out", "Hold last note", "Key change up", "Cut on 1", "Clap",
                                           "Repeat till cue", "Lead ad-lib", "Breathe after line 2", "Drums only", "Watch the director" };
        return v;
    }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 26;
        c.button ({ x - 10, y, 140, 32 }, "Choir notes", BtnStyle::Link, [this] { flushNow(); ctx.go (Route::ChoirNotesList); }, Icon::ChevronLeft);
        y += 44;
        auto* s = cloud.song (songId);
        if (s == nullptr)
        {
            if (! teamStateMessage (c, ctx, x, y, w))
                c.text ("This song isn't available.", { x, y, w, 30 }, sans (17.0f), muted);
            return;
        }
        const bool md = cloud.isMD() && cloud.songIsMine (songId);

        eyebrow (c, "Choir notes", x, y, w);
        y = heading (c, s->title, x, y + 18, w - 420, 36.0f) + 6;

        // Export
        {
            int bx = x + w;
            auto btn = [&] (const String& label, Icon ic, std::function<void()> fn)
            {
                const int bw = Canvas::buttonWidth (label, ic);
                bx -= bw;
                c.button ({ bx, 46, bw, 42 }, label, BtnStyle::Secondary, std::move (fn), ic);
                bx -= 10;
            };
            btn ("Phone images", Icon::Download, [this] { savePhoneImages(); });
            btn ("Copy text", Icon::File, [this]
            {
                if (auto* sg = ctx.cloud.song (songId))
                {
                    auto copy = *sg;
                    copy.choirNotes = notes;
                    juce::SystemClipboard::copyTextToClipboard (cloud::choirSheetText (copy));
                    ctx.say ("Sheet copied");
                }
            });
        }

        // Facts
        {
            String facts = "Key " + prettyChord (s->key.isEmpty() ? String ("C") : s->key);
            if (s->bpm > 0) facts << "   " << String ((int) s->bpm) << " bpm";
            facts << "   " << s->timeSig;
            c.text (facts, { x, y, w, 26 }, sans (16.0f, Weight::Semibold), inkSoft);
            y += 34;
            c.paragraph ("Key, tempo and time come from the song. Change them in Edit details.", x, y, w, sans (13.5f), faint, 1);
            y += 28;
        }
        eyebrow (c, "Lead", x, y, 300);
        eyebrow (c, "Artist or arranger", x + w / 2 + 6, y, 300);
        leadEditor.setReadOnly (! md);
        artistEditor.setReadOnly (! md);
        c.place (leadEditor, { x, y + 22, w / 2 - 6, 42 });
        c.place (artistEditor, { x + w / 2 + 6, y + 22, w / 2 - 6, 42 });
        y += 86;

        if (notes.rows.isEmpty())
        {
            c.card ({ x, y, w, 130 });
            c.paragraph (md ? "No sections yet. Add the song's sections (intro, verse, chorus...) with how many times each is sung and who sings."
                            : "The music director hasn't written choir notes for this song yet.", x + 24, y + 26, w - 48, sans (16.0f), muted, 3);
            if (md)
                c.button ({ x + 24, y + 78, 190, 40 }, "Start from an example", BtnStyle::Secondary, [this] { loadExample(); });
            y += 150;
        }

        // Header row
        if (! notes.rows.isEmpty())
        {
            c.text ("SECTION", { x + 52, y, 200, 20 }, sans (12.0f, Weight::Bold), muted);
            c.text ("TIMES", { x + 300, y, 100, 20 }, sans (12.0f, Weight::Bold), muted);
            c.text ("PARTS", { x + 410, y, 200, 20 }, sans (12.0f, Weight::Bold), muted);
            y += 24;
        }

        for (int i = 0; i < notes.rows.size(); ++i)
        {
            auto& r = notes.rows.getReference (i);
            Rectangle<int> card (x, y, w, 104);
            c.card (card);
            c.text (String (i + 1), { x + 16, y + 12, 28, 40 }, sans (20.0f, Weight::Bold), amberText);
            if (md)
                c.grip (rowDrag, i, card, { x + 10, y + 56, 30, 38 }, "Move section " + String (i + 1), [this] (int from, int to)
                {
                    notes.rows.move (from, to);
                    buildEditors();
                    edited();
                    refresh();
                });
            const int by = y + 12;
            auto pill = [&] (Rectangle<int> rect, const String& label, std::function<void()> fn)
            {
                c.fill (rect.toFloat(), md ? sunken : surface2, 8.0f);
                c.text (label, rect.reduced (14, 0), sans (16.0f, Weight::Semibold), ink);
                if (md)
                {
                    c.icon (Icon::ChevronDown, { (float) rect.getRight() - 28.0f, (float) rect.getCentreY() - 8.0f, 16.0f, 16.0f }, muted);
                    c.hit (rect, label, std::move (fn), false, 8.0f);
                }
            };
            pill ({ x + 52, by, 236, 40 }, r.sec.isEmpty() ? String ("Section") : r.sec, [this, i]
            {
                choose (sections(), [this, i] (int k) { notes.rows.getReference (i).sec = sections()[k]; edited(); refresh(); }, sections().indexOf (notes.rows[i].sec));
            });
            pill ({ x + 300, by, 100, 40 }, String (r.times) + (r.half ? "\xc2\xbd"_u : String()) + "\xc3\x97"_u, [this, i]
            {
                juce::StringArray t;
                for (int k = 1; k <= 8; ++k) t.add (String (k) + juce::String::fromUTF8 ("\xc3\x97"));
                choose (t, [this, i] (int k) { notes.rows.getReference (i).times = k + 1; edited(); refresh(); }, notes.rows[i].times - 1);
            });
            pill ({ x + 410, by, 230, 40 }, r.parts.isEmpty() ? String ("All") : r.parts, [this, i]
            {
                choose (partsList(), [this, i] (int k) { notes.rows.getReference (i).parts = partsList()[k]; edited(); refresh(); }, partsList().indexOf (notes.rows[i].parts));
            });
            if (md)
            {
                c.button ({ x + 650, by, 46, 40 }, juce::String::fromUTF8 ("\xc2\xbd"), r.half ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i]
                {
                    auto& rr = notes.rows.getReference (i);
                    rr.half = ! rr.half;
                    edited();
                    refresh();
                }, Icon::None, true, "Add a half");
                int tx = x + w - 20;
                tx -= 40; c.iconButton ({ tx, by, 40, 40 }, Icon::Trash, "Delete section", [this, i] { notes.rows.remove (i); buildEditors(); edited(); refresh(); }, muted);
                tx -= 42; c.iconButton ({ tx, by, 40, 40 }, Icon::File, "Duplicate section", [this, i] { notes.rows.insert (i + 1, notes.rows[i]); buildEditors(); edited(); refresh(); }, muted);
                tx -= 42; c.iconButton ({ tx, by, 40, 40 }, Icon::ChevronDown, "Move down", [this, i]
                {
                    if (i < notes.rows.size() - 1) { notes.rows.swap (i, i + 1); buildEditors(); edited(); refresh(); }
                }, muted);
                tx -= 42; c.iconButton ({ tx, by, 40, 40 }, Icon::ChevronUp, "Move up", [this, i]
                {
                    if (i > 0) { notes.rows.swap (i, i - 1); buildEditors(); edited(); refresh(); }
                }, muted);
            }
            if (i < noteEditors.size())
            {
                noteEditors[i]->setReadOnly (! md);
                c.place (*noteEditors[i], { x + 52, y + 56, w - 72, 38 });
            }
            y += 116;
        }

        c.dropLine (rowDrag, x, w);
        if (md)
        {
            c.button ({ x, y, 160, 44 }, "Add section", BtnStyle::Primary, [this]
            {
                cloud::ChoirRow r;
                r.sec = notes.rows.isEmpty() ? "Intro" : "Verse";
                r.parts = notes.rows.isEmpty() ? "Band only" : notes.rows.getLast().parts;
                notes.rows.add (r);
                buildEditors();
                edited();
                refresh();
            }, Icon::Plus);
            y += 60;
            eyebrow (c, "Quick notes (added to the section you last edited)", x, y, w);
            y += 26;
            int cx = x;
            for (auto& t : chips())
            {
                const int cw = Canvas::measure (t, sans (14.0f, Weight::Semibold)) + 28;
                if (cx + cw > x + w) { cx = x; y += 44; }
                c.button ({ cx, y, cw, 36 }, t, BtnStyle::Chip, [this, t]
                {
                    const int i = juce::jlimit (0, juce::jmax (0, notes.rows.size() - 1), lastRow);
                    if (notes.rows.isEmpty()) return;
                    auto& r = notes.rows.getReference (i);
                    r.notes = (r.notes.isNotEmpty() ? r.notes.trimEnd() + " · "_u : String()) + t;
                    if (i < noteEditors.size()) noteEditors[i]->setText (r.notes, false);
                    edited();
                    refresh();
                });
                cx += cw + 8;
            }
            y += 52;
        }

        c.paragraph (md ? status : String(), x, y + 4, w, sans (14.0f), muted);
        c.setContentHeight (y + 60);
    }

private:
    /** Phone-shaped pictures of the sheet, to send in WhatsApp. */
    void savePhoneImages()
    {
        if (notes.rows.isEmpty()) { ctx.say ("Add some sections first."); return; }
        chooser = std::make_unique<juce::FileChooser> ("Choose where to save the pictures",
                                                       juce::File::getSpecialLocation (juce::File::userPicturesDirectory));
        chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectDirectories,
                              [this, safe = Component::SafePointer<ChoirNotesPage> (this)] (const juce::FileChooser& fc)
        {
            if (safe == nullptr) return;
            const auto folder = fc.getResult();
            if (folder == juce::File()) return;
            auto* s = ctx.cloud.song (songId);
            if (s == nullptr) return;
            const auto files = saveChoirSheetImages (*s, notes, folder);
            if (files.isEmpty()) { ctx.say ("Couldn't save the pictures there."); return; }
            ctx.say (files.size() == 1 ? String ("Saved 1 picture, ready to send") : "Saved " + String (files.size()) + " pictures, ready to send");
            files[0].revealToUser();
        });
    }

    void edited()
    {
        dirty = true;
        status = "Saving…"_u;
        startTimer (800);
    }

    void timerCallback() override { flush(); }
    void flushNow() { stopTimer(); if (dirty) flush(); }

    void flush()
    {
        stopTimer();
        dirty = false;
        ctx.cloud.saveChoirNotes (songId, notes, [safe = Component::SafePointer<ChoirNotesPage> (this)] (String e)
        {
            if (safe == nullptr) return;
            safe->status = e.isNotEmpty() ? e : String ("Saved for the whole team");
            safe->refresh();
        });
    }

    void buildEditors()
    {
        noteEditors.clear();
        for (int i = 0; i < notes.rows.size(); ++i)
        {
            auto* e = noteEditors.add (new juce::TextEditor());
            styleEditor (*e, "Notes: dynamics, cues, who ad-libs, where to breathe…"_u);
            e->setText (notes.rows[i].notes, false);
            e->onTextChange = [this, i, e]
            {
                if (i < notes.rows.size()) notes.rows.getReference (i).notes = e->getText();
                lastRow = i;
                edited();
            };
            e->onFocusLost = [this, i] { lastRow = i; };
        }
    }

    void loadExample()
    {
        auto row = [] (const char* sec, int times, bool half, const char* parts, const char* n)
        {
            cloud::ChoirRow r;
            r.sec = sec; r.times = times; r.half = half; r.parts = parts; r.notes = juce::String::fromUTF8 (n);
            return r;
        };
        notes.rows.clear();
        notes.rows.add (row ("Intro", 1, false, "Band only", "Keys pad, no drums"));
        notes.rows.add (row ("Verse", 2, false, "Lead", "Soft \xc2\xb7 breathe after line 2"));
        notes.rows.add (row ("Chorus", 2, false, "All", "Build \xc2\xb7 sopranos on the high line second time"));
        notes.rows.add (row ("Bridge", 4, false, "Call & response", "Lead ad-lib \xc2\xb7 band out on the 3rd"));
        notes.rows.add (row ("Tag", 2, true, "All", "Hold last note"));
        buildEditors();
        edited();
        refresh();
    }

    String songId, status;
    std::unique_ptr<juce::FileChooser> chooser;
    DragList rowDrag;
    cloud::ChoirNotes notes;
    juce::TextEditor leadEditor, artistEditor;
    juce::OwnedArray<juce::TextEditor> noteEditors;
    int lastRow = 0;
    bool dirty = false;
};

// ===========================================================================
// Choir notes: every song's rehearsal sheet
// ===========================================================================
class ChoirNotesListPage : public Page
{
public:
    explicit ChoirNotesListPage (AppContext& c) : Page (c) {}
    String title() const override { return "Choir notes"; }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        eyebrow (c, cloud.team().name, x, y, w);
        y = heading (c, "Choir notes", x, y + 18, w) + 8;
        y += c.paragraph (cloud.isMD() ? "A rehearsal sheet for each song: the sections, how many times each is sung, who sings, and your notes. Open a song to write or change its sheet."
                                       : "Your music director's rehearsal sheet for each song: the sections, how many times, who sings, and notes.",
                          x, y, w, sans (16.0f), muted, 3) + 22;
        if (teamStateMessage (c, ctx, x, y, w)) return;
        if (cloud.library().isEmpty())
        {
            c.paragraph ("No songs yet. Add a song first, then write its choir notes.", x, y, w, sans (16.0f), muted);
            return;
        }
        for (int pass = 0; pass < 2; ++pass)
        {
            bool any = false;
            for (auto& s : cloud.library())
            {
                const bool has = ! s.choirNotes.rows.isEmpty();
                if (has != (pass == 0)) continue;
                if (! has && ! cloud.isMD()) continue;
                if (! any)
                {
                    eyebrow (c, pass == 0 ? "Sheets" : "Songs without a sheet yet", x, y, w);
                    y += 26;
                    any = true;
                }
                Rectangle<int> row (x, y, w, 72);
                c.card (row, c.hovered (row) ? surface2 : surface);
                c.iconCircle (Icon::File, { (float) x + 16.0f, (float) y + 16.0f, 40.0f, 40.0f }, has ? amberBg : sunken, has ? amberText : muted);
                c.text (s.title, { x + 72, y + 12, w - 330, 26 }, sans (17.0f, Weight::Semibold), ink);
                String detail;
                if (has)
                {
                    juce::StringArray secs;
                    for (auto& r : s.choirNotes.rows) if (secs.size() < 6) secs.add (r.sec);
                    detail = plural (s.choirNotes.rows.size(), "section") + " · "_u + secs.joinIntoString (", ");
                    if (s.choirNotes.lead.isNotEmpty()) detail << " · Lead: "_u << s.choirNotes.lead;
                }
                else detail = "Write the sheet";
                c.text (detail, { x + 72, y + 38, w - 250, 22 }, sans (14.0f), muted);
                int bx = x + w - 44;
                c.icon (Icon::ChevronRight, { (float) bx, (float) y + 26.0f, 20.0f, 20.0f }, muted);
                if (s.key.isNotEmpty() && s.key != "?")
                {
                    bx -= juce::jmax (28, Canvas::measure (prettyChord (s.key), sans (13.0f, Weight::Bold)) + 12) + 12;
                    c.keyChip (bx, y + 36, prettyChord (s.key));
                }
                const auto id = s.id;
                c.hit (row, "Choir notes for " + s.title, [this, id] { ctx.go (Route::ChoirNotes, id); }, false, 12.0f);
                y += 82;
            }
            if (any) y += 14;
        }
        c.setContentHeight (y + 40);
    }
};

std::unique_ptr<Page> makeChoirNotesList (AppContext& c)                 { return std::make_unique<ChoirNotesListPage> (c); }
std::unique_ptr<Page> makeTeamPage (AppContext& c)                       { return std::make_unique<TeamPageImpl> (c); }
std::unique_ptr<Page> makeNotices (AppContext& c)                        { return std::make_unique<NoticesPageImpl> (c); }
std::unique_ptr<Page> makeCloudSong (AppContext& c, const String& id)    { return std::make_unique<CloudSongPage> (c, id); }
std::unique_ptr<Page> makeChoirNotes (AppContext& c, const String& id)   { return std::make_unique<ChoirNotesPage> (c, id); }
} // namespace hmd
