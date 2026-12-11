#include "PageList.h"
#include "CloudCommon.h"
#include "../../Separation/Splitter.h"
#include "../../Logic/Harmony.h"
#include "../../Separation/Transcriber.h"
#include "../PianoRoll.h"
#include "BinaryData.h"

// The worship-team app: the same team, setlists, songs and takes as the web app.

namespace hmd
{
using namespace ui;
using cloud::CloudStore;

using namespace cloudui;

// ===========================================================================
// Sign in
// ===========================================================================
class SignInPage : public Page
{
public:
    explicit SignInPage (AppContext& c) : Page (c)
    {
        styleEditor (email, "you@church.org");
        styleEditor (password, "Password");
        password.setPasswordCharacter ((juce::juce_wchar) 0x2022);
        email.setText (ctx.cloud.email(), false);
        email.onReturnKey = [this] { password.grabKeyboardFocus(); };
        password.onReturnKey = [this] { submit(); };
        email.setTitle ("Email");
        password.setTitle ("Password");
    }

    String title() const override { return "Sign in"; }
    bool fullScreen() const override { return true; }
    bool scrolls() const override { return false; }

    void render (Canvas& c) override
    {
        const int W = c.width(), H = c.height();
        c.fill (Rectangle<int> (0, 0, W, H), bg);

        int formX = 0, formW = W;
        if (W >= 960)
        {
            const int panelW = (int) (W * 0.42f);
            c.fill (Rectangle<int> (0, 0, panelW, H), green);
            c.icon (Icon::Logo, { 56.0f, 56.0f, 34.0f, 34.0f }, juce::Colours::white, 1.6f);
            c.text ("HARMONIEMD", { 100, 56, 300, 34 }, sans (16.0f, Weight::Bold), juce::Colours::white);
            int y = H / 2 - 150;
            y += c.paragraph ("Your worship team's rehearsal room."_u, 56, y, panelW - 112, serif (40.0f), juce::Colours::white, 3) + 28;
            for (auto* line : { "Learn your part with the soprano, alto, tenor and bass mixer",
                                "Record takes the whole team hears, on the web and here",
                                "Service order, charts and RSVPs in one place" })
            {
                c.icon (Icon::Check, { 56.0f, (float) y + 2.0f, 20.0f, 20.0f }, onGreen, 2.0f);
                y += c.paragraph (line, 88, y, panelW - 144, sans (17.0f), onGreen, 2) + 14;
            }
            formX = panelW;
            formW = W - panelW;
        }

        const int fw = juce::jmin (400, formW - 64);
        const int fx = formX + (formW - fw) / 2;
        int y = juce::jmax (40, H / 2 - 230);
        y = heading (c, "Sign in", fx, y, fw, 40.0f) + 6;
        y += c.paragraph ("Use the same email and password as the HarmonieMD web app.", fx, y, fw, sans (16.0f), muted, 2) + 28;

        eyebrow (c, "Email", fx, y, fw);
        c.place (email, { fx, y + 22, fw, 44 });
        y += 84;
        eyebrow (c, "Password", fx, y, fw);
        c.place (password, { fx, y + 22, fw, 44 });
        y += 84;

        if (error.isNotEmpty())
        {
            const int h = Canvas::paragraphHeight (error, fw - 28, sans (15.0f)) + 20;
            c.fill (Rectangle<int> (fx, y, fw, h).toFloat(), redBg, 8.0f);
            c.paragraph (error, fx + 14, y + 10, fw - 28, sans (15.0f), redText);
            y += h + 14;
        }

        c.button ({ fx, y, fw, 48 }, busy ? "Signing in…"_u : String ("Sign in"), BtnStyle::Primary, [this] { submit(); }, Icon::None, ! busy);
        y += 64;
        c.button ({ fx, y, fw, 44 }, "Explore public songs without signing in", BtnStyle::Secondary, [this] { ctx.go (Route::Explore); }, Icon::Search);
        y += 64;
        c.paragraph ("New to HarmonieMD? Create your account and your team in the web app, then sign in here.",
                     fx, y, fw, sans (14.5f), muted, 3);
    }

private:
    void submit()
    {
        if (busy) return;
        const auto e = email.getText().trim();
        const auto p = password.getText();
        if (e.isEmpty() || p.isEmpty())
        {
            error = "Enter your email and password.";
            refresh();
            return;
        }
        busy = true;
        error = {};
        refresh();
        ctx.cloud.signIn (e, p, safely ([this, safe = juce::Component::SafePointer<SignInPage> (this)] (String err)
        {
            if (safe == nullptr) return;
            busy = false;
            if (! ctx.cloud.signedIn())
            {
                error = err.isNotEmpty() ? err : String ("Couldn't sign in.");
                refresh();
                return;
            }
            password.clear();
            ctx.say ("Signed in");
            ctx.go (Route::Setlists);
        }));
    }

    juce::TextEditor email, password;
    String error;
    bool busy = false;
};

// ===========================================================================
// Setlists
// ===========================================================================
class SetlistsPage : public Page
{
public:
    explicit SetlistsPage (AppContext& c) : Page (c) {}
    String title() const override { return "Setlists"; }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        y = heading (c, "Setlists", x, y, w - 200) + 4;
        c.text (cloud.team().name.isNotEmpty() ? cloud.team().name + " \xc2\xb7 services and rehearsals"_u : String ("Services and rehearsals"),
                { x, y, w - 220, 20 }, sans (14.5f), muted);
        y += 36;
        if (cloud.isMD())
        {
            const int bw = Canvas::buttonWidth ("New setlist", Icon::Plus);
            c.button ({ x + w - bw, 40, bw, 34 }, "New setlist", BtnStyle::Primary, [this] { newSetlist(); }, Icon::Plus);
        }

        if (teamStateMessage (c, ctx, x, y, w))
        {
            c.setContentHeight (y + 200);
            return;
        }

        juce::Array<const cloud::Setlist*> upcoming, past;
        const auto today = Date::today();
        for (auto& s : cloud.setlists())
        {
            if (! s.published() && ! cloud.isMD() && ! cloud.canRecord())
                continue;   // members see published setlists, like the web app
            const auto d = Date::fromKey (s.serviceDate.isNotEmpty() ? s.serviceDate : s.date);
            (d.year > 1970 && d < today ? past : upcoming).add (&s);
        }
        if (upcoming.isEmpty() && past.isEmpty())
        {
            c.card ({ x, y, w, 120 });
            c.paragraph (cloud.isMD() ? "No setlists yet. Choose New setlist to plan your next service."
                                      : "No setlists yet. Your music director will add them here.",
                         x + 24, y + 24, w - 48, sans (15.0f), muted, 3);
            c.setContentHeight (y + 160);
            return;
        }

        // Columns
        const int dateX = x + 20, titleX = x + 132, statusX = x + w - 150, songsX = statusX - 110;
        auto table = [&] (const String& label, const juce::Array<const cloud::Setlist*>& rows, const String& none)
        {
            c.text (label, { x, y, 300, 20 }, sans (14.0f, Weight::Semibold), ink);
            c.text (String (rows.size()), { x + Canvas::measure (label, sans (14.0f, Weight::Semibold)) + 8, y, 40, 20 }, sans (13.0f), faint);
            y += 28;
            const int top = y;
            if (rows.isEmpty())
            {
                c.card ({ x, top, w, 64 }, surface2, lineSoft);
                c.text (none, { x + 20, top, w - 40, 64 }, sans (14.5f), muted);
                y = top + 64 + 32;
                return;
            }
            const int h = 34 + rows.size() * 64;
            c.card ({ x, top, w, h });
            c.fill (Rectangle<int> (x + 1, top + 1, w - 2, 33).toFloat(), surface2, 7.0f);
            c.hline (top + 34, x, x + w, lineSoft);
            for (auto [cx, t] : { std::pair<int, const char*> { dateX, "Date" }, { titleX, "Service" }, { songsX, "Songs" }, { statusX, "Status" } })
                c.text (t, { cx, top, 120, 34 }, sans (12.5f, Weight::Semibold), faint);
            y = top + 34;
            if (rows.isEmpty())
            {
                c.text (none, { titleX, y, w - 200, 64 }, sans (14.5f), muted);
                y += 64;
            }
            for (int i = 0; i < rows.size(); ++i)
            {
                const auto& s = *rows[i];
                Rectangle<int> row (x + 1, y, w - 2, 64);
                if (i > 0) c.hline (y, x + 16, x + w - 16, lineSoft);
                if (c.hovered (row)) c.fill (row.toFloat().reduced (0.0f, 1.0f), greenTint, i == rows.size() - 1 ? 7.0f : 0.0f);
                const auto d = Date::fromKey (s.serviceDate.isNotEmpty() ? s.serviceDate : s.date);
                if (d.year > 1970)
                {
                    c.text (d.weekdayShort(), { dateX, y + 13, 100, 17 }, sans (12.5f), muted);
                    c.text (String (d.day) + " " + d.monthShort(), { dateX, y + 30, 100, 20 }, sans (15.0f, Weight::Semibold), ink);
                }
                else
                    c.text ("No date", { dateX, y, 100, 64 }, sans (13.5f), faint);
                c.text (s.title, { titleX, y + 12, songsX - titleX - 16, 21 }, sans (15.0f, Weight::Semibold), ink);
                juce::StringArray bits;
                if (s.serviceTimes.size() > 0) bits.add (s.serviceTimes.joinIntoString (" & "));
                if (s.callTime.isNotEmpty()) bits.add ("call " + s.callTime);
                if (s.location.isNotEmpty()) bits.add (s.location);
                if (d.year > 1970 && ! (d < today))
                {
                    const int days = today.daysTo (d);
                    bits.insert (0, days == 0 ? String ("Today") : days == 1 ? String ("Tomorrow") : "In " + String (days) + " days");
                }
                c.text (bits.isEmpty() ? String ("No times set") : bits.joinIntoString (" \xc2\xb7 "_u), { titleX, y + 34, songsX - titleX - 16, 19 }, sans (13.5f), muted);
                c.text (plural (s.songs.size(), "song"), { songsX, y, 100, 64 }, sans (14.0f), inkSoft);
                const auto st = s.published() ? String ("Published") : String ("Draft");
                c.badge (statusX, row.getCentreY(), s.published() ? Tone::Ok : Tone::Draft, st);
                c.icon (Icon::ChevronRight, { (float) x + w - 36.0f, (float) row.getCentreY() - 8.0f, 16.0f, 16.0f }, faint);
                const auto id = s.id;
                c.hit (row, "Open " + s.title, [this, id] { ctx.go (Route::Setlist, id); }, false, 0.0f);
                y += 64;
            }
            y += 32;
        };
        table ("Upcoming", upcoming, cloud.isMD() ? "Nothing planned yet. Choose New setlist." : "Nothing planned yet.");
        if (! past.isEmpty())
        {
            std::reverse (past.begin(), past.end());   // most recent first
            table ("Past", past, {});
        }
        c.setContentHeight (y + 20);
    }

private:
    void newSetlist()
    {
        const auto sunday = Date::today().nextWeekday (0, true);
        askText ("New setlist", "Members see it once you publish it.", { "Title", "Service date (YYYY-MM-DD)" },
                 { "Sunday service", sunday.key() }, "Create", [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) return;
            ctx.cloud.createSetlist (v[0], v[1], safely ([this] (String e) { ctx.say (e.isNotEmpty() ? e : String ("Setlist created")); }));
        });
    }
};

// ===========================================================================
// One setlist: service details, RSVP, service order, songs and team
// ===========================================================================
class SetlistPage : public Page
{
public:
    SetlistPage (AppContext& c, const String& id) : Page (c), setlistId (id)
    {
        ctx.cloud.loadSetlistDetail (setlistId);
        ctx.cloud.loadAvailability();
    }

    String title() const override
    {
        auto* s = ctx.cloud.setlist (setlistId);
        return s != nullptr ? s->title : String ("Setlist");
    }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 26;
        c.button ({ x - 10, y, 120, 32 }, "Setlists", BtnStyle::Link, [this] { ctx.go (Route::Setlists); }, Icon::ChevronLeft);
        y += 44;

        auto* s = cloud.setlist (setlistId);
        if (s == nullptr)
        {
            if (! teamStateMessage (c, ctx, x, y, w))
                c.text ("This setlist isn't available.", { x, y, w, 30 }, sans (17.0f), muted);
            return;
        }

        eyebrow (c, s->when(), x, y, w);
        y = heading (c, s->title, x, y + 18, w - 220) + 8;
        if (cloud.isMD())
        {
            const auto label = s->published() ? String ("Unpublish") : String ("Publish");
            const int bw = Canvas::buttonWidth (label) + 8;
            c.button ({ x + w - bw, 82, bw, 42 }, label, s->published() ? BtnStyle::Secondary : BtnStyle::Primary, [this, pub = s->published()]
            {
                ctx.cloud.setPublished (setlistId, ! pub, safely ([this, pub] (String e) { ctx.say (e.isNotEmpty() ? e : String (pub ? "Back to draft" : "Published to the team")); }));
            });
        }
        c.badge (x, y + 12, s->published() ? Tone::Ok : Tone::Draft, s->published() ? "Published" : "Draft");
        if (cloud.isMD())
        {
            c.button ({ x + 110, y - 2, 130, 38 }, "Edit details", BtnStyle::Chip, [this] { editDetails(); }, Icon::Edit);
            c.button ({ x + 250, y - 2, 120, 38 }, "Delete", BtnStyle::Chip, [this, t = s->title]
            {
                confirm ("Delete " + t + "?", "The setlist and its roster are removed for everyone. The songs stay in the library.", "Delete", [this]
                {
                    ctx.cloud.deleteSetlist (setlistId, [safe = juce::Component::SafePointer<SetlistPage> (this)] (String e)
                    {
                        if (safe == nullptr) return;
                        if (e.isNotEmpty()) { safe->ctx.say (e); return; }
                        safe->ctx.say ("Setlist deleted");
                        safe->ctx.go (Route::Setlists);
                    });
                });
            }, Icon::Trash);
        }
        y += cloud.isMD() ? 52 : 34;

        // Service details
        {
            int cx = x;
            auto chip = [&] (Icon ic, const String& text)
            {
                const int tw = Canvas::measure (text, sans (15.0f)) + 46;
                c.fill (Rectangle<int> (cx, y, tw, 36).toFloat(), surface, 18.0f);
                c.outline (Rectangle<int> (cx, y, tw, 36).toFloat(), line, 18.0f);
                c.icon (ic, { (float) cx + 12.0f, (float) y + 9.0f, 18.0f, 18.0f }, green);
                c.text (text, { cx + 36, y, tw - 40, 36 }, sans (15.0f), inkSoft);
                cx += tw + 10;
            };
            if (s->serviceTimes.size() > 0) chip (Icon::Clock, "Service " + s->serviceTimes.joinIntoString (" & "));
            if (s->callTime.isNotEmpty()) chip (Icon::Teams, "Team call " + s->callTime);
            if (s->location.isNotEmpty()) chip (Icon::Pin, s->location);
            if (cx > x) y += 50;
        }
        if (s->description.isNotEmpty())
            y += c.paragraph (s->description, x, y, w, sans (16.0f), inkSoft, 4) + 16;
        if (s->notes.isNotEmpty())
        {
            const int h = Canvas::paragraphHeight (s->notes, w - 48, sans (15.5f)) + 52;
            c.fill (Rectangle<int> (x, y, w, h).toFloat(), amberTint, 10.0f);
            c.outline (Rectangle<int> (x, y, w, h).toFloat(), amberLine, 10.0f);
            eyebrow (c, "Notes from the MD", x + 24, y + 14, w - 48, amberText);
            c.paragraph (s->notes, x + 24, y + 36, w - 48, sans (15.5f), ink);
            y += h + 18;
        }

        // RSVP
        if (cloud.me() != nullptr && ! cloud.isMD())
        {
            const auto* mine = cloud.myAttendance (setlistId);
            const auto status = mine != nullptr ? mine->status : String();
            Rectangle<int> card (x, y, w, 72);
            c.card (card, status == "confirmed" ? okBg : status == "declined" ? redBg : surface);
            c.text (status == "confirmed" ? "You're confirmed for this service"_u
                    : status == "declined" ? "You've said you can't make it"_u : String ("Will you be at this service?"),
                    { x + 22, y, w - 360, 72 }, sans (17.0f, Weight::Semibold), ink);
            c.button ({ x + w - 330, y + 16, 160, 40 }, "I'll be there"_u, status == "confirmed" ? BtnStyle::Primary : BtnStyle::Secondary,
                      [this] { respond ("confirmed"); }, Icon::Check);
            c.button ({ x + w - 160, y + 16, 144, 40 }, "Can't make it"_u, status == "declined" ? BtnStyle::Danger : BtnStyle::Secondary,
                      [this] { respond ("declined"); }, Icon::Cross);
            y += 92;
        }

        // Service order
        const auto& order = cloud.serviceOrder (setlistId);
        const bool md = cloud.isMD();
        sectionTitle (c, "Service order", x, y, w);
        if (md)
        {
            int bx = x + w;
            auto add = [&] (const String& label, BtnStyle st, std::function<void()> fn)
            {
                const int bw = Canvas::buttonWidth (label, Icon::Plus);
                bx -= bw;
                c.button ({ bx, y - 4, bw, 40 }, label, st, std::move (fn), Icon::Plus);
                bx -= 8;
            };
            add ("Item", BtnStyle::Primary, [this] { editItem ({}, "item"); });
            add ("Section", BtnStyle::Secondary, [this] { editItem ({}, "header"); });
            add ("Copy a service", BtnStyle::Secondary, [this] { copyFromService(); });
            int missing = 0;
            for (auto& ss : s->songs)
            {
                bool there = false;
                for (auto& it : order) there = there || it.songId == ss.songId;
                if (! there) ++missing;
            }
            if (missing > 0)
                add (plural (missing, "song") + " from setlist", BtnStyle::Secondary, [this] { addSongsToOrder(); });
        }
        y += 48;
        if (order.isEmpty())
        {
            c.paragraph (md ? "Plan the service: add sections (Worship, Message...) and items with a length each, so the team sees the timing. Drag rows to reorder."
                            : "The music director hasn't planned the service order yet.",
                         x, y, w, sans (15.5f), muted, 2);
            y += 50;
        }
        else
        {
            const int start = s->serviceTimes.size() > 0 ? minutesOf (s->serviceTimes[0]) : -1;
            int t = start >= 0 ? start * 60 : 0;
            const int gx = md ? 30 : 0;      // room for the drag handle
            const int tools = md ? 84 : 0;   // room for edit and delete
            for (int i = 0; i < order.size(); ++i)
            {
                const auto& it = order.getReference (i);
                const bool header = it.kind == "header";
                const String notes = [&] { juce::StringArray n; if (it.notes.isNotEmpty()) n.add (it.notes); n.addArray (it.cues); return n.joinIntoString (" · "_u); }();
                const int rowH = header ? 44 : notes.isEmpty() ? 52 : 74;
                Rectangle<int> row (x, y, w, rowH);
                if (header)
                {
                    c.fill (row.withTrimmedBottom (4).toFloat(), sunken, 8.0f);
                    c.text (it.title.toUpperCase(), { x + 18 + gx, y, w - 240, 40 }, sans (13.0f, Weight::Bold), inkSoft);
                    if (start >= 0) c.text (clockText (t / 60), { x + w - 100 - tools, y, 84, 40 }, sans (14.0f, Weight::Semibold), muted, juce::Justification::centredRight);
                }
                else
                {
                    c.hline (row.getBottom() - 1, x + 12, x + w - 12, lineSoft);
                    if (start >= 0) c.text (clockText (t / 60), { x + 14 + gx, y + 14, 60, 24 }, sans (15.0f, Weight::Semibold), muted);
                    const int tx = x + 84 + gx;
                    c.text (it.title, { tx, y + 14, w - 480, 24 }, sans (16.5f, Weight::Semibold), ink);
                    if (it.kind == "song" && it.key.isNotEmpty())
                        c.keyChip (tx + Canvas::measure (it.title, sans (16.5f, Weight::Semibold)) + 12, y + 26, prettyChord (it.key));
                    if (notes.isNotEmpty())
                        c.text (notes, { tx, y + 40, w - 380, 22 }, sans (14.0f), muted);
                    c.text (it.who, { x + w - 300 - tools, y + 14, 200, 24 }, sans (15.0f), inkSoft, juce::Justification::centredRight);
                    c.text (lengthText (it.lengthSec), { x + w - 86 - tools, y + 14, 70, 24 }, sans (15.0f, Weight::Semibold), ink, juce::Justification::centredRight);
                    if (it.kind == "song" && it.songId.isNotEmpty())
                    {
                        const auto open = it.songId + "|" + setlistId;
                        c.hit (row.withTrimmedLeft (gx).withTrimmedRight (tools), "Open " + it.title, [this, open] { ctx.go (Route::CloudStudio, open); }, false, 6.0f);
                    }
                }
                if (md)
                {
                    c.grip (orderDrag, i, row, { x + 2, y + (header ? 2 : rowH / 2 - 18), 26, 36 }, "Move " + it.title, [this] (int from, int to)
                    {
                        ctx.cloud.moveServiceItem (setlistId, from, to, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); }));
                    });
                    const int by = y + (header ? 2 : rowH / 2 - 18);
                    const auto item = it;
                    c.iconButton ({ x + w - 80, by, 36, 36 }, Icon::Edit, "Edit " + it.title, [this, item] { editItem (item, item.kind); }, muted);
                    c.iconButton ({ x + w - 42, by, 36, 36 }, Icon::Trash, "Remove " + it.title, [this, id = it.id]
                    {
                        ctx.cloud.deleteServiceItem (setlistId, id, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); refresh(); }));
                    }, muted);
                }
                y += rowH;
                t += it.lengthSec;
            }
            c.dropLine (orderDrag, x, w);
            if (start >= 0)
            {
                c.text ("Ends about " + clockText (t / 60), { x, y + 6, w - 16, 22 }, sans (14.0f), muted, juce::Justification::centredRight);
                y += 20;
            }
            y += 20;
        }

        // Songs
        sectionTitle (c, "Songs", x, y, w);
        if (cloud.isMD())
            c.button ({ x + w - 140, y - 4, 140, 40 }, "Add song", BtnStyle::Secondary, [this] { addSong(); }, Icon::Plus);
        y += 44;
        if (s->songs.isEmpty())
        {
            c.paragraph (cloud.isMD() ? "No songs yet. Choose Add song to pick from the library or write a new one." : "No songs on this setlist yet.", x, y, w, sans (15.5f), muted, 2);
            y += 40;
        }
        for (int si = 0; si < s->songs.size(); ++si)
        {
            const auto& ss = s->songs.getReference (si);
            auto* song = cloud.song (ss.songId);
            if (song == nullptr) continue;
            Rectangle<int> row (x, y, w, 64);
            if (cloud.isMD())
            {
                c.grip (songDrag, si, row, { x - 30, y + 14, 26, 36 }, "Move " + song->title, [this] (int from, int to)
                {
                    ctx.cloud.moveSetlistSong (setlistId, from, to, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); }));
                });
            }
            String detail;
            if (song->bpm > 0) detail << String ((int) song->bpm) << " bpm · "_u;
            detail << song->timeSig;
            if (ss.practiced > 0) detail << " · practised "_u << plural (ss.practiced, "time");
            songRow (c, ctx, *song, row.withTrimmedRight (cloud.isMD() ? 228 : 180), ss.songId + "|" + setlistId, detail);
            const bool done = cloud.practiced (ss.songId);
            const auto songId = ss.songId;
            if (cloud.isMD())
                c.iconButton ({ x + w - 216, y + 12, 40, 40 }, Icon::Cross, "Remove " + song->title + " from this setlist", [this, sid = ss.setlistSongId]
                {
                    ctx.cloud.removeSongFromSetlist (sid, safely ([this] (String e) { ctx.say (e.isNotEmpty() ? e : String ("Removed from the setlist")); refresh(); }));
                }, muted);
            c.button ({ x + w - 168, y + 12, 160, 40 }, done ? String ("Practised") : String ("Mark practised"), done ? BtnStyle::ChipOn : BtnStyle::Chip,
                      [this, songId] { ctx.cloud.markPracticed (setlistId, songId, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); })); },
                      done ? Icon::Check : Icon::None, ! done);
            y += 68;
        }
        c.dropLine (songDrag, x, w);
        y += 24;

        // Team
        sectionTitle (c, "Team", x, y, w);
        if (cloud.isMD())
            c.button ({ x + w - 170, y - 4, 170, 40 }, "Add people", BtnStyle::Secondary, [this] { addPeople(); }, Icon::Plus);
        y += 44;
        const auto& att = cloud.attendance (setlistId);
        const auto day = s->serviceDate.isNotEmpty() ? s->serviceDate : s->date;
        if (att.isEmpty())
        {
            c.paragraph (cloud.isMD() ? "No one has been added to this service yet. Choose Add people." : "No one has been added to this service yet.", x, y, w, sans (15.5f), muted);
            y += 36;
        }
        for (auto* group : { "confirmed", "invited", "declined" })
        {
            const String gs (group);
            int cx = x;
            bool any = false;
            for (auto& a : att)
            {
                if (a.status != gs) continue;
                auto* m = cloud.member (a.memberId);
                if (m == nullptr) continue;
                if (! any)
                {
                    eyebrow (c, gs == "confirmed" ? "Confirmed" : gs == "declined" ? "Can't make it" : "Not answered yet", x, y, w);
                    y += 24;
                    any = true;
                }
                const bool away = cloud.isAway (m->id, day);
                const bool md = cloud.isMD();
                const String pos = a.position.isNotEmpty() ? a.position : (md ? String ("Set position") : String());
                const int nameW = Canvas::measure (m->name, sans (15.0f));
                const int posW = pos.isNotEmpty() ? Canvas::measure (pos, sans (13.5f)) + 22 : 0;
                const int awayW = away ? Canvas::badgeWidth ("Away") + 8 : 0;
                const int tw = nameW + 56 + posW + awayW + (md ? 30 : 0);
                if (cx + tw > x + w) { cx = x; y += 46; }
                c.fill (Rectangle<int> (cx, y, tw, 38).toFloat(), surface, 19.0f);
                c.outline (Rectangle<int> (cx, y, tw, 38).toFloat(), away ? amberLine : line, 19.0f);
                c.avatar ({ (float) cx + 5.0f, (float) y + 5.0f, 28.0f, 28.0f }, m->initials,
                          gs == "confirmed" ? okBg : gs == "declined" ? redBg : sunken, gs == "confirmed" ? okText : gs == "declined" ? redText : inkSoft);
                c.text (m->name, { cx + 40, y, nameW + 8, 38 }, sans (15.0f), ink);
                if (pos.isNotEmpty())
                {
                    const Rectangle<int> pr (cx + 46 + nameW, y + 7, posW - 6, 24);
                    c.fill (pr.toFloat(), a.position.isNotEmpty() ? greenSoft : sunken, 12.0f);
                    c.text (pos, pr, sans (13.5f), a.position.isNotEmpty() ? green : muted, juce::Justification::centred);
                }
                if (md)
                    c.hit ({ cx, y, tw - 32, 38 }, "Choose what " + m->name + " plays or sings", [this, aid = a.id, current = a.position, name = m->name]
                    {
                        choosePosition (aid, current, name);
                    }, false, 19.0f);
                if (away) c.badge (cx + 44 + nameW + posW, y + 19, Tone::Pending, "Away");
                if (md)
                {
                    c.text ("\xc3\x97"_u, { cx + tw - 30, y, 24, 38 }, sans (18.0f), muted, juce::Justification::centred);
                    c.hit ({ cx + tw - 32, y, 32, 38 }, "Remove " + m->name + " from this service", [this, aid = a.id]
                    {
                        ctx.cloud.removeFromSetlist (setlistId, aid, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); refresh(); }));
                    }, false, 16.0f);
                }
                cx += tw + 8;
            }
            if (any) y += 56;
        }
        c.setContentHeight (y + 40);
    }

private:
    static int parseLength (const String& text)
    {
        const auto t = text.trim();
        if (t.containsChar (':')) return t.upToFirstOccurrenceOf (":", false, false).getIntValue() * 60 + t.fromFirstOccurrenceOf (":", false, false).getIntValue();
        return juce::roundToInt (t.getDoubleValue() * 60.0);
    }

    /** Add (empty id) or change a section heading or an item of the service. */
    void editItem (cloud::ServiceItem it, const String& kind)
    {
        it.kind = kind;
        const bool isNew = it.id.isEmpty();
        if (kind == "header")
        {
            askText (isNew ? "New section" : "Edit section", "A heading such as Pre-service, Worship or Message.", { "Section name" }, { it.title }, "Save",
                     [this, it] (juce::StringArray v) mutable
            {
                if (v[0].isEmpty()) return;
                it.title = v[0];
                it.lengthSec = 0;
                ctx.cloud.saveServiceItem (setlistId, it, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); refresh(); }));
            });
            return;
        }
        askText (isNew ? "New item" : "Edit item", "Length in minutes (5) or minutes:seconds (5:30). Separate cues with a comma.",
                 { "Title", "Who", "Length", "Key (songs)", "Notes", "Cues" },
                 { it.title, it.who, it.lengthSec > 0 ? lengthText (it.lengthSec) : String ("5"), it.key, it.notes, it.cues.joinIntoString (", ") }, "Save",
                 [this, it] (juce::StringArray v) mutable
        {
            if (v[0].isEmpty()) { ctx.say ("An item needs a title."); return; }
            it.title = v[0];
            it.who = v[1];
            it.lengthSec = juce::jmax (0, parseLength (v[2]));
            it.key = v[3];
            it.notes = v[4];
            it.cues.clear();
            for (auto& cue : juce::StringArray::fromTokens (v[5], ",", {})) if (cue.trim().isNotEmpty()) it.cues.add (cue.trim());
            ctx.cloud.saveServiceItem (setlistId, it, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); refresh(); }));
        });
    }

    /** Puts every setlist song that isn't in the order yet at the end of it. */
    void addSongsToOrder()
    {
        auto* sl = ctx.cloud.setlist (setlistId);
        if (sl == nullptr) return;
        juce::Array<cloud::ServiceItem> toAdd;
        int position = ctx.cloud.serviceOrder (setlistId).size();
        for (auto& ss : sl->songs)
        {
            bool there = false;
            for (auto& it : ctx.cloud.serviceOrder (setlistId)) there = there || it.songId == ss.songId;
            auto* song = ctx.cloud.song (ss.songId);
            if (there || song == nullptr) continue;
            cloud::ServiceItem it;
            it.kind = "song"; it.title = song->title; it.songId = song->id; it.key = song->key == "?" ? String() : song->key;
            it.who = "Worship team"; it.lengthSec = 300; it.position = position++;
            toAdd.add (it);
        }
        addNext (toAdd, 0);
    }

    void addNext (juce::Array<cloud::ServiceItem> items, int i)
    {
        if (i >= items.size()) { refresh(); return; }
        ctx.cloud.saveServiceItem (setlistId, items[i], safely ([this, items, i, safe = juce::Component::SafePointer<SetlistPage> (this)] (String e)
        {
            if (safe == nullptr) return;
            if (e.isNotEmpty()) { ctx.say (e); return; }
            addNext (items, i + 1);
        }));
    }

    void addSong()
    {
        auto* sl = ctx.cloud.setlist (setlistId);
        if (sl == nullptr) return;
        juce::StringArray names, ids;
        for (auto& song : ctx.cloud.library())
        {
            bool has = false;
            for (auto& x : sl->songs) has = has || x.songId == song.id;
            if (has) continue;
            names.add (song.title + (song.key.isNotEmpty() && song.key != "?" ? "  ·  "_u + prettyChord (song.key) : String()));
            ids.add (song.id);
        }
        names.add ("New song…");
        ids.add ("");
        choose (names, [this, ids] (int i)
        {
            if (ids[i].isNotEmpty())
            {
                ctx.cloud.addSongToSetlist (setlistId, ids[i], safely ([this] (String e) { ctx.say (e.isNotEmpty() ? e : String ("Added")); refresh(); }));
                return;
            }
            askText ("New song", "It joins the library and this setlist.", { "Title", "Key (like G or Bb)", "BPM", "Time signature" }, { "", "G", "72", "4/4" }, "Create", [this] (juce::StringArray v)
            {
                if (v[0].isEmpty()) return;
                ctx.cloud.createSong (v[0], v[1], v[2].getDoubleValue(), v[3].isEmpty() ? String ("4/4") : v[3],
                                      safely ([this, safe = juce::Component::SafePointer<SetlistPage> (this)] (String e, String newId)
                {
                    if (safe == nullptr) return;
                    if (e.isNotEmpty() || newId.isEmpty()) { ctx.say (e.isNotEmpty() ? e : String ("Couldn't create the song")); return; }
                    ctx.cloud.addSongToSetlist (setlistId, newId, [this] (String e2) { ctx.say (e2.isNotEmpty() ? e2 : String ("Song created and added")); refresh(); });
                }));
            });
        });
    }

    void choosePosition (const String& attendanceId, const String& current, const String& name)
    {
        const juce::StringArray options { "Worship leader", "Soprano", "Alto", "Tenor", "Bass", "Keys", "Acoustic guitar", "Electric guitar",
                                          "Bass guitar", "Drums", "Sound", "Slides", "Something else...", "No position" };
        auto set = [this, attendanceId] (const String& p)
        {
            ctx.cloud.setPosition (setlistId, attendanceId, p, safely ([this] (String e) { if (e.isNotEmpty()) ctx.say (e); refresh(); }));
        };
        choose (options, [this, options, set, current, name] (int i)
        {
            if (i == options.size() - 1) { set ({}); return; }
            if (i == options.size() - 2)
            {
                askText ("Position for " + name, "What they play or sing at this service. Use a comma for more than one.", { "Position" }, { current }, "Save",
                         [set] (juce::StringArray v) { set (v[0]); });
                return;
            }
            set (options[i]);
        }, options.indexOf (current));
    }

    void copyFromService()
    {
        juce::StringArray names, ids;
        for (auto& sl : ctx.cloud.setlists())
        {
            if (sl.id == setlistId) continue;
            names.add (sl.title + (sl.date.isNotEmpty() ? "  \xc2\xb7  "_u + sl.date : String()));
            ids.add (sl.id);
        }
        if (names.isEmpty()) { ctx.say ("There is no other service to copy from yet."); return; }
        choose (names, [this, ids] (int i)
        {
            ctx.cloud.copyService (ids[i], setlistId, safely ([this] (String e)
            {
                ctx.say (e.isNotEmpty() ? e : String ("Copied the service order and the team. Everyone is asked to confirm again."));
                refresh();
            }));
        });
    }

    void addPeople()
    {
        auto* sl = ctx.cloud.setlist (setlistId);
        if (sl == nullptr) return;
        const auto day = sl->serviceDate.isNotEmpty() ? sl->serviceDate : sl->date;
        juce::StringArray names, ids;
        for (auto& m : ctx.cloud.members())
        {
            if (! m.approved() || m.isMD()) continue;
            bool on = false;
            for (auto& a : ctx.cloud.attendance (setlistId)) on = on || a.memberId == m.id;
            if (on) continue;
            names.add (m.name + (m.part.isNotEmpty() ? "  ·  "_u + m.part : String()) + (ctx.cloud.isAway (m.id, day) ? "  (away that day)" : String()));
            ids.add (m.id);
        }
        if (names.isEmpty()) { ctx.say ("Everyone approved is already on this service."); return; }
        choose (names, [this, ids] (int i)
        {
            ctx.cloud.invite (setlistId, ids[i], safely ([this] (String e) { ctx.say (e.isNotEmpty() ? e : String ("Added. They can confirm from their app.")); refresh(); }));
        });
    }

    void editDetails()
    {
        auto* s = ctx.cloud.setlist (setlistId);
        if (s == nullptr) return;
        askText ("Edit setlist", "Date as 2026-12-25. Times like 9:00, 11:00.",
                 { "Title", "Service date", "Service times", "Team call time", "Location", "Description", "Notes for the team" },
                 { s->title, s->serviceDate, s->serviceTimes.joinIntoString (", "), s->callTime, s->location, s->description, s->notes }, "Save",
                 [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) { ctx.say ("A setlist needs a title."); return; }
            if (v[1].isNotEmpty() && Date::fromKey (v[1]).year <= 1970) { ctx.say ("Enter the date like 2026-12-25."); return; }
            ctx.cloud.updateSetlist (setlistId, v[0], v[1], v[2], v[3], v[4], v[5], v[6], safely ([this] (String e) { ctx.say (e.isNotEmpty() ? e : String ("Saved")); refresh(); }));
        });
    }

    void respond (const String& status)
    {
        ctx.cloud.respond (setlistId, status, safely ([this, status] (String e)
        {
            ctx.say (e.isNotEmpty() ? e : status == "confirmed" ? String ("Thanks, you're down for this service") : String ("Got it, the MD will see you're away"));
        }));
    }

    String setlistId;
    DragList orderDrag, songDrag;
};

// ===========================================================================
// Team songs
// ===========================================================================
class TeamSongsPage : public Page
{
public:
    explicit TeamSongsPage (AppContext& c) : Page (c) {}
    String title() const override { return "Songs"; }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        eyebrow (c, cloud.team().name, x, y, w);
        y = heading (c, "Songs", x, y + 18, w) + 8;
        y += c.paragraph ("Every song your team rehearses. Open one to practise your part, record a take, or see its choir notes.", x, y, w, sans (16.0f), muted, 2) + 20;
        if (cloud.isMD())
        {
            const int bw = Canvas::buttonWidth ("New song", Icon::Plus);
            c.button ({ x + w - bw, 50, bw, 44 }, "New song", BtnStyle::Primary, [this] { newSong(); }, Icon::Plus);
        }
        if (teamStateMessage (c, ctx, x, y, w)) return;
        if (cloud.library().isEmpty())
        {
            c.paragraph (cloud.isMD() ? "No songs yet. Choose New song to add your first one." : "No songs yet. Your music director adds them here.", x, y, w, sans (16.0f), muted);
            return;
        }
        for (auto& s : cloud.library())
        {
            String detail;
            if (s.bpm > 0) detail << String ((int) s.bpm) << " bpm · "_u;
            detail << s.timeSig;
            if (s.isPublic) detail << " · on Explore"_u;
            if (s.chart.isNotEmpty()) detail << " · chart"_u;
            if (! s.choirNotes.empty()) detail << " · choir notes"_u;
            songRow (c, ctx, s, { x, y, w, 66 }, s.id, detail, Route::CloudSong);
            y += 70;
        }
        c.setContentHeight (y + 40);
    }

private:
    void newSong()
    {
        askText ("New song", "You can add the audio parts and chart on the next screen.", { "Title", "Key (like G or Bb)", "BPM", "Time signature" }, { "", "G", "72", "4/4" }, "Create",
                 [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) return;
            ctx.cloud.createSong (v[0], v[1], v[2].getDoubleValue(), v[3].isEmpty() ? String ("4/4") : v[3],
                                  safely ([this, safe = juce::Component::SafePointer<TeamSongsPage> (this)] (String e, String newId)
            {
                if (safe == nullptr) return;
                if (e.isNotEmpty() || newId.isEmpty()) { ctx.say (e.isNotEmpty() ? e : String ("Couldn't create the song")); return; }
                ctx.say ("Song created");
                ctx.go (Route::CloudSong, newId);
            }));
        });
    }
};

// ===========================================================================
// Explore: public songs from every team
// ===========================================================================
class ExplorePage : public Page
{
public:
    explicit ExplorePage (AppContext& c) : Page (c)
    {
        if (! ctx.cloud.publicLoaded())
            ctx.cloud.loadPublicSongs (safely ([this, safe = juce::Component::SafePointer<ExplorePage> (this)] (String e)
            {
                if (safe != nullptr && e.isNotEmpty()) { error = e; refresh(); }
            }));
    }

    String title() const override { return "Explore"; }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        const auto col = column (c);
        const int x = col.getX(), w = col.getWidth();
        int y = 36;
        eyebrow (c, "Explore", x, y, w);
        y = heading (c, "Songs shared by worship teams", x, y + 18, w, 36.0f) + 8;
        y += c.paragraph ("Listen to each part on its own and sing along. Teams choose which of their songs appear here.", x, y, w, sans (16.0f), muted, 2) + 24;

        if (! cloud.signedIn())
        {
            c.fill (Rectangle<int> (x, y, w, 60).toFloat(), greenTint, 10.0f);
            c.text ("Sign in to see your own team's setlists and record.", { x + 20, y, w - 200, 60 }, sans (15.5f), inkSoft);
            c.button ({ x + w - 140, y + 10, 124, 40 }, "Sign in", BtnStyle::Primary, [this] { ctx.go (Route::SignIn); });
            y += 80;
        }

        if (error.isNotEmpty())
        {
            c.paragraph (error, x, y, w, sans (16.0f), redText);
            c.button ({ x, y + 36, 110, 38 }, "Try again", BtnStyle::Secondary, [this] { error = {}; ctx.cloud.loadPublicSongs(); refresh(); });
            return;
        }
        if (! cloud.publicLoaded())
        {
            c.text ("Loading songs…"_u, { x, y, w, 30 }, sans (16.0f), muted);
            return;
        }
        if (cloud.publicSongs().isEmpty())
        {
            c.text ("No public songs yet.", { x, y, w, 30 }, sans (16.0f), muted);
            return;
        }

        const int cols = w >= 900 ? 3 : w >= 600 ? 2 : 1;
        const int gap = 16;
        const int cw = (w - gap * (cols - 1)) / cols;
        int i = 0;
        for (auto& s : cloud.publicSongs())
        {
            const int cx = x + (i % cols) * (cw + gap);
            const int cy = y + (i / cols) * (150 + gap);
            Rectangle<int> card (cx, cy, cw, 150);
            c.card (card, c.hovered (card) ? surface2 : surface);
            // Album-style: the cover on the left, the song beside it
            coverTile (c, ctx, s, { (float) cx + 12.0f, (float) cy + 12.0f, 126.0f, 126.0f }, 6.0f);
            const int tx = cx + 154, tw = cw - 154 - 16;
            c.text (s.title, { tx, cy + 18, tw, 24 }, sans (16.0f, Weight::Semibold), ink);
            c.text (s.teamName.isNotEmpty() ? s.teamName : s.createdBy, { tx, cy + 44, tw, 20 }, sans (14.0f), muted);
            if (s.category.isNotEmpty())
                c.text (s.category, { tx, cy + 64, tw, 18 }, sans (13.0f), faint);
            int bx = tx;
            if (s.key.isNotEmpty())
            {
                c.keyChip (bx, cy + 104, prettyChord (s.key));
                bx += juce::jmax (28, Canvas::measure (prettyChord (s.key), sans (13.0f, Weight::Bold)) + 12) + 10;
            }
            if (s.bpm > 0)
                c.text (String ((int) s.bpm) + " bpm", { bx, cy + 92, 80, 24 }, sans (14.5f), inkSoft);
            if (s.ratingCount > 0)
                c.text (String (juce::CharPointer_UTF8 ("\xe2\x98\x85 ")) + String (s.avgRating, 1) + " (" + String (s.ratingCount) + ")",
                        { cx + cw - 116, cy + 118, 100, 20 }, sans (13.5f, Weight::Semibold), amberText, juce::Justification::centredRight);
            const auto id = s.id;
            c.hit (card, "Open " + s.title, [this, id] { ctx.go (Route::CloudStudio, id); }, false, 12.0f);
            ++i;
        }
        y += ((i + cols - 1) / cols) * (150 + gap);
        c.setContentHeight (y + 40);
    }

private:
    String error;
};

// ===========================================================================
// Studio: the song's nine lanes, practice mixer, takes and recording
// ===========================================================================
class CloudStudioPage : public Page, private juce::Timer
{
public:
    CloudStudioPage (AppContext& c, const String& id) : Page (c)
    {
        const auto parts = juce::StringArray::fromTokens (id, "|", {});
        songId = parts[0];
        setlistId = parts[1];
        showChart = parts[2] == "chart";
        autoSplit = parts[2] == "split";
        openNotes = parts[2] == "notes";
        const bool forceChoir = parts[2] == "choir";
        formats.registerBasicFormats();
        for (auto& k : cloud::trackKeys()) lanes[k] = {};
        for (auto& k : stemKeys()) lanes[k] = {};
        for (auto& k : harmKeys()) lanes[k] = {};
        loadMix();
        setupSliders();
        // Screenshot preset: mixer open on a lane with some settings.
        if (parts[2] == "mixer") { mixerOpen = true; selected = "alto_l"; lanes["alto_l"].bass = 4.5f; lanes["alto_l"].treble = -3.0f; lanes["alto_l"].gain = 0.7f; }
        if (ctx.cloud.canRecord()) armed = "soprano_l";
        choirView = forceChoir || ! (ctx.cloud.canRecord() && ctx.cloud.songIsMine (songId));   // members practise; MDs start with the tools

        auto& e = ctx.audio;
        e.stop();
        e.clearLoop();
        e.clearTracks();
        e.setPositionSeconds (0);
        e.setLoadedKey ("cloud:" + songId);
        e.setLatencyMs (ctx.church().settings.latencyMs);
        if (auto* s = ctx.cloud.song (songId))
        {
            const int beats = juce::jmax (1, s->timeSig.upToFirstOccurrenceOf ("/", false, false).getIntValue());
            e.setClick (e.clickEnabled(), s->bpm > 0 ? s->bpm : 72.0, beats == 6 ? 2 : beats);
        }

        status = "Loading the parts…"_u;
        ctx.cloud.loadClips (songId, safely ([this, safe = juce::Component::SafePointer<CloudStudioPage> (this)] (String err)
        {
            if (safe == nullptr) return;
            loaded = true;
            status = err;
            ensureAudio();
            loadHarmony();
            if (openNotes && ! harm.empty()) openEditor();
            if (autoSplit) { autoSplit = false; startSplit(); }
            refresh();
        }));
        startTimerHz (20);
    }

    ~CloudStudioPage() override
    {
        stopTimer();
        saveMix();
        if (notesDirty)   // edits not yet shared are still kept on this computer
        {
            harm.parts = roll.parts();
            harmonyFile().getParentDirectory().createDirectory();
            harmonyFile().replaceWithText (juce::JSON::toString (harmony::toVar (harm)));
        }
        auto& e = ctx.audio;
        if (e.isRecording())
        {
            // The take finishes after this screen is gone: the store keeps it, so leaving
            // the studio mid-recording never throws a take away.
            auto& cloudStore = ctx.cloud;
            auto& audio = ctx.audio;
            e.onTakeFinished = [&cloudStore, &audio, sid = songId, key = recordingKey] (juce::File f, juce::int64 offsetSamples)
            {
                audio.onTakeFinished = nullptr;
                cloudStore.keepFinishedTake (sid, key, f, (double) offsetSamples / audio.sampleRate());
            };
            e.stopRecording();
        }
        else
            e.onTakeFinished = nullptr;
        e.stop();
        *splitCancel = true;
        splitPool.removeAllJobs (true, 15000);
        decodePool.removeAllJobs (true, 5000);
    }

    String title() const override
    {
        auto* s = ctx.cloud.song (songId);
        return s != nullptr ? s->title : String ("Studio");
    }
    bool scrolls() const override { return false; }

    void dataChanged() override
    {
        ensureAudio();
        refresh();
    }

    void render (Canvas& c) override
    {
        auto& cloud = ctx.cloud;
        auto& e = ctx.audio;
        const auto* song = cloud.song (songId);
        const int W = c.width(), H = c.height();
        if (song == nullptr)
        {
            c.text ("This song isn't available.", { 40, 40, W - 80, 30 }, sans (18.0f), muted);
            c.button ({ 40, 80, 120, 40 }, "Back", BtnStyle::Secondary, [this] { ctx.back(); });
            return;
        }
        const bool mayRecord = cloud.canRecord() && cloud.songIsMine (songId);
        // Choir view is for learning a part; MD view has the lanes, recording and tools.
        const bool canRec = mayRecord && ! choirView;
        const auto clips = allClips();

        // ---- Toolbar: title left, transport centred, tools right (quiet until switched on)
        const int headH = 60;
        c.fill (Rectangle<int> (0, 0, W, headH), surface);
        c.hline (headH - 1, 0, W, line);
        c.iconButton ({ 10, 12, 36, 36 }, Icon::ChevronLeft, "Back", [this] { ctx.back(); }, inkSoft);
        String meta;
        if (song->key.isNotEmpty()) meta << "Key of " << prettyChord (song->key) << "  \xc2\xb7  "_u;
        if (song->bpm > 0) meta << String ((int) song->bpm) << " bpm  \xc2\xb7  "_u;
        meta << song->timeSig;

        // Tools on the right
        int x = W - 16;
        auto chip = [&] (const String& label, bool on, std::function<void()> fn, Icon ic = Icon::None)
        {
            const int bw = Canvas::buttonWidth (label, ic) - 6;
            x -= bw;
            c.button ({ x, 15, bw, 30 }, label, on ? BtnStyle::ChipOn : BtnStyle::Chip, fn, ic);
            x -= 4;
        };
        auto divider = [&] { x -= 6; c.vline (x, 20, 40, line); x -= 8; };
        chip ("Chart", showChart, [this] { showChart = ! showChart; refresh(); }, Icon::File);
        if (! choirView)
            chip ("Mixer", mixerOpen, [this] { mixerOpen = ! mixerOpen; refresh(); }, Icon::Sliders);
        chip ("Click", e.clickEnabled(), [this]
        {
            ctx.audio.setClick (! ctx.audio.clickEnabled(), ctx.audio.clickBpm(), ctx.audio.beatsPerBar());
            refresh();
        }, Icon::Metronome);
        if (canRec)
        {
            divider();
            chip (harmonising ? harmonyWhat : editing ? String ("Close editor") : String ("Harmony"), harmonising || editing,
                  [this] { if (harmonising) return; if (editing) { closeEditor(); return; } harmonyMenu(); }, Icon::Music);
            chip (splitting ? String ("Splitting\xe2\x80\xa6"_u) : hasStems() ? String ("Split again") : String ("Split stems"), splitting,
                  [this] { if (! splitting) startSplit(); }, Icon::Swap);
        }
        if (mayRecord && ! editing)
        {
            // MD / Choir as a two-way switch, not a button that renames itself
            divider();
            const int sw = 2 * 64 + 4;
            x -= sw;
            Rectangle<int> seg (x, 14, sw, 32);
            c.fill (seg.toFloat(), sunken, 7.0f);
            auto side = [&] (int i, const String& label, bool on)
            {
                Rectangle<int> r (seg.getX() + 2 + i * 64, 16, 64, 28);
                if (on)
                {
                    c.fill (r.toFloat().translated (0.0f, 1.0f), juce::Colour (0x101B2620), 6.0f);
                    c.fill (r.toFloat(), surface, 6.0f);
                }
                c.text (label, r, sans (13.5f, on ? Weight::Semibold : Weight::Regular), on ? ink : muted, juce::Justification::centred);
                c.hit (r, label + " view", [this, i]
                {
                    choirView = i == 1;
                    if (choirView) mixerOpen = false;
                    refresh();
                }, false, 6.0f);
            };
            side (0, "MD", ! choirView);
            side (1, "Choir", choirView);
            x -= 4;
        }

        // Transport cluster in the middle
        const bool showRec = canRec;
        const int tW = 3 * 36 + 8 + 128 + (showRec ? 0 : -40);
        int tx = juce::jmin (W / 2 - tW / 2, x - 16 - tW);
        tx = juce::jmax (240, tx);
        const int titleW = tx - 56 - 24;
        c.text (song->title, { 52, 11, titleW, 21 }, sans (15.5f, Weight::Semibold), ink);
        c.text (meta, { 52, 31, titleW, 17 }, sans (12.5f), muted);
        {
            const int n = showRec ? 3 : 2;
            Rectangle<int> group (tx, 12, n * 36 + (n - 1) * 2 + 4, 36);
            c.fill (group.toFloat(), sunken, 8.0f);
            int bx = tx + 2;
            c.button ({ bx, 14, 36, 32 }, {}, BtnStyle::Ghost, [this] { ctx.audio.setPositionSeconds (0); refresh(); }, Icon::SkipBack, true, "Back to start");
            bx += 38;
            c.button ({ bx, 14, 36, 32 }, {}, BtnStyle::Primary, [this] { ctx.audio.togglePlay(); refresh(); }, e.isPlaying() ? Icon::Pause : Icon::Play, true,
                      e.isPlaying() ? "Pause" : "Play");
            bx += 38;
            if (showRec)
            {
                const bool rec = e.isRecording();
                c.button ({ bx, 14, 36, 32 }, {}, rec ? BtnStyle::Danger : BtnStyle::Ghost, [this] { toggleRecord(); }, rec ? Icon::Stop : Icon::None, true,
                          rec ? "Stop recording" : "Record a take on " + cloud::trackLabel (armed));
                if (c.painting() && ! rec)
                    c.fill (juce::Rectangle<float> ((float) bx + 11.0f, 23.0f, 14.0f, 14.0f), red, 7.0f);
                bx += 38;
            }
            tx = group.getRight() + 8;
            // Time display
            Rectangle<int> r (tx, 12, 128, 36);
            c.fill (r.toFloat(), juce::Colour (0xFF1B2420), 8.0f);
            const bool countIn = e.isPlaying() && e.inCountIn();
            const auto [bar, beat] = e.barBeat();
            c.text (countIn ? String ("Count-in") : studio::timeText (e.positionSeconds(), true), { r.getX() + 12, r.getY(), 66, 36 },
                    sans (16.0f, Weight::Semibold), juce::Colours::white);
            c.text (String (bar) + "." + String (beat), { r.getRight() - 52, r.getY(), 42, 36 },
                    sans (13.0f), juce::Colour (0xFF9FB2A8), juce::Justification::centredRight);
        }

        // ---- Body: lanes (+ chart)
        const int footH = 48;
        const int chartW = showChart ? juce::jmin (420, W / 3) : 0;
        const int mixW = mixerOpen && ! choirView ? 300 : 0;
        const int bodyW = W - chartW - mixW;
        const int headW = 232;
        const int laneX = headW, laneW = bodyW - headW;
        const int top = headH;
        double total = juce::jmax (30.0, e.lengthSeconds(), e.positionSeconds() + 8.0);
        for (auto& cl : clips) total = juce::jmax (total, cl.end() + 4.0);

        if (choirView)
            renderChoir (c, top, bodyW, H - footH, total);
        else if (editing)
            renderEditor (c, top, bodyW, H - footH, total);
        else
        {
        // Ruler (seconds)
        c.fill (Rectangle<int> (0, top, bodyW, 28), surface2);
        c.hline (top + 27, 0, bodyW, line);
        c.text (canRec ? "Tracks" : "Parts", { 16, top, headW - 20, 28 }, sans (12.5f, Weight::Semibold), faint);
        const double step = total > 240 ? 30.0 : total > 90 ? 15.0 : 5.0;
        for (double t = 0; t <= total; t += step)
        {
            const int px = laneX + (int) (t / total * laneW);
            c.vline (px, top + 16, top + 27, line);
            c.text (studio::timeText (t), { px + 4, top, 50, 28 }, sans (12.0f), muted);
        }
        c.hit ({ laneX, top, laneW, 28 }, "Timeline", [this, laneX, laneW, total]
        {
            ctx.audio.setPositionSeconds (juce::jlimit (0.0, total, (getMouseXYRelative().x - laneX) / (double) laneW * total));
            refresh();
        });

        juce::StringArray keys = cloud::trackKeys();
        for (auto& stem : stemKeys())
            if (hasStems()) keys.add (stem);
        if (! harm.empty())
            keys.addArray (harmKeys());
        const int avail = H - top - 28 - footH;
        const int rowH = juce::jmax (44, avail / keys.size());
        int y = top + 28;
        bool anySolo = false;
        for (auto& [k, l] : lanes) anySolo = anySolo || l.solo;
        for (auto& key : keys)
        {
            auto& lane = lanes[key];
            const auto colour = laneColour (key);
            juce::Array<cloud::Clip> laneClips;
            for (auto& cl : clips) if (cl.trackKey == key) laneClips.add (cl);
            const bool isHarm = key.startsWith ("harm_");
            const bool isStem = ! cloud::trackKeys().contains (key);
            const bool isArmed = canRec && ! isStem && armed == key;

            Rectangle<int> head (0, y, headW, rowH), area (laneX, y, laneW, rowH);
            const bool isSel = mixerOpen && selected == key;
            c.fill (head, isArmed ? juce::Colour (0xFFFDF3F1) : isSel ? greenTint : surface);
            c.fill (area, (lane.mute || (anySolo && ! lane.solo)) ? surface2 : juce::Colours::white);
            c.hline (y + rowH - 1, 0, bodyW, line);
            c.vline (headW, y, y + rowH, line);
            c.fill (Rectangle<int> (0, y, 3, rowH - 1), colour);   // the lane's colour, as a DAW strip
            const int textW = headW - (canRec ? 108 : 80) - 14;
            const bool twoLines = rowH >= 50;
            c.text (cloud::trackLabel (key), { 16, twoLines ? y + rowH / 2 - 19 : y, textW, twoLines ? 20 : rowH - 1 }, sans (14.0f, Weight::Semibold), ink);
            c.hit ({ 0, y, headW - 100, rowH }, "Mix " + cloud::trackLabel (key), [this, key] { selected = key; mixerOpen = true; refresh(); });
            if (twoLines)
            {
                int activeCount = 0;
                for (auto& cl : laneClips) if (cl.active) ++activeCount;
                const bool takes = laneClips.size() > activeCount;
                String sub = isHarm ? String ("Harmony \xc2\xb7 piano"_u)
                           : isStem ? String ("Stem")
                           : laneClips.isEmpty() ? String ("Empty")
                           : takes ? plural (laneClips.size(), "take") + "  \xe2\x96\xbe"_u
                           : pendingCount (laneClips) > 0 ? "Loading\xe2\x80\xa6"_u
                           : "Volume " + String (juce::roundToInt (lane.gain * 100.0f)) + "%";
                c.text (sub, { 16, y + rowH / 2 + 1, textW, 17 }, sans (12.5f), takes ? green : faint);
                if (takes)
                    c.hit ({ 14, y + rowH / 2, textW, 20 }, "Choose take for " + cloud::trackLabel (key), [this, key] { chooseTake (key); }, false, 4.0f);
            }

            // Small square toggles, coloured when on, like a console
            int bx = headW - 10;
            auto toggle = [&] (const String& label, bool on, juce::Colour onBg, juce::Colour onFg, std::function<void()> fn, const String& name, Icon ic = Icon::None)
            {
                bx -= 26;
                Rectangle<int> r (bx, y + rowH / 2 - 11, 26, 22);
                const bool over = c.hovered (r);
                c.fill (r.toFloat(), on ? onBg : over ? sunken : surface, 4.0f);
                if (! on) c.outline (r.toFloat(), line, 4.0f);
                if (ic != Icon::None)
                    c.icon (ic, r.toFloat().withSizeKeepingCentre (11.0f, 11.0f), on ? onFg : faint, 1.9f);
                else
                    c.text (label, r, sans (12.0f, Weight::Bold), on ? onFg : muted, juce::Justification::centred);
                c.hit (r, name, std::move (fn), false, 4.0f);
                bx -= 4;
            };
            toggle ("S", lane.solo, Colour (0xFFF2C94C), ink, [this, key] { lanes[key].solo = ! lanes[key].solo; applyMix(); refresh(); }, "Solo " + cloud::trackLabel (key));
            toggle ("M", lane.mute, Colour (0xFF4A7FC1), juce::Colours::white, [this, key] { lanes[key].mute = ! lanes[key].mute; applyMix(); refresh(); }, "Mute " + cloud::trackLabel (key));
            if (canRec && key != "song" && ! isStem)
                toggle ({}, isArmed, red, juce::Colours::white, [this, key] { armed = key; refresh(); }, "Arm " + cloud::trackLabel (key) + " for recording", Icon::Record);

            if (isHarm)
            {
                const auto& notes = harmNotes (key);
                int lo = 127, hi = 0;
                for (auto& nt : notes) { lo = juce::jmin (lo, nt.midi); hi = juce::jmax (hi, nt.midi); }
                const float span = (float) juce::jmax (5, hi - lo);
                const float noteH = juce::jlimit (3.0f, 9.0f, ((float) rowH - 14.0f) / (span + 1.0f));
                for (auto& nt : notes)
                {
                    const float ny = (float) y + 7.0f + ((float) (hi - nt.midi) / span) * ((float) rowH - 14.0f - noteH);
                    c.fill (juce::Rectangle<float> (laneX + (float) (nt.start / total * laneW), ny, juce::jmax (2.0f, (float) (nt.dur / total * laneW) - 1.0f), noteH),
                            colour.withAlpha (lane.mute ? 0.35f : 0.9f), 2.0f);
                }
            }
            // Clips: active solid, earlier takes faded underneath.
            for (auto& cl : laneClips)
            {
                if (isHarm) break;
                auto r = juce::Rectangle<float> (laneX + (float) (cl.start / total * laneW), (float) y + 6.0f,
                                                 juce::jmax (3.0f, (float) (cl.duration / total * laneW)), (float) rowH - 12.0f);
                if (! cl.active)
                {
                    c.dashed (r, colour.withAlpha (0.4f), 5.0f);
                    if (rowH >= 50 && r.getWidth() > 30)
                        c.text ("T" + String (cl.take), r.toNearestInt().reduced (6, 0), sans (11.5f, Weight::Bold), colour.withAlpha (0.6f), juce::Justification::topLeft);
                    continue;
                }
                c.fill (r, colour.withAlpha (cl.local() ? 0.2f : 0.12f), 5.0f);
                c.outline (r, colour.withAlpha (cl.local() ? 0.9f : 0.45f), 5.0f, cl.local() ? 1.5f : 1.0f);
                auto pk = peaks.find (cl.id);
                if (pk != peaks.end())
                    c.waveform (r.reduced (3.0f, 2.0f), pk->second, colour.withAlpha (lane.mute ? 0.3f : 0.85f));
                if (cl.local() && r.getWidth() > 70)
                    c.text ("Not saved", r.toNearestInt().reduced (6, 2), sans (11.0f, Weight::Bold), colour, juce::Justification::bottomRight);
            }
            c.hit (area, cloud::trackLabel (key) + " lane: click to move the playhead", [this, laneX, laneW, total]
            {
                ctx.audio.setPositionSeconds (juce::jlimit (0.0, total, (getMouseXYRelative().x - laneX) / (double) laneW * total));
                refresh();
            });
            y += rowH;
        }

        // Live take
        if (e.isRecording())
        {
            const int ly = top + 28 + keys.indexOf (armed) * rowH;
            const double s0 = recordStartedAt, s1 = e.positionSeconds();
            c.fill (juce::Rectangle<float> (laneX + (float) (s0 / total * laneW), (float) ly + 6.0f, (float) juce::jmax (2.0, (s1 - s0) / total * laneW), (float) rowH - 12.0f),
                    red.withAlpha (0.22f), 5.0f);
        }

        // Playhead
        const int px = laneX + (int) (juce::jmax (0.0, e.positionSeconds()) / total * laneW);
        c.fill (Rectangle<int> (px - 1, top, 2, y - top), red);
        }

        // ---- Chart
        if (showChart)
        {
            const int cx = bodyW;
            c.fill (Rectangle<int> (cx, top, chartW, H - top - footH), surface);
            c.vline (cx, top, H - footH, line);
            const auto base = song->key.isNotEmpty() && song->key != "?" ? song->key : String ("C");
            const auto view = transposeKey (base, shift);
            eyebrow (c, "Chord chart", cx + 20, top + 16, 200);
            int kx = cx + chartW - 20 - 36;
            c.button ({ kx, top + 10, 36, 32 }, "+", BtnStyle::Chip, [this] { ++shift; refresh(); }, Icon::None, true, "Up a semitone");
            kx -= 70;
            c.text (prettyChord (view), { kx, top + 10, 66, 32 }, sans (16.0f, Weight::Bold), keyText, juce::Justification::centred);
            kx -= 40;
            c.button ({ kx, top + 10, 36, 32 }, "-", BtnStyle::Chip, [this] { --shift; refresh(); }, Icon::None, true, "Down a semitone");
            int cy = top + 56;
            if (song->sequence.isNotEmpty())
                cy += c.paragraph ("Sequence: " + song->sequence, cx + 20, cy, chartW - 40, sans (14.0f, Weight::Semibold), inkSoft, 2) + 8;
            if (song->arrangementNotes.isNotEmpty())
                cy += c.paragraph (song->arrangementNotes, cx + 20, cy, chartW - 40, sans (14.0f), muted, 3) + 10;
            if (song->chart.trim().isEmpty())
                c.paragraph ("No chart for this song yet. The MD can add one in the web app.", cx + 20, cy, chartW - 40, sans (15.0f), muted);
            else
            {
                const float size = 16.0f;
                const int maxLines = juce::jmax (4, (int) ((H - footH - cy - 10) / (size * 2.4f)));
                chart (c, transposeChart (song->chart, base, view), cx + 20, cy, chartW - 40, size, false, maxLines);
            }
        }

        // ---- Mixer
        if (mixerOpen && ! choirView)
        {
            const int mx = bodyW + chartW;
            c.fill (Rectangle<int> (mx, top, mixW, H - top - footH), surface);
            c.vline (mx, top, H - footH, line);
            eyebrow (c, "Mixer", mx + 20, top + 16, 200);
            const auto colour = laneColour (selected);
            c.fill (juce::Rectangle<float> ((float) mx + 20.0f, (float) top + 46.0f, 12.0f, 12.0f), colour, 6.0f);
            c.text (cloud::trackLabel (selected), { mx + 40, top + 36, mixW - 60, 32 }, sans (16.0f, Weight::Semibold), ink);
            syncSliders();
            auto& ln = lanes[selected];
            int my = top + 88;
            auto row = [&] (const String& label, juce::Slider& sl, const String& value)
            {
                eyebrow (c, label, mx + 20, my, 150);
                c.text (value, { mx + mixW - 100, my - 3, 80, 22 }, sans (14.5f, Weight::Semibold), inkSoft, juce::Justification::centredRight);
                c.place (sl, { mx + 16, my + 20, mixW - 32, 30 });
                my += 66;
            };
            row ("Volume", volSlider, String (juce::roundToInt (ln.gain * 100.0f)) + "%");
            c.hline (my - 6, mx + 20, mx + mixW - 20, lineSoft);
            my += 10;
            auto db = [] (float v) { return (v > 0.0f ? "+" : "") + String (v, 1) + " dB"; };
            row ("Bass", bassSlider, db (ln.bass));
            row ("Mid", midSlider, db (ln.mid));
            row ("Treble", trebleSlider, db (ln.treble));
            const bool flat = near (ln.bass, 0.0f) && near (ln.mid, 0.0f) && near (ln.treble, 0.0f);
            c.button ({ mx + 20, my + 4, 120, 36 }, "Reset EQ", BtnStyle::Secondary, [this]
            {
                auto& l = lanes[selected];
                l.bass = l.mid = l.treble = 0.0f;
                applyMix();
                saveMix();
                refresh();
            }, Icon::None, ! flat);
            c.button ({ mx + 150, my + 4, 130, 36 }, near (ln.gain, 0.85f) ? String ("Volume 85%") : String ("Reset volume"), BtnStyle::Chip, [this]
            {
                lanes[selected].gain = 0.85f;
                applyMix();
                saveMix();
                refresh();
            }, Icon::None, ! near (ln.gain, 0.85f));
            c.paragraph ("Bass and treble are shelves at 250 Hz and 4 kHz; mid is a bell at 1 kHz. These settings are yours: they stay on this computer.",
                         mx + 20, my + 58, mixW - 40, sans (13.5f), muted, 4);
        }

        // ---- Footer
        const int fy = H - footH;
        c.fill (Rectangle<int> (0, fy, W, footH), surface);
        c.hline (fy, 0, W, line);
        int fx = 16;
        if (canRec)
        {
            c.text ("Input", { fx, fy, 40, footH }, sans (12.5f), muted);
            const float lvl = e.inputLevel();
            c.progress ({ (float) fx + 40.0f, (float) fy + footH * 0.5f - 3.0f, 110.0f, 6.0f }, juce::jlimit (0.0f, 1.0f, lvl * 1.4f), lvl > 0.9f ? red : dGreen);
            fx += 168;
            c.vline (fx - 10, fy + 14, fy + footH - 14, line);
            const auto& st = ctx.church().settings;
            c.text ("Latency", { fx, fy, 56, footH }, sans (12.5f), muted);
            c.text (st.latencyCalibrated ? String (st.latencyMs, 1) + " ms" : String ("Not measured"), { fx + 54, fy, 120, footH },
                    sans (12.5f, Weight::Semibold), st.latencyCalibrated ? okText : amberText);
            if (! st.latencyCalibrated)
                c.button ({ fx + 140, fy + 9, 70, 30 }, "Measure", BtnStyle::Link, [this] { ctx.go (Route::Settings, {}, 2); });
            fx += 224;
            c.vline (fx - 10, fy + 14, fy + footH - 14, line);
        }
        const int pending = pendingCount (clips);
        const String line1 = status.isNotEmpty() ? status
                           : pending > 0 ? "Downloading " + plural (pending, "part") + "\xe2\x80\xa6"_u
                           : ! loaded ? "Loading\xe2\x80\xa6"_u
                           : clips.isEmpty() ? String ("No audio for this song yet.")
                           : cloud.signedIn() ? String ("Synced with your team")
                                              : String ("Listening as a guest");
        if (splitting)
        {
            c.text (splitWhat, { fx, fy, 260, footH }, sans (12.5f, Weight::Semibold), ink);
            c.progress ({ (float) fx + 264.0f, (float) fy + footH * 0.5f - 3.0f, 200.0f, 6.0f }, juce::jlimit (0.0f, 1.0f, splitFraction), dGreen);
            c.button ({ fx + 472, fy + 9, 70, 30 }, "Cancel", BtnStyle::Link, [this] { *splitCancel = true; });
        }
        else
        {
            if (status.isEmpty() && pending == 0 && loaded && ! clips.isEmpty() && cloud.signedIn())
                c.fill (juce::Rectangle<float> ((float) fx, fy + footH * 0.5f - 3.0f, 6.0f, 6.0f), okText.withAlpha (0.8f), 3.0f);
            const int dotW = (status.isEmpty() && pending == 0 && loaded && ! clips.isEmpty() && cloud.signedIn()) ? 12 : 0;
            c.text (line1, { fx + dotW, fy, W - fx - dotW - 420, footH }, sans (12.5f), status.isNotEmpty() ? redText : muted);
        }

        int rx = W - 12;
        if (cloud.songIsMine (songId))
        {
            const int bw = Canvas::buttonWidth ("Choir notes", Icon::File);
            rx -= bw;
            c.button ({ rx, fy + 8, bw, 32 }, "Choir notes", BtnStyle::Ghost, [this] { ctx.go (Route::ChoirNotes, songId); }, Icon::File);
            rx -= 10;
        }
        if (setlistId.isNotEmpty() && cloud.me() != nullptr)
        {
            const bool done = cloud.practiced (songId);
            const int bw = Canvas::buttonWidth (done ? "Practised" : "Mark practised", Icon::Check);
            rx -= bw;
            c.button ({ rx, fy + 8, bw, 32 }, done ? "Practised" : "Mark practised", done ? BtnStyle::ChipOn : BtnStyle::Secondary,
                      [this] { ctx.cloud.markPracticed (setlistId, songId, safely ([this] (String err) { ctx.say (err.isNotEmpty() ? err : String ("Marked as practised")); })); },
                      Icon::Check, ! done);
            rx -= 10;
        }
        if (canRec && cloud.hasUnsaved (songId))
        {
            const auto label = saving ? "Saving…"_u : String ("Save takes");
            const int bw = Canvas::buttonWidth (label, Icon::Upload);
            rx -= bw;
            c.button ({ rx, fy + 8, bw, 32 }, label, BtnStyle::Primary, [this] { save(); }, Icon::Upload, ! saving);
        }
    }

private:
    struct Lane { bool mute = false, solo = false; float gain = 0.85f, bass = 0.0f, mid = 0.0f, treble = 0.0f; };

    static const juce::StringArray& stemKeys()
    {
        static const juce::StringArray k { "instrumental", "lead_vocal", "backing_vocals" };
        return k;
    }

    juce::Array<cloud::Clip> allClips() const
    {
        auto all = ctx.cloud.clips (songId);
        all.addArray (harmClips);
        return all;
    }

    // ---- Harmony notes ----------------------------------------------------------------------
    static const juce::StringArray& harmKeys()
    {
        static const juce::StringArray k { "harm_soprano", "harm_alto", "harm_tenor", "harm_bass" };
        return k;
    }

    const std::vector<harmony::Note>& harmNotes (const String& key) const
    {
        return key == "harm_soprano" ? harm.parts.soprano : key == "harm_alto" ? harm.parts.alto : key == "harm_tenor" ? harm.parts.tenor : harm.parts.bass;
    }

    juce::File harmonyFile() const { return ctx.dataDir().getChildFile ("harmony").getChildFile (songId + ".json"); }

    /** Notes saved on the song (shared), else notes made on this computer. */
    void loadHarmony()
    {
        juce::var v;
        if (auto* s = ctx.cloud.song (songId)) v = s->harmony;
        if (! v.isObject()) v = juce::JSON::parse (harmonyFile());
        auto r = harmony::fromVar (v);
        if (r.empty()) return;
        // In choir view the piano guide starts off for parts that already have a real recording.
        if (choirView && ! mixFile().existsAsFile())
            for (auto* part : { "soprano", "alto", "tenor", "bass" })
                lanes["harm_" + String (part)].mute = laneHasAudio (String (part) + "_l") || laneHasAudio (String (part) + "_r");
        showHarmony (r);
    }

    /** Turns the notes into piano audio on their own lanes. */
    void showHarmony (const harmony::Result& r)
    {
        harm = r;
        harmClips.clear();
        double len = 1.0;
        for (auto& k : harmKeys()) for (auto& n : harmNotes (k)) len = juce::jmax (len, n.end() + 0.5);
        for (auto& k : harmKeys())
        {
            cloud::Clip c;
            c.id = "gen-" + k;
            c.songId = songId;
            c.trackKey = k;
            c.duration = len;
            harmClips.add (c);
            const auto audio = harmony::renderPiano (harmNotes (k), 44100.0, len);
            auto buf = std::make_shared<juce::AudioBuffer<float>> (1, (int) audio.size());
            buf->copyFrom (0, 0, audio.data(), (int) audio.size());
            buffers[c.id] = { buf, 44100.0 };
        }
        rebuild();
        refresh();
    }

    bool laneHasAudio (const String& key) const
    {
        for (auto& cl : ctx.cloud.clips (songId)) if (cl.trackKey == key && cl.active && buffers.count (cl.id) > 0) return true;
        return false;
    }

    void harmonyMenu()
    {
        juce::StringArray items;
        std::vector<std::function<void()>> actions;
        if (laneHasAudio ("backing_vocals"))
        {
            items.add ("Hear the choir's parts from the backing vocals");
            actions.push_back ([this] { extractChoir(); });
        }
        items.add ("Write parts around a melody…"_u);
        actions.push_back ([this] { chooseMelodySource(); });
        if (! harm.empty())
        {
            items.add ("Edit the notes…"_u);
            actions.push_back ([this] { openEditor(); });
            items.add ("Remove the harmony notes");
            actions.push_back ([this] { confirm ("Remove the harmony notes?", "This removes them for the whole team.", "Remove", [this] { clearHarmony(); }); });
        }
        else
        {
            items.add ("Start with empty parts and write them by hand");
            actions.push_back ([this]
            {
                harmony::Result r;
                if (auto* s = ctx.cloud.song (songId)) r.key = s->key;
                harm = r;
                openEditor();
            });
        }
        if (! laneHasAudio ("backing_vocals"))
        {
            items.add ("(Use Split stems first to hear the choir's real parts)");
            actions.push_back ([] {});
        }
        choose (items, [actions] (int i) { actions[(size_t) i](); });
    }

    /** Which recording has the tune, and which voice sings it. */
    void chooseMelodySource()
    {
        struct Source { String key, label; };
        juce::Array<Source> sources;
        for (auto* k : { "lead_vocal", "soprano_l", "soprano_r", "alto_l", "alto_r", "tenor_l", "tenor_r" })
            if (laneHasAudio (k)) sources.add ({ k, "The melody is in: " + cloud::trackLabel (k) });
        if (sources.isEmpty())
        {
            ctx.say ("That needs a recording of the melody: record it on a lane, or use Split stems to get the lead vocal.");
            return;
        }
        juce::StringArray items;
        for (auto& s : sources) items.add (s.label);
        choose (items, [this, sources] (int i)
        {
            const auto key = sources[i].key;
            choose ({ "Sopranos sing the melody (alto and tenor go below)", "Altos sing the melody (soprano above, tenor below)",
                      "Tenors sing the melody (alto and soprano go above)" },
                    [this, key] (int v) { generateHarmony (key, (harmony::MelodyVoice) v); },
                    key.startsWith ("alto") ? 1 : key.startsWith ("tenor") ? 2 : 0);
        });
    }

    void clearHarmony()
    {
        editing = false;
        harm = {};
        for (auto& c : harmClips) buffers.erase (c.id);
        harmClips.clear();
        harmonyFile().deleteFile();
        if (ctx.cloud.isMD()) ctx.cloud.saveHarmony (songId, juce::var(), {});
        rebuild();
        refresh();
    }

    /** One mono signal at 44.1 kHz for a lane, placed on the song's timeline. */
    std::vector<float> laneMono (const String& key) const
    {
        std::vector<float> out;
        for (auto& cl : ctx.cloud.clips (songId))
        {
            auto it = buffers.find (cl.id);
            if (cl.trackKey != key || ! cl.active || it == buffers.end()) continue;
            const auto& [buf, rate] = it->second;
            const double ratio = rate / 44100.0;
            const int from = (int) (cl.offset * rate);
            const int n = (int) ((buf->getNumSamples() - from) / ratio);
            const size_t at = (size_t) juce::jmax (0.0, cl.start * 44100.0);
            if (n <= 0) continue;
            if (out.size() < at + (size_t) n) out.resize (at + (size_t) n, 0.0f);
            for (int i = 0; i < n; ++i)
            {
                const int si = from + (int) (i * ratio);
                float v = 0;
                for (int ch = 0; ch < buf->getNumChannels(); ++ch) v += buf->getSample (ch, si);
                out[at + (size_t) i] += v / (float) buf->getNumChannels();
            }
        }
        return out;
    }

    /** Takes a finished result from a background job: show it, keep it, share it. */
    void harmonyDone (const harmony::Result& r, const String& what)
    {
        harmonising = false;
        if (r.empty())
        {
            ctx.say ("Couldn't hear clear notes there.");
            refresh();
            return;
        }
        showHarmony (r);
        saveHarmonyNotes (what + " (" + String ((int) r.parts.soprano.size() + (int) r.parts.alto.size() + (int) r.parts.tenor.size()) + " notes). Open Harmony > Edit the notes to fix anything.");
    }

    void saveHarmonyNotes (const String& okMessage)
    {
        const auto v = harmony::toVar (harm);
        harmonyFile().getParentDirectory().createDirectory();
        harmonyFile().replaceWithText (juce::JSON::toString (v));
        if (ctx.cloud.isMD() && ctx.cloud.songIsMine (songId))
            ctx.cloud.saveHarmony (songId, v, [safe = juce::Component::SafePointer<CloudStudioPage> (this), okMessage] (String e)
            {
                if (safe == nullptr) return;
                if (e.isNotEmpty()) safe->ctx.say ("Kept on this computer only. " + e);
                else if (okMessage.isNotEmpty()) safe->ctx.say (okMessage);
            });
        else if (okMessage.isNotEmpty())
            ctx.say (okMessage + " Kept on this computer (only the music director can share them).");
    }

    struct SongFacts { double bpm = 0; String key; };
    SongFacts songFacts() const
    {
        SongFacts f;
        if (auto* s = ctx.cloud.song (songId)) { f.bpm = s->bpm; if (s->key != "?") f.key = s->key; }
        return f;
    }

    /** Writes the other two parts around a melody sung by one voice. */
    void generateHarmony (const String& sourceKey, harmony::MelodyVoice voice)
    {
        auto lead = std::make_shared<std::vector<float>> (laneMono (sourceKey));
        auto band = std::make_shared<std::vector<float>> (laneMono ("instrumental"));
        if (band->empty()) *band = laneMono ("song");
        if (lead->empty()) { ctx.say ("That part has no audio loaded yet."); return; }
        const auto facts = songFacts();
        harmonising = true;
        harmonyWhat = "Writing…"_u;
        refresh();
        splitPool.addJob ([safe = juce::Component::SafePointer<CloudStudioPage> (this), lead, band, facts, voice]
        {
            auto r = harmony::generate (lead->data(), (int) lead->size(), band->empty() ? nullptr : band->data(), (int) band->size(), 44100.0, facts.bpm, facts.key);
            int root = 0; bool minor = false;
            harmony::parseKey (r.key, root, minor);
            r.parts = harmony::harmonise (r.melody, r.chords, root, minor, voice);
            juce::MessageManager::callAsync ([safe, r] { if (safe != nullptr) safe->harmonyDone (r, "Parts written in " + r.key); });
        });
    }

    /** Hears what the choir actually sings in the backing vocals and writes each voice out. */
    void extractChoir()
    {
        auto backing = std::make_shared<std::vector<float>> (laneMono ("backing_vocals"));
        auto lead = std::make_shared<std::vector<float>> (laneMono ("lead_vocal"));
        auto band = std::make_shared<std::vector<float>> (laneMono ("instrumental"));
        if (band->empty()) *band = laneMono ("song");
        if (backing->empty()) { ctx.say ("The backing vocals aren't loaded yet."); return; }
        const auto facts = songFacts();
        harmonising = true;
        harmonyWhat = "Listening…"_u;
        refresh();
        splitPool.addJob ([safe = juce::Component::SafePointer<CloudStudioPage> (this), backing, lead, band, facts]
        {
            harmony::Result r;
            String error;
            try
            {
                int root = 0; bool minor = false;
                r.key = facts.key;
                if (! harmony::parseKey (r.key, root, minor))
                {
                    const auto& ref = band->empty() ? *backing : *band;
                    r.key = harmony::estimateKey (ref.data(), (int) ref.size(), 44100.0);
                    harmony::parseKey (r.key, root, minor);
                }
                sep::Transcriber notes (HarmonieAssets::basic_pitch_nmp_onnx, (size_t) HarmonieAssets::basic_pitch_nmp_onnxSize);
                auto frames = notes.activations (backing->data(), (int) backing->size(), 44100.0);
                // The backing stem alone loses some of the choir; the full vocal (lead + backing) keeps more of it.
                if (! lead->empty())
                {
                    auto all = *backing;
                    for (size_t i = 0; i < juce::jmin (all.size(), lead->size()); ++i) all[i] += (*lead)[i];
                    const auto more = notes.activations (all.data(), (int) all.size(), 44100.0);
                    for (size_t t = 0; t < juce::jmin (frames.size(), more.size()); ++t)
                        for (size_t i = 0; i < 88; ++i) frames[t][i] += more[t][i];
                }
                else
                    for (auto& f : frames) for (auto& v : f) v *= 2.0f;
                const auto singing = harmony::singingFrames (backing->data(), (int) backing->size(), 44100.0, sep::Transcriber::framesPerSecond, (int) frames.size());
                r.parts = harmony::decodeChoir (frames, sep::Transcriber::framesPerSecond, root, minor, &singing);
                r.melody = r.parts.soprano;
                if (! band->empty())
                    r.chords = harmony::detectChords (band->data(), (int) band->size(), 44100.0, facts.bpm, root, minor);
                r.parts.bass = harmony::bassLine (r.parts.soprano, r.chords);
            }
            catch (const std::exception& e) { error = e.what(); }
            juce::MessageManager::callAsync ([safe, r, error]
            {
                if (safe == nullptr) return;
                if (error.isNotEmpty()) { safe->harmonising = false; safe->ctx.say (error); safe->refresh(); return; }
                safe->harmonyDone (r, "The choir's parts, as heard");
            });
        });
    }

    // ---- Choir view ---------------------------------------------------------------------------
    /** The voice this member sings: "soprano", "alto", "tenor", "bass", or empty. */
    String myPart() const
    {
        if (auto* me = ctx.cloud.me())
            for (auto* p : { "soprano", "alto", "tenor", "bass" })
                if (me->part.containsIgnoreCase (p)) return p;
        return {};
    }

    struct Group { String name, part; juce::StringArray keys; juce::Colour colour; };

    juce::Array<Group> choirGroups() const
    {
        juce::Array<Group> g;
        if (hasStems())
        {
            g.add ({ "Instrumental", {}, { "instrumental" }, laneColour ("instrumental") });
            g.add ({ "Lead vocal", {}, { "lead_vocal" }, laneColour ("lead_vocal") });
            g.add ({ "Backing vocals", {}, { "backing_vocals" }, laneColour ("backing_vocals") });
        }
        else
            g.add ({ "Song", {}, { "song" }, laneColour ("song") });
        for (auto* p : { "soprano", "alto", "tenor", "bass" })
        {
            const String part (p);
            g.add ({ part.substring (0, 1).toUpperCase() + part.substring (1), part, { part + "_l", part + "_r" }, laneColour (part + "_l") });
        }
        return g;
    }

    bool groupHasAudio (const Group& g) const
    {
        for (auto& k : g.keys) if (laneHasAudio (k)) return true;
        return false;
    }

    bool guideOn (const String& part) const
    {
        auto it = lanes.find ("harm_" + part);
        return it != lanes.end() && ! it->second.mute;
    }

    /** Only my part / everything but my part / everything. */
    void focus (int mode)
    {
        const auto mine = myPart();
        for (auto& [key, lane] : lanes)
        {
            const bool isMine = mine.isNotEmpty() && (key.startsWith (mine) || key == "harm_" + mine);
            const bool backing = key == "song" || key == "instrumental";
            lane.solo = false;
            if (key.startsWith ("harm_")) continue;     // the piano guides keep their own switches
            lane.mute = mode == 1 ? ! (isMine || backing) : mode == 2 ? isMine : false;
        }
        focusMode = mode;
        applyMix();
        saveMix();
        refresh();
    }

    void renderChoir (Canvas& c, int top, int bodyW, int bottom, double total)
    {
        auto& e = ctx.audio;
        const int x0 = 28, w = bodyW - 56;
        int y = top + 18;
        const auto mine = myPart();

        // Timeline: the whole song, click to jump.
        Rectangle<int> tl (x0, y, w, 72);
        c.card (tl, surface);
        const auto clips = allClips();
        for (auto& cl : clips)
        {
            if (! cl.active || ! (cl.trackKey == "song" || cl.trackKey == "instrumental")) continue;
            auto pk = peaks.find (cl.id);
            if (pk == peaks.end()) continue;
            auto r = juce::Rectangle<float> ((float) x0 + 8.0f + (float) (cl.start / total * (w - 16)), (float) y + 8.0f,
                                             (float) (cl.duration / total * (w - 16)), 56.0f);
            c.waveform (r, pk->second, green.withAlpha (0.75f));
        }
        const int px = x0 + 8 + (int) (juce::jmax (0.0, e.positionSeconds()) / total * (w - 16));
        c.fill (Rectangle<int> (px - 1, y + 4, 2, 64), red);
        c.hit (tl, "Song timeline: click to jump", [this, x0, w, total]
        {
            ctx.audio.setPositionSeconds (juce::jlimit (0.0, total, (getMouseXYRelative().x - x0 - 8) / (double) (w - 16) * total));
            refresh();
        }, false, 12.0f);
        c.text (studio::timeText (juce::jmax (0.0, e.positionSeconds())) + " / " + studio::timeText (e.lengthSeconds()), { x0, y + 76, 200, 20 }, sans (13.0f), muted);
        y += 106;

        // My part
        if (mine.isNotEmpty())
        {
            const auto label = mine.substring (0, 1).toUpperCase() + mine.substring (1);
            c.text ("You sing " + label, { x0, y, 260, 40 }, sans (16.0f, Weight::Semibold), ink);
            int bx = x0 + 250;
            auto pick = [&] (const String& text, int mode)
            {
                const int bw = Canvas::buttonWidth (text) + 4;
                c.button ({ bx, y, bw, 40 }, text, focusMode == mode ? BtnStyle::ChipOn : BtnStyle::Chip, [this, mode] { focus (mode); });
                bx += bw + 8;
            };
            pick ("Everything", 0);
            pick ("Only my part", 1);
            pick ("Without my part (I sing it)", 2);
            y += 58;
        }

        // A card per part.
        const auto groups = choirGroups();
        const int cols = juce::jlimit (2, 4, w / 250);
        const int gap = 14, cw = (w - gap * (cols - 1)) / cols, ch = harm.empty() ? 132 : 172;
        bool anySolo = false;
        for (auto& [k, l] : lanes) anySolo = anySolo || l.solo;
        for (int i = 0; i < groups.size(); ++i)
        {
            const auto& g = groups.getReference (i);
            const int cx = x0 + (i % cols) * (cw + gap), cy = y + (i / cols) * (ch + gap);
            auto& first = lanes[g.keys[0]];
            const bool isMine = mine.isNotEmpty() && g.part == mine;
            const bool has = groupHasAudio (g);
            const bool silent = first.mute || (anySolo && ! first.solo);
            Rectangle<int> card (cx, cy, cw, ch);
            c.card (card, isMine ? greenTint : surface, isMine ? green : line);
            c.fill (juce::Rectangle<float> ((float) cx + 16.0f, (float) cy + 20.0f, 12.0f, 12.0f), g.colour.withAlpha (silent ? 0.35f : 1.0f), 6.0f);
            c.text (g.name, { cx + 36, cy + 10, cw - 150, 30 }, sans (17.0f, Weight::Bold), silent ? muted : ink);
            if (isMine) c.badge (cx + cw - 16 - Canvas::badgeWidth ("Your part"), cy + 25, Tone::Ok, "Your part");
            c.text (has ? String (juce::roundToInt (first.gain * 100.0f)) + "%" : String ("No audio yet"), { cx + 16, cy + 42, cw - 32, 20 }, sans (13.5f), has ? muted : faint);

            // Volume: click the bar, or step it.
            Rectangle<int> bar (cx + 54, cy + 72, cw - 108, 10);
            c.progress (bar.toFloat(), juce::jlimit (0.0f, 1.0f, first.gain), g.colour.withAlpha (silent ? 0.35f : 0.9f));
            const auto keys = g.keys;
            auto setGain = [this, keys] (float v)
            {
                for (auto& k : keys) lanes[k].gain = juce::jlimit (0.0f, 1.0f, v);
                applyMix();
                saveMix();
                refresh();
            };
            c.hit (bar.expanded (0, 10), g.name + " volume", [this, bar, setGain] { setGain ((float) (getMouseXYRelative().x - bar.getX()) / (float) bar.getWidth()); }, false, 6.0f);
            c.button ({ cx + 12, cy + 60, 34, 34 }, "-", BtnStyle::Chip, [setGain, v = first.gain] { setGain (v - 0.1f); }, Icon::None, true, g.name + " quieter");
            c.button ({ cx + cw - 46, cy + 60, 34, 34 }, "+", BtnStyle::Chip, [setGain, v = first.gain] { setGain (v + 0.1f); }, Icon::None, true, g.name + " louder");

            const int half = (cw - 36) / 2;
            c.button ({ cx + 12, cy + 100, half, 34 }, first.mute ? "Muted" : "Mute", first.mute ? BtnStyle::ChipOn : BtnStyle::Chip, [this, keys]
            {
                const bool m = ! lanes[keys[0]].mute;
                for (auto& k : keys) lanes[k].mute = m;
                focusMode = -1;
                applyMix(); saveMix(); refresh();
            }, Icon::None, true, (first.mute ? "Unmute " : "Mute ") + g.name);
            c.button ({ cx + 24 + half, cy + 100, half, 34 }, first.solo ? "Solo on" : "Solo", first.solo ? BtnStyle::ChipOn : BtnStyle::Chip, [this, keys]
            {
                const bool so = ! lanes[keys[0]].solo;
                for (auto& k : keys) lanes[k].solo = so;
                applyMix(); refresh();
            }, Icon::None, true, (first.solo ? "Unsolo " : "Solo ") + g.name);

            // The generated notes for this voice, as a piano guide.
            if (! harm.empty() && g.part.isNotEmpty())
            {
                const bool on = guideOn (g.part);
                const auto part = g.part;
                c.button ({ cx + 12, cy + 140, cw - 24, 26 }, on ? "Piano guide: on" : "Piano guide: off", on ? BtnStyle::ChipOn : BtnStyle::Chip, [this, part]
                {
                    auto& l = lanes["harm_" + part];
                    l.mute = ! l.mute;
                    applyMix(); saveMix(); refresh();
                }, Icon::None, true, "Piano guide for " + g.name);
            }
        }
        y += ((groups.size() + cols - 1) / cols) * (ch + gap) + 8;

        // The rehearsal sheet, to read while singing.
        const auto* song = ctx.cloud.song (songId);
        if (song != nullptr && ! song->choirNotes.rows.isEmpty() && y < bottom - 60)
        {
            eyebrow (c, "Choir notes", x0, y, 200);
            y += 24;
            int i = 0;
            for (auto& r : song->choirNotes.rows)
            {
                if (y > bottom - 30) break;
                const String times = String (r.times) + (r.half ? String::fromUTF8 ("\xc2\xbd") : String()) + String::fromUTF8 ("\xc3\x97");
                c.text (String (++i), { x0, y, 24, 26 }, sans (14.0f, Weight::Bold), amberText);
                c.text (r.sec, { x0 + 28, y, 150, 26 }, sans (15.0f, Weight::Semibold), ink);
                c.text (times, { x0 + 180, y, 50, 26 }, sans (14.5f, Weight::Semibold), amberText);
                c.text (r.parts, { x0 + 232, y, 150, 26 }, sans (14.5f), inkSoft);
                c.text (r.notes, { x0 + 390, y, w - 390, 26 }, sans (14.5f), muted);
                y += 28;
            }
        }
    }

    // ---- Note editor ----------------------------------------------------------------------------
    void openEditor()
    {
        editing = true;
        double len = juce::jmax (30.0, ctx.audio.lengthSeconds());
        for (auto& cl : allClips()) len = juce::jmax (len, cl.end());
        roll.setParts (harm.parts);
        roll.setLength (len + 4.0);
        roll.setGrid (songFacts().bpm, roll.snapping());
        roll.onChange = [this]
        {
            harm.parts = roll.parts();
            notesDirty = true;
            renderAfterEdit = juce::Time::getMillisecondCounter() + 350;   // re-make the piano audio once the MD pauses
            refresh();
        };
        roll.onSeek = [this] (double t) { ctx.audio.setPositionSeconds (t); refresh(); };
        roll.onAudition = [this] (int midi) { ctx.audio.audition (midi); };
        refresh();
    }

    void closeEditor()
    {
        editing = false;
        if (notesDirty) applyEdits (true);
        refresh();
    }

    /** After edits: fresh piano audio, and save. */
    void applyEdits (bool share)
    {
        renderAfterEdit = 0;
        const auto parts = roll.parts();
        harm.parts = parts;
        showHarmony (harm);
        if (share)
        {
            notesDirty = false;
            saveHarmonyNotes ("Notes saved for the team.");
        }
        else
        {
            harmonyFile().getParentDirectory().createDirectory();
            harmonyFile().replaceWithText (juce::JSON::toString (harmony::toVar (harm)));
        }
    }

    void renderEditor (Canvas& c, int top, int bodyW, int bottom, double)
    {
        const int barH = 52;
        c.fill (Rectangle<int> (0, top, bodyW, barH), surface2);
        c.hline (top + barH - 1, 0, bodyW, line);
        int x = 16;
        static const char* names[] = { "Soprano", "Alto", "Tenor", "Bass" };
        for (int i = 0; i < 4; ++i)
        {
            const bool on = roll.activePart() == i;
            const int bw = Canvas::buttonWidth (names[i]) - 4;
            c.button ({ x, top + 8, bw, 36 }, names[i], on ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i] { roll.setActivePart (i); refresh(); }, Icon::None, true,
                      String ("Edit the ") + names[i] + " part");
            if (c.painting())
                c.fill (juce::Rectangle<float> ((float) x + 10.0f, (float) top + 38.0f, (float) bw - 20.0f, 3.0f), PianoRoll::partColour (i), 1.5f);
            x += bw + 6;
        }
        x += 10;
        auto tool = [&] (const String& label, bool on, std::function<void()> fn, bool enabled = true, const String& name = {})
        {
            const int bw = Canvas::buttonWidth (label) - 8;
            c.button ({ x, top + 8, bw, 36 }, label, on ? BtnStyle::ChipOn : BtnStyle::Chip, std::move (fn), Icon::None, enabled, name);
            x += bw + 6;
        };
        tool (roll.snapping() ? "Snap on" : "Snap off", roll.snapping(), [this] { roll.setGrid (songFacts().bpm, ! roll.snapping()); refresh(); }, true, "Snap notes to the beat grid");
        tool ("-", false, [this] { roll.zoom (1.0 / 1.4); }, true, "Zoom out");
        tool ("+", false, [this] { roll.zoom (1.4); }, true, "Zoom in");
        tool ("Undo", false, [this] { roll.undo(); }, roll.canUndo());
        tool ("Octave up", false, [this] { roll.transposeActive (12); });
        tool ("Octave down", false, [this] { roll.transposeActive (-12); });
        tool ("Clear part", false, [this]
        {
            confirm ("Clear this part?", "All its notes are removed. Undo brings them back.", "Clear", [this] { roll.clearActive(); });
        });
        if (notesDirty)
        {
            const int bw = Canvas::buttonWidth ("Save notes", Icon::Upload);
            c.button ({ bodyW - bw - 16, top + 6, bw, 40 }, "Save notes", BtnStyle::Primary, [this] { applyEdits (true); refresh(); }, Icon::Upload);
        }
        else if (bodyW - x > 420)
            c.text ("Click to add a note, drag to move, drag its end to resize, right-click to delete.", { x + 8, top, bodyW - x - 24, barH }, sans (13.5f), muted);
        roll.setPlayhead (juce::jmax (0.0, ctx.audio.positionSeconds()));
        c.place (roll, { 0, top + barH, bodyW, bottom - top - barH });
    }

    bool hasStems() const
    {
        for (auto& cl : ctx.cloud.clips (songId))
            if (stemKeys().contains (cl.trackKey)) return true;
        return false;
    }

    void startSplit()
    {
        const cloud::Clip* src = nullptr;
        auto clips = ctx.cloud.clips (songId);
        for (auto& cl : clips)
            if (cl.trackKey == "song" && cl.active && ! cl.local()) { src = &cl; break; }
        if (src == nullptr)
        {
            ctx.say ("This song has no Song track to split yet.");
            return;
        }
        const auto clip = *src;
        auto splitter = std::make_shared<sep::Splitter> (ctx.dataDir().getChildFile ("models"));
        auto go = [this, safe = juce::Component::SafePointer<CloudStudioPage> (this), clip, splitter] { runSplit (clip, splitter); };
        if (splitter->modelsReady())
            go();
        else
            confirm ("Download the separation models?",
                     "Splitting runs on this computer. The first time, it downloads two models (about "
                         + String ((int) (sep::Splitter::downloadSize() / (1024 * 1024))) + " MB). They're kept for next time.",
                     "Download and split", go);
    }

    void runSplit (const cloud::Clip& clip, std::shared_ptr<sep::Splitter> splitter)
    {
        splitting = true;
        splitFraction = 0.0f;
        splitWhat = "Getting the Song track…"_u;
        *splitCancel = false;
        refresh();
        ctx.cloud.fetchAudio (clip, safely ([this, safe = juce::Component::SafePointer<CloudStudioPage> (this), clip, splitter] (juce::File file, String err)
        {
            if (safe == nullptr) return;
            if (file == juce::File())
            {
                splitting = false;
                ctx.say (err.isNotEmpty() ? err : String ("Couldn't get the Song track."));
                refresh();
                return;
            }
            const auto outDir = ctx.cloud.takesFolder().getChildFile (songId);
            auto cancel = splitCancel;
            auto made = std::make_shared<std::vector<MadeStem>>();
            splitPool.addJob ([this, safe, clip, splitter, file, outDir, cancel, made]
            {
                String error;
                bool cancelled = false;
                auto report = [safe] (float f, const String& what)
                {
                    juce::MessageManager::callAsync ([safe, f, what]
                    {
                        if (safe == nullptr) return;
                        safe->splitFraction = f;
                        safe->splitWhat = what;
                        safe->repaint();
                    });
                };
                auto isCancelled = [cancel] { return cancel->load(); };
                try
                {
                    if (! splitter->modelsReady())
                        error = splitter->downloadModels ([&] (float f, const String& w) { report (f * 0.15f, w); }, isCancelled);
                    if (error.isEmpty() && ! isCancelled())
                    {
                        sep::Stereo mix;
                        error = sep::Splitter::load (file, mix);
                        if (error.isEmpty())
                        {
                            auto parts = splitter->split (mix, [&] (float f, const String& w) { report (0.15f + f * 0.85f, w); }, isCancelled);
                            if (parts.instrumental.size() == 0)
                                cancelled = true;
                            else
                            {
                                // Keep the parts' balance but stop them clipping when stored as 16-bit.
                                float peak = 0.0f;
                                for (auto* st : { &parts.instrumental, &parts.lead, &parts.backing })
                                    for (size_t i = 0; i < st->size(); ++i)
                                        peak = juce::jmax (peak, std::abs (st->l[i]), std::abs (st->r[i]));
                                const float scale = peak > 0.98f ? 0.98f / peak : 1.0f;
                                const auto stamp = String (juce::Time::currentTimeMillis());
                                struct Out { const char* key; sep::Stereo* data; };
                                for (auto o : { Out { "instrumental", &parts.instrumental }, Out { "lead_vocal", &parts.lead }, Out { "backing_vocals", &parts.backing } })
                                {
                                    if (! near (scale, 1.0f))
                                        for (size_t i = 0; i < o.data->size(); ++i) { o.data->l[i] *= scale; o.data->r[i] *= scale; }
                                    MadeStem m;
                                    m.key = o.key;
                                    m.file = outDir.getChildFile (m.key + "-" + stamp + ".flac");
                                    m.peaks = cloud::webPeaks (o.data->l.data(), (int) o.data->size());
                                    if (! sep::Splitter::writeFlac (m.file, *o.data))
                                    {
                                        error = "Couldn't save the split parts to disk.";
                                        break;
                                    }
                                    made->push_back (std::move (m));
                                }
                            }
                        }
                    }
                }
                catch (const std::exception& e) { error = e.what(); }
                if (isCancelled()) cancelled = true;
                juce::MessageManager::callAsync ([safe, clip, made, error, cancelled]
                {
                    if (safe == nullptr) return;
                    safe->splitting = false;
                    if (error.isNotEmpty()) safe->ctx.say (error);
                    else if (cancelled) safe->ctx.say ("Splitting cancelled.");
                    else safe->addStems (clip, *made);
                    safe->refresh();
                });
            });
        }));
    }

    struct MadeStem { String key; juce::File file; std::vector<float> peaks; };

    /** The split parts become takes, so Save takes shares them with the team like a recording. */
    void addStems (const cloud::Clip& src, const std::vector<MadeStem>& made)
    {
        for (auto& m : made)
        {
            const auto clip = ctx.cloud.addLocalTake (songId, m.key, m.file, src.start, src.duration, src.offset, m.peaks);
            buffers.erase (clip.id);
            decode (clip.id, m.file);
        }
        // The original is replaced by these three; mute it for everyone when the takes are saved.
        ctx.cloud.muteClipOnSave (songId, src.id);
        ctx.say ("Split into instrumental, lead vocal and backing vocals. Press Save takes to share them with the team.");
        refresh();
    }

    int pendingCount (const juce::Array<cloud::Clip>& clips) const
    {
        int n = 0;
        for (auto& cl : clips) if (cl.active && buffers.count (cl.id) == 0 && failed.count (cl.id) == 0) ++n;
        return n;
    }

    void ensureAudio()
    {
        for (auto& cl : ctx.cloud.clips (songId))
        {
            if (! cl.active || buffers.count (cl.id) > 0 || loading.count (cl.id) > 0 || failed.count (cl.id) > 0)
                continue;
            loading.insert (cl.id);
            ctx.cloud.fetchAudio (cl, safely ([this, cl, safe = juce::Component::SafePointer<CloudStudioPage> (this)] (juce::File f, String err)
            {
                if (safe == nullptr) return;
                if (f == juce::File())
                {
                    loading.erase (cl.id);
                    failed.insert (cl.id);
                    status = cloud::trackLabel (cl.trackKey) + ": " + (err.isNotEmpty() ? err : String ("couldn't load the audio"));
                    refresh();
                    return;
                }
                decode (cl.id, f);
            }));
        }
    }

    void decode (const String& clipId, const juce::File& file)
    {
        decodePool.addJob ([this, clipId, file, safe = juce::Component::SafePointer<CloudStudioPage> (this)]
        {
            std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
            auto buf = std::make_shared<juce::AudioBuffer<float>>();
            double rate = 0;
            if (reader != nullptr && reader->lengthInSamples > 0)
            {
                rate = reader->sampleRate;
                buf->setSize (juce::jlimit (1, 2, (int) reader->numChannels), (int) reader->lengthInSamples);
                reader->read (buf.get(), 0, (int) reader->lengthInSamples, 0, true, buf->getNumChannels() > 1);
            }
            juce::MessageManager::callAsync ([safe, clipId, buf, rate]
            {
                if (safe == nullptr) return;
                safe->loading.erase (clipId);
                if (rate <= 0)
                {
                    safe->failed.insert (clipId);
                    safe->status = "One part couldn't be decoded.";
                }
                else
                {
                    safe->buffers[clipId] = { buf, rate };
                }
                safe->rebuild();
                safe->refresh();
            });
        });
    }

    /** Puts every active clip with audio into the engine. */
    void rebuild()
    {
        auto& e = ctx.audio;
        if (e.isRecording()) return;   // rebuilt when the take finishes
        const double pos = e.positionSeconds();
        const bool playingNow = e.isPlaying();
        e.clearTracks();
        e.setLoadedKey ("cloud:" + songId);
        clipGains.clear();
        peaks.clear();
        const double rate = e.sampleRate();
        for (auto& cl : allClips())
        {
            auto it = buffers.find (cl.id);
            if (! cl.active || it == buffers.end()) continue;
            const auto& [buf, srcRate] = it->second;
            const int from = juce::jlimit (0, buf->getNumSamples(), (int) (cl.offset * srcRate));
            const int len = juce::jlimit (0, buf->getNumSamples() - from, cl.duration > 0 ? (int) (cl.duration * srcRate) : buf->getNumSamples() - from);
            if (len <= 0) continue;
            juce::AudioBuffer<float> part (buf->getNumChannels(), len);
            for (int ch = 0; ch < buf->getNumChannels(); ++ch)
                part.copyFrom (ch, 0, *buf, ch, from, len);
            const int idx = e.addTrack (cloud::trackLabel (cl.trackKey), part, srcRate, laneColour (cl.trackKey),
                                        (juce::int64) (cl.start * rate), cl.local());
            e.setLane (idx, cl.trackKey);
            e.setPan (idx, cloud::trackPan (cl.trackKey));
            clipGains.push_back ((float) cl.gain * (cl.muted ? 0.0f : 1.0f));
            peaks[cl.id] = e.trackInfo (idx).peaks;
        }
        applyMix();
        e.setPositionSeconds (pos);
        if (playingNow && ! e.isPlaying()) e.play();
    }

    // ---- Mixer settings -------------------------------------------------------------------
    juce::File mixFile() const { return ctx.dataDir().getChildFile ("mix").getChildFile (songId + ".json"); }

    void loadMix()
    {
        const auto v = juce::JSON::parse (mixFile());
        if (auto* o = v.getDynamicObject())
            for (auto& p : o->getProperties())
            {
                auto& l = lanes[p.name.toString()];
                l.gain = juce::jlimit (0.0f, 1.0f, (float) (double) p.value["gain"]);
                l.bass = juce::jlimit (-12.0f, 12.0f, (float) (double) p.value["bass"]);
                l.mid = juce::jlimit (-12.0f, 12.0f, (float) (double) p.value["mid"]);
                l.treble = juce::jlimit (-12.0f, 12.0f, (float) (double) p.value["treble"]);
            }
    }

    void saveMix()
    {
        auto* o = new juce::DynamicObject();
        for (auto& [key, l] : lanes)
        {
            if (near (l.gain, 0.85f) && near (l.bass, 0.0f) && near (l.mid, 0.0f) && near (l.treble, 0.0f)) continue;
            auto* e = new juce::DynamicObject();
            e->setProperty ("gain", l.gain);
            e->setProperty ("bass", l.bass);
            e->setProperty ("mid", l.mid);
            e->setProperty ("treble", l.treble);
            o->setProperty (key, juce::var (e));
        }
        mixFile().getParentDirectory().createDirectory();
        mixFile().replaceWithText (juce::JSON::toString (juce::var (o)));
    }

    void setupSliders()
    {
        auto init = [this] (juce::Slider& s, const String& name, double lo, double hi, double step, double home, std::function<void (Lane&, float)> set)
        {
            s.setSliderStyle (juce::Slider::LinearHorizontal);
            s.setTextBoxStyle (juce::Slider::NoTextBox, true, 0, 0);
            s.setRange (lo, hi, step);
            s.setDoubleClickReturnValue (true, home);
            s.setTitle (name);
            s.setColour (juce::Slider::trackColourId, green);
            s.onValueChange = [this, &s, set]
            {
                if (syncing) return;
                set (lanes[selected], (float) s.getValue());
                applyMix();
                refresh();
            };
            s.onDragEnd = [this] { saveMix(); };
        };
        init (volSlider, "Volume", 0.0, 1.0, 0.01, 0.85, [] (Lane& l, float v) { l.gain = v; });
        init (bassSlider, "Bass", -12.0, 12.0, 0.5, 0.0, [] (Lane& l, float v) { l.bass = v; });
        init (midSlider, "Mid", -12.0, 12.0, 0.5, 0.0, [] (Lane& l, float v) { l.mid = v; });
        init (trebleSlider, "Treble", -12.0, 12.0, 0.5, 0.0, [] (Lane& l, float v) { l.treble = v; });
    }

    /** Points the sliders at the selected lane, without treating it as an edit. */
    void syncSliders()
    {
        if (sliderFor == selected) return;
        sliderFor = selected;
        auto& l = lanes[selected];
        syncing = true;
        volSlider.setValue (l.gain, juce::dontSendNotification);
        bassSlider.setValue (l.bass, juce::dontSendNotification);
        midSlider.setValue (l.mid, juce::dontSendNotification);
        trebleSlider.setValue (l.treble, juce::dontSendNotification);
        syncing = false;
    }

    void applyMix()
    {
        auto& e = ctx.audio;
        for (int i = 0; i < e.numTracks(); ++i)
        {
            const auto info = e.trackInfo (i);
            const auto& lane = lanes[info.lane];
            e.setMute (i, lane.mute);
            e.setSolo (i, lane.solo);
            e.setEq (i, 0, lane.bass);
            e.setEq (i, 1, lane.mid);
            e.setEq (i, 2, lane.treble);
            e.setGain (i, lane.gain * (i < (int) clipGains.size() ? clipGains[(size_t) i] : 1.0f));
        }
    }

    void chooseTake (const String& key)
    {
        juce::Array<cloud::Clip> takes;
        for (auto& cl : ctx.cloud.clips (songId)) if (cl.trackKey == key) takes.add (cl);
        std::sort (takes.begin(), takes.end(), [] (const cloud::Clip& a, const cloud::Clip& b) { return a.take < b.take; });
        juce::StringArray items;
        int ticked = -1;
        for (int i = 0; i < takes.size(); ++i)
        {
            const auto& t = takes.getReference (i);
            items.add ("Take " + String (t.take) + "  ·  "_u + studio::timeText (t.start) + "–"_u + studio::timeText (t.end()) + (t.local() ? "  ·  not saved"_u : ""));
            if (t.active) ticked = i;
        }
        choose (items, [this, takes] (int i)
        {
            ctx.cloud.activateTake (songId, takes[i].id);
            ensureAudio();
            rebuild();
            refresh();
        }, ticked);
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
        const auto key = armed;
        recordingKey = key;
        const auto file = ctx.cloud.takesFolder().getChildFile (songId).getChildFile (key + "-" + String (juce::Time::currentTimeMillis()) + ".wav");
        e.setLatencyMs (ctx.church().settings.latencyMs);
        e.onTakeFinished = [this, key, safe = juce::Component::SafePointer<CloudStudioPage> (this)] (juce::File f, juce::int64 offsetSamples)
        {
            if (safe == nullptr) return;
            takeFinished (key, f, (double) offsetSamples / ctx.audio.sampleRate());
        };
        String error;
        recordStartedAt = juce::jmax (0.0, e.positionSeconds());
        if (! e.startRecording (file, error))
            ctx.say (error);
        refresh();
    }

    void takeFinished (const String& key, const juce::File& f, double offsetSeconds)
    {
        std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (f));
        if (reader == nullptr || reader->lengthInSamples < reader->sampleRate * 0.2)
        {
            ctx.say ("That take was too short to keep.");
            f.deleteFile();
            rebuild();
            refresh();
            return;
        }
        const double rate = reader->sampleRate;
        auto buf = std::make_shared<juce::AudioBuffer<float>> (1, (int) reader->lengthInSamples);
        reader->read (buf.get(), 0, (int) reader->lengthInSamples, 0, true, false);
        // A take that starts before 0:00 once latency is taken off keeps its true alignment
        // by trimming its head, as on the web.
        const double trim = offsetSeconds < 0 ? -offsetSeconds : 0.0;
        const double start = juce::jmax (0.0, offsetSeconds);
        const double length = (double) buf->getNumSamples() / rate - trim;
        const int from = juce::jmin (buf->getNumSamples() - 1, (int) (trim * rate));
        auto pk = cloud::webPeaks (buf->getReadPointer (0) + from, buf->getNumSamples() - from);
        const auto clip = ctx.cloud.addLocalTake (songId, key, f, start, length, trim, pk);
        buffers[clip.id] = { buf, rate };
        rebuild();
        ctx.say ("Take " + String (clip.take) + " on " + cloud::trackLabel (key) + ". Save takes to share it with the team.");
        refresh();
    }

    void save()
    {
        if (saving) return;
        saving = true;
        // Remember local buffers by lane and take so they survive the id change on upload.
        std::map<String, std::pair<std::shared_ptr<juce::AudioBuffer<float>>, double>> byTake;
        for (auto& cl : ctx.cloud.clips (songId))
            if (cl.local())
                if (auto it = buffers.find (cl.id); it != buffers.end())
                    byTake[cl.trackKey + "#" + String (cl.take)] = it->second;
        refresh();
        ctx.cloud.saveTakes (songId, safely ([this, byTake, safe = juce::Component::SafePointer<CloudStudioPage> (this)] (String err)
        {
            if (safe == nullptr) return;
            saving = false;
            for (auto& cl : ctx.cloud.clips (songId))
                if (buffers.count (cl.id) == 0)
                    if (auto it = byTake.find (cl.trackKey + "#" + String (cl.take)); it != byTake.end())
                        buffers[cl.id] = it->second;
            rebuild();
            ctx.say (err.isNotEmpty() ? err : String ("Saved. The team hears it on the web and here."));
            refresh();
        }));
    }

    void timerCallback() override
    {
        auto& e = ctx.audio;
        if (editing)
        {
            roll.setPlayhead (juce::jmax (0.0, e.positionSeconds()));
            if (renderAfterEdit != 0 && juce::Time::getMillisecondCounter() > renderAfterEdit)
                applyEdits (false);
        }
        if (e.isPlaying() || e.isRecording() || e.inputLevel() > 0.001f || wasPlaying)
            repaint();
        wasPlaying = e.isPlaying();
    }

    String songId, setlistId, armed { "song" }, status;
    std::map<String, Lane> lanes;
    std::map<String, std::pair<std::shared_ptr<juce::AudioBuffer<float>>, double>> buffers;
    std::map<String, std::vector<float>> peaks;
    std::vector<float> clipGains;
    std::set<String> loading, failed;
    std::shared_ptr<std::atomic<bool>> splitCancel = std::make_shared<std::atomic<bool>> (false);
    juce::ThreadPool splitPool { 1 };
    bool splitting = false;
    float splitFraction = 0.0f;
    String splitWhat;
    harmony::Result harm;
    juce::Array<cloud::Clip> harmClips;
    bool harmonising = false, editing = false, notesDirty = false, choirView = false;
    String harmonyWhat;
    PianoRoll roll;
    juce::uint32 renderAfterEdit = 0;
    int focusMode = 0;
    juce::Slider volSlider, bassSlider, midSlider, trebleSlider;
    bool mixerOpen = false, syncing = false, autoSplit = false, openNotes = false;
    String selected { "song" }, sliderFor;
    juce::AudioFormatManager formats;
    juce::ThreadPool decodePool { 2 };
    bool loaded = false, showChart = false, saving = false, wasPlaying = false;
    int shift = 0;
    double recordStartedAt = 0.0;
    String recordingKey;   // the lane being recorded, for a take that ends after this page closes
};

std::unique_ptr<Page> makeSignIn (AppContext& c)                          { return std::make_unique<SignInPage> (c); }
std::unique_ptr<Page> makeSetlists (AppContext& c)                        { return std::make_unique<SetlistsPage> (c); }
std::unique_ptr<Page> makeSetlist (AppContext& c, const String& id)       { return std::make_unique<SetlistPage> (c, id); }
std::unique_ptr<Page> makeTeamSongs (AppContext& c)                       { return std::make_unique<TeamSongsPage> (c); }
std::unique_ptr<Page> makeExplore (AppContext& c)                         { return std::make_unique<ExplorePage> (c); }
std::unique_ptr<Page> makeCloudStudio (AppContext& c, const String& id)   { return std::make_unique<CloudStudioPage> (c, id); }
} // namespace hmd
