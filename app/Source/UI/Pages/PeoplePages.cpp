#include "PageList.h"

namespace hmd
{
using namespace ui;

namespace
{
    Icon iconForMinistry (const juce::String& m)
    {
        if (m == "Worship")     return Icon::Music;
        if (m == "Production")  return Icon::Sliders;
        if (m == "Kids")        return Icon::Teams;
        if (m == "Hospitality") return Icon::Cup;
        if (m == "Prayer")      return Icon::Heart;
        return Icon::Teams;
    }

    /** Next service (any type) a person is on, and their slot. */
    std::pair<const Service*, int> nextFor (const Church& ch, const juce::String& personId, Date today)
    {
        auto list = assignmentsFor (ch, personId, today);
        if (list.isEmpty())
            return { nullptr, -1 };
        return { ch.service (list[0].serviceId), list[0].slotIndex };
    }

    /** Availability of a person for a given service, as a label and tone. */
    std::pair<juce::String, Tone> availability (const Church& ch, const juce::String& personId, const Service* s)
    {
        if (s == nullptr) return { "Free", Tone::Ok };
        if (auto* b = blockFor (ch, personId, s->date))
            return { "Away " + Date::fromKey (b->from).monthShort() + " " + juce::String (Date::fromKey (b->from).day) + "–"_u + juce::String (Date::fromKey (b->to).day), Tone::Draft };
        for (auto& sl : s->slots)
            if (sl.personId == personId && sl.response != Response::Declined)
                return { "Serving", Tone::Info };
        return { "Free " + s->day().monthShort() + " " + juce::String (s->day().day), Tone::Ok };
    }
} // namespace

// ===========================================================================
// Teams
// ===========================================================================
class TeamsPage : public Page
{
public:
    explicit TeamsPage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Teams"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - pad * 2;
        int y = 32;
        heading (c, "Teams", pad, y, W, 42.0f);
        juce::StringArray ministries;
        for (auto& t : ch.teams) ministries.addIfNotAlreadyThere (t.ministry);
        c.text (plural (ministries.size(), "ministry", "ministries") + " · "_u + plural (ch.teams.size(), "team") + " · "_u + plural (ch.people.size(), "person", "people"),
                { pad, y + 52, W, 22 }, sans (16.0f), muted);
        const int nb = Canvas::buttonWidth ("New team", Icon::Plus);
        c.button ({ pad + W - nb, y + 6, nb, 42 }, "New team", BtnStyle::Primary, [this] { newTeam(); }, Icon::Plus);
        y += 100;

        const auto upcoming = servicesBetween (ch, ctx.today, ctx.today.plusDays (28));
        Rectangle<int> table (pad, y, W, 0);
        c.fill (Rectangle<int> (pad, y, W, 40), surface2);
        const int cName = pad + 84, cLead = pad + W - 640, cRoster = pad + W - 460, cGaps = pad + W - 340;
        c.text ("TEAM", { cName, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("LEAD", { cLead, y, 160, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("ROSTER", { cRoster, y, 120, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("NEXT 4 WEEKS", { cGaps, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        y += 40;

        for (auto& ministry : ministries)
        {
            c.fill (Rectangle<int> (pad, y, W, 36), sunken);
            c.hline (y, pad, pad + W, line);
            c.text (ministry.toUpperCase(), { pad + 22, y, W, 36 }, sans (12.5f, Weight::Bold), inkSoft);
            y += 36;
            for (auto& t : ch.teams)
            {
                if (t.ministry != ministry) continue;
                Rectangle<int> row (pad, y, W, 72);
                c.fill (row, surface);
                c.hline (y, pad, pad + W);
                c.fill (juce::Rectangle<float> ((float) pad + 22.0f, (float) y + 14.0f, 44.0f, 44.0f), greenSoft, 12.0f);
                c.icon (iconForMinistry (ministry), { (float) pad + 32.0f, (float) y + 24.0f, 24.0f, 24.0f }, green);
                c.text (t.name, { cName, y + 14, cLead - cName - 20, 24 }, sans (17.0f, Weight::Semibold), ink);
                c.text (plural (ch.positionsOfTeam (t.id).size(), "position"), { cName, y + 38, cLead - cName - 20, 20 }, sans (14.5f), muted);
                c.text (ch.personName (t.leadId), { cLead, y, 170, 72 }, sans (15.5f), inkSoft);
                c.text (plural (ch.membersOfTeam (t.id).size(), "person", "people"), { cRoster, y, 120, 72 }, sans (15.5f), inkSoft);

                int open = 0, pending = 0, declined = 0;
                for (auto* s : upcoming)
                    for (auto& sl : s->slots)
                        if (ch.teamOfPosition (sl.positionId) == t.id)
                        {
                            if (sl.isOpen()) ++open;
                            else if (sl.response == Response::Declined) ++declined;
                            else if (sl.response == Response::Pending) ++pending;
                        }
                int bx = cGaps;
                if (open + pending + declined == 0)
                    c.badge (bx, y + 36, Tone::Ok, "Fully staffed");
                if (open > 0)     bx += c.badge (bx, y + 36, Tone::Open, juce::String (open) + " open") + 6;
                if (declined > 0) bx += c.badge (bx, y + 36, Tone::Declined, juce::String (declined) + " declined") + 6;
                if (pending > 0)  bx += c.badge (bx, y + 36, Tone::Pending, juce::String (pending) + " pending") + 6;
                c.icon (Icon::ChevronRight, { (float) pad + W - 36.0f, (float) y + 26.0f, 20.0f, 20.0f }, faint);
                const auto tid = t.id;
                c.hit (row, t.name, [this, tid] { ctx.go (Route::TeamWorkspace, tid); });
                y += 72;
            }
        }
        table.setHeight (y - table.getY());
        c.outline (table.toFloat(), line, 12.0f);
        c.setContentHeight (y + 48);
    }

private:
    void newTeam()
    {
        askText ("New team", {}, { "Team name", "Ministry", "First position" }, { "", "Worship", "" }, "Create", [this] (juce::StringArray v)
        {
            if (v[0].isEmpty()) return;
            auto& ch = ctx.church();
            Team t;
            t.id = ch.makeId ("t");
            t.name = v[0];
            t.ministry = v[1].isNotEmpty() ? v[1] : v[0];
            t.leadId = ctx.me();
            t.callOffsetMin = 60;
            ch.teams.add (t);
            if (v[2].isNotEmpty())
                ch.positions.add ({ ch.makeId ("pos"), t.id, v[2] });
            ctx.changed();
            ctx.go (Route::TeamWorkspace, t.id);
        });
    }
};

// ===========================================================================
// Team workspace
// ===========================================================================
class TeamWorkspacePage : public Page
{
public:
    TeamWorkspacePage (AppContext& c, const juce::String& id, int t) : Page (c), teamId (id), tab (juce::jmax (0, t)) {}
    juce::String title() const override { return ctx.church().teamName (teamId); }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* team = ch.team (teamId);
        const int W = c.width() - pad * 2;
        if (team == nullptr)
        {
            c.text ("This team no longer exists.", { pad, 40, W, 30 }, sans (18.0f), muted);
            return;
        }
        int y = 24;
        c.button ({ pad - 8, y - 4, 70, 28 }, "Teams", BtnStyle::Link, [this] { ctx.go (Route::Teams); });
        c.text ("/  "_u + team->name, { pad + 64, y - 4, 400, 28 }, sans (15.0f), muted);
        y += 30;
        heading (c, team->name, pad, y, W - 300, 38.0f);
        const int sb = Canvas::buttonWidth ("Schedule"), mb = Canvas::buttonWidth ("Message team", Icon::Message);
        c.button ({ pad + W - sb, y + 2, sb, 42 }, "Schedule", BtnStyle::Primary, [this] { ctx.go (Route::Scheduling); });
        c.button ({ pad + W - sb - 10 - mb, y + 2, mb, 42 }, "Message team", BtnStyle::Secondary, [this] { messageTeam(); }, Icon::Message);
        y += 52;

        const auto* next = nextService (ch, ctx.today);
        juce::String sub = "Lead: " + ch.personName (team->leadId) + " · "_u + plural (ch.membersOfTeam (teamId).size(), "person", "people")
                         + " · "_u + plural (ch.positionsOfTeam (teamId).size(), "position");
        if (next != nullptr)
            sub << " · Next: "_u << next->title << ", " << next->day().pretty() << " · call "_u << clockText (callTimeFor (ch, *next, teamId));
        c.text (sub, { pad, y, W, 24 }, sans (16.0f), muted);
        y += 40;
        tabs (c, pad, y, W, { "Roster", "Positions", "Settings" }, tab, [this] (int i) { tab = i; refresh(); });
        y += 66;

        if (tab == 0)      y = renderRoster (c, *team, next, y, W);
        else if (tab == 1) y = renderPositions (c, *team, y, W);
        else               y = renderSettings (c, *team, y, W);
        c.setContentHeight (y + 48);
    }

private:
    int renderRoster (Canvas& c, const Team& team, const Service* next, int y, int W)
    {
        auto& ch = ctx.church();
        // Stats
        int open4 = 0, inTraining = 0;
        for (auto* s : servicesBetween (ch, ctx.today, ctx.today.plusDays (28)))
            for (auto& sl : s->slots)
                if (ch.teamOfPosition (sl.positionId) == team.id && sl.isOpen()) ++open4;
        double totalServes = 0;
        auto members = ch.membersOfTeam (team.id);
        for (auto* p : members)
        {
            totalServes += timesServed (ch, p->id, ctx.today, 84);
            if (timesServed (ch, p->id, ctx.today, 365) == 0) ++inTraining;
        }
        TeamReadiness r;
        if (next != nullptr)
            for (auto& rr : readiness (ch, *next)) if (rr.teamId == team.id) r = rr;

        const int sw = (W - 3 * 16) / 4;
        struct S { juce::String label, value, sub; };
        std::vector<S> stats {
            { next ? next->day().monthShort() + " " + juce::String (next->day().day) + " staffing" : juce::String ("Next staffing"),
              juce::String (r.confirmed) + " / " + juce::String (r.required), r.open > 0 ? plural (r.open, "open position") : juce::String ("All positions filled") },
            { "Open next 4 weeks", juce::String (open4), open4 > 0 ? "Fill from Scheduling" : "Nothing open" },
            { "Serves per month", juce::String (members.isEmpty() ? 0.0 : totalServes / members.size() / 3.0, 1), "Average over 12 weeks" },
            { "New this year", juce::String (inTraining), "Haven't served yet" } };
        for (int i = 0; i < 4; ++i)
        {
            Rectangle<int> card (pad + i * (sw + 16), y, sw, 104);
            c.card (card);
            eyebrow (c, stats[(size_t) i].label, card.getX() + 18, card.getY() + 16, sw - 36);
            c.text (stats[(size_t) i].value, { card.getX() + 18, card.getY() + 36, sw - 36, 36 }, serif (30.0f), ink);
            c.text (stats[(size_t) i].sub, { card.getX() + 18, card.getY() + 74, sw - 36, 20 }, sans (14.0f), muted);
        }
        y += 124;

        const int cols = W >= 1100 ? 3 : 2;
        const int colW = (W - (cols - 1) * 16) / cols;
        juce::Array<int> colY;
        for (int i = 0; i < cols; ++i) colY.add (y);
        for (auto* pos : ch.positionsOfTeam (team.id))
        {
            int col = 0;
            for (int i = 1; i < cols; ++i) if (colY[i] < colY[col]) col = i;
            const int x = pad + col * (colW + 16);
            int cy = colY[col];
            juce::Array<const Person*> holders;
            for (auto& p : ch.people) if (p.positionIds.contains (pos->id)) holders.add (&p);
            Rectangle<int> card (x, cy, colW, 58 + juce::jmax (1, holders.size()) * 54);
            c.card (card);
            c.fill (Rectangle<int> (x + 1, cy + 1, colW - 2, 56), surface2, 11.0f);
            sectionTitle (c, pos->name, x + 18, cy + 12, colW - 160, 19.0f);
            bool openNext = false;
            if (next != nullptr)
                for (auto& sl : next->slots) if (sl.positionId == pos->id && sl.isOpen()) openNext = true;
            if (openNext)
                c.badge (x + colW - 18 - Canvas::badgeWidth ("Open " + next->day().monthShort() + " " + juce::String (next->day().day)), cy + 29, Tone::Open,
                         "Open " + next->day().monthShort() + " " + juce::String (next->day().day));
            cy += 58;
            if (holders.isEmpty())
                c.text ("No one holds this position yet.", { x + 18, cy, colW - 36, 54 }, sans (14.5f), muted);
            for (auto* p : holders)
            {
                c.hline (cy, x, x + colW);
                c.avatar ({ (float) x + 16.0f, (float) cy + 11.0f, 32.0f, 32.0f }, p->initials());
                c.text (p->name, { x + 58, cy + 8, colW - 200, 20 }, sans (15.5f, Weight::Semibold), ink);
                c.text (p->id == team.leadId ? juce::String ("Team lead") : timesServed (ch, p->id, ctx.today, 365) == 0 ? juce::String ("New") : roleLabel (p->role),
                        { x + 58, cy + 28, colW - 200, 18 }, sans (13.0f), muted);
                auto [label, tone] = availability (ch, p->id, next);
                c.badge (x + colW - 16 - Canvas::badgeWidth (label), cy + 27, tone, label);
                const auto pid = p->id;
                c.hit ({ x, cy, colW, 54 }, p->name + ", " + label, [this, pid] { ctx.go (Route::PersonProfile, pid); });
                cy += 54;
            }
            colY.set (col, card.getBottom() + 16);
        }
        int bottom = y;
        for (auto v : colY) bottom = juce::jmax (bottom, v);
        return bottom;
    }

    int renderPositions (Canvas& c, const Team& team, int y, int W)
    {
        auto& ch = ctx.church();
        const auto positions = ch.positionsOfTeam (team.id);
        Rectangle<int> card (pad, y, W, 56 + positions.size() * 56);
        c.card (card);
        c.text ("Positions", { pad + 22, y + 14, 300, 28 }, sans (17.0f, Weight::Bold), ink);
        const int ab = Canvas::buttonWidth ("Add position", Icon::Plus);
        c.button ({ pad + W - 18 - ab, y + 9, ab, 38 }, "Add position", BtnStyle::Secondary, [this]
        {
            askText ("Add position", {}, { "Position name" }, { "" }, "Add", [this] (juce::StringArray v)
            {
                if (v[0].isEmpty()) return;
                auto& ch2 = ctx.church();
                ch2.positions.add ({ ch2.makeId ("pos"), teamId, v[0] });
                ctx.changed();
            });
        }, Icon::Plus);
        int py = y + 56;
        for (auto* pos : positions)
        {
            c.hline (py, pad, pad + W);
            int holders = 0;
            for (auto& p : ch.people) if (p.positionIds.contains (pos->id)) ++holders;
            c.text (pos->name, { pad + 22, py, W - 400, 56 }, sans (16.0f, Weight::Semibold), ink);
            c.text (plural (holders, "person", "people") + " can serve", { pad + W - 380, py, 200, 56 }, sans (15.0f), muted);
            const auto posId = pos->id;
            const auto posName = pos->name;
            c.button ({ pad + W - 170, py + 10, 70, 36 }, "Rename", BtnStyle::Ghost, [this, posId, posName]
            {
                askText ("Rename position", {}, { "Name" }, { posName }, "Save", [this, posId] (juce::StringArray v)
                {
                    for (auto& p : ctx.church().positions) if (p.id == posId && v[0].isNotEmpty()) p.name = v[0];
                    ctx.changed();
                });
            });
            c.button ({ pad + W - 90, py + 10, 70, 36 }, "Remove", BtnStyle::Ghost, [this, posId, posName]
            {
                confirm ("Remove " + posName + "?", "It will be taken off everyone's profile. Existing assignments stay on past plans.", "Remove", [this, posId]
                {
                    auto& ch2 = ctx.church();
                    ch2.positions.removeIf ([posId] (const Position& p) { return p.id == posId; });
                    for (auto& p : ch2.people) p.positionIds.removeString (posId);
                    for (auto& s : ch2.services)
                        if (s.day() >= ctx.today)
                            s.slots.removeIf ([posId] (const Slot& sl) { return sl.positionId == posId; });
                    ctx.changed();
                });
            });
            py += 56;
        }
        return card.getBottom();
    }

    int renderSettings (Canvas& c, const Team& team, int y, int W)
    {
        auto& ch = ctx.church();
        Rectangle<int> card (pad, y, juce::jmin (W, 720), 240);
        c.card (card);
        int cy = y + 20;
        auto row = [&] (const juce::String& label, const juce::String& value, std::function<void()> edit)
        {
            c.text (label, { pad + 22, cy, 220, 44 }, sans (15.5f), muted);
            c.text (value, { pad + 240, cy, card.getWidth() - 360, 44 }, sans (16.0f, Weight::Semibold), ink);
            c.button ({ card.getRight() - 100, cy + 4, 80, 36 }, "Change", BtnStyle::Secondary, edit, Icon::None, true, "Change " + label);
            cy += 54;
            c.hline (cy - 5, pad, card.getRight());
        };
        row ("Team name", team.name, [this, n = team.name]
        {
            askText ("Team name", {}, { "Name" }, { n }, "Save", [this] (juce::StringArray v)
            {
                if (auto* t = ctx.church().team (teamId); t != nullptr && v[0].isNotEmpty()) { t->name = v[0]; ctx.changed(); }
            });
        });
        row ("Team lead", ch.personName (team.leadId), [this]
        {
            auto members = ctx.church().membersOfTeam (teamId);
            juce::StringArray names;
            juce::StringArray ids;
            for (auto* p : members) { names.add (p->name); ids.add (p->id); }
            choose (names, [this, ids] (int i)
            {
                if (auto* t = ctx.church().team (teamId)) { t->leadId = ids[i]; ctx.changed(); }
            });
        });
        row ("Call time", juce::String (team.callOffsetMin) + " minutes before the first service", [this, m = team.callOffsetMin]
        {
            askText ("Call time", "How many minutes before the first service should this team arrive?", { "Minutes" }, { juce::String (m) }, "Save", [this] (juce::StringArray v)
            {
                if (auto* t = ctx.church().team (teamId)) { t->callOffsetMin = juce::jlimit (0, 240, v[0].getIntValue()); ctx.changed(); }
            });
        });
        row ("Ministry", team.ministry, [this, m = team.ministry]
        {
            askText ("Ministry", {}, { "Ministry" }, { m }, "Save", [this] (juce::StringArray v)
            {
                if (auto* t = ctx.church().team (teamId); t != nullptr && v[0].isNotEmpty()) { t->ministry = v[0]; ctx.changed(); }
            });
        });
        return card.getBottom();
    }

    void messageTeam()
    {
        auto& ch = ctx.church();
        for (auto& t : ch.threads)
            if (t.teamId == teamId && t.serviceId.isEmpty())
            {
                ctx.go (Route::Messages, t.id);
                return;
            }
        Thread t;
        t.id = ch.makeId ("th");
        t.kind = "team";
        t.teamId = teamId;
        t.title = ch.teamName (teamId);
        for (auto* p : ch.membersOfTeam (teamId)) t.memberIds.add (p->id);
        t.memberIds.addIfNotAlreadyThere (ctx.me());
        ch.threads.add (t);
        ctx.changed();
        ctx.go (Route::Messages, t.id);
    }

    juce::String teamId;
    int tab = 0;
};

// ===========================================================================
// People
// ===========================================================================
class PeoplePage : public Page
{
public:
    explicit PeoplePage (AppContext& c) : Page (c)
    {
        styleEditor (search, "Search by name, email or phone");
        search.onTextChange = [this] { refresh(); };
    }

    juce::String title() const override { return "People"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - pad * 2;
        int y = 28;
        heading (c, "People", pad, y, W, 42.0f);
        int invited = 0;
        for (auto& p : ch.people) if (p.invitePending) ++invited;
        c.text (plural (ch.people.size(), "person", "people") + (invited > 0 ? " · "_u + plural (invited, "invitation") + " waiting" : juce::String()),
                { pad, y + 52, W, 22 }, sans (16.0f), muted);
        const int ib = Canvas::buttonWidth ("Invite people", Icon::Plus);
        c.button ({ pad + W - ib, y + 6, ib, 42 }, "Invite people", BtnStyle::Primary, [this] { invite(); }, Icon::Plus);
        y += 96;

        c.place (search, { pad + 30, y, juce::jmin (440, W / 2), 42 });
        c.icon (Icon::Search, { (float) pad + 2.0f, (float) y + 11.0f, 20.0f, 20.0f }, muted);
        int fx = pad + 30 + juce::jmin (440, W / 2) + 14;
        const auto teamLabel = teamFilter.isEmpty() ? juce::String ("Team: All") : "Team: " + ch.teamName (teamFilter);
        const int tw = Canvas::buttonWidth (teamLabel, Icon::ChevronDown) - 4;
        c.button ({ fx, y + 3, tw, 36 }, teamLabel, teamFilter.isEmpty() ? BtnStyle::Chip : BtnStyle::ChipOn, [this]
        {
            juce::StringArray names { "All teams" };
            juce::StringArray ids { "" };
            for (auto& t : ctx.church().teams) { names.add (t.name); ids.add (t.id); }
            choose (names, [this, ids] (int i) { teamFilter = ids[i]; refresh(); });
        }, Icon::ChevronDown);
        fx += tw + 8;
        const char* statusNames[] = { "Everyone", "Invited", "Serving this month" };
        const int sw = Canvas::buttonWidth (statusNames[statusFilter], Icon::ChevronDown) - 4;
        c.button ({ fx, y + 3, sw, 36 }, statusNames[statusFilter], statusFilter == 0 ? BtnStyle::Chip : BtnStyle::ChipOn, [this]
        {
            choose ({ "Everyone", "Invited", "Serving this month" }, [this] (int i) { statusFilter = i; refresh(); }, statusFilter);
        }, Icon::ChevronDown);
        y += 62;

        // Filtered list
        juce::Array<const Person*> list;
        const auto q = search.getText().trim();
        for (auto& p : ch.people)
        {
            if (q.isNotEmpty() && ! (p.name.containsIgnoreCase (q) || p.email.containsIgnoreCase (q) || p.phone.contains (q)))
                continue;
            if (teamFilter.isNotEmpty() && ! ch.teamsOfPerson (p.id).contains (teamFilter))
                continue;
            if (statusFilter == 1 && ! p.invitePending)
                continue;
            if (statusFilter == 2)
            {
                bool serving = false;
                for (auto& a : assignmentsFor (ch, p.id, ctx.today))
                    if (ch.service (a.serviceId)->day() < ctx.today.plusDays (31)) serving = true;
                if (! serving) continue;
            }
            list.add (&p);
        }
        std::sort (list.begin(), list.end(), [] (const Person* a, const Person* b) { return a->name.compareNatural (b->name) < 0; });

        const int cName = pad + 22, cTeams = pad + (int) (W * 0.30), cPos = pad + (int) (W * 0.50), cNext = pad + (int) (W * 0.70), cStatus = pad + W - 170;
        Rectangle<int> table (pad, y, W, 0);
        c.fill (Rectangle<int> (pad, y, W, 40), surface2);
        c.text ("NAME", { cName, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("TEAMS", { cTeams, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("POSITIONS", { cPos, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("NEXT ASSIGNMENT", { cNext, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
        c.text ("STATUS", { cStatus, y, 150, 40 }, sans (12.0f, Weight::Bold), muted);
        y += 40;
        for (auto* p : list)
        {
            Rectangle<int> row (pad, y, W, 64);
            c.fill (row, surface);
            c.hline (y, pad, pad + W);
            c.avatar ({ (float) cName, (float) y + 14.0f, 36.0f, 36.0f }, p->initials());
            c.text (p->name, { cName + 48, y + 11, cTeams - cName - 60, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text (p->role != Role::Volunteer ? roleLabel (p->role) : p->email, { cName + 48, y + 33, cTeams - cName - 60, 20 }, sans (13.5f), muted);
            juce::StringArray teamNames;
            for (auto& t : ch.teamsOfPerson (p->id)) teamNames.add (ch.teamName (t));
            c.text (teamNames.joinIntoString (", "), { cTeams, y, cPos - cTeams - 16, 64 }, sans (15.0f), inkSoft);
            juce::StringArray posNames;
            for (auto& pid : p->positionIds) posNames.add (ch.positionName (pid));
            c.text (posNames.joinIntoString (", "), { cPos, y, cNext - cPos - 16, 64 }, sans (15.0f), inkSoft);
            auto [s, si] = nextFor (ch, p->id, ctx.today);
            if (s != nullptr)
            {
                const auto d = s->day().monthShort() + " " + juce::String (s->day().day);
                c.text (d, { cNext, y, 60, 64 }, sans (15.0f), inkSoft);
                c.badge (cNext + 62, y + 32, toneFor (s->slots[si]), labelFor (s->slots[si]));
            }
            else
                c.text ("None scheduled", { cNext, y, 160, 64 }, sans (15.0f), muted);
            if (p->invitePending)
                c.badge (cStatus, y + 32, Tone::Pending, "Invited");
            else if (auto* b = blockFor (ch, p->id, ctx.today.nextWeekday (0, true).key()))
                c.badge (cStatus, y + 32, Tone::Draft, "Away " + Date::fromKey (b->from).monthShort() + " " + juce::String (Date::fromKey (b->from).day));
            else
                c.badge (cStatus, y + 32, Tone::Ok, "Active");
            const auto pid = p->id;
            c.hit (row, p->name, [this, pid] { ctx.go (Route::PersonProfile, pid); });
            y += 64;
        }
        table.setHeight (y - table.getY());
        c.outline (table.toFloat(), line, 12.0f);
        c.text ("Showing " + juce::String (list.size()) + " of " + juce::String (ch.people.size()), { pad, y + 12, W, 22 }, sans (14.5f), muted);
        c.setContentHeight (y + 70);
    }

private:
    void invite()
    {
        auto& ch = ctx.church();
        juce::StringArray posNames;
        for (auto& p : ch.positions) posNames.add (ch.teamName (p.teamId) + " · "_u + p.name);
        askText ("Invite someone", "They'll get an invitation to join and can sign in to see their schedule.",
                 { "Full name", "Email", "Phone (optional)" }, { "", "", "" }, "Continue", [this, posNames] (juce::StringArray v)
        {
            if (v[0].isEmpty()) { ctx.say ("Add a name to invite someone"); return; }
            choose (posNames, [this, v] (int pi)
            {
                auto& ch2 = ctx.church();
                Person p;
                p.id = ch2.makeId ("p");
                p.name = v[0];
                p.email = v[1];
                p.phone = v[2];
                p.campus = ctx.campus.isNotEmpty() ? ctx.campus : ch2.campuses[0];
                p.positionIds.add (ch2.positions[pi].id);
                p.invitePending = true;
                p.joinedOn = ctx.today.key();
                ch2.people.add (p);
                ctx.changed();
                ctx.say ("Invitation ready for " + p.name);
            });
        });
    }

    juce::TextEditor search;
    juce::String teamFilter;
    int statusFilter = 0;
};

// ===========================================================================
// Person profile
// ===========================================================================
class PersonProfilePage : public Page
{
public:
    PersonProfilePage (AppContext& c, const juce::String& id) : Page (c), personId (id) {}
    juce::String title() const override { return ctx.church().personName (personId); }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* p = ch.person (personId);
        const int W = c.width() - pad * 2;
        if (p == nullptr)
        {
            c.text ("This person is no longer in the directory.", { pad, 40, W, 30 }, sans (18.0f), muted);
            return;
        }
        int y = 24;
        c.button ({ pad - 8, y - 4, 70, 28 }, "People", BtnStyle::Link, [this] { ctx.go (Route::People); });
        c.text ("/  "_u + p->name, { pad + 66, y - 4, 400, 28 }, sans (15.0f), muted);
        y += 36;
        c.avatar ({ (float) pad, (float) y, 76.0f, 76.0f }, p->initials(), green, juce::Colours::white);
        heading (c, p->name, pad + 96, y + 2, W - 500, 36.0f);
        juce::StringArray teamNames, posNames;
        for (auto& t : ch.teamsOfPerson (p->id)) teamNames.add (ch.teamName (t));
        for (auto& pid : p->positionIds) posNames.add (ch.positionName (pid));
        c.text ((teamNames.isEmpty() ? juce::String ("No team yet") : teamNames.joinIntoString (", ")) + " · "_u + roleLabel (p->role)
                + (p->joinedOn.isNotEmpty() ? " · joined "_u + Date::fromKey (p->joinedOn).monthShort() + " " + juce::String (Date::fromKey (p->joinedOn).year) : juce::String()),
                { pad + 96, y + 48, W - 400, 22 }, sans (16.0f), muted);
        const int sb = Canvas::buttonWidth ("Schedule"), mb = Canvas::buttonWidth ("Message", Icon::Message);
        c.button ({ pad + W - sb, y + 16, sb, 42 }, "Schedule", BtnStyle::Primary, [this] { ctx.go (Route::Scheduling); });
        c.button ({ pad + W - sb - 10 - mb, y + 16, mb, 42 }, "Message", BtnStyle::Secondary, [this] { message(); }, Icon::Message);
        y += 104;

        const int leftW = W >= 1000 ? 340 : W;
        int ly = y;
        auto infoCard = [&] (const juce::String& title, const juce::StringArray& keys, const juce::StringArray& values, std::function<void()> edit)
        {
            Rectangle<int> card (pad, ly, leftW, 64 + keys.size() * 44);
            c.card (card);
            sectionTitle (c, title, pad + 20, ly + 16, leftW - 120, 20.0f);
            if (edit)
                c.button ({ card.getRight() - 78, ly + 14, 62, 34 }, "Edit", BtnStyle::Ghost, edit, Icon::None, true, "Edit " + title);
            int ky = ly + 60;
            for (int i = 0; i < keys.size(); ++i)
            {
                c.hline (ky, pad + 20, card.getRight() - 20);
                c.text (keys[i], { pad + 20, ky, 110, 44 }, sans (14.5f), muted);
                c.text (values[i], { pad + 130, ky, leftW - 150, 44 }, sans (15.0f, Weight::Semibold), ink);
                ky += 44;
            }
            ly = card.getBottom() + 16;
        };
        infoCard ("Contact", { "Email", "Phone", "Campus" }, { p->email, p->phone, p->campus }, [this] { editContact(); });
        infoCard ("Serving", { "Positions", "Up to", "Role", "App" },
                  { posNames.isEmpty() ? juce::String ("None") : posNames.joinIntoString (", "), juce::String (p->maxPerMonth) + "× a month"_u, roleLabel (p->role),
                    p->invitePending ? juce::String ("Invited, not signed in") : juce::String ("Signed in") },
                  [this] { editServing(); });

        Rectangle<int> lock (pad, ly, leftW, 64);
        c.fill (lock, sunken, 10.0f);
        c.icon (Icon::Lock, { (float) pad + 14.0f, (float) ly + 20.0f, 20.0f, 20.0f }, inkSoft);
        c.paragraph ("Background check and emergency contact are visible to Kids leads and admins only.", pad + 46, ly + 12, leftW - 60, sans (14.0f), inkSoft);
        ly += 80;

        const int rx = W >= 1000 ? pad + leftW + 24 : pad;
        int ry = W >= 1000 ? y : ly;
        const int rw = W >= 1000 ? W - leftW - 24 : W;
        tabs (c, rx, ry, rw, { "Assignments", "Availability", "Serving history" }, tab, [this] (int i) { tab = i; refresh(); });
        ry += 62;

        if (tab == 0 || tab == 2)
        {
            auto list = assignmentsFor (ch, p->id, ctx.today, tab == 2);
            Rectangle<int> card (rx, ry, rw, 42 + juce::jmax (1, list.size()) * 64);
            c.card (card);
            c.fill (Rectangle<int> (rx + 1, ry + 1, rw - 2, 40), surface2, 11.0f);
            const int c1 = rx + 20, c2 = rx + 150, c3 = rx + rw - 420, c4 = rx + rw - 230, c5 = rx + rw - 140;
            for (auto [x, l] : std::initializer_list<std::pair<int, const char*>> { { c1, "DATE" }, { c2, "SERVICE" }, { c3, "POSITION" }, { c4, "CALL" }, { c5, "STATUS" } })
                c.text (l, { x, ry, 160, 42 }, sans (12.0f, Weight::Bold), muted);
            int cy = ry + 42;
            if (list.isEmpty())
                c.text (tab == 0 ? "Nothing scheduled." : "No serving history yet.", { c1, cy, rw - 40, 64 }, sans (15.5f), muted);
            for (auto& a : list)
            {
                auto* s = ch.service (a.serviceId);
                const auto& sl = s->slots.getReference (a.slotIndex);
                c.hline (cy, rx, rx + rw);
                if (sl.response == Response::Pending && tab == 0)
                    c.fill (Rectangle<int> (rx + 1, cy + 1, rw - 2, 62), amberTint);
                c.text (s->day().pretty(), { c1, cy, 130, 64 }, sans (15.5f, Weight::Bold), ink);
                c.text (s->title, { c2, cy + 12, c3 - c2 - 10, 22 }, sans (15.5f, Weight::Semibold), ink);
                c.text (s->times.joinIntoString (" & ") + " · "_u + s->campus, { c2, cy + 34, c3 - c2 - 10, 20 }, sans (13.5f), muted);
                c.text (ch.positionName (sl.positionId), { c3, cy, c4 - c3 - 10, 64 }, sans (15.0f), inkSoft);
                c.text (clockText (callTimeFor (ch, *s, ch.teamOfPosition (sl.positionId))), { c4, cy, 80, 64 }, sans (15.0f), inkSoft);
                c.badge (c5, cy + 32, toneFor (sl), labelFor (sl));
                const auto sid = s->id; const int si = a.slotIndex;
                c.hit ({ rx, cy, rw, 64 }, s->title + " " + s->day().pretty(), [this, sid, si] { ctx.go (Route::Scheduling, sid, si); });
                cy += 64;
            }
            ry = card.getBottom() + 20;
            if (tab == 0)
            {
                const int sw = (rw - 32) / 3;
                const int served = timesServed (ch, p->id, ctx.today, 365);
                int responded = 0, asked = 0;
                for (auto& s : ch.services)
                    for (auto& sl : s.slots)
                        if (sl.personId == p->id) { ++asked; if (sl.response != Response::Pending) ++responded; }
                int blocked = 0;
                for (auto& b : ch.blocks) if (b.personId == p->id && b.to.compare (ctx.today.key()) >= 0) ++blocked;
                juce::StringArray labels { "Served this year", "Answered", "Blocked periods" };
                juce::StringArray values { juce::String (served), asked > 0 ? juce::String (juce::roundToInt (100.0 * responded / asked)) + "%" : juce::String ("–"_u), juce::String (blocked) };
                juce::StringArray subs { "services", "of requests", "coming up" };
                for (int i = 0; i < 3; ++i)
                {
                    Rectangle<int> card2 (rx + i * (sw + 16), ry, sw, 104);
                    c.card (card2);
                    eyebrow (c, labels[i], card2.getX() + 18, ry + 16, sw - 36);
                    c.text (values[i], { card2.getX() + 18, ry + 36, sw - 36, 36 }, serif (30.0f), ink);
                    c.text (subs[i], { card2.getX() + 18, ry + 74, sw - 36, 20 }, sans (14.0f), muted);
                }
                ry += 120;
            }
        }
        else
        {
            juce::Array<const Block*> blocks;
            for (auto& b : ch.blocks) if (b.personId == p->id) blocks.add (&b);
            Rectangle<int> card (rx, ry, rw, 70 + juce::jmax (1, blocks.size()) * 56);
            c.card (card);
            sectionTitle (c, "Blocked dates", rx + 20, ry + 16, rw - 200, 20.0f);
            c.button ({ card.getRight() - 140, ry + 14, 124, 36 }, "Block dates", BtnStyle::Secondary, [this] { blockDates(); }, Icon::Plus);
            int cy = ry + 64;
            if (blocks.isEmpty())
                c.text ("Available every week.", { rx + 20, cy, rw - 40, 50 }, sans (15.5f), muted);
            for (auto* b : blocks)
            {
                c.hline (cy, rx, rx + rw);
                c.text (Date::fromKey (b->from).pretty() + " – "_u + Date::fromKey (b->to).pretty(), { rx + 20, cy, 300, 56 }, sans (15.5f, Weight::Semibold), ink);
                c.text (b->note, { rx + 330, cy, rw - 460, 56 }, sans (15.0f), muted);
                const auto bid = b->id;
                c.button ({ card.getRight() - 100, cy + 10, 84, 36 }, "Remove", BtnStyle::Ghost, [this, bid]
                {
                    ctx.church().blocks.removeIf ([bid] (const Block& x) { return x.id == bid; });
                    ctx.changed();
                });
                cy += 56;
            }
            ry = card.getBottom() + 20;
        }
        c.setContentHeight (juce::jmax (ly, ry) + 40);
    }

private:
    void editContact()
    {
        auto* p = ctx.church().person (personId);
        if (p == nullptr) return;
        askText ("Contact details", {}, { "Name", "Email", "Phone", "Campus" }, { p->name, p->email, p->phone, p->campus }, "Save", [this] (juce::StringArray v)
        {
            if (auto* pp = ctx.church().person (personId))
            {
                if (v[0].isNotEmpty()) pp->name = v[0];
                pp->email = v[1];
                pp->phone = v[2];
                pp->campus = v[3];
                ctx.changed();
            }
        });
    }

    void editServing()
    {
        auto& ch = ctx.church();
        auto* p = ch.person (personId);
        if (p == nullptr) return;
        juce::StringArray items;
        for (auto& pos : ch.positions)
            items.add ((p->positionIds.contains (pos.id) ? juce::String (juce::CharPointer_UTF8 ("\xe2\x9c\x93 ")) : juce::String ("    ")) + ch.teamName (pos.teamId) + " · "_u + pos.name);
        items.add ("Change role…"_u);
        items.add ("Change how often they can serve…"_u);
        choose (items, [this, n = ch.positions.size()] (int i)
        {
            auto& ch2 = ctx.church();
            auto* pp = ch2.person (personId);
            if (pp == nullptr) return;
            if (i < n)
            {
                const auto pid = ch2.positions[i].id;
                if (pp->positionIds.contains (pid)) pp->positionIds.removeString (pid);
                else pp->positionIds.add (pid);
                ctx.changed();
            }
            else if (i == n)
            {
                choose ({ "Admin", "Scheduler", "Team lead", "Volunteer" }, [this] (int r)
                {
                    if (auto* p3 = ctx.church().person (personId))
                    {
                        const Role roles[] = { Role::Admin, Role::Scheduler, Role::TeamLead, Role::Volunteer };
                        p3->role = roles[r];
                        ctx.changed();
                    }
                });
            }
            else
            {
                choose ({ "Once a month", "Twice a month", "Three times a month", "Every week" }, [this] (int r)
                {
                    if (auto* p3 = ctx.church().person (personId)) { p3->maxPerMonth = r + 1; ctx.changed(); }
                });
            }
        });
    }

    void blockDates()
    {
        askText ("Block dates", "Dates as YYYY-MM-DD. Any assignments in the range are reopened.", { "From", "To", "Note" },
                 { ctx.today.nextWeekday (0, false).key(), ctx.today.nextWeekday (0, false).key(), "" }, "Block", [this] (juce::StringArray v)
        {
            const auto from = Date::fromKey (v[0]), to = Date::fromKey (v[1]);
            if (from.year < 2000 || to.year < 2000) { ctx.say ("Use dates like 2026-12-20"); return; }
            const int n = addBlock (ctx.church(), Block { {}, personId, from.key(), to.key(), v[2] });
            ctx.changed();
            ctx.say (n > 0 ? "Blocked. " + plural (n, "assignment") + " reopened." : juce::String ("Dates blocked"));
        });
    }

    void message()
    {
        auto& ch = ctx.church();
        for (auto& t : ch.threads)
            if (t.kind == "direct" && t.memberIds.contains (personId) && t.memberIds.contains (ctx.me()))
            {
                ctx.go (Route::Messages, t.id);
                return;
            }
        Thread t;
        t.id = ch.makeId ("th");
        t.kind = "direct";
        t.title = ch.personName (personId);
        t.memberIds = { personId, ctx.me() };
        ch.threads.add (t);
        ctx.changed();
        ctx.go (Route::Messages, t.id);
    }

    juce::String personId;
    int tab = 0;
};

std::unique_ptr<Page> makeTeams (AppContext& c)                                       { return std::make_unique<TeamsPage> (c); }
std::unique_ptr<Page> makeTeamWorkspace (AppContext& c, const juce::String& id, int t) { return std::make_unique<TeamWorkspacePage> (c, id, t); }
std::unique_ptr<Page> makePeople (AppContext& c)                                      { return std::make_unique<PeoplePage> (c); }
std::unique_ptr<Page> makePersonProfile (AppContext& c, const juce::String& id)       { return std::make_unique<PersonProfilePage> (c, id); }
} // namespace hmd
