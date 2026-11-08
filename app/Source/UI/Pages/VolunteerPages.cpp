#include "PageList.h"

namespace hmd
{
using namespace ui;

namespace
{
    constexpr int vpad = 24;

    /** Logo row at the top of volunteer pages. */
    int vHeader (Canvas& c, AppContext& ctx, int y)
    {
        c.icon (Icon::Logo, { (float) vpad, (float) y + 2.0f, 24.0f, 24.0f }, green, 1.7f);
        c.text ("HARMONIEMD", { vpad + 34, y, 200, 28 }, sans (14.0f, Weight::Bold), green);
        int unread = 0;
        for (auto& t : ctx.church().threads)
            if (t.memberIds.contains (ctx.me()) && ! t.readBy.contains (ctx.me()) && ! t.messages.isEmpty()) ++unread;
        for (auto& s : ctx.church().services)
            for (auto& sl : s.slots)
                if (sl.personId == ctx.me() && sl.response == Response::Pending && s.day() >= ctx.today) ++unread;
        Rectangle<int> bell (c.width() - vpad - 44, y - 8, 44, 44);
        c.iconButton (bell, Icon::Bell, unread > 0 ? "Inbox, " + juce::String (unread) + " new" : juce::String ("Inbox"), [&ctx] { ctx.go (Route::VInbox); });
        if (unread > 0)
            c.fill (juce::Rectangle<float> ((float) bell.getRight() - 14.0f, (float) bell.getY() + 8.0f, 9.0f, 9.0f), red, 4.5f);
        return y + 44;
    }

    int vBack (Canvas& c, AppContext& ctx, int y, const juce::String& label)
    {
        c.button ({ vpad - 10, y, Canvas::buttonWidth (label, Icon::ChevronLeft) - 10, 40 }, label, BtnStyle::Ghost, [&ctx] { ctx.back(); }, Icon::ChevronLeft, true, "Back");
        return y + 48;
    }

    void respondDialog (AppContext& ctx, const juce::String& serviceId, int slot, bool accept)
    {
        auto doIt = [&ctx, serviceId, slot, accept] (const juce::String& note)
        {
            auto& ch = ctx.church();
            if (auto* s = ch.service (serviceId))
            {
                respond (*s, slot, accept ? Response::Confirmed : Response::Declined, note, ctx.today);
                // Keep a linked rehearsal in step with the service.
                for (auto& r : ch.services)
                    if (r.linkedServiceId == serviceId)
                        for (auto& sl : r.slots)
                            if (sl.personId == ctx.me() && sl.positionId == s->slots[slot].positionId)
                                sl.response = s->slots[slot].response;
                ctx.changed();
                ctx.say (accept ? "You're confirmed for " + s->day().pretty() : juce::String ("Thanks for letting us know"));
            }
        };
        if (accept)
            doIt ({});
        else
            askText ("Decline this request?", "Your team lead will see your note.", { "Note (optional)" }, { "" }, "Decline", [doIt] (juce::StringArray v) { doIt (v[0]); });
    }

    juce::String locationOf (const Service& s)
    {
        return s.campus + (s.location.isNotEmpty() ? " · "_u + s.location : juce::String());
    }

    void exportIcs (AppContext& ctx, const Service& s, const Slot& slot, std::unique_ptr<juce::FileChooser>& chooser)
    {
        auto& ch = ctx.church();
        const int call = callTimeFor (ch, s, ch.teamOfPosition (slot.positionId));
        const int end = s.firstStartMin() + (plannedSeconds (s) + preServiceSeconds (s)) / 60 + (s.times.size() > 1 ? minutesOf (s.times[s.times.size() - 1]) - s.firstStartMin() : 0);
        auto stamp = [&s] (int minutes)
        {
            return juce::String (s.day().year) + juce::String (s.day().month).paddedLeft ('0', 2) + juce::String (s.day().day).paddedLeft ('0', 2)
                 + "T" + juce::String (minutes / 60).paddedLeft ('0', 2) + juce::String (minutes % 60).paddedLeft ('0', 2) + "00";
        };
        juce::String ics;
        ics << "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//HarmonieMD//EN\r\nBEGIN:VEVENT\r\n"
            << "UID:" << s.id << "-" << slot.positionId << "@harmoniemd\r\n"
            << "DTSTART:" << stamp (call) << "\r\nDTEND:" << stamp (end) << "\r\n"
            << "SUMMARY:" << s.title << " · "_u << ch.positionName (slot.positionId) << "\r\n"
            << "LOCATION:" << locationOf (s) << "\r\n"
            << "DESCRIPTION:Call time " << clockText (call) << ". Services at " << s.times.joinIntoString (" and ") << ".\r\n"
            << "END:VEVENT\r\nEND:VCALENDAR\r\n";
        chooser = std::make_unique<juce::FileChooser> ("Add to calendar", juce::File::getSpecialLocation (juce::File::userDocumentsDirectory)
                                                           .getChildFile (juce::File::createLegalFileName (s.title + " " + s.date) + ".ics"), "*.ics");
        chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting, [&ctx, ics] (const juce::FileChooser& fc)
        {
            auto f = fc.getResult();
            if (f == juce::File()) return;
            if (f.replaceWithText (ics)) { ctx.say ("Saved. Open the file to add it to your calendar."); f.startAsProcess(); }
        });
    }
} // namespace

// ===========================================================================
// Home
// ===========================================================================
class VHomePage : public Page
{
public:
    explicit VHomePage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Home"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - vpad * 2;
        int y = vHeader (c, ctx, 20);
        auto* me = ctx.mePerson();
        heading (c, "Hi, " + (me ? me->firstName() : juce::String()), vpad, y, W, 36.0f);
        auto mine = assignmentsFor (ch, ctx.me(), ctx.today);
        mine.removeIf ([&ch] (const PersonSlot& a) { return ch.service (a.serviceId)->type == "Rehearsal"; });
        int pending = 0;
        for (auto& a : mine) if (ch.service (a.serviceId)->slots[a.slotIndex].response == Response::Pending) ++pending;
        c.text (pending > 0 ? "You have " + plural (pending, "request") + " waiting" : mine.isEmpty() ? juce::String ("Nothing scheduled yet") : juce::String ("You're all set"),
                { vpad, y + 46, W, 22 }, sans (16.0f), muted);
        y += 88;

        if (mine.isEmpty())
        {
            Rectangle<int> card (vpad, y, W, 200);
            c.card (card, surface, line, 16.0f);
            c.paragraph ("When a leader schedules you, the request shows up here with the date, your role, call time and where to go.",
                         vpad + 20, y + 20, W - 40, sans (16.0f), inkSoft);
            c.button ({ vpad + 20, y + 120, W - 40, 46 }, "Set my availability", BtnStyle::Secondary, [this] { ctx.go (Route::VAvailability); });
            c.setContentHeight (card.getBottom() + 30);
            return;
        }

        // The first request (or the next confirmed assignment) fills the top.
        PersonSlot first = mine[0];
        for (auto& a : mine)
            if (ch.service (a.serviceId)->slots[a.slotIndex].response == Response::Pending) { first = a; break; }
        auto* s = ch.service (first.serviceId);
        const auto& slot = s->slots.getReference (first.slotIndex);
        const bool isPending = slot.response == Response::Pending;

        const int headH = 136;
        juce::Array<std::pair<Icon, std::pair<juce::String, juce::String>>> rows;
        rows.add ({ Icon::Music, { "Role", ch.positionName (slot.positionId) + " · "_u + ch.teamName (ch.teamOfPosition (slot.positionId)) } });
        rows.add ({ Icon::Clock, { "Call time", clockText (callTimeFor (ch, *s, ch.teamOfPosition (slot.positionId))) } });
        rows.add ({ Icon::Pin, { "Where", locationOf (*s) } });
        for (auto& r : ch.services)
            if (r.linkedServiceId == s->id)
                rows.add ({ Icon::Calendar, { "Also includes", r.title + " · "_u + r.day().pretty() + " · "_u + r.times[0] } });
        const int cardH = headH + rows.size() * 62 + (isPending ? 84 : 72);
        Rectangle<int> card (vpad, y, W, cardH);
        c.card (card, surface, line, 16.0f);
        c.fill (Rectangle<int> (vpad, y, W, headH).toFloat(), green, 16.0f);
        c.fill (Rectangle<int> (vpad, y + headH - 16, W, 16), green);
        c.text (isPending ? "YOU'RE INVITED" : "YOU'RE SERVING", { vpad + 20, y + 18, W - 140, 18 }, sans (12.5f, Weight::Bold), juce::Colour (0xFFC9DDD3));
        c.badge (card.getRight() - 20 - Canvas::badgeWidth (labelFor (slot)), y + 27, toneFor (slot), labelFor (slot));
        c.text (s->title, { vpad + 20, y + 42, W - 40, 40 }, serif (30.0f), juce::Colours::white);
        c.text (s->day().pretty() + " · "_u + s->times.joinIntoString (" & "), { vpad + 20, y + 88, W - 40, 24 }, sans (17.0f), juce::Colour (0xFFE4EEE9));
        int ry = y + headH + 4;
        for (auto& r : rows)
        {
            if (ry > y + headH + 4) c.hline (ry, vpad + 20, card.getRight() - 20);
            c.icon (r.first, { (float) vpad + 20.0f, (float) ry + 19.0f, 22.0f, 22.0f }, inkSoft);
            c.text (r.second.first, { vpad + 58, ry + 8, W - 80, 18 }, sans (13.5f), muted);
            c.text (r.second.second, { vpad + 58, ry + 28, W - 80, 24 }, sans (17.0f, Weight::Semibold), ink);
            ry += 62;
        }
        const auto sid = s->id;
        const int si = first.slotIndex;
        if (isPending)
        {
            const int bw = (W - 50) / 2;
            c.button ({ vpad + 20, ry + 16, bw, 52 }, "Accept", BtnStyle::Primary, [this, sid, si] { respondDialog (ctx, sid, si, true); }, Icon::Check);
            c.button ({ vpad + 30 + bw, ry + 16, bw, 52 }, "Decline", BtnStyle::Secondary, [this, sid, si] { respondDialog (ctx, sid, si, false); }, Icon::Cross);
        }
        else
            c.button ({ vpad + 20, ry + 12, W - 40, 48 }, "Service details", BtnStyle::Secondary, [this, sid, si] { ctx.go (Route::VAssignment, sid, si); });
        y = card.getBottom() + 28;

        eyebrow (c, "Coming up", vpad, y, W);
        y += 28;
        int shown = 0;
        for (auto& a : mine)
        {
            if (a.serviceId == first.serviceId && a.slotIndex == first.slotIndex) continue;
            if (++shown > 3) break;
            auto* o = ch.service (a.serviceId);
            const auto& sl = o->slots.getReference (a.slotIndex);
            Rectangle<int> row (vpad, y, W, 72);
            c.card (row, surface, line, 12.0f);
            dateBlock (c, { vpad + 12, y + 10, 50, 52 }, o->day());
            c.text (o->title, { vpad + 76, y + 14, W - 200, 22 }, sans (16.5f, Weight::Semibold), ink);
            c.text (ch.positionName (sl.positionId) + " · call "_u + clockText (callTimeFor (ch, *o, ch.teamOfPosition (sl.positionId))), { vpad + 76, y + 38, W - 200, 20 }, sans (14.0f), muted);
            c.badge (row.getRight() - 14 - Canvas::badgeWidth (labelFor (sl)), y + 36, toneFor (sl), labelFor (sl));
            const auto oid = o->id; const int osi = a.slotIndex;
            c.hit (row, o->title + " " + o->day().pretty() + ", " + labelFor (sl), [this, oid, osi] { ctx.go (Route::VAssignment, oid, osi); }, false, 12.0f);
            y += 84;
        }
        // Learn the set
        int songs = 0;
        for (auto& it : s->order) if (it.kind == OrderItem::Kind::Song) ++songs;
        if (songs > 0)
        {
            Rectangle<int> row (vpad, y, W, 72);
            c.card (row, surface, line, 12.0f);
            c.fill (juce::Rectangle<float> ((float) vpad + 12.0f, (float) y + 12.0f, 48.0f, 48.0f), greenSoft, 10.0f);
            c.icon (Icon::Music, { (float) vpad + 24.0f, (float) y + 24.0f, 24.0f, 24.0f }, green);
            c.text ("Learn " + s->day().weekdayLong() + "'s set", { vpad + 76, y + 14, W - 110, 22 }, sans (16.5f, Weight::Semibold), ink);
            c.text (plural (songs, "song") + " · charts and practice mix"_u, { vpad + 76, y + 38, W - 110, 20 }, sans (14.0f), muted);
            c.icon (Icon::ChevronRight, { (float) row.getRight() - 34.0f, (float) y + 26.0f, 20.0f, 20.0f }, faint);
            c.hit (row, "Learn the set", [this, sid] { ctx.go (Route::VRehearse, sid); }, false, 12.0f);
            y += 84;
        }
        c.setContentHeight (y + 20);
    }
};

// ===========================================================================
// My schedule
// ===========================================================================
class VSchedulePage : public Page
{
public:
    explicit VSchedulePage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "My schedule"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - vpad * 2;
        int y = 28;
        heading (c, "My schedule", vpad, y, W - 140, 32.0f);
        c.button ({ vpad + W - 130, y, 130, 40 }, "Block dates", BtnStyle::Secondary, [this] { ctx.go (Route::VAvailability); });
        y += 58;
        segmented (c, vpad, y, { "Upcoming", "History" }, tab, [this] (int i) { tab = i; refresh(); }, false, 40);
        y += 60;

        auto list = assignmentsFor (ch, ctx.me(), ctx.today, tab == 1);
        auto row = [&] (const PersonSlot& a)
        {
            auto* s = ch.service (a.serviceId);
            const auto& sl = s->slots.getReference (a.slotIndex);
            const bool asks = sl.response == Response::Pending && tab == 0;
            Rectangle<int> r (vpad, y, W, 74);
            c.card (r, asks ? amberTint : surface, asks ? amberLine : line, 12.0f);
            dateBlock (c, { vpad + 12, y + 11, 50, 52 }, s->day());
            c.text (s->title, { vpad + 76, y + 14, W - 200, 22 }, sans (16.5f, Weight::Semibold), ink);
            c.text (ch.teamName (ch.teamOfPosition (sl.positionId)) + " · "_u + ch.positionName (sl.positionId) + " · "_u + s->times[0],
                    { vpad + 76, y + 38, W - 200, 20 }, sans (14.0f), muted);
            const juce::String lab = asks ? juce::String ("Reply") : labelFor (sl);
            c.badge (r.getRight() - 14 - Canvas::badgeWidth (lab), y + 37, toneFor (sl), lab);
            const auto sid = s->id; const int si = a.slotIndex;
            c.hit (r, s->title + " " + s->day().pretty() + ", " + lab, [this, sid, si] { ctx.go (Route::VAssignment, sid, si); }, false, 12.0f);
            y += 84;
        };

        if (list.isEmpty())
        {
            c.text (tab == 0 ? "Nothing scheduled." : "No history yet.", { vpad, y, W, 26 }, sans (16.0f), muted);
            y += 40;
        }
        if (tab == 0)
        {
            bool header = false;
            for (auto& a : list)
                if (ch.service (a.serviceId)->slots[a.slotIndex].response == Response::Pending)
                {
                    if (! header) { eyebrow (c, "Needs your reply", vpad, y, W); y += 28; header = true; }
                    row (a);
                }
            if (header) y += 8;
        }
        juce::String lastMonth;
        for (auto& a : list)
        {
            auto* s = ch.service (a.serviceId);
            if (tab == 0 && s->slots[a.slotIndex].response == Response::Pending) continue;
            if (s->day().monthYear() != lastMonth)
            {
                lastMonth = s->day().monthYear();
                eyebrow (c, s->day().monthLong(), vpad, y, W);
                y += 28;
            }
            row (a);
        }
        if (tab == 0)
            for (auto& b : ch.blocks)
                if (b.personId == ctx.me() && b.to.compare (ctx.today.key()) >= 0)
                {
                    Rectangle<int> r (vpad, y, W, 64);
                    c.dashed (r.toFloat(), openLine, 12.0f);
                    c.text ("Away · "_u + Date::fromKey (b.from).pretty() + " – "_u + Date::fromKey (b.to).pretty(), { vpad + 20, y + 10, W - 40, 22 }, sans (16.0f, Weight::Semibold), ink);
                    c.text (b.note.isNotEmpty() ? b.note : juce::String ("You blocked these dates"), { vpad + 20, y + 34, W - 40, 20 }, sans (14.0f), muted);
                    c.hit (r, "Availability", [this] { ctx.go (Route::VAvailability); }, false, 12.0f);
                    y += 74;
                }
        c.setContentHeight (y + 20);
    }

private:
    int tab = 0;
};

// ===========================================================================
// Assignment detail
// ===========================================================================
class VAssignmentPage : public Page
{
public:
    VAssignmentPage (AppContext& c, const juce::String& id, int slot) : Page (c), serviceId (id), slotIndex (slot) {}
    juce::String title() const override { return "Assignment"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - vpad * 2;
        int y = vBack (c, ctx, 16, "Back");
        auto* s = ch.service (serviceId);
        if (s == nullptr || ! juce::isPositiveAndBelow (slotIndex, s->slots.size()) || s->slots[slotIndex].personId != ctx.me())
        {
            c.text ("This assignment has changed. Check My schedule.", { vpad, y, W, 26 }, sans (16.0f), muted);
            return;
        }
        const auto& sl = s->slots.getReference (slotIndex);
        const auto teamId = ch.teamOfPosition (sl.positionId);
        c.badge (vpad, y + 12, toneFor (sl), labelFor (sl));
        if (sl.respondedOn.isNotEmpty())
            c.text ((sl.response == Response::Confirmed ? "You accepted on " : "You replied on ") + Date::fromKey (sl.respondedOn).pretty(),
                    { vpad + Canvas::badgeWidth (labelFor (sl)) + 10, y, W, 24 }, sans (14.0f), muted);
        y += 34;
        heading (c, s->title, vpad, y, W, 30.0f);
        c.text (s->day().pretty() + " · "_u + s->times.joinIntoString (" & "), { vpad, y + 40, W, 22 }, sans (16.0f), muted);
        y += 80;

        Rectangle<int> info (vpad, y, W, 4 * 52 + 8);
        c.card (info, surface, line, 14.0f);
        const juce::String keys[] = { "Role", "Call time", "Go to", "Team lead" };
        const juce::String vals[] = { ch.positionName (sl.positionId), clockText (callTimeFor (ch, *s, teamId)), locationOf (*s),
                                      ch.team (teamId) ? ch.personName (ch.team (teamId)->leadId) : juce::String() };
        for (int i = 0; i < 4; ++i)
        {
            if (i > 0) c.hline (y + 4 + i * 52, vpad + 16, info.getRight() - 16);
            c.text (keys[i], { vpad + 16, y + 4 + i * 52, 120, 52 }, sans (15.0f), muted);
            c.text (vals[i], { vpad + 130, y + 4 + i * 52, W - 146, 52 }, sans (16.0f, Weight::Semibold), ink, juce::Justification::centredRight);
        }
        y = info.getBottom() + 22;

        // Latest note from the team lead about this service
        juce::String leadNote;
        if (auto* team = ch.team (teamId))
            for (auto& t : ch.threads)
                if (t.teamId == teamId && (t.serviceId == s->id || t.serviceId.isEmpty()))
                    for (auto& m : t.messages)
                        if (m.authorId == team->leadId) leadNote = m.text;
        if (leadNote.isNotEmpty())
        {
            eyebrow (c, "From your lead", vpad, y, W);
            const int h = Canvas::paragraphHeight (leadNote, W - 32, sans (16.0f)) + 28;
            Rectangle<int> note (vpad, y + 26, W, h);
            c.card (note, surface, line, 14.0f);
            c.paragraph (leadNote, vpad + 16, y + 40, W - 32, sans (16.0f), inkSoft);
            y = note.getBottom() + 22;
        }

        eyebrow (c, "For your role", vpad, y, W);
        y += 26;
        int songs = 0;
        int firstSong = -1;
        for (int i = 0; i < s->order.size(); ++i) if (s->order[i].kind == OrderItem::Kind::Song) { ++songs; if (firstSong < 0) firstSong = i; }
        juce::Array<std::tuple<Icon, juce::String, juce::String, std::function<void()>>> res;
        if (songs > 0)
        {
            res.add ({ Icon::Music, "Setlist · "_u + plural (songs, "song"), "Charts, keys and practice mix", [this] { ctx.go (Route::VRehearse, serviceId); } });
            res.add ({ Icon::File, "Charts", "Open in the chart reader", [this, firstSong] { ctx.go (Route::VChartReader, serviceId, firstSong); } });
        }
        for (auto& r : ch.services)
            if (r.linkedServiceId == s->id)
                res.add ({ Icon::Calendar, r.title, r.day().pretty() + " · "_u + r.times[0] + " – "_u + clockText (r.firstStartMin() + plannedSeconds (r) / 60), nullptr });
        Rectangle<int> rc (vpad, y, W, juce::jmax (1, res.size()) * 64 + 8);
        c.card (rc, surface, line, 14.0f);
        int ry = y + 4;
        if (res.isEmpty())
            c.text ("Nothing extra for this one.", { vpad + 16, ry, W - 32, 60 }, sans (15.0f), muted);
        for (auto& [ic, t1, t2, fn] : res)
        {
            if (ry > y + 4) c.hline (ry, vpad + 16, rc.getRight() - 16);
            c.icon (ic, { (float) vpad + 16.0f, (float) ry + 21.0f, 22.0f, 22.0f }, inkSoft);
            c.text (t1, { vpad + 52, ry + 10, W - 100, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text (t2, { vpad + 52, ry + 32, W - 100, 20 }, sans (14.0f), muted);
            if (fn)
            {
                c.icon (Icon::ChevronRight, { (float) rc.getRight() - 36.0f, (float) ry + 22.0f, 20.0f, 20.0f }, faint);
                c.hit ({ vpad, ry, W, 64 }, t1, fn);
            }
            ry += 64;
        }
        y = rc.getBottom() + 24;

        const int bw = (W - 10) / 2;
        if (sl.response == Response::Pending)
        {
            c.button ({ vpad, y, bw, 50 }, "Accept", BtnStyle::Primary, [this] { respondDialog (ctx, serviceId, slotIndex, true); }, Icon::Check);
            c.button ({ vpad + bw + 10, y, bw, 50 }, "Decline", BtnStyle::Secondary, [this] { respondDialog (ctx, serviceId, slotIndex, false); }, Icon::Cross);
        }
        else
        {
            c.button ({ vpad, y, bw, 50 }, "Request replacement", BtnStyle::Secondary, [this]
            {
                askText ("Request a replacement", "Your slot reopens and your team lead is told why.", { "Reason" }, { "" }, "Request", [this] (juce::StringArray v)
                {
                    if (auto* sv = ctx.church().service (serviceId))
                    {
                        requestReplacement (*sv, slotIndex, ctx.church().personName (ctx.me()) + " asked for a replacement" + (v[0].isNotEmpty() ? ": " + v[0] : juce::String()));
                        ctx.changed();
                        ctx.say ("Your lead has been told");
                        ctx.go (Route::VSchedule);
                    }
                });
            });
            c.button ({ vpad + bw + 10, y, bw, 50 }, "Add to calendar", BtnStyle::Primary, [this]
            {
                if (auto* sv = ctx.church().service (serviceId))
                    exportIcs (ctx, *sv, sv->slots[slotIndex], chooser);
            });
        }
        c.setContentHeight (y + 80);
    }

private:
    juce::String serviceId;
    int slotIndex = -1;
    std::unique_ptr<juce::FileChooser> chooser;
};

// ===========================================================================
// Availability
// ===========================================================================
class VAvailabilityPage : public Page
{
public:
    explicit VAvailabilityPage (AppContext& c) : Page (c), month (c.today.firstOfMonth())
    {
        styleEditor (note, "Note for leaders (optional)");
    }

    juce::String title() const override { return "Availability"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - vpad * 2;
        int y = vBack (c, ctx, 16, "Back");
        heading (c, "Availability", vpad, y, W, 30.0f);
        c.text ("Tap a day, then another to block a range.", { vpad, y + 40, W, 22 }, sans (15.0f), muted);
        y += 82;

        c.button ({ vpad, y, 44, 44 }, {}, BtnStyle::Secondary, [this] { month = month.plusMonths (-1); refresh(); }, Icon::ChevronLeft, true, "Previous month");
        c.text (month.monthYear(), { vpad + 50, y, W - 100, 44 }, serif (21.0f), ink, juce::Justification::centred);
        c.button ({ vpad + W - 44, y, 44, 44 }, {}, BtnStyle::Secondary, [this] { month = month.plusMonths (1); refresh(); }, Icon::ChevronRight, true, "Next month");
        y += 58;
        const int cw = W / 7;
        const char* dows[] = { "S", "M", "T", "W", "T", "F", "S" };
        for (int i = 0; i < 7; ++i)
            c.text (dows[i], { vpad + i * cw, y, cw, 20 }, sans (12.5f, Weight::Bold), muted, juce::Justification::centred);
        y += 26;
        const int lead = month.weekday();
        const int days = month.daysInMonth();
        for (int d = 0; d < days; ++d)
        {
            const auto date = month.plusDays (d);
            const int idx = lead + d;
            Rectangle<int> cell (vpad + (idx % 7) * cw + 2, y + (idx / 7) * 52, cw - 4, 48);
            bool serving = false;
            for (auto& a : assignmentsFor (ch, ctx.me(), date))
                if (ch.service (a.serviceId)->date == date.key()) serving = true;
            const bool blocked = isBlocked (ch, ctx.me(), date.key());
            const bool inSel = from.year > 2000 && (to.year > 2000 ? (date >= juce::jmin (from, to) && date <= juce::jmax (from, to)) : date == from);
            const bool past = date < ctx.today;
            auto bgc = inSel ? greenSoft : blocked ? draftBg : surface;
            c.fill (cell.toFloat(), bgc, 10.0f);
            if (inSel) c.outline (cell.toFloat(), green, 10.0f, 2.0f);
            else if (serving && (blocked || inSel)) c.outline (cell.toFloat(), red, 10.0f, 2.0f);
            else if (serving) c.outline (cell.toFloat(), green, 10.0f, 2.0f);
            c.text (juce::String (date.day), cell, sans (16.0f, serving ? Weight::Bold : Weight::Regular), past ? faint : blocked ? draftText : ink, juce::Justification::centred);
            if (serving)
                c.fill (juce::Rectangle<float> ((float) cell.getCentreX() - 3.0f, (float) cell.getBottom() - 10.0f, 6.0f, 6.0f), green, 3.0f);
            juce::String name = date.prettyLong();
            if (serving) name << ", serving";
            if (blocked) name << ", blocked";
            c.hit (cell, name, [this, date, past]
            {
                if (past) return;
                if (from.year < 2000 || to.year > 2000) { from = date; to = {}; }
                else to = date;
                refresh();
            }, false, 10.0f);
        }
        y += ((lead + days + 6) / 7) * 52 + 10;

        int lx = vpad;
        for (auto [label, kind] : std::initializer_list<std::pair<const char*, int>> { { "Serving", 0 }, { "Blocked", 1 }, { "Selected", 2 } })
        {
            auto box = juce::Rectangle<float> ((float) lx, (float) y + 3.0f, 16.0f, 16.0f);
            c.fill (box, kind == 1 ? draftBg : kind == 2 ? greenSoft : surface, 4.0f);
            c.outline (box, kind == 1 ? draftBg : green, 4.0f, kind == 1 ? 1.0f : 2.0f);
            c.text (label, { lx + 22, y, 90, 22 }, sans (14.0f), inkSoft);
            lx += 110;
        }
        y += 40;

        if (from.year > 2000)
        {
            const auto a = to.year > 2000 ? juce::jmin (from, to) : from;
            const auto b = to.year > 2000 ? juce::jmax (from, to) : from;
            int overlaps = 0;
            juce::String overlapName;
            for (auto& as : assignmentsFor (ch, ctx.me(), a))
            {
                auto* s = ch.service (as.serviceId);
                if (s->day() <= b) { ++overlaps; overlapName = s->title + ", " + s->day().pretty(); }
            }
            if (overlaps > 0)
            {
                const auto msg = "You're scheduled for " + overlapName + (overlaps > 1 ? " and " + plural (overlaps - 1, "other") : juce::String())
                               + ". Blocking will reopen " + (overlaps > 1 ? juce::String ("them") : juce::String ("it")) + " and tell your lead.";
                const int h = Canvas::paragraphHeight (msg, W - 32, sans (15.0f)) + 50;
                Rectangle<int> warn (vpad, y, W, h);
                c.card (warn, juce::Colour (0xFFFDF0EE), juce::Colour (0xFFEDC3BC), 12.0f);
                c.text ("Overlaps " + plural (overlaps, "assignment"), { vpad + 16, y + 12, W - 32, 22 }, sans (16.0f, Weight::Bold), redText);
                c.paragraph (msg, vpad + 16, y + 38, W - 32, sans (15.0f), ink);
                y = warn.getBottom() + 14;
            }
            Rectangle<int> sel (vpad, y, W, 140);
            c.card (sel, surface, line, 12.0f);
            eyebrow (c, "New block", vpad + 16, y + 14, W - 32);
            c.text (a.pretty() + (b != a ? " – "_u + b.pretty() : juce::String()), { vpad + 16, y + 34, W - 32, 24 }, sans (17.0f, Weight::Semibold), ink);
            c.place (note, { vpad + 16, y + 74, W - 32, 46 });
            y = sel.getBottom() + 16;
            const int bw = (W - 10) / 2;
            c.button ({ vpad, y, bw, 50 }, "Cancel", BtnStyle::Secondary, [this] { from = {}; to = {}; note.clear(); refresh(); });
            c.button ({ vpad + bw + 10, y, bw, 50 }, "Save block", BtnStyle::Primary, [this, a, b]
            {
                const int n = addBlock (ctx.church(), Block { {}, ctx.me(), a.key(), b.key(), note.getText().trim() });
                from = {}; to = {};
                note.clear();
                ctx.changed();
                ctx.say (n > 0 ? "Saved. " + plural (n, "assignment") + " reopened." : juce::String ("Dates blocked"));
            });
            y += 66;
        }

        // Existing blocks
        juce::Array<const Block*> mine;
        for (auto& bl : ch.blocks) if (bl.personId == ctx.me() && bl.to.compare (ctx.today.key()) >= 0) mine.add (&bl);
        if (! mine.isEmpty())
        {
            eyebrow (c, "Blocked dates", vpad, y, W);
            y += 28;
            for (auto* bl : mine)
            {
                Rectangle<int> r (vpad, y, W, 64);
                c.card (r, surface, line, 12.0f);
                c.text (Date::fromKey (bl->from).pretty() + " – "_u + Date::fromKey (bl->to).pretty(), { vpad + 16, y + 10, W - 130, 22 }, sans (16.0f, Weight::Semibold), ink);
                c.text (bl->note, { vpad + 16, y + 34, W - 130, 20 }, sans (14.0f), muted);
                const auto bid = bl->id;
                c.button ({ r.getRight() - 100, y + 12, 88, 40 }, "Remove", BtnStyle::Ghost, [this, bid]
                {
                    ctx.church().blocks.removeIf ([bid] (const Block& x) { return x.id == bid; });
                    ctx.changed();
                });
                y += 74;
            }
        }
        c.setContentHeight (y + 20);
    }

private:
    Date month, from { 0, 1, 1 }, to { 0, 1, 1 };
    juce::TextEditor note;
};

// ===========================================================================
// Rehearse
// ===========================================================================
class VRehearsePage : public Page, private juce::Timer
{
public:
    VRehearsePage (AppContext& c, const juce::String& id) : Page (c), serviceId (id)
    {
        auto& ch = ctx.church();
        if (ch.service (serviceId) == nullptr)
        {
            for (auto& a : assignmentsFor (ch, ctx.me(), ctx.today))
            {
                auto* s = ch.service (a.serviceId);
                for (auto& it : s->order)
                    if (it.kind == OrderItem::Kind::Song) { serviceId = s->id; break; }
                if (serviceId.isNotEmpty()) break;
            }
            if (serviceId.isEmpty())
                if (auto* s = nextService (ch, ctx.today)) serviceId = s->id;
        }
        if (auto* me = ctx.mePerson())
            for (auto& pid : me->positionIds)
                if (myStem.isEmpty()) myStem = studio::stemForPosition (ch.positionName (pid));
        select (0, false);   // load the first song with this person's part muted
        startTimerHz (5);
    }

    juce::String title() const override { return "Rehearse"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto& e = ctx.audio;
        const int W = c.width() - vpad * 2;
        int y = vHeader (c, ctx, 20);
        heading (c, "Rehearse", vpad, y, W, 36.0f);
        c.text ("Learn the music and prepare with the team.", { vpad, y + 46, W, 22 }, sans (16.0f), muted);
        y += 86;

        auto* s = ch.service (serviceId);
        if (s == nullptr)
        {
            c.text ("No services with songs yet.", { vpad, y, W, 26 }, sans (16.0f), muted);
            return;
        }
        Rectangle<int> pick (vpad, y, W, 70);
        c.card (pick, surface, line, 12.0f);
        c.icon (Icon::Calendar, { (float) vpad + 16.0f, (float) y + 24.0f, 22.0f, 22.0f }, inkSoft);
        c.text (s->title, { vpad + 52, y + 12, W - 100, 24 }, serif (19.0f, false), ink);
        juce::String sub = s->day().pretty() + " · "_u + s->times.joinIntoString (" & ");
        for (auto& r : ch.services) if (r.linkedServiceId == s->id) sub << " · rehearsal "_u << r.day().weekdayShort() << " " << r.times[0];
        c.text (sub, { vpad + 52, y + 38, W - 100, 20 }, sans (14.0f), muted);
        c.icon (Icon::ChevronDown, { (float) pick.getRight() - 36.0f, (float) y + 25.0f, 20.0f, 20.0f }, muted);
        c.hit (pick, "Choose service: " + s->title + " " + s->day().pretty(), [this] { pickService(); }, false, 12.0f);
        y += 92;

        juce::Array<int> items;
        for (int i = 0; i < s->order.size(); ++i) if (s->order[i].kind == OrderItem::Kind::Song) items.add (i);
        eyebrow (c, "Setlist · "_u + plural (items.size(), "song") + (myStem.isNotEmpty() ? " · "_u + myStem : juce::String()), vpad, y, W);
        y += 26;
        for (int n = 0; n < items.size(); ++n)
        {
            const auto& it = s->order.getReference (items[n]);
            auto* song = ch.song (it.songId);
            const bool active = n == current;
            Rectangle<int> row (vpad - 8, y, W + 16, 70);
            if (active) c.fill (row.toFloat(), greenSoft, 10.0f);
            else c.hline (y, vpad, vpad + W, line);
            c.text (juce::String (n + 1), { vpad, y, 20, 70 }, sans (16.0f), muted);
            c.text (it.title, { vpad + 28, y + 12, W - 140, 24 }, sans (17.0f, Weight::Semibold), ink);
            c.keyChip (vpad + 28, y + 48, prettyChord (it.key));
            juce::String meta;
            if (song && ! song->arrangements.isEmpty()) meta << song->arrangements[0].name << " · "_u << song->arrangements[0].bpm << " bpm";
            if (active && e.isPlaying()) meta << " · playing"_u;
            c.text (meta, { vpad + 66, y + 38, W - 180, 20 }, sans (14.0f), muted);
            Rectangle<int> chartBtn (vpad + W - 62, y + 11, 56, 48);
            if (c.hovered (chartBtn)) c.fill (chartBtn.toFloat(), greenSoft, 8.0f);
            c.icon (Icon::File, { (float) chartBtn.getCentreX() - 10.0f, (float) y + 15.0f, 20.0f, 20.0f }, ink);
            c.text ("Chart", { chartBtn.getX(), y + 37, 56, 18 }, sans (12.5f), inkSoft, juce::Justification::centred);
            const int idx = items[n];
            c.hit (chartBtn, "Chart for " + it.title, [this, idx] { ctx.go (Route::VChartReader, serviceId, idx); }, false, 8.0f);
            c.hit ({ vpad - 8, y, W - 60, 70 }, "Play " + it.title, [this, n] { select (n, true); }, false, 10.0f);
            y += 74;
        }

        // Practice mix
        y += 10;
        eyebrow (c, "Practice mix", vpad, y, W);
        y += 28;
        int bx = vpad;
        for (int i = 0; i < e.numTracks(); ++i)
        {
            const auto info = e.trackInfo (i);
            const int w = Canvas::buttonWidth (info.name) - 6;
            if (bx + w > vpad + W) { bx = vpad; y += 44; }
            c.button ({ bx, y, w, 36 }, info.name, info.mute ? BtnStyle::Chip : BtnStyle::ChipOn, [this, i, m = info.mute] { ctx.audio.setMute (i, ! m); refresh(); },
                      Icon::None, true, (info.mute ? "Unmute " : "Mute ") + info.name);
            bx += w + 8;
        }
        const auto clickLabel = e.clickEnabled() ? juce::String ("Click") : juce::String ("Click off");
        const int cw = Canvas::buttonWidth (clickLabel) - 6;
        if (bx + cw > vpad + W) { bx = vpad; y += 44; }
        c.button ({ bx, y, cw, 36 }, clickLabel, e.clickEnabled() ? BtnStyle::ChipOn : BtnStyle::Chip, [this]
        {
            ctx.audio.setClick (! ctx.audio.clickEnabled(), ctx.audio.clickBpm(), ctx.audio.beatsPerBar());
            refresh();
        });
        y += 48;
        if (myStem.isNotEmpty())
            c.text (myStem + " starts muted so you can play along.", { vpad, y, W, 22 }, sans (14.0f), muted);
        y += 40;

        // Mini player
        if (! items.isEmpty())
        {
            const auto& it = s->order.getReference (items[juce::jlimit (0, items.size() - 1, current)]);
            Rectangle<int> mp (vpad - 8, y, W + 16, 92);
            c.card (mp, surface, line, 14.0f);
            c.fill (juce::Rectangle<float> ((float) mp.getX() + 14.0f, (float) y + 16.0f, 44.0f, 44.0f), green, 10.0f);
            c.icon (Icon::Music, { (float) mp.getX() + 24.0f, (float) y + 26.0f, 24.0f, 24.0f }, juce::Colours::white);
            const bool loaded = e.loadedKey().startsWith (it.songId + "#");
            c.text (it.title, { mp.getX() + 70, y + 14, W - 240, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text ("Practice mix · "_u + (loaded ? studio::timeText (e.positionSeconds()) + " / " + studio::timeText (e.lengthSeconds()) : juce::String ("ready")),
                    { mp.getX() + 70, y + 38, W - 240, 20 }, sans (14.0f), muted);
            const int bx2 = mp.getRight() - 160;
            c.iconButton ({ bx2, y + 16, 44, 44 }, Icon::SkipBack, "Previous song", [this] { select (juce::jmax (0, current - 1), ctx.audio.isPlaying()); });
            c.button ({ bx2 + 52, y + 14, 48, 48 }, {}, BtnStyle::Primary, [this] { togglePlay(); }, loaded && e.isPlaying() ? Icon::Pause : Icon::Play, true,
                      loaded && e.isPlaying() ? "Pause" : "Play");
            c.iconButton ({ bx2 + 108, y + 16, 44, 44 }, Icon::SkipForward, "Next song", [this, n = items.size()] { select (juce::jmin (n - 1, current + 1), ctx.audio.isPlaying()); });
            c.progress ({ (float) mp.getX() + 14.0f, (float) y + 74.0f, (float) mp.getWidth() - 28.0f, 4.0f },
                        loaded && e.lengthSeconds() > 0 ? (float) (e.positionSeconds() / e.lengthSeconds()) : 0.0f);
            y += 104;
        }
        c.setContentHeight (y + 20);
    }

private:
    void select (int n, bool play)
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        if (s == nullptr) return;
        juce::Array<int> items;
        for (int i = 0; i < s->order.size(); ++i) if (s->order[i].kind == OrderItem::Kind::Song) items.add (i);
        if (! juce::isPositiveAndBelow (n, items.size())) return;
        current = n;
        if (auto* song = ch.song (s->order[items[n]].songId))
        {
            studio::load (ctx, *song, s->order[items[n]].arrangement, false);
            for (int i = 0; i < ctx.audio.numTracks(); ++i)
                ctx.audio.setMute (i, ctx.audio.trackInfo (i).name == myStem);
            if (play) ctx.audio.play();
        }
        refresh();
    }

    void togglePlay()
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr) return;
        juce::Array<int> items;
        for (int i = 0; i < s->order.size(); ++i) if (s->order[i].kind == OrderItem::Kind::Song) items.add (i);
        if (items.isEmpty()) return;
        if (! ctx.audio.loadedKey().startsWith (s->order[items[current]].songId + "#"))
            select (current, true);
        else
            ctx.audio.togglePlay();
        refresh();
    }

    void pickService()
    {
        auto& ch = ctx.church();
        juce::StringArray labels, ids;
        for (auto* s : servicesBetween (ch, ctx.today, ctx.today.plusDays (90), "Weekend"))
        {
            bool hasSongs = false;
            for (auto& it : s->order) if (it.kind == OrderItem::Kind::Song) hasSongs = true;
            if (! hasSongs) continue;
            labels.add (s->day().pretty() + " · "_u + s->title + " · "_u + s->campus);
            ids.add (s->id);
        }
        choose (labels, [this, ids] (int i) { serviceId = ids[i]; current = 0; refresh(); });
    }

    void timerCallback() override
    {
        if (ctx.audio.isPlaying()) repaint();
    }

    juce::String serviceId, myStem;
    int current = 0;
};

// ===========================================================================
// Inbox
// ===========================================================================
class VInboxPage : public Page
{
public:
    VInboxPage (AppContext& c, const juce::String& id) : Page (c), threadId (id)
    {
        styleEditor (composer, "Reply…"_u, true);
        composer.setReturnKeyStartsNewLine (false);
        composer.onReturnKey = [this] { send(); };
        markRead();
    }

    juce::String title() const override { return "Inbox"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - vpad * 2;
        if (auto* t = ch.thread (threadId))
        {
            int y = vBack (c, ctx, 16, "Inbox");
            heading (c, t->title, vpad, y, W, 26.0f);
            y += 50;
            for (auto& m : t->messages)
            {
                const bool mine = m.authorId == ctx.me();
                const int tw = juce::jmin (W - 60, Canvas::measure (m.text, sans (16.0f)) + 4);
                const int th = Canvas::paragraphHeight (m.text, tw, sans (16.0f));
                const int bx = mine ? vpad + W - tw - 28 : vpad;
                c.text ((mine ? juce::String ("You") : ch.personName (m.authorId)) + " · "_u + juce::Time::fromISO8601 (m.sentAt).formatted ("%b %d, %H:%M"),
                        { bx, y, tw + 28, 18 }, sans (13.0f, Weight::Semibold), muted, mine ? juce::Justification::centredRight : juce::Justification::centredLeft);
                Rectangle<int> bubble (bx, y + 22, tw + 28, th + 22);
                c.fill (bubble.toFloat(), mine ? green : surface, 14.0f);
                if (! mine) c.outline (bubble.toFloat(), line, 14.0f);
                c.paragraph (m.text, bx + 14, y + 33, tw, sans (16.0f), mine ? juce::Colours::white : ink);
                y = bubble.getBottom() + 16;
            }
            y += 10;
            c.place (composer, { vpad, y, W - 96, 60 });
            c.button ({ vpad + W - 86, y, 86, 60 }, "Send", BtnStyle::Primary, [this] { send(); });
            c.setContentHeight (y + 90);
            return;
        }

        int y = 28;
        heading (c, "Inbox", vpad, y, W, 32.0f);
        y += 60;
        struct Item { juce::String sortKey; int kind; juce::String serviceId; int slot; const Thread* thread; };
        juce::Array<Item> items;
        for (auto& a : assignmentsFor (ch, ctx.me(), ctx.today))
        {
            auto* s = ch.service (a.serviceId);
            const auto& sl = s->slots.getReference (a.slotIndex);
            if (sl.response == Response::Pending && s->type != "Rehearsal")
                items.add ({ "9" + sl.requestedOn, 0, s->id, a.slotIndex, nullptr });
        }
        for (auto& t : ch.threads)
            if (t.memberIds.contains (ctx.me()) && ! t.messages.isEmpty())
                items.add ({ t.messages.getLast().sentAt, 1, {}, -1, &t });
        std::sort (items.begin(), items.end(), [] (const Item& a, const Item& b) { return a.sortKey.compare (b.sortKey) > 0; });

        if (items.isEmpty())
            c.text ("Nothing here yet.", { vpad, y, W, 26 }, sans (16.0f), muted);
        for (auto& it : items)
        {
            c.hline (y, 0, c.width(), line);
            if (it.kind == 0)
            {
                auto* s = ch.service (it.serviceId);
                const auto& sl = s->slots.getReference (it.slot);
                Rectangle<int> row (0, y, c.width(), 148);
                c.fill (row, amberTint);
                c.fill (juce::Rectangle<float> ((float) vpad, (float) y + 16.0f, 40.0f, 40.0f), amberBg, 10.0f);
                c.icon (Icon::Calendar, { (float) vpad + 10.0f, (float) y + 26.0f, 20.0f, 20.0f }, amberText);
                c.badge (vpad + 54, y + 26, Tone::Pending, "Schedule request");
                c.text (s->title + " · "_u + s->day().pretty(), { vpad + 54, y + 44, W - 60, 22 }, sans (16.5f, Weight::Semibold), ink);
                c.text (ch.positionName (sl.positionId) + " · "_u + s->times.joinIntoString (" & ") + " · call "_u + clockText (callTimeFor (ch, *s, ch.teamOfPosition (sl.positionId))),
                        { vpad + 54, y + 66, W - 60, 20 }, sans (14.0f), muted);
                const auto sid = it.serviceId; const int si = it.slot;
                c.button ({ vpad + 54, y + 96, 100, 40 }, "Accept", BtnStyle::Primary, [this, sid, si] { respondDialog (ctx, sid, si, true); });
                c.button ({ vpad + 162, y + 96, 100, 40 }, "Decline", BtnStyle::Secondary, [this, sid, si] { respondDialog (ctx, sid, si, false); });
                c.button ({ vpad + 270, y + 96, 100, 40 }, "Details", BtnStyle::Ghost, [this, sid, si] { ctx.go (Route::VAssignment, sid, si); });
                y += 148;
            }
            else
            {
                auto* t = it.thread;
                const bool unread = ! t->readBy.contains (ctx.me());
                const auto& m = t->messages.getReference (t->messages.size() - 1);
                const int h = 100;
                Rectangle<int> row (0, y, c.width(), h);
                auto* author = ch.person (m.authorId);
                c.avatar ({ (float) vpad, (float) y + 16.0f, 40.0f, 40.0f }, author ? author->initials() : juce::String(), t->kind == "direct" ? sunken : green,
                          t->kind == "direct" ? inkSoft : juce::Colours::white);
                c.badge (vpad + 54, y + 26, t->kind == "direct" ? Tone::Draft : Tone::Ok, t->kind == "direct" ? juce::String ("Direct") : t->title.upToFirstOccurrenceOf (" · "_u, false, false));
                const auto when = juce::Time::fromISO8601 (m.sentAt);
                c.text (when.formatted ("%b %d"), { c.width() - vpad - 80, y + 16, 80, 20 }, sans (13.0f), muted, juce::Justification::centredRight);
                c.text (ch.personName (m.authorId), { vpad + 54, y + 44, W - 80, 22 }, sans (16.0f, unread ? Weight::Bold : Weight::Semibold), ink);
                c.text (m.text, { vpad + 54, y + 66, W - 80, 20 }, sans (14.0f), muted);
                if (unread) c.fill (juce::Rectangle<float> ((float) c.width() - vpad - 10.0f, (float) y + 52.0f, 9.0f, 9.0f), green, 4.5f);
                const auto tid = t->id;
                c.hit (row, t->title + (unread ? ", unread" : ""), [this, tid] { ctx.go (Route::VInbox, tid); });
                y += h;
            }
        }
        c.setContentHeight (y + 20);
    }

private:
    void markRead()
    {
        if (auto* t = ctx.church().thread (threadId); t != nullptr && ! t->readBy.contains (ctx.me()))
        {
            t->readBy.add (ctx.me());
            ctx.store.save();
        }
    }

    void send()
    {
        const auto text = composer.getText().trim();
        auto* t = ctx.church().thread (threadId);
        if (text.isEmpty() || t == nullptr) return;
        t->messages.add ({ ctx.me(), text, nowIso() });
        t->readBy = { ctx.me() };
        composer.clear();
        ctx.changed();
    }

    juce::String threadId;
    juce::TextEditor composer;
};

// ===========================================================================
// Me
// ===========================================================================
class VMePage : public Page
{
public:
    explicit VMePage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Me"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* me = ch.person (ctx.me());
        const int W = c.width() - vpad * 2;
        int y = 28;
        if (me == nullptr) return;
        c.avatar ({ (float) vpad, (float) y, 64.0f, 64.0f }, me->initials(), green, juce::Colours::white);
        c.text (me->name, { vpad + 80, y + 4, W - 80, 32 }, serif (26.0f), ink);
        juce::StringArray pos;
        for (auto& pid : me->positionIds) pos.add (ch.positionName (pid));
        c.text (pos.isEmpty() ? roleLabel (me->role) : pos.joinIntoString (", "), { vpad + 80, y + 38, W - 80, 22 }, sans (15.5f), muted);
        y += 92;

        auto group = [&] (const juce::String& title, int rows)
        {
            eyebrow (c, title, vpad, y, W);
            y += 26;
            Rectangle<int> card (vpad, y, W, rows * 56);
            c.card (card, surface, line, 14.0f);
            return card;
        };
        auto linkRow = [&] (int& ry, const juce::String& label, const juce::String& value, std::function<void()> fn)
        {
            if (ry > y) c.hline (ry, vpad + 16, vpad + W - 16);
            c.text (label, { vpad + 16, ry, W / 2, 56 }, sans (16.0f), ink);
            c.text (value + (fn ? juce::String (juce::CharPointer_UTF8 ("  \xe2\x80\xba")) : juce::String()), { vpad + W / 2, ry, W / 2 - 16, 56 }, sans (15.0f), muted, juce::Justification::centredRight);
            if (fn) c.hit ({ vpad, ry, W, 56 }, label + ": " + value, fn);
            ry += 56;
        };
        auto toggleRow = [&] (int& ry, const juce::String& label, bool on, std::function<void()> fn)
        {
            if (ry > y) c.hline (ry, vpad + 16, vpad + W - 16);
            c.text (label, { vpad + 16, ry, W - 100, 56 }, sans (16.0f), ink);
            auto track = juce::Rectangle<float> ((float) vpad + W - 16 - 46, (float) ry + 15.0f, 46.0f, 26.0f);
            c.fill (track, on ? green : juce::Colour (0xFFC9C5BB), 13.0f);
            c.fill (juce::Rectangle<float> (on ? track.getRight() - 23.0f : track.getX() + 3.0f, track.getY() + 3.0f, 20.0f, 20.0f), juce::Colours::white, 10.0f);
            c.hit ({ vpad, ry, W, 56 }, label + (on ? ": on" : ": off"), fn);
            ry += 56;
        };

        auto card = group ("Church", 1);
        int ry = y;
        linkRow (ry, ch.name, me->campus, [this]
        {
            auto& ch2 = ctx.church();
            choose (ch2.campuses, [this] (int i) { if (auto* p = ctx.church().person (ctx.me())) { p->campus = ctx.church().campuses[i]; ctx.changed(); } });
        });
        y = card.getBottom() + 22;

        card = group ("Serving", 2);
        ry = y;
        juce::String away = "Available";
        for (auto& b : ch.blocks)
            if (b.personId == me->id && b.to.compare (ctx.today.key()) >= 0) { away = "Away " + Date::fromKey (b.from).monthShort() + " " + juce::String (Date::fromKey (b.from).day); break; }
        linkRow (ry, "Availability", away, [this] { ctx.go (Route::VAvailability); });
        const char* freq[] = { "Once a month", "Twice a month", "3× a month", "Every week" };
        linkRow (ry, "How often I can serve", juce::String::fromUTF8 (freq[juce::jlimit (1, 4, me->maxPerMonth) - 1]), [this]
        {
            choose ({ "Once a month", "Twice a month", "Three times a month", "Every week" }, [this] (int i)
            {
                if (auto* p = ctx.church().person (ctx.me())) { p->maxPerMonth = i + 1; ctx.changed(); }
            });
        });
        y = card.getBottom() + 22;

        card = group ("Notifications", 4);
        ry = y;
        const auto pid = me->id;
        toggleRow (ry, "Schedule requests", me->notifyRequests, [this, pid] { if (auto* p = ctx.church().person (pid)) { p->notifyRequests = ! p->notifyRequests; ctx.changed(); } });
        toggleRow (ry, "Reminders before I serve", me->notifyReminders, [this, pid] { if (auto* p = ctx.church().person (pid)) { p->notifyReminders = ! p->notifyReminders; ctx.changed(); } });
        toggleRow (ry, "Plan changes (song or key)", me->notifyPlanChanges, [this, pid] { if (auto* p = ctx.church().person (pid)) { p->notifyPlanChanges = ! p->notifyPlanChanges; ctx.changed(); } });
        toggleRow (ry, "Team messages by text", me->notifyByText, [this, pid] { if (auto* p = ctx.church().person (pid)) { p->notifyByText = ! p->notifyByText; ctx.changed(); } });
        y = card.getBottom() + 22;

        card = group ("Personal details", 2);
        ry = y;
        linkRow (ry, "Email", me->email, nullptr);
        linkRow (ry, "Phone", me->phone, nullptr);
        y = card.getBottom() + 22;

        card = group ("This computer", ctx.mePerson()->role != Role::Volunteer ? 2 : 1);
        ry = y;
        linkRow (ry, "Switch person", "For shared computers", [this]
        {
            auto& ch2 = ctx.church();
            juce::StringArray names, ids;
            for (auto& p : ch2.people) { names.add (p.name + " · "_u + roleLabel (p.role)); ids.add (p.id); }
            choose (names, [this, ids] (int i)
            {
                ctx.church().currentUserId = ids[i];
                ctx.changed();
                ctx.go (Route::VHome);
            });
        });
        if (ctx.mePerson()->role != Role::Volunteer)
            linkRow (ry, "Leader view", "Plans, teams and scheduling", [this] { ctx.volunteerMode = false; ctx.go (Route::Today); });
        y = card.getBottom() + 30;
        c.setContentHeight (y);
    }
};

// ===========================================================================
// Chart reader (tablet, full screen)
// ===========================================================================
class VChartReaderPage : public Page
{
public:
    VChartReaderPage (AppContext& c, const juce::String& id, int item) : Page (c), serviceId (id), itemIndex (item)
    {
        setWantsKeyboardFocus (true);
        auto* s = c.church().service (id);
        if (s != nullptr && (! juce::isPositiveAndBelow (itemIndex, s->order.size()) || s->order[itemIndex].kind != OrderItem::Kind::Song))
            for (int i = 0; i < s->order.size(); ++i)
                if (s->order[i].kind == OrderItem::Kind::Song) { itemIndex = i; break; }
    }

    juce::String title() const override { return "Chart reader"; }
    bool fullScreen() const override { return true; }
    bool dark() const override { return true; }
    bool scrolls() const override { return false; }

    void visibilityChanged() override
    {
        if (isShowing())
            juce::MessageManager::callAsync ([safe = juce::Component::SafePointer<VChartReaderPage> (this)] { if (safe) safe->grabKeyboardFocus(); });
    }

    bool keyPressed (const juce::KeyPress& k) override
    {
        if (k == juce::KeyPress::rightKey || k == juce::KeyPress::spaceKey || k == juce::KeyPress::pageDownKey) { step (1); return true; }
        if (k == juce::KeyPress::leftKey || k == juce::KeyPress::pageUpKey) { step (-1); return true; }
        return false;
    }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        const int W = c.width(), H = c.height();
        if (s == nullptr || ! juce::isPositiveAndBelow (itemIndex, s->order.size()))
        {
            c.button ({ 20, 20, 100, 40 }, "Done", BtnStyle::Dark, [this] { ctx.back(); });
            c.text ("No chart to show.", { 0, 0, W, H }, sans (18.0f), dMuted, juce::Justification::centred);
            return;
        }
        const auto& item = s->order.getReference (itemIndex);
        auto* song = ch.song (item.songId);

        const int sideW = showList ? 260 : 0;
        if (showList)
        {
            c.fill (Rectangle<int> (0, 0, sideW, H), dBg);
            c.vline (sideW, 0, H, dLine);
            c.button ({ 14, 14, 92, 40 }, "Done", BtnStyle::Dark, [this] { ctx.back(); }, Icon::ChevronLeft);
            c.iconButton ({ sideW - 54, 14, 40, 40 }, Icon::ChevronLeft, "Hide setlist", [this] { showList = false; refresh(); }, dMuted, true);
            c.text (s->title + " · "_u + s->day().monthShort() + " " + juce::String (s->day().day), { 18, 66, sideW - 30, 20 }, sans (13.5f), dMuted);
            int y = 98;
            int n = 0;
            for (int i = 0; i < s->order.size(); ++i)
            {
                if (s->order[i].kind != OrderItem::Kind::Song) continue;
                ++n;
                Rectangle<int> row (0, y, sideW, 58);
                if (i == itemIndex) { c.fill (row, juce::Colour (0xFF1F2B26)); c.fill (Rectangle<int> (0, y, 3, 58), dGreen); }
                c.hline (y, 0, sideW, dLine);
                c.text (juce::String (n), { 18, y, 20, 58 }, sans (15.0f), dMuted);
                c.text (s->order[i].title, { 42, y, sideW - 100, 58 }, sans (15.5f, i == itemIndex ? Weight::Bold : Weight::Regular), dText);
                c.keyChip (sideW - 50, y + 29, prettyChord (s->order[i].key), true);
                c.hit (row, s->order[i].title, [this, i] { itemIndex = i; transpose = 0; refresh(); }, true);
                y += 58;
            }
            // Transpose and size
            const int ty = H - 170;
            c.hline (ty, 0, sideW, dLine);
            c.text ("TRANSPOSE", { 18, ty + 14, 200, 18 }, sans (12.0f, Weight::Bold), dMuted);
            c.button ({ 18, ty + 40, 46, 44 }, "-", BtnStyle::Dark, [this] { transpose = (transpose + 11) % 12; refresh(); }, Icon::None, true, "Down a semitone");
            c.text (prettyChord (transposeKey (item.key, transpose)), { 70, ty + 40, sideW - 140, 44 }, sans (20.0f, Weight::Bold), dText, juce::Justification::centred);
            c.button ({ sideW - 64, ty + 40, 46, 44 }, "+", BtnStyle::Dark, [this] { transpose = (transpose + 1) % 12; refresh(); }, Icon::None, true, "Up a semitone");
            c.text (transpose == 0 ? juce::String ("Plan key") : juce::String ("Only changes your view"), { 18, ty + 90, sideW - 36, 18 }, sans (12.5f), dMuted);
            c.text ("TEXT SIZE", { 18, ty + 118, 100, 18 }, sans (12.0f, Weight::Bold), dMuted);
            c.button ({ 110, ty + 112, 60, 34 }, "A-", BtnStyle::Dark, [this] { textScale = juce::jmax (0.7f, textScale - 0.1f); refresh(); }, Icon::None, true, "Smaller text");
            c.button ({ 178, ty + 112, 60, 34 }, "A+", BtnStyle::Dark, [this] { textScale = juce::jmin (1.6f, textScale + 0.1f); refresh(); }, Icon::None, true, "Larger text");
        }

        const int mx = sideW;
        const int mw = W - sideW;
        if (! showList)
        {
            c.button ({ mx + 14, 14, 92, 40 }, "Done", BtnStyle::Dark, [this] { ctx.back(); }, Icon::ChevronLeft);
            c.button ({ mx + 112, 14, 110, 40 }, "Setlist", BtnStyle::Dark, [this] { showList = true; refresh(); });
        }
        const auto key = transposeKey (item.key, transpose);
        c.text (item.title, { mx + (showList ? 24 : 240), 14, mw - 500, 40 }, serif (24.0f), dText);
        juce::String meta = prettyChord (key);
        if (song && ! song->arrangements.isEmpty())
            meta << " · "_u << song->arrangements[juce::jlimit (0, song->arrangements.size() - 1, item.arrangement)].bpm << " bpm";
        c.text (meta, { mx + mw - 300, 14, 280, 40 }, sans (16.0f), dMuted, juce::Justification::centredRight);

        // Paper
        const int navW = 76;
        Rectangle<int> paper (mx + navW + 24, 68, mw - 2 * navW - 48, H - 68 - 24);
        c.fill (paper.toFloat(), juce::Colour (0xFFFDFCF9), 6.0f);
        c.button ({ mx + 12, H / 2 - 38, navW, 76 }, {}, BtnStyle::Dark, [this] { step (-1); }, Icon::ChevronLeft, true, "Previous song");
        c.button ({ mx + mw - navW - 12, H / 2 - 38, navW, 76 }, {}, BtnStyle::Dark, [this] { step (1); }, Icon::ChevronRight, true, "Next song");

        juce::String text;
        if (song != nullptr && ! song->arrangements.isEmpty())
        {
            const auto& a = song->arrangements[juce::jlimit (0, song->arrangements.size() - 1, item.arrangement)];
            text = transposeChart (a.chart, a.key, key);
        }
        if (text.trim().isEmpty())
        {
            c.text ("No chart for this song yet.", paper, sans (18.0f), muted, juce::Justification::centred);
            return;
        }

        // Fit the chart on one page: one column if it fits, else two, shrinking the text as needed.
        const auto lines = juce::StringArray::fromLines (text);
        int split = lines.size();
        int bestHalf = lines.size();
        for (int i = 1; i < lines.size(); ++i)
            if (lines[i].trim().startsWithChar ('#') && std::abs (i - lines.size() / 2) < std::abs (bestHalf - lines.size() / 2))
                bestHalf = i;
        auto join = [&lines] (int from, int to) { juce::StringArray part; for (int i = from; i < to; ++i) part.add (lines[i]); return part.joinIntoString ("\n"); };
        const int availH = paper.getHeight() - 48 - 64;
        float size = 24.0f * textScale;
        bool twoCols = false;
        Canvas m (c.page, nullptr);   // measures without drawing
        for (; size > 12.0f; size -= 1.0f)
        {
            if (chart (m, text, 0, 0, paper.getWidth() - 64, size, false) <= availH) { twoCols = false; break; }
            const int colW = (paper.getWidth() - 96) / 2;
            if (juce::jmax (chart (m, join (0, bestHalf), 0, 0, colW, size, false), chart (m, join (bestHalf, lines.size()), 0, 0, colW, size, false)) <= availH)
            {
                twoCols = true;
                split = bestHalf;
                break;
            }
        }
        if (! c.painting())
            return;
        juce::Graphics::ScopedSaveState save (*c.g);
        c.g->reduceClipRegion (paper);
        if (twoCols)
        {
            const int colW = (paper.getWidth() - 96) / 2;
            chart (c, join (0, split), paper.getX() + 32, paper.getY() + 28, colW, size, false);
            chart (c, join (split, lines.size()), paper.getX() + 64 + colW, paper.getY() + 28, colW, size, false);
        }
        else
            chart (c, text, paper.getX() + 32, paper.getY() + 28, paper.getWidth() - 64, size, false);
        if (song != nullptr && ! song->arrangements.isEmpty() && song->arrangements[0].notes.isNotEmpty())
        {
            Rectangle<int> strip (paper.getX() + 32, paper.getBottom() - 56, paper.getWidth() - 64, 36);
            c.fill (strip.toFloat(), juce::Colour (0xFFFFF4D6), 6.0f);
            c.text (song->arrangements[0].notes.upToFirstOccurrenceOf ("\n", false, false), strip.reduced (12, 0), sans (14.5f, Weight::Semibold), juce::Colour (0xFF5C3D00));
        }
    }

private:
    void step (int delta)
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr) return;
        for (int i = itemIndex + delta; i >= 0 && i < s->order.size(); i += delta)
            if (s->order[i].kind == OrderItem::Kind::Song)
            {
                itemIndex = i;
                transpose = 0;
                refresh();
                return;
            }
    }

    juce::String serviceId;
    int itemIndex = -1, transpose = 0;
    bool showList = true;
    float textScale = 1.0f;
};

std::unique_ptr<Page> makeVHome (AppContext& c)                                         { return std::make_unique<VHomePage> (c); }
std::unique_ptr<Page> makeVSchedule (AppContext& c)                                     { return std::make_unique<VSchedulePage> (c); }
std::unique_ptr<Page> makeVAssignment (AppContext& c, const juce::String& id, int slot) { return std::make_unique<VAssignmentPage> (c, id, slot); }
std::unique_ptr<Page> makeVAvailability (AppContext& c)                                 { return std::make_unique<VAvailabilityPage> (c); }
std::unique_ptr<Page> makeVRehearse (AppContext& c, const juce::String& id)             { return std::make_unique<VRehearsePage> (c, id); }
std::unique_ptr<Page> makeVInbox (AppContext& c, const juce::String& id)                { return std::make_unique<VInboxPage> (c, id); }
std::unique_ptr<Page> makeVMe (AppContext& c)                                           { return std::make_unique<VMePage> (c); }
std::unique_ptr<Page> makeVChartReader (AppContext& c, const juce::String& id, int i)   { return std::make_unique<VChartReaderPage> (c, id, i); }
} // namespace hmd
