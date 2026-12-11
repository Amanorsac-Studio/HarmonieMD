#include "PageList.h"

namespace hmd
{
using namespace ui;

// ===========================================================================
// Welcome (first run)
// ===========================================================================
class WelcomePage : public Page
{
public:
    explicit WelcomePage (AppContext& c) : Page (c)
    {
        styleEditor (church, "Church name");
        styleEditor (name, "Your name");
        styleEditor (email, "Your email (optional)");
    }

    juce::String title() const override { return "Welcome"; }
    bool fullScreen() const override { return true; }

    void render (Canvas& c) override
    {
        const int w = juce::jmin (980, c.width() - 80);
        const int x = (c.width() - w) / 2;
        int y = juce::jmax (40, c.height() / 2 - 300);

        c.icon (Icon::Logo, { (float) x, (float) y, 34.0f, 34.0f }, green, 1.6f);
        c.text ("HARMONIEMD", { x + 46, y, 300, 34 }, sans (16.0f, Weight::Bold), green);
        y += 64;
        y = heading (c, "Plan Sunday together.", x, y, w, 52.0f);
        c.paragraph ("Services, teams and schedules for your whole church, with a rehearsal studio for the music.",
                     x, y + 6, w, sans (19.0f), muted);
        y += 70;

        const int colW = (w - 24) / 2;
        Rectangle<int> left (x, y, colW, 330), right (x + colW + 24, y, colW, 330);

        c.card (left);
        sectionTitle (c, "Look around first", left.getX() + 28, left.getY() + 24, colW - 56);
        c.paragraph ("Open Grace Church, an example church with a full Sunday: teams, a schedule with an open "
                     "position, songs with charts, and practice audio.", left.getX() + 28, left.getY() + 68, colW - 56, sans (16.5f), inkSoft);
        c.button ({ left.getX() + 28, left.getBottom() - 72, colW - 56, 46 }, "Open the example church", BtnStyle::Primary, [this]
        {
            ctx.store.replace (makeExampleChurch (ctx.today));
            ctx.go (Route::Today);
        });

        c.card (right);
        sectionTitle (c, "Start your church", right.getX() + 28, right.getY() + 24, colW - 56);
        int fy = right.getY() + 70;
        for (auto* e : { &church, &name, &email })
        {
            c.place (*e, { right.getX() + 28, fy, colW - 56, 44 });
            fy += 54;
        }
        c.button ({ right.getX() + 28, right.getBottom() - 72, colW - 56, 46 }, "Create church", BtnStyle::Secondary, [this]
        {
            if (name.getText().trim().isEmpty())
            {
                ctx.say ("Add your name to continue");
                name.grabKeyboardFocus();
                return;
            }
            ctx.store.replace (makeNewChurch (church.getText(), name.getText(), email.getText(), ctx.today));
            ctx.go (Route::Today);
        });

        c.button ({ x, right.getBottom() + 20, 240, 40 }, "Open a church file", BtnStyle::Link, [this]
        {
            chooser = std::make_unique<juce::FileChooser> ("Open a HarmonieMD church file", juce::File(), "*.json");
            chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this] (const juce::FileChooser& fc)
            {
                auto f = fc.getResult();
                if (! f.existsAsFile())
                    return;
                juce::String error;
                if (ctx.store.importFrom (f, error))
                    ctx.go (Route::Today);
                else
                    ctx.say (error);
            });
        }, Icon::Upload);
    }

private:
    juce::TextEditor church, name, email;
    std::unique_ptr<juce::FileChooser> chooser;
};

// ===========================================================================
// Today
// ===========================================================================
class TodayPage : public Page
{
public:
    explicit TodayPage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Today"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - pad * 2;
        int y = 32;
        const auto* s = nextService (ch, ctx.today, ctx.campus);

        if (s == nullptr)
        {
            heading (c, "Today", pad, y, W, 44.0f);
            Rectangle<int> empty (pad, y + 80, W, 180);
            c.card (empty);
            sectionTitle (c, "No upcoming services", empty.getX() + 28, empty.getY() + 28, W - 56);
            c.text ("Create a plan from a template to start scheduling.", { empty.getX() + 28, empty.getY() + 68, W - 56, 24 }, sans (16.0f), muted);
            c.button ({ empty.getX() + 28, empty.getBottom() - 70, 180, 44 }, "Go to Plans", BtnStyle::Primary, [this] { ctx.go (Route::Plans); });
            c.setContentHeight (empty.getBottom() + 40);
            return;
        }

        const int days = ctx.today.daysTo (s->day());
        eyebrow (c, days == 0 ? "Today" : "Next service · in "_u + plural (days, "day"), pad, y, W);
        y += 22;
        y = heading (c, s->title, pad, y, W - 420, 52.0f);

        // Meta row
        y += 6;
        int x = pad;
        auto meta = [&] (Icon ic, const juce::String& s2)
        {
            c.icon (ic, { (float) x, (float) y + 4.0f, 20.0f, 20.0f }, inkSoft);
            const int tw = Canvas::measure (s2, sans (17.0f));
            c.text (s2, { x + 28, y, tw + 4, 28 }, sans (17.0f), inkSoft);
            x += tw + 28 + 20;
            c.vline (x - 10, y + 4, y + 24, line);
        };
        meta (Icon::Calendar, s->day().pretty());
        meta (Icon::Clock, s->times.joinIntoString (" & "));
        meta (Icon::Pin, s->campus + (s->location.isNotEmpty() ? " · "_u + s->location : juce::String()));
        c.badge (x + 2, y + 14, s->published ? Tone::Ok : Tone::Draft, s->published ? "Published" : "Draft");

        const auto sid = s->id;
        const int bw2 = Canvas::buttonWidth ("Open service plan"), bw1 = Canvas::buttonWidth ("Open scheduling");
        c.button ({ pad + W - bw2, y - 46, bw2, 42 }, "Open service plan", BtnStyle::Primary, [this, sid] { ctx.go (Route::ServicePlan, sid); });
        c.button ({ pad + W - bw2 - 10 - bw1, y - 46, bw1, 42 }, "Open scheduling", BtnStyle::Secondary, [this, sid] { ctx.go (Route::Scheduling, sid); });
        y += 52;

        // Needs attention + readiness
        const auto items = needsAttention (ch, *s, ctx.today);
        const auto ready = readiness (ch, *s);
        const bool twoCol = W >= 900;
        const int colW = twoCol ? (W - 20) / 2 : W;

        const int attnH = 70 + juce::jmax (1, items.size()) * 72;
        const int readyH = 70 + ready.size() * 54;
        const int cardH = twoCol ? juce::jmax (attnH, readyH) : attnH;
        Rectangle<int> attn (pad, y, colW, cardH);
        c.card (attn);
        sectionTitle (c, "Needs attention", attn.getX() + 22, attn.getY() + 18, colW - 140);
        c.text (plural (items.size(), "item"), { attn.getRight() - 120, attn.getY() + 22, 100, 24 }, sans (15.0f), muted, juce::Justification::centredRight);
        int ry = attn.getY() + 66;
        if (items.isEmpty())
        {
            c.iconCircle (Icon::Check, { (float) attn.getX() + 22.0f, (float) ry + 14.0f, 40.0f, 40.0f }, okBg, okText);
            c.text ("Everyone is confirmed. Nothing needs you right now.", { attn.getX() + 76, ry + 14, colW - 100, 40 }, sans (16.0f), inkSoft);
        }
        for (auto& a : items)
        {
            c.hline (ry, attn.getX(), attn.getRight());
            Rectangle<int> row (attn.getX(), ry, colW, 72);
            const auto tone = a.kind == Attention::Kind::Open ? Tone::Open : a.kind == Attention::Kind::Declined ? Tone::Declined : Tone::Pending;
            const auto icBg = a.kind == Attention::Kind::Declined ? redBg : amberBg;
            const auto icFg = a.kind == Attention::Kind::Declined ? redText : amberText;
            c.iconCircle (a.kind == Attention::Kind::Declined ? Icon::Cross : a.kind == Attention::Kind::Open ? Icon::Clock : Icon::Mail,
                          { (float) row.getX() + 20.0f, (float) row.getCentreY() - 20.0f, 40.0f, 40.0f }, icBg, icFg);

            const juce::String action = a.kind == Attention::Kind::Open ? "Fill" : a.kind == Attention::Kind::Declined ? "Replace" : "Remind";
            const int abw = Canvas::buttonWidth (action);
            const auto label = a.kind == Attention::Kind::Open ? "Open" : a.kind == Attention::Kind::Declined ? "Declined" : "Pending";
            const int bw = Canvas::badgeWidth (label);
            const int textW = colW - 76 - abw - bw - 50;
            c.text (a.title, { row.getX() + 76, row.getY() + 13, textW, 24 }, sans (16.5f, Weight::Semibold), ink);
            c.text (a.detail, { row.getX() + 76, row.getY() + 37, textW, 22 }, sans (14.5f), muted);
            c.badge (row.getRight() - 20 - abw - 12 - bw, row.getCentreY(), tone, label);

            const int slot = a.slotIndex;
            const auto kind = a.kind;
            c.button ({ row.getRight() - 20 - abw, row.getCentreY() - 19, abw, 38 }, action, BtnStyle::Secondary, [this, sid, slot, kind]
            {
                if (kind == Attention::Kind::Pending)
                    remind (sid, slot);
                else
                    ctx.go (Route::Scheduling, sid, slot);
            }, Icon::None, true, action + ": " + a.title);
            ry += 72;
        }

        Rectangle<int> rd (twoCol ? pad + colW + 20 : pad, twoCol ? y : attn.getBottom() + 20, colW, twoCol ? cardH : readyH);
        c.card (rd);
        sectionTitle (c, "Team readiness", rd.getX() + 22, rd.getY() + 18, colW - 140);
        c.button ({ rd.getRight() - 110, rd.getY() + 16, 92, 32 }, "All teams", BtnStyle::Link, [this] { ctx.go (Route::Teams); });
        ry = rd.getY() + 66;
        for (auto& r : ready)
        {
            c.hline (ry, rd.getX(), rd.getRight());
            Rectangle<int> row (rd.getX(), ry, colW, 54);
            const auto team = ch.teamName (r.teamId);
            c.text (team, { row.getX() + 22, row.getY(), colW - 380, 54 }, sans (16.5f, Weight::Semibold), ink);
            c.progress ({ (float) row.getRight() - 340.0f, (float) row.getCentreY() - 3.0f, 110.0f, 6.0f }, (float) r.confirmed / juce::jmax (1, r.required));
            c.text (juce::String (r.confirmed) + " of " + juce::String (r.required), { row.getRight() - 214, row.getY(), 80, 54 }, sans (15.5f), inkSoft);
            juce::String lab = "Ready";
            Tone t = Tone::Ok;
            if (r.open > 0)          { lab = juce::String (r.open) + " open";          t = Tone::Open; }
            else if (r.declined > 0) { lab = juce::String (r.declined) + " declined";  t = Tone::Declined; }
            else if (r.pending > 0)  { lab = juce::String (r.pending) + " pending";    t = Tone::Pending; }
            c.badge (row.getRight() - 20 - Canvas::badgeWidth (lab), row.getCentreY(), t, lab);
            const auto tid = r.teamId;
            c.hit (row, team + ": " + lab, [this, tid] { ctx.go (Route::TeamWorkspace, tid); });
            ry += 54;
        }

        y = juce::jmax (attn.getBottom(), rd.getBottom()) + 36;

        // Timeline
        struct Stop { juce::String name, when; bool filled; };
        juce::Array<Stop> stops;
        for (auto& other : ch.services)
            if (other.linkedServiceId == s->id)
                stops.add ({ other.type, other.day().weekdayShort() + " " + clockText (other.firstStartMin())
                              + " – "_u + clockText (other.firstStartMin() + plannedSeconds (other) / 60), true });
        int earliestCall = s->firstStartMin();
        for (auto& r : ready)
            earliestCall = juce::jmin (earliestCall, callTimeFor (ch, *s, r.teamId));
        stops.add ({ "Setup", s->day().weekdayShort() + " " + clockText (earliestCall) + " – "_u + clockText (s->firstStartMin() - 30), false });
        const int len = (plannedSeconds (*s) + preServiceSeconds (*s)) / 60;
        for (int i = 0; i < s->times.size(); ++i)
        {
            const int st = minutesOf (s->times[i]);
            stops.add ({ s->times.size() > 1 ? "Service " + juce::String (i + 1) : juce::String ("Service"),
                         s->day().weekdayShort() + " " + clockText (st) + " – "_u + clockText (st + len), true });
            if (i + 1 < s->times.size())
                stops.add ({ "Reset", s->day().weekdayShort() + " " + clockText (st + len) + " – "_u + s->times[i + 1], false });
        }

        sectionTitle (c, "Timeline", pad, y, W);
        y += 50;
        const int n = stops.size();
        const int colw = W / juce::jmax (1, n);
        c.hline (y + 10, pad + colw / 2, pad + W - colw / 2, juce::Colour (0xFFB9C9C0));
        c.hline (y + 11, pad + colw / 2, pad + W - colw / 2, juce::Colour (0xFFB9C9C0));
        for (int i = 0; i < n; ++i)
        {
            const int cx = pad + colw * i + colw / 2;
            auto dot = juce::Rectangle<float> ((float) cx - 10.0f, (float) y, 20.0f, 20.0f);
            if (stops[i].filled)
                c.fill (dot, green, 10.0f);
            else
            {
                c.fill (dot, bg, 10.0f);
                c.outline (dot, green, 10.0f, 2.5f);
            }
            c.text (stops[i].name, { cx - colw / 2, y + 30, colw, 26 }, serif (19.0f), ink, juce::Justification::centred);
            c.text (stops[i].when, { cx - colw / 2, y + 56, colw, 22 }, sans (15.0f), muted, juce::Justification::centred);
        }
        y += 104;

        // Coming up
        auto later = servicesBetween (ch, s->day().plusDays (1), s->day().plusDays (35), {}, ctx.campus);
        if (! later.isEmpty())
        {
            sectionTitle (c, "Coming up", pad, y, W);
            y += 48;
            Rectangle<int> list (pad, y, W, juce::jmin (5, later.size()) * 60);
            c.card (list);
            int ly = y;
            for (int i = 0; i < juce::jmin (5, later.size()); ++i)
            {
                auto* o = later[i];
                if (i > 0) c.hline (ly, pad, pad + W);
                const auto tot = totalReadiness (ch, *o);
                c.text (o->day().pretty(), { pad + 22, ly, 130, 60 }, sans (16.0f, Weight::Semibold), ink);
                c.text (o->title + " · "_u + o->campus, { pad + 160, ly, W - 520, 60 }, sans (16.0f), inkSoft);
                c.text (juce::String (tot.filled()) + " of " + juce::String (tot.required) + " filled", { pad + W - 340, ly, 140, 60 }, sans (15.0f), muted);
                juce::String lab = o->published ? "Published" : "Draft";
                c.badge (pad + W - 20 - Canvas::badgeWidth (lab), ly + 30, o->published ? Tone::Ok : Tone::Draft, lab);
                const auto oid = o->id;
                c.hit ({ pad, ly, W, 60 }, o->title + " " + o->day().pretty(), [this, oid] { ctx.go (Route::ServicePlan, oid); });
                ly += 60;
            }
            y = list.getBottom();
        }

        c.setContentHeight (y + 48);
    }

private:
    void remind (const juce::String& serviceId, int slotIndex)
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        if (s == nullptr || ! juce::isPositiveAndBelow (slotIndex, s->slots.size()))
            return;
        const auto slot = s->slots[slotIndex];
        const auto teamId = ch.teamOfPosition (slot.positionId);

        // Post the reminder to the team's thread for this service, or a direct thread.
        Thread* t = nullptr;
        for (auto& th : ch.threads)
            if (th.teamId == teamId && th.serviceId == serviceId)
                t = &th;
        if (t == nullptr)
        {
            Thread nt;
            nt.id = ch.makeId ("th");
            nt.kind = "direct";
            nt.title = ch.personName (slot.personId);
            nt.memberIds = { slot.personId, ctx.me() };
            ch.threads.add (nt);
            t = &ch.threads.getReference (ch.threads.size() - 1);
        }
        t->messages.add ({ ctx.me(), "Reminder for " + ch.personName (slot.personId).upToFirstOccurrenceOf (" ", false, false)
                                     + ": please reply to your " + ch.positionName (slot.positionId) + " request for "
                                     + s->title + " on " + s->day().pretty() + ".", nowIso() });
        t->readBy = { ctx.me() };
        ctx.changed();
        ctx.say ("Reminder sent to " + ch.personName (slot.personId));
    }
};

// ===========================================================================
// Plans
// ===========================================================================
class PlansPage : public Page
{
public:
    explicit PlansPage (AppContext& c, int initialTab) : Page (c), tab (juce::jmax (0, initialTab)) {}
    juce::String title() const override { return "Plans"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - pad * 2;
        int y = 32;
        heading (c, "Plans", pad, y, W, 42.0f);
        const int nb = Canvas::buttonWidth ("New plan", Icon::Plus), tb = Canvas::buttonWidth ("Templates");
        c.button ({ pad + W - nb, y + 4, nb, 42 }, "New plan", BtnStyle::Primary, [this] { newPlan(); }, Icon::Plus);
        c.button ({ pad + W - nb - 10 - tb, y + 4, tb, 42 }, "Templates", BtnStyle::Secondary, [this] { ctx.go (Route::Templates); });
        y += 70;
        tabs (c, pad, y, W, { "Upcoming", "Drafts", "Past" }, tab, [this] (int i) { tab = i; refresh(); });
        y += 64;

        juce::Array<const Service*> list;
        if (tab == 2)
        {
            list = servicesBetween (ch, ctx.today.plusDays (-120), ctx.today.plusDays (-1), {}, ctx.campus);
            std::reverse (list.begin(), list.end());
        }
        else
        {
            list = servicesBetween (ch, ctx.today, ctx.today.plusDays (365), {}, ctx.campus);
            if (tab == 1)
                list.removeIf ([] (const Service* s) { return s->published; });
        }

        if (list.isEmpty())
        {
            c.text (tab == 1 ? "No drafts. Every upcoming plan is published." : "No plans here yet.", { pad, y, W, 30 }, sans (17.0f), muted);
            c.setContentHeight (y + 80);
            return;
        }

        Rectangle<int> table (pad, y, W, 0);
        // Header
        const int cDate = pad + 20, cTitle = pad + 110, cCampus = pad + W - 610, cTimes = pad + W - 490, cState = pad + W - 360, cStaff = pad + W - 230;
        auto header = [&] (int yy)
        {
            c.fill (Rectangle<int> (pad, yy, W, 40), surface2);
            for (auto [x, label] : std::initializer_list<std::pair<int, const char*>> { { cDate, "Date" }, { cTitle, "Service" }, { cCampus, "Campus" },
                                                                                         { cTimes, "Times" }, { cState, "State" }, { cStaff, "Staffing" } })
                c.text (juce::String (label).toUpperCase(), { x, yy, 160, 40 }, sans (12.0f, Weight::Bold), muted);
        };

        int ty = y;
        c.fill (Rectangle<int> (pad, y, W, 40), surface2, 0.0f);
        header (ty);
        ty += 40;

        juce::String lastWeek;
        for (auto* s : list)
        {
            const auto weekStart = s->day().plusDays (-((s->day().weekday() + 6) % 7));
            const auto wk = weekStart.key();
            if (wk != lastWeek)
            {
                lastWeek = wk;
                juce::String label;
                const int dw = ctx.today.daysTo (weekStart);
                if (dw <= 0 && dw > -7)    label = "This week";
                else if (dw > 0 && dw <= 7) label = "Next week";
                else                        label = "Week of " + weekStart.monthShort() + " " + juce::String (weekStart.day);
                label << " · "_u << weekStart.monthShort() << " " << weekStart.day << " – "_u << weekStart.plusDays (6).monthShort() << " " << weekStart.plusDays (6).day;
                c.fill (Rectangle<int> (pad, ty, W, 36), bg);
                c.text (label.toUpperCase(), { pad + 20, ty + 4, W - 40, 32 }, sans (12.5f, Weight::Bold), muted);
                ty += 36;
            }

            Rectangle<int> row (pad, ty, W, 72);
            c.fill (row, surface);
            c.hline (ty, pad, pad + W);
            dateBlock (c, { cDate, ty + 12, 56, 50 }, s->day());
            const auto tot = totalReadiness (ch, *s);
            juce::String sub = s->type;
            if (s->series.isNotEmpty()) sub << " · "_u << s->series;
            juce::StringArray issues;
            if (tot.open > 0)     issues.add (juce::String (tot.open) + " open");
            if (tot.declined > 0) issues.add (juce::String (tot.declined) + " declined");
            if (tot.pending > 0)  issues.add (juce::String (tot.pending) + " pending");
            if (! issues.isEmpty()) sub << " · "_u << issues.joinIntoString (" · "_u);
            c.text (s->title, { cTitle, ty + 14, cCampus - cTitle - 20, 24 }, sans (17.0f, Weight::Semibold), ink);
            c.text (sub, { cTitle, ty + 38, cCampus - cTitle - 20, 22 }, sans (14.5f), muted);
            c.text (s->campus, { cCampus, ty, 120, 72 }, sans (15.5f), inkSoft);
            c.text (s->times.joinIntoString (", "), { cTimes, ty, 130, 72 }, sans (15.5f), inkSoft);
            c.badge (cState, ty + 36, s->published ? Tone::Ok : Tone::Draft, s->published ? "Published" : "Draft");
            if (tot.required > 0)
            {
                c.progress ({ (float) cStaff, (float) ty + 33.0f, 90.0f, 6.0f }, (float) tot.filled() / tot.required);
                c.text (juce::String (tot.filled()) + " / " + juce::String (tot.required), { cStaff + 100, ty, 90, 72 }, sans (15.0f), inkSoft);
            }
            else
                c.text ("No positions", { cStaff, ty, 160, 72 }, sans (15.0f), muted);
            c.icon (Icon::ChevronRight, { (float) pad + W - 34.0f, (float) ty + 26.0f, 20.0f, 20.0f }, faint);
            const auto sid = s->id;
            c.hit (row, s->title + ", " + s->day().pretty() + ", " + s->campus, [this, sid] { ctx.go (Route::ServicePlan, sid); });
            ty += 72;
        }
        table.setHeight (ty - y);
        c.outline (table.toFloat(), line, 12.0f);
        c.setContentHeight (ty + 48);
    }

private:
    void newPlan()
    {
        auto& ch = ctx.church();
        if (ch.templates.isEmpty())
        {
            ctx.say ("Create a template first");
            return;
        }
        juce::StringArray names;
        for (auto& t : ch.templates)
            names.add (t.name);
        choose (names, [this] (int ti)
        {
            const auto tid = ctx.church().templates[ti].id;
            auto dates = nextSundays (ctx.today.plusDays (1), 10);
            juce::StringArray labels;
            for (auto& d : dates)
                labels.add (d.prettyLong());
            choose (labels, [this, tid, dates] (int di) { createPlan (tid, dates[di]); });
        });
    }

    void createPlan (const juce::String& templateId, Date date)
    {
        auto& ch = ctx.church();
        auto* t = ch.templ (templateId);
        if (t == nullptr)
            return;
        const auto campus = ctx.campus.isNotEmpty() ? ctx.campus : ch.campuses[0];
        auto s = serviceFromTemplate (ch, *t, date, campus);
        const auto id = s.id;
        ch.services.add (s);
        ctx.changed();
        ctx.say ("Draft plan created for " + date.pretty());
        ctx.go (Route::ServicePlan, id);
    }

    int tab = 0;
};

// ===========================================================================
// Calendar
// ===========================================================================
class CalendarPage : public Page
{
public:
    explicit CalendarPage (AppContext& c) : Page (c), month (c.today.firstOfMonth()), selected (c.today) {}
    juce::String title() const override { return "Calendar"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const bool side = c.width() >= 1050;
        const int agendaW = side ? 360 : 0;
        const int W = c.width() - pad * 2 - (side ? agendaW + 24 : 0);
        int y = 28;

        heading (c, month.monthYear(), pad, y, W - 360, 38.0f);
        int bx = pad + juce::jmin (W - 300, Canvas::measure (month.monthYear(), serif (38.0f)) + 24);
        c.button ({ bx, y + 4, 42, 40 }, {}, BtnStyle::Secondary, [this] { month = month.plusMonths (-1); refresh(); }, Icon::ChevronLeft, true, "Previous month");
        c.button ({ bx + 50, y + 4, 42, 40 }, {}, BtnStyle::Secondary, [this] { month = month.plusMonths (1); refresh(); }, Icon::ChevronRight, true, "Next month");
        c.button ({ bx + 100, y + 4, 80, 40 }, "Today", BtnStyle::Secondary, [this] { month = ctx.today.firstOfMonth(); selected = ctx.today; refresh(); });
        y += 66;

        // Legend
        int lx = pad;
        for (auto [col, label] : std::initializer_list<std::pair<juce::Colour, const char*>> { { juce::Colour (0xFFDCEBE3), "Services" }, { juce::Colour (0xFFE7E4F2), "Rehearsals" }, { juce::Colour (0xFFF2EBDD), "Midweek" } })
        {
            c.fill (juce::Rectangle<float> ((float) lx, (float) y + 4.0f, 14.0f, 14.0f), col, 3.0f);
            c.text (label, { lx + 20, y, 120, 22 }, sans (14.0f), inkSoft);
            lx += 120;
        }
        y += 34;

        const int cellW = W / 7;
        const int gridW = cellW * 7;
        const int cellH = 124;
        Rectangle<int> grid (pad, y, gridW, 34 + cellH * 6);
        c.fill (grid, surface);
        const char* dows[] = { "SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT" };
        for (int i = 0; i < 7; ++i)
        {
            c.fill (Rectangle<int> (pad + i * cellW, y, cellW, 34), surface2);
            c.text (dows[i], { pad + i * cellW + 10, y, cellW - 10, 34 }, sans (12.0f, Weight::Bold), muted);
        }
        const auto start = month.plusDays (-month.weekday());
        for (int i = 0; i < 42; ++i)
        {
            const auto d = start.plusDays (i);
            Rectangle<int> cell (pad + (i % 7) * cellW, y + 34 + (i / 7) * cellH, cellW, cellH);
            c.outline (cell.toFloat().expanded (0.5f), line, 0.0f);
            const bool inMonth = d.month == month.month;
            const bool isToday = d == ctx.today;
            if (d == selected)
                c.outline (cell.toFloat().reduced (1.0f), green, 0.0f, 2.0f);
            if (isToday)
            {
                c.fill (juce::Rectangle<float> ((float) cell.getX() + 6.0f, (float) cell.getY() + 6.0f, 26.0f, 26.0f), green, 13.0f);
                c.text (juce::String (d.day), { cell.getX() + 6, cell.getY() + 6, 26, 26 }, sans (14.0f, Weight::Bold), juce::Colours::white, juce::Justification::centred);
            }
            else
                c.text (juce::String (d.day), { cell.getX() + 10, cell.getY() + 6, 40, 24 }, sans (14.0f, Weight::Semibold), inMonth ? inkSoft : faint);

            c.hit (cell, d.prettyLong(), [this, d] { selected = d; refresh(); });

            int ey = cell.getY() + 34;
            int shown = 0;
            auto list = servicesBetween (ch, d, d, {}, ctx.campus);
            for (auto* s : list)
            {
                if (shown == 3)
                {
                    c.text ("+" + juce::String (list.size() - 3) + " more", { cell.getX() + 8, ey, cellW - 16, 18 }, sans (12.5f), muted);
                    break;
                }
                const auto col = s->type == "Rehearsal" ? juce::Colour (0xFFE7E4F2) : s->type == "Midweek" ? juce::Colour (0xFFF2EBDD) : juce::Colour (0xFFDCEBE3);
                Rectangle<int> ev (cell.getX() + 6, ey, cellW - 12, 24);
                c.fill (ev.toFloat(), col, 5.0f);
                c.text (s->times[0] + " " + s->title, ev.withTrimmedLeft (6), sans (13.0f, Weight::Semibold), ink);
                const auto sid = s->id;
                c.hit (ev, s->title + " " + d.pretty(), [this, sid] { ctx.go (Route::ServicePlan, sid); }, false, 5.0f);
                ey += 28;
                ++shown;
            }
        }
        c.outline (grid.toFloat(), line, 0.0f);
        int bottom = grid.getBottom();

        // Agenda
        Rectangle<int> agenda = side ? Rectangle<int> (c.width() - pad - agendaW, 28, agendaW, 0)
                                     : Rectangle<int> (pad, grid.getBottom() + 24, W, 0);
        int ay = agenda.getY() + 24;
        auto list = servicesBetween (ch, selected, selected, {}, ctx.campus);
        int agendaH = 120 + juce::jmax (1, list.size()) * 96;
        agenda.setHeight (agendaH);
        c.card (agenda);
        eyebrow (c, selected.weekdayLong(), agenda.getX() + 24, ay, agendaW);
        c.text (selected.monthLong() + " " + juce::String (selected.day), { agenda.getX() + 24, ay + 18, agenda.getWidth() - 48, 40 }, serif (30.0f), ink);
        ay += 70;
        if (list.isEmpty())
            c.text ("Nothing planned.", { agenda.getX() + 24, ay, agenda.getWidth() - 48, 24 }, sans (16.0f), muted);
        for (auto* s : list)
        {
            c.hline (ay, agenda.getX() + 24, agenda.getRight() - 24);
            const auto tot = totalReadiness (ch, *s);
            c.text (s->times.joinIntoString (", "), { agenda.getX() + 24, ay + 14, 90, 22 }, sans (15.0f, Weight::Bold), ink);
            c.text (s->title, { agenda.getX() + 120, ay + 12, agenda.getWidth() - 150, 24 }, sans (16.0f, Weight::Semibold), ink);
            c.text (s->location + " · "_u + juce::String (tot.confirmed) + " of " + juce::String (tot.required) + " confirmed",
                    { agenda.getX() + 120, ay + 36, agenda.getWidth() - 150, 20 }, sans (14.0f), muted);
            int bx2 = agenda.getX() + 120;
            if (tot.open > 0)     bx2 += c.badge (bx2, ay + 72, Tone::Open, juce::String (tot.open) + " open") + 6;
            if (tot.declined > 0) bx2 += c.badge (bx2, ay + 72, Tone::Declined, juce::String (tot.declined) + " declined") + 6;
            if (tot.pending > 0)  bx2 += c.badge (bx2, ay + 72, Tone::Pending, juce::String (tot.pending) + " pending") + 6;
            const auto sid = s->id;
            c.hit ({ agenda.getX(), ay, agenda.getWidth(), 96 }, s->title, [this, sid] { ctx.go (Route::ServicePlan, sid); });
            ay += 96;
        }
        bottom = juce::jmax (bottom, agenda.getBottom());
        c.setContentHeight (bottom + 40);
    }

private:
    Date month, selected;
};

std::unique_ptr<Page> makeWelcome (AppContext& c)           { return std::make_unique<WelcomePage> (c); }
std::unique_ptr<Page> makeToday (AppContext& c)             { return std::make_unique<TodayPage> (c); }
std::unique_ptr<Page> makePlans (AppContext& c, int tab)    { return std::make_unique<PlansPage> (c, tab); }
std::unique_ptr<Page> makeCalendar (AppContext& c)          { return std::make_unique<CalendarPage> (c); }
} // namespace hmd
