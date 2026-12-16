#include "PageList.h"

namespace hmd
{
using namespace ui;

// ===========================================================================
// Messages
// ===========================================================================
class MessagesPage : public Page
{
public:
    MessagesPage (AppContext& c, const juce::String& id) : Page (c), selected (id)
    {
        styleEditor (composer, "Write a message…"_u, true);
        composer.setReturnKeyStartsNewLine (false);
        composer.onReturnKey = [this] { send(); };
        auto list = visibleThreads();
        if (selected.isEmpty() && ! list.isEmpty())
            selected = list[0]->id;
        markRead();
    }

    juce::String title() const override { return "Messages"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int listW = 380;
        const int H = juce::jmax (c.height(), 600);
        c.fill (Rectangle<int> (0, 0, listW, H), bg);
        c.vline (listW, 0, H, line);
        heading (c, "Messages", 24, 24, listW - 140, 32.0f);
        c.button ({ listW - 100, 26, 80, 38 }, "New", BtnStyle::Primary, [this] { newThread(); }, Icon::Plus);
        int fx = 24;
        for (int i = 0; i < 3; ++i)
        {
            const char* names[] = { "All", "Teams", "Direct" };
            const int w = Canvas::buttonWidth (names[i]) - 10;
            c.button ({ fx, 82, w, 32 }, names[i], filter == i ? BtnStyle::ChipOn : BtnStyle::Chip, [this, i] { filter = i; refresh(); });
            fx += w + 8;
        }

        int y = 130;
        for (auto* t : visibleThreads())
        {
            if (filter == 1 && t->kind == "direct") continue;
            if (filter == 2 && t->kind != "direct") continue;
            Rectangle<int> row (0, y, listW, 92);
            const bool sel = t->id == selected;
            if (sel) { c.fill (row, greenSoft); c.fill (Rectangle<int> (0, y, 3, 92), green); }
            c.hline (y, 0, listW);
            const bool unread = ! t->readBy.contains (ctx.me()) && ! t->messages.isEmpty();
            juce::String initials;
            for (auto& w : juce::StringArray::fromTokens (t->title, " ", "")) if (initials.length() < 2 && w.isNotEmpty() && juce::CharacterFunctions::isLetter (w[0])) initials << w.substring (0, 1);
            c.fill (juce::Rectangle<float> (20.0f, (float) y + 16.0f, 40.0f, 40.0f), t->kind == "direct" ? sunken : green, 10.0f);
            c.text (initials.toUpperCase(), { 20, y + 16, 40, 40 }, sans (14.0f, Weight::Bold), t->kind == "direct" ? inkSoft : juce::Colours::white, juce::Justification::centred);
            c.text (t->title, { 74, y + 12, listW - 160, 22 }, sans (15.5f, unread ? Weight::Bold : Weight::Semibold), ink);
            if (! t->messages.isEmpty())
            {
                const auto& m = t->messages.getReference (t->messages.size() - 1);
                const auto when = juce::Time::fromISO8601 (m.sentAt);
                const auto d = Date { when.getYear(), when.getMonth() + 1, when.getDayOfMonth() };
                c.text (d == ctx.today ? when.formatted ("%H:%M") : d.monthShort() + " " + juce::String (d.day), { listW - 90, y + 12, 70, 22 }, sans (13.0f), muted, juce::Justification::centredRight);
                c.text (ch.personName (m.authorId).upToFirstOccurrenceOf (" ", false, false) + ": " + m.text, { 74, y + 34, listW - 100, 20 }, sans (14.0f), muted);
            }
            c.badge (74, y + 70, t->kind == "direct" ? Tone::Draft : Tone::Ok, t->kind == "direct" ? juce::String ("Direct") : "Team · "_u + juce::String (t->memberIds.size()));
            if (unread)
                c.fill (juce::Rectangle<float> ((float) listW - 26.0f, (float) y + 62.0f, 10.0f, 10.0f), green, 5.0f);
            const auto tid = t->id;
            c.hit (row, t->title + (unread ? ", unread" : ""), [this, tid] { selected = tid; markRead(); refresh(); });
            y += 92;
        }

        // Conversation
        auto* t = ch.thread (selected);
        const int x = listW, w = c.width() - listW;
        if (t == nullptr)
        {
            c.text ("Choose a conversation.", { x + 32, 40, w - 64, 30 }, sans (17.0f), muted);
            c.setContentHeight (juce::jmax (y + 20, c.height()));
            return;
        }
        c.fill (Rectangle<int> (x + 1, 0, w, 84), bg);
        c.hline (84, x, x + w, line);
        c.text (t->title, { x + 32, 16, w - 260, 30 }, serif (23.0f, false), ink);
        juce::String sub = plural (t->memberIds.size(), "person", "people");
        if (auto* s = ch.service (t->serviceId)) sub << " · linked to "_u << s->title << ", " << s->day().pretty();
        c.text (sub, { x + 32, 46, w - 260, 22 }, sans (14.5f), muted);
        if (t->serviceId.isNotEmpty())
        {
            const auto sid = t->serviceId;
            c.button ({ x + w - 150, 22, 120, 40 }, "View plan", BtnStyle::Secondary, [this, sid] { ctx.go (Route::ServicePlan, sid); });
        }

        const int composerH = 150;
        int my = 108;
        const int maxBubble = juce::jmin (620, w - 200);
        juce::String lastDay;
        for (auto& m : t->messages)
        {
            const auto when = juce::Time::fromISO8601 (m.sentAt);
            const auto d = Date { when.getYear(), when.getMonth() + 1, when.getDayOfMonth() };
            if (d.key() != lastDay)
            {
                lastDay = d.key();
                c.text (d == ctx.today ? juce::String ("Today") : d.pretty(), { x, my, w, 20 }, sans (13.0f), muted, juce::Justification::centred);
                my += 32;
            }
            const bool mine = m.authorId == ctx.me();
            const auto font = sans (16.0f);
            const int tw = juce::jmin (maxBubble - 28, Canvas::measure (m.text, font) + 4);
            const int th = Canvas::paragraphHeight (m.text, tw, font);
            const int bw = tw + 28, bh = th + 22;
            const int bx = mine ? x + w - 32 - 48 - bw : x + 32 + 48;
            auto* author = ch.person (m.authorId);
            c.avatar ({ (float) (mine ? x + w - 32 - 38 : x + 32), (float) my + 22.0f, 38.0f, 38.0f }, author ? author->initials() : juce::String ("?"),
                      mine ? green : sunken, mine ? juce::Colours::white : inkSoft);
            c.text ((mine ? juce::String ("You") : ch.personName (m.authorId)) + " · "_u + when.formatted ("%H:%M"),
                    { bx, my, bw, 18 }, sans (13.0f, Weight::Semibold), muted, mine ? juce::Justification::centredRight : juce::Justification::centredLeft);
            Rectangle<int> bubble (bx, my + 22, bw, bh);
            c.fill (bubble.toFloat(), mine ? green : surface, 12.0f);
            if (! mine) c.outline (bubble.toFloat(), line, 12.0f);
            c.paragraph (m.text, bx + 14, my + 33, tw, font, mine ? juce::Colours::white : ink);
            my = bubble.getBottom() + 18;
        }

        // Composer sits at the bottom of the visible page.
        const int cy = juce::jmax (my + 20, c.height() - composerH);
        c.fill (Rectangle<int> (x + 1, cy, w, composerH), surface);
        c.hline (cy, x, x + w, line);
        int recipients = t->memberIds.size() - (t->memberIds.contains (ctx.me()) ? 1 : 0);
        int byText = 0;
        for (auto& id : t->memberIds) if (auto* p = ch.person (id); p != nullptr && p->notifyByText && id != ctx.me()) ++byText;
        c.text ("TO", { x + 32, cy + 14, 30, 24 }, sans (12.0f, Weight::Bold), muted);
        c.fill (juce::Rectangle<float> ((float) x + 62.0f, (float) cy + 12.0f, (float) Canvas::measure (t->title, sans (13.5f, Weight::Semibold)) + 80.0f, 28.0f), greenSoft, 14.0f);
        c.text (t->title + " · "_u + plural (recipients, "person", "people"), { x + 74, cy + 12, w - 200, 28 }, sans (13.5f, Weight::Semibold), greenDark);
        c.text (byText > 0 ? plural (byText, "person", "people") + " also get it by text" : juce::String(), { x + w - 330, cy + 12, 300, 28 }, sans (13.0f), muted, juce::Justification::centredRight);
        c.place (composer, { x + 32, cy + 52, w - 64 - 130, 74 });
        c.button ({ x + w - 32 - 116, cy + 52, 116, 74 }, "Send", BtnStyle::Primary, [this] { send(); }, Icon::None, true, "Send message");
        c.setContentHeight (juce::jmax (y + 20, cy + composerH));
    }

private:
    juce::Array<const Thread*> visibleThreads() const
    {
        juce::Array<const Thread*> out;
        for (auto& t : ctx.church().threads)
            if (t.memberIds.contains (ctx.me()) || ctx.isLeader())
                out.add (&t);
        std::sort (out.begin(), out.end(), [] (const Thread* a, const Thread* b)
        {
            const auto la = a->messages.isEmpty() ? juce::String() : a->messages.getLast().sentAt;
            const auto lb = b->messages.isEmpty() ? juce::String() : b->messages.getLast().sentAt;
            return la.compare (lb) > 0;
        });
        return out;
    }

    void markRead()
    {
        if (auto* t = ctx.church().thread (selected); t != nullptr && ! t->readBy.contains (ctx.me()))
        {
            t->readBy.add (ctx.me());
            ctx.store.save();
        }
    }

    void send()
    {
        const auto text = composer.getText().trim();
        auto* t = ctx.church().thread (selected);
        if (text.isEmpty() || t == nullptr)
            return;
        t->messages.add ({ ctx.me(), text, nowIso() });
        t->readBy = { ctx.me() };
        composer.clear();
        ctx.changed();
    }

    void newThread()
    {
        auto& ch = ctx.church();
        juce::StringArray items;
        juce::StringArray keys;
        for (auto& t : ch.teams) { items.add ("Team · "_u + t.name); keys.add ("t:" + t.id); }
        items.add ("Everyone");
        keys.add ("all");
        for (auto& p : ch.people) if (p.id != ctx.me()) { items.add (p.name); keys.add ("p:" + p.id); }
        choose (items, [this, keys, items] (int i)
        {
            auto& ch2 = ctx.church();
            Thread t;
            t.id = ch2.makeId ("th");
            const auto k = keys[i];
            if (k.startsWith ("t:"))
            {
                t.kind = "team";
                t.teamId = k.substring (2);
                t.title = ch2.teamName (t.teamId);
                for (auto* p : ch2.membersOfTeam (t.teamId)) t.memberIds.add (p->id);
            }
            else if (k == "all")
            {
                t.kind = "all";
                t.title = "All volunteers";
                for (auto& p : ch2.people) t.memberIds.add (p.id);
            }
            else
            {
                t.kind = "direct";
                t.title = items[i];
                t.memberIds.add (k.substring (2));
            }
            t.memberIds.addIfNotAlreadyThere (ctx.me());
            ch2.threads.add (t);
            selected = t.id;
            ctx.changed();
            composer.grabKeyboardFocus();
        });
    }

    juce::String selected;
    int filter = 0;
    juce::TextEditor composer;
};

// ===========================================================================
// Reports
// ===========================================================================
class ReportsPage : public Page
{
public:
    explicit ReportsPage (AppContext& c) : Page (c) {}
    juce::String title() const override { return "Reports"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int W = c.width() - pad * 2;
        int y = 28;
        heading (c, "Reports", pad, y, W, 42.0f);
        const int eb = Canvas::buttonWidth ("Export CSV", Icon::Download);
        c.button ({ pad + W - eb, y + 6, eb, 42 }, "Export CSV", BtnStyle::Secondary, [this] { exportCsv(); }, Icon::Download);
        y += 70;
        tabs (c, pad, y, W, { "Coverage", "Serving frequency" }, tab, [this] (int i) { tab = i; refresh(); });
        y += 64;

        const int ranges[] = { 28, 84, 182 };
        const char* rangeNames[] = { "Last 4 weeks", "Last 12 weeks", "Last 6 months" };
        eyebrow (c, "Dates", pad, y + 12, 60);
        segmented (c, pad + 60, y, { rangeNames[0], rangeNames[1], rangeNames[2] }, range, [this] (int i) { range = i; refresh(); });
        y += 58;
        const auto from = ctx.today.plusDays (-ranges[range]);
        const auto to = ctx.today.plusDays (7);
        c.text (from.pretty() + " – "_u + to.pretty() + (ctx.campus.isNotEmpty() ? " · "_u + ctx.campus : juce::String (" · all campuses"_u)), { pad, y, W, 22 }, sans (15.0f), muted);
        y += 40;

        if (tab == 0)
        {
            auto rows = coverageReport (ch, from, to, ctx.campus);
            auto total = coverageTotal (rows);
            const int sw = (W - 3 * 16) / 4;
            auto [openSound, soundTotal] = openCount (ch, "pr_sound", from, to);
            juce::String worstTeam;
            double worst = 2.0;
            for (auto& r : rows) if (r.coverage() < worst) { worst = r.coverage(); worstTeam = ch.teamName (r.teamId); }
            struct K { juce::String label, value, sub; };
            std::vector<K> kpis {
                { "Positions filled", juce::String (juce::roundToInt (total.coverage() * 100)) + "%", juce::String (total.filled) + " of " + juce::String (total.required) },
                { "Filled a week ahead", total.filled > 0 ? juce::String (juce::roundToInt (100.0 * (total.filled - total.lateFills) / total.filled)) + "%" : juce::String ("–"_u), "Requests sent 7+ days before" },
                { "Declines", juce::String (total.declines), total.required > 0 ? juce::String (juce::roundToInt (100.0 * total.declines / total.required)) + "% of requests" : juce::String() },
                { "Lowest coverage", worstTeam.isNotEmpty() ? juce::String (juce::roundToInt (worst * 100)) + "%" : juce::String ("–"_u), worstTeam } };
            for (int i = 0; i < 4; ++i)
            {
                Rectangle<int> card (pad + i * (sw + 16), y, sw, 112);
                c.card (card);
                eyebrow (c, kpis[(size_t) i].label, card.getX() + 18, y + 16, sw - 36);
                c.text (kpis[(size_t) i].value, { card.getX() + 18, y + 36, sw - 36, 40 }, serif (32.0f), ink);
                c.text (kpis[(size_t) i].sub, { card.getX() + 18, y + 80, sw - 36, 20 }, sans (14.0f), muted);
            }
            y += 132;
            if (soundTotal > 0 && openSound > 0)
            {
                c.paragraph ("Sound engineer was left open on " + juce::String (openSound) + " of the last " + juce::String (soundTotal)
                             + " services that needed one. Two trainees on Production could cover with a lead nearby.", pad, y, W, sans (17.0f), ink);
                y += 56;
            }

            const int c1 = pad + 20, cw = (W - 480) / 5;
            Rectangle<int> table (pad, y, W, 0);
            c.fill (Rectangle<int> (pad, y, W, 40), surface2);
            const char* heads[] = { "SERVICES", "REQUIRED", "FILLED", "LATE FILLS", "DECLINES" };
            c.text ("TEAM", { c1, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
            for (int i = 0; i < 5; ++i)
                c.text (heads[i], { pad + 220 + i * cw, y, cw - 10, 40 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
            c.text ("COVERAGE", { pad + W - 230, y, 210, 40 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
            y += 40;
            auto drawRow = [&] (const CoverageRow& r, const juce::String& name, bool bold)
            {
                c.fill (Rectangle<int> (pad, y, W, 52), bold ? surface2 : surface);
                c.hline (y, pad, pad + W);
                const auto f = sans (15.5f, bold ? Weight::Bold : Weight::Regular);
                c.text (name, { c1, y, 200, 52 }, sans (15.5f, Weight::Semibold), ink);
                const int vals[] = { r.services, r.required, r.filled, r.lateFills, r.declines };
                for (int i = 0; i < 5; ++i)
                    c.text (juce::String (vals[i]), { pad + 220 + i * cw, y, cw - 10, 52 }, f, inkSoft, juce::Justification::centredRight);
                const float cov = (float) r.coverage();
                c.progress ({ (float) pad + W - 200.0f, (float) y + 23.0f, 110.0f, 7.0f }, cov, cov < 0.95f ? juce::Colour (0xFFB7791F) : green);
                c.text (juce::String (juce::roundToInt (cov * 100)) + "%", { pad + W - 80, y, 60, 52 }, sans (15.5f, Weight::Bold), ink, juce::Justification::centredRight);
                y += 52;
            };
            for (auto& r : rows) drawRow (r, ch.teamName (r.teamId), false);
            drawRow (total, "Total", true);
            table.setHeight (y - table.getY());
            c.outline (table.toFloat(), line, 12.0f);
            c.text ("Bars under 95% are amber. Every value is also printed as a number.", { pad, y + 12, W, 22 }, sans (14.0f), muted);
            y += 50;
        }
        else
        {
            auto rows = servingFrequency (ch, from, ctx.today);
            Rectangle<int> table (pad, y, W, 0);
            c.fill (Rectangle<int> (pad, y, W, 40), surface2);
            c.text ("PERSON", { pad + 20, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
            c.text ("TEAMS", { pad + 320, y, 200, 40 }, sans (12.0f, Weight::Bold), muted);
            c.text ("SERVED", { pad + W - 420, y, 100, 40 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
            c.text ("DECLINED", { pad + W - 300, y, 100, 40 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
            c.text ("PER MONTH", { pad + W - 160, y, 140, 40 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
            y += 40;
            const double months = ranges[range] / 30.0;
            for (auto& r : rows)
            {
                auto* p = ch.person (r.personId);
                c.fill (Rectangle<int> (pad, y, W, 52), surface);
                c.hline (y, pad, pad + W);
                c.text (p->name, { pad + 20, y, 280, 52 }, sans (15.5f, Weight::Semibold), ink);
                juce::StringArray tn;
                for (auto& t : ch.teamsOfPerson (p->id)) tn.add (ch.teamName (t));
                c.text (tn.joinIntoString (", "), { pad + 320, y, W - 760, 52 }, sans (15.0f), inkSoft);
                c.text (juce::String (r.served), { pad + W - 420, y, 100, 52 }, sans (15.5f), ink, juce::Justification::centredRight);
                c.text (juce::String (r.declined), { pad + W - 300, y, 100, 52 }, sans (15.5f), inkSoft, juce::Justification::centredRight);
                const double perMonth = r.served / months;
                const bool over = perMonth > p->maxPerMonth + 0.5;
                c.text (juce::String (perMonth, 1) + (over ? " · over limit"_u : juce::String()), { pad + W - 260, y, 240, 52 },
                        sans (15.5f, over ? Weight::Bold : Weight::Regular), over ? amberText : inkSoft, juce::Justification::centredRight);
                const auto pid = r.personId;
                c.hit ({ pad, y, W, 52 }, p->name, [this, pid] { ctx.go (Route::PersonProfile, pid); });
                y += 52;
            }
            table.setHeight (y - table.getY());
            c.outline (table.toFloat(), line, 12.0f);
            y += 30;
        }
        c.setContentHeight (y + 30);
    }

private:
    void exportCsv()
    {
        const int ranges[] = { 28, 84, 182 };
        const auto from = ctx.today.plusDays (-ranges[range]);
        chooser = std::make_unique<juce::FileChooser> ("Export report", juce::File::getSpecialLocation (juce::File::userDocumentsDirectory)
                                                           .getChildFile (tab == 0 ? "coverage.csv" : "serving-frequency.csv"), "*.csv");
        chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting, [this, from] (const juce::FileChooser& fc)
        {
            auto f = fc.getResult();
            if (f == juce::File()) return;
            auto& ch = ctx.church();
            auto esc = [] (const juce::String& s) { return "\"" + s.replace ("\"", "\"\"") + "\""; };
            juce::String csv;
            if (tab == 0)
            {
                csv << "Team,Services,Required,Filled,Late fills,Declines,Coverage\n";
                for (auto& r : coverageReport (ch, from, ctx.today.plusDays (7), ctx.campus))
                    csv << esc (ch.teamName (r.teamId)) << "," << r.services << "," << r.required << "," << r.filled << "," << r.lateFills << "," << r.declines
                        << "," << juce::String (r.coverage() * 100.0, 1) << "%\n";
            }
            else
            {
                csv << "Person,Served,Declined\n";
                for (auto& r : servingFrequency (ch, from, ctx.today))
                    csv << esc (ch.personName (r.personId)) << "," << r.served << "," << r.declined << "\n";
            }
            if (f.replaceWithText (csv)) ctx.say ("Saved " + f.getFileName());
            else                         ctx.say ("Couldn't save the file");
        });
    }

    int tab = 0, range = 1;
    std::unique_ptr<juce::FileChooser> chooser;
};

// ===========================================================================
// Settings
// ===========================================================================
class SettingsPage : public Page
{
public:
    SettingsPage (AppContext& c, int s) : Page (c), section (juce::jmax (0, s))
    {
        monitoring.setButtonText ("Hear my input through the computer");
        monitoring.setToggleState (c.church().settings.softwareMonitoring, juce::dontSendNotification);
        monitoring.onClick = [this]
        {
            ctx.church().settings.softwareMonitoring = monitoring.getToggleState();
            ctx.audio.setSoftwareMonitoring (monitoring.getToggleState());
            ctx.changed();
        };
    }

    juce::String title() const override { return "Settings"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int listW = 320;
        const int H = juce::jmax (c.height(), 700);
        c.vline (listW, 0, H, line);
        heading (c, "Settings", 24, 24, listW - 48, 32.0f);
        c.text (ch.name, { 24, 68, listW - 48, 22 }, sans (15.0f), muted);
        const char* names[] = { "Church", "Permissions", "Audio", "Data", "About" };
        const char* subs[] = { "Name and campuses", "Who can see and change what", "Devices, latency, monitoring", "Save, export, import", "Version and licences" };
        int y = 106;
        for (int i = 0; i < 5; ++i)
        {
            Rectangle<int> row (0, y, listW, 66);
            if (i == section) { c.fill (row, greenSoft); c.fill (Rectangle<int> (0, y, 3, 66), green); }
            c.hline (y, 0, listW);
            c.text (names[i], { 24, y + 11, listW - 48, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text (subs[i], { 24, y + 34, listW - 48, 20 }, sans (14.0f), muted);
            c.hit (row, names[i], [this, i] { section = i; refresh(); });
            y += 66;
        }

        const int x = listW + 36, W = c.width() - x - 36;
        int ry = 28;
        if (section == 0)      ry = renderChurch (c, x, ry, W);
        else if (section == 1) ry = renderPermissions (c, x, ry, W);
        else if (section == 2) ry = renderAudio (c, x, ry, W);
        else if (section == 3) ry = renderData (c, x, ry, W);
        else                   ry = renderAbout (c, x, ry, W);
        c.setContentHeight (juce::jmax (y, ry) + 40);
    }

private:
    int renderChurch (Canvas& c, int x, int y, int W)
    {
        auto& ch = ctx.church();
        sectionTitle (c, "Church", x, y, W, 26.0f);
        y += 56;
        Rectangle<int> card (x, y, juce::jmin (W, 760), 80 + ch.campuses.size() * 52 + 60);
        c.card (card);
        c.text ("Name", { x + 22, y + 18, 160, 24 }, sans (15.0f), muted);
        c.text (ch.name, { x + 180, y + 18, card.getWidth() - 300, 24 }, sans (17.0f, Weight::Semibold), ink);
        c.button ({ card.getRight() - 100, y + 12, 80, 36 }, "Rename", BtnStyle::Secondary, [this]
        {
            askText ("Church name", {}, { "Name" }, { ctx.church().name }, "Save", [this] (juce::StringArray v)
            {
                if (v[0].isNotEmpty()) { ctx.church().name = v[0]; ctx.changed(); }
            });
        });
        int cy = y + 64;
        c.hline (cy, x, card.getRight());
        c.text ("CAMPUSES", { x + 22, cy + 12, 200, 20 }, sans (12.0f, Weight::Bold), muted);
        cy += 40;
        for (auto& campus : ch.campuses)
        {
            c.text (campus, { x + 22, cy, 400, 52 }, sans (16.0f), ink);
            int count = 0;
            for (auto& s : ch.services) if (s.campus == campus && s.day() >= ctx.today) ++count;
            c.text (plural (count, "upcoming plan"), { x + 300, cy, 200, 52 }, sans (14.5f), muted);
            if (ch.campuses.size() > 1 && count == 0)
                c.button ({ card.getRight() - 100, cy + 8, 80, 36 }, "Remove", BtnStyle::Ghost, [this, campus]
                {
                    ctx.church().campuses.removeString (campus);
                    ctx.changed();
                });
            cy += 52;
        }
        c.button ({ x + 16, cy + 6, 160, 40 }, "Add campus", BtnStyle::Secondary, [this]
        {
            askText ("Add campus", {}, { "Campus name" }, { "" }, "Add", [this] (juce::StringArray v)
            {
                if (v[0].isNotEmpty()) { ctx.church().campuses.addIfNotAlreadyThere (v[0]); ctx.changed(); }
            });
        }, Icon::Plus);
        return card.getBottom();
    }

    int renderPermissions (Canvas& c, int x, int y, int W)
    {
        sectionTitle (c, "Permissions", x, y, W, 26.0f);
        c.paragraph ("Each person has one role. Change someone's role from their profile (People › person › Serving › Edit). "_u
                     "Sensitive fields only show for the roles marked here.", x, y + 44, juce::jmin (W, 820), sans (16.0f), muted);
        y += 110;
        struct Row { const char* what; const char* cells[4]; };
        const Row rows[] = {
            { "Create and publish service plans", { "Yes", "Yes", "No", "No" } },
            { "Schedule people on any team", { "Yes", "Yes", "Own team", "No" } },
            { "Edit songs, charts and arrangements", { "Yes", "No", "Worship", "No" } },
            { "Message whole teams", { "Yes", "Yes", "Own team", "No" } },
            { "See background checks and emergency contacts", { "Yes", "No", "Kids only", "No" } },
            { "Record in Studio and replace stems", { "Yes", "No", "Yes", "Own takes" } },
            { "See reports", { "Yes", "Yes", "Own team", "No" } },
            { "Change church settings", { "Yes", "No", "No", "No" } },
        };
        const int colW = 120;
        Rectangle<int> card (x, y, juce::jmin (W, 1000), 44 + 8 * 52);
        const int firstW = card.getWidth() - colW * 4;
        c.card (card);
        c.fill (Rectangle<int> (x + 1, y + 1, card.getWidth() - 2, 43), surface2, 11.0f);
        c.text ("CAPABILITY", { x + 22, y, firstW, 44 }, sans (12.0f, Weight::Bold), muted);
        const char* roles[] = { "ADMIN", "SCHEDULER", "TEAM LEAD", "VOLUNTEER" };
        for (int i = 0; i < 4; ++i)
            c.text (roles[i], { x + firstW + i * colW, y, colW, 44 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centred);
        int ry = y + 44;
        for (auto& r : rows)
        {
            c.hline (ry, x, card.getRight());
            c.text (r.what, { x + 22, ry, firstW - 30, 52 }, sans (15.5f), ink);
            for (int i = 0; i < 4; ++i)
            {
                const juce::String v = r.cells[i];
                const bool yes = v == "Yes";
                const bool no = v == "No";
                c.text (yes ? juce::String (juce::CharPointer_UTF8 ("\xe2\x9c\x93 Yes")) : no ? juce::String (juce::CharPointer_UTF8 ("\xe2\x80\x94 No")) : v,
                        { x + firstW + i * colW, ry, colW, 52 }, sans (14.5f, yes ? Weight::Semibold : Weight::Regular), yes ? okText : no ? muted : inkSoft, juce::Justification::centred);
            }
            ry += 52;
        }
        return card.getBottom();
    }

    int renderAudio (Canvas& c, int x, int y, int W)
    {
        auto& ch = ctx.church();
        sectionTitle (c, "Audio", x, y, W, 26.0f);
        c.text (ctx.audio.deviceDescription(), { x, y + 44, W, 22 }, sans (15.5f), muted);
        y += 84;

        if (selector == nullptr)
            selector = std::make_unique<juce::AudioDeviceSelectorComponent> (ctx.audio.deviceManager(), 0, 2, 0, 2, false, false, false, false);
        const int sw = juce::jmin (W, 720);
        Rectangle<int> devCard (x, y, sw, 300);
        c.card (devCard);
        c.place (*selector, devCard.reduced (16));
        y = devCard.getBottom() + 20;

        Rectangle<int> lat (x, y, sw, 210);
        c.card (lat);
        c.text ("Latency", { x + 22, y + 18, 300, 26 }, sans (17.0f, Weight::Bold), ink);
        juce::String status = ch.settings.latencyCalibrated
                                  ? juce::String (juce::CharPointer_UTF8 ("\xe2\x9c\x93 Measured ")) + juce::String (ch.settings.latencyMs, 1) + " ms round trip on " + Date::fromKey (ch.settings.latencyCalibratedOn).pretty()
                                  : juce::String ("Not measured yet. Recordings may land behind the beat.");
        c.text (status, { x + 22, y + 50, sw - 44, 22 }, sans (15.5f, Weight::Semibold), ch.settings.latencyCalibrated ? okText : amberText);
        c.paragraph ("HarmonieMD plays a short test sound and listens for it, then moves every take earlier by that amount. "
                     "Put a mic near your speakers, or connect an output to an input with a cable.", x + 22, y + 80, sw - 44, sans (15.0f), muted);
        const bool running = ctx.audio.latencyTestRunning();
        c.button ({ x + 22, y + 146, 200, 42 }, running ? "Listening…"_u : juce::String ("Measure latency"), BtnStyle::Primary, [this] { measure(); }, Icon::None,
                  ! running && ctx.audio.hasInput() && ctx.audio.hasOutput());
        if (! ctx.audio.hasInput())
            c.text ("Choose an input above first.", { x + 236, y + 146, 300, 42 }, sans (14.5f), muted);
        y = lat.getBottom() + 20;

        Rectangle<int> mon (x, y, sw, 150);
        c.card (mon);
        c.text ("Monitoring", { x + 22, y + 18, 300, 26 }, sans (17.0f, Weight::Bold), ink);
        c.paragraph ("For zero delay, listen through your audio interface's direct monitor and leave this off. "
                     "Listening through the computer always adds some delay.", x + 22, y + 50, sw - 44, sans (15.0f), muted);
        c.place (monitoring, { x + 22, y + 100, sw - 44, 36 });
        return mon.getBottom();
    }

    int renderData (Canvas& c, int x, int y, int W)
    {
        sectionTitle (c, "Data", x, y, W, 26.0f);
        y += 56;
        const int sw = juce::jmin (W, 760);
        Rectangle<int> card (x, y, sw, 250);
        c.card (card);
        c.text ("Saved automatically to", { x + 22, y + 18, sw - 44, 22 }, sans (15.0f), muted);
        c.text (ctx.store.getFile().getFullPathName(), { x + 22, y + 42, sw - 44, 22 }, sans (15.5f, Weight::Semibold), ink);
        c.paragraph ("Everything stays on this computer. To use the same church on another computer, export the file and import it there.",
                     x + 22, y + 76, sw - 44, sans (15.0f), muted);
        int bx = x + 22;
        for (auto [label, kind] : std::initializer_list<std::pair<const char*, int>> { { "Export…", 0 }, { "Import…", 1 }, { "Show file", 2 } })
        {
            const int w = Canvas::buttonWidth (juce::String::fromUTF8 (label));
            c.button ({ bx, y + 140, w, 42 }, juce::String::fromUTF8 (label), BtnStyle::Secondary, [this, kind] { dataAction (kind); });
            bx += w + 10;
        }
        y = card.getBottom() + 20;
        Rectangle<int> reset (x, y, sw, 150);
        c.card (reset, surface, juce::Colour (0xFFE3B8B1));
        c.text ("Start over", { x + 22, y + 18, sw - 44, 26 }, sans (17.0f, Weight::Bold), redText);
        c.text ("Replaces everything in this church file. Export first if you want to keep it.", { x + 22, y + 48, sw - 44, 22 }, sans (15.0f), muted);
        c.button ({ x + 22, y + 88, 230, 42 }, "Load the example church", BtnStyle::Danger, [this]
        {
            confirm ("Replace with the example church?", "Your current data will be replaced.", "Replace", [this] { ctx.store.replace (makeExampleChurch (ctx.today)); ctx.go (Route::Today); });
        });
        c.button ({ x + 264, y + 88, 200, 42 }, "Start a new church", BtnStyle::Danger, [this]
        {
            confirm ("Start a new church?", "Your current data will be replaced.", "Start over", [this] { ctx.store.replace ({}); ctx.go (Route::Welcome); });
        });
        return reset.getBottom();
    }

    int renderAbout (Canvas& c, int x, int y, int W)
    {
        sectionTitle (c, "About HarmonieMD", x, y, W, 26.0f);
        y += 56;
        const int tw = juce::jmin (W, 760);
        y += c.paragraph ("HarmonieMD " + juce::String (JUCE_APPLICATION_VERSION_STRING) + "\nby Amanorsac Studio", x, y, tw, sans (17.0f, Weight::Bold), ink) + 10;
        y += c.paragraph ("Licence: not activated on this device yet.", x, y, tw, sans (16.0f), inkSoft) + 14;

        auto link = [] (const char* url) { return [url] { juce::URL (url).launchInDefaultBrowser(); }; };
        c.button ({ x, y, 120, 40 }, "Legal", BtnStyle::Secondary, link ("https://amanorsac.studio/legal"));
        c.button ({ x + 130, y, 120, 40 }, "Privacy", BtnStyle::Secondary, link ("https://amanorsac.studio/privacy"));
        c.button ({ x + 260, y, 220, 40 }, "hello@amanorsac.studio", BtnStyle::Secondary, link ("mailto:hello@amanorsac.studio"));
        y += 58;

        const juce::String notices =
            "Third-party notices\n\n"
            "JUCE " + juce::SystemStats::getJUCEVersion().fromFirstOccurrenceOf ("v", false, false) + " by Raw Material Software, under the AGPLv3 or a commercial licence.\n\n"
            "Inter by Rasmus Andersson, under the SIL Open Font License 1.1.\n\n"
            "ONNX Runtime by Microsoft, under the MIT License. Basic Pitch model by Spotify, under the Apache License 2.0. Vocal separation models from the Ultimate Vocal Remover project, downloaded on first use.\n\n"
            "Practice audio is generated from each song's chord chart until real stems are recorded in Studio. "
            "The example church, its people and its songs are made up.";
        const int h = c.paragraph (notices, x, y, tw, sans (15.0f), inkSoft);
        return y + h;
    }

    void measure()
    {
        const bool started = ctx.audio.startLatencyTest ([this, safe = juce::Component::SafePointer<SettingsPage> (this), &ctx = ctx] (latency::Result r)
        {
            if (r.ok)
            {
                ctx.church().settings.latencyMs = r.ms;
                ctx.church().settings.latencyCalibrated = true;
                ctx.church().settings.latencyCalibratedOn = ctx.today.key();
                ctx.audio.setLatencyMs (r.ms);
                ctx.changed();
                ctx.say ("Measured " + juce::String (r.ms, 1) + " ms. " + r.message);
            }
            else
                ctx.say (r.message);
            if (safe) safe->refresh();
        });
        if (! started)
            ctx.say ("Choose an input and an output first");
        refresh();
    }

    void dataAction (int kind)
    {
        if (kind == 2)
        {
            ctx.store.getFile().revealToUser();
            return;
        }
        if (kind == 0)
        {
            chooser = std::make_unique<juce::FileChooser> ("Export church", juce::File::getSpecialLocation (juce::File::userDocumentsDirectory)
                                                               .getChildFile (juce::File::createLegalFileName (ctx.church().name) + ".json"), "*.json");
            chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting, [this] (const juce::FileChooser& fc)
            {
                auto f = fc.getResult();
                if (f != juce::File())
                    ctx.say (ctx.store.exportTo (f) ? "Exported " + f.getFileName() : juce::String ("Couldn't export"));
            });
            return;
        }
        chooser = std::make_unique<juce::FileChooser> ("Import church", juce::File(), "*.json");
        chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this] (const juce::FileChooser& fc)
        {
            auto f = fc.getResult();
            if (! f.existsAsFile()) return;
            juce::String error;
            if (ctx.store.importFrom (f, error)) ctx.say ("Imported " + ctx.church().name);
            else                                 ctx.say (error);
        });
    }

    int section = 0;
    std::unique_ptr<juce::AudioDeviceSelectorComponent> selector;
    juce::ToggleButton monitoring;
    std::unique_ptr<juce::FileChooser> chooser;
};

std::unique_ptr<Page> makeMessages (AppContext& c, const juce::String& id) { return std::make_unique<MessagesPage> (c, id); }
std::unique_ptr<Page> makeReports (AppContext& c)                          { return std::make_unique<ReportsPage> (c); }
std::unique_ptr<Page> makeSettings (AppContext& c, int s)                  { return std::make_unique<SettingsPage> (c, s); }
} // namespace hmd
