#include "PageList.h"

namespace hmd
{
using namespace ui;

namespace
{
    int parseLength (const juce::String& text)
    {
        auto t = text.trim();
        if (t.containsChar (':'))
            return t.upToFirstOccurrenceOf (":", false, false).getIntValue() * 60 + t.fromFirstOccurrenceOf (":", false, false).getIntValue();
        return (int) std::round (t.getDoubleValue() * 60.0);
    }

    Thread& threadFor (Church& ch, const Service& s, const juce::String& teamId)
    {
        for (auto& t : ch.threads)
            if (t.teamId == teamId && t.serviceId == s.id)
                return t;
        Thread t;
        t.id = ch.makeId ("th");
        t.kind = "team";
        t.teamId = teamId;
        t.serviceId = s.id;
        t.title = ch.teamName (teamId) + " · "_u + s.day().pretty();
        for (auto* p : ch.membersOfTeam (teamId))
            t.memberIds.add (p->id);
        ch.threads.add (t);
        return ch.threads.getReference (ch.threads.size() - 1);
    }
} // namespace

// ===========================================================================
// Service plan
// ===========================================================================
class ServicePlanPage : public Page
{
public:
    ServicePlanPage (AppContext& c, const juce::String& id, int initialTab) : Page (c), serviceId (id), tab (juce::jmax (0, initialTab)) {}

    juce::String title() const override
    {
        if (auto* s = ctx.church().service (serviceId)) return s->title + " · "_u + s->day().pretty();
        return "Service plan";
    }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        if (s == nullptr)
        {
            c.text ("This plan no longer exists.", { pad, 40, 600, 30 }, sans (18.0f), muted);
            c.button ({ pad, 90, 160, 42 }, "Back to Plans", BtnStyle::Secondary, [this] { ctx.go (Route::Plans); });
            return;
        }

        const int W = c.width() - pad * 2;
        int y = 24;
        c.button ({ pad - 8, y - 4, 70, 28 }, "Plans", BtnStyle::Link, [this] { ctx.go (Route::Plans); });
        c.text ("/  "_u + s->type, { pad + 64, y - 4, 300, 28 }, sans (15.0f), muted);
        y += 30;

        const int titleW = Canvas::measure (s->title, serif (38.0f));
        heading (c, s->title, pad, y, W, 38.0f);
        const auto pubLabel = s->published ? "Published" : "Draft";
        const int bw = Canvas::badgeWidth (pubLabel);
        c.badge (pad + titleW + 16, y + 24, s->published ? Tone::Ok : Tone::Draft, pubLabel);
        c.hit ({ pad + titleW + 16, y + 12, bw, 24 }, s->published ? "Unpublish plan" : "Publish plan", [this] { togglePublish(); }, false, 12.0f);

        // Right-side actions
        int ax = pad + W;
        const int nb = Canvas::buttonWidth ("Notify teams", Icon::Mail);
        ax -= nb;
        c.button ({ ax, y + 2, nb, 42 }, "Notify teams", BtnStyle::Primary, [this] { notifyTeams(); }, Icon::Mail);
        const int rb = Canvas::buttonWidth ("Run service", Icon::Play);
        ax -= rb + 10;
        c.button ({ ax, y + 2, rb, 42 }, "Run service", BtnStyle::Secondary, [this] { ctx.go (Route::RunView, serviceId, timeIndex); }, Icon::Play);
        ax -= 52;
        c.button ({ ax, y + 2, 42, 42 }, {}, BtnStyle::Secondary, [this] { moreMenu(); }, Icon::Edit, true, "More actions");
        if (s->times.size() > 1)
        {
            juce::StringArray times = s->times;
            int segW = 0;
            for (auto& t : times) segW += juce::jmax (44, Canvas::measure (t, sans (14.5f, Weight::Semibold)) + 26);
            ax -= segW + 14;
            segmented (c, ax, y + 5, times, timeIndex, [this] (int i) { timeIndex = i; refresh(); });
        }
        y += 52;

        juce::String sub = s->day().prettyLong() + " · "_u + s->times.joinIntoString (" & ") + " · "_u + s->campus;
        if (s->location.isNotEmpty()) sub << " · "_u << s->location;
        if (s->series.isNotEmpty())   sub << " · Series: "_u << s->series;
        c.text (sub, { pad, y, W, 24 }, sans (16.5f), muted);
        y += 40;

        tabs (c, pad, y, W, { "Order", "Teams", "Resources" }, tab, [this] (int i) { tab = i; refresh(); });
        y += 66;

        if (tab == 0)      y = renderOrder (c, *s, y, W);
        else if (tab == 1) y = renderTeams (c, *s, y, W);
        else               y = renderResources (c, *s, y, W);

        c.setContentHeight (y + 48);
    }

private:
    int renderOrder (Canvas& c, Service& s, int y, int W)
    {
        auto& ch = ctx.church();
        const bool side = W >= 1000;
        const int sideW = side ? 340 : 0;
        const int mainW = W - (side ? sideW + 24 : 0);
        const int start = minutesOf (s.times[juce::jlimit (0, s.times.size() - 1, timeIndex)]);
        const auto starts = itemStartTimes (s, start < 0 ? s.firstStartMin() : start);
        const int planned = plannedSeconds (s);

        c.text ("Runs " + clockText (start) + " – "_u + clockText (start + planned / 60) + " · "_u + juce::String (planned / 60) + " min",
                { pad, y, mainW - 380, 36 }, sans (16.0f), inkSoft);
        int bx = pad + mainW;
        for (auto [label, kind] : std::initializer_list<std::pair<const char*, int>> { { "Add header", 2 }, { "Add song", 1 }, { "Add item", 0 } })
        {
            const int w = Canvas::buttonWidth (label, Icon::Plus);
            bx -= w;
            c.button ({ bx, y - 2, w, 38 }, label, BtnStyle::Secondary, [this, kind] { addItem (kind); }, Icon::Plus);
            bx -= 8;
        }
        y += 50;

        Rectangle<int> sheet (pad, y, mainW, 0);
        int ry = y;
        c.fill (Rectangle<int> (pad, ry, mainW, 38), surface2);
        c.text ("TIME", { pad + 46, ry, 80, 38 }, sans (12.0f, Weight::Bold), muted);
        c.text ("ITEM", { pad + 120, ry, 200, 38 }, sans (12.0f, Weight::Bold), muted);
        c.text ("WHO", { pad + mainW - 420, ry, 140, 38 }, sans (12.0f, Weight::Bold), muted);
        c.text ("LENGTH", { pad + mainW - 230, ry, 80, 38 }, sans (12.0f, Weight::Bold), muted, juce::Justification::centredRight);
        ry += 38;

        for (int i = 0; i < s.order.size(); ++i)
        {
            const auto& item = s.order.getReference (i);
            const bool header = item.kind == OrderItem::Kind::Header;
            const int h = header ? 40 : (item.notes.isNotEmpty() ? 64 : 52);
            Rectangle<int> row (pad, ry, mainW, h);
            c.fill (row, header ? sunken : surface);
            c.hline (ry, pad, pad + mainW, header ? line : lineSoft);

            if (header)
            {
                c.text (item.title.toUpperCase(), { pad + 18, ry, mainW - 300, h }, sans (13.0f, Weight::Bold), inkSoft);
                c.text (clockText (starts[i]), { pad + mainW - 300, ry, 70, h }, sans (14.0f, Weight::Semibold), muted, juce::Justification::centredRight);
            }
            else
            {
                c.text (clockText (starts[i]), { pad + 46, ry, 70, h }, sans (15.0f), muted);
                int tx = pad + 120;
                const int tw = juce::jmin (Canvas::measure (item.title, sans (16.5f, Weight::Bold)), mainW - 640 + 80);
                const int titleY = item.notes.isNotEmpty() ? ry + 10 : ry;
                const int titleH = item.notes.isNotEmpty() ? 26 : h;
                c.text (item.title, { tx, titleY, (tw + 4), titleH }, sans (16.5f, Weight::Bold), ink);
                if (item.kind == OrderItem::Kind::Song)
                {
                    tx += (tw + 4) + 10;
                    c.keyChip (tx, titleY + titleH / 2, prettyChord (item.key));
                    const auto sid = item.songId;
                    c.hit ({ pad + 120, titleY, (tw + 4), titleH }, "Open song " + item.title, [this, sid] { ctx.go (Route::SongDetail, sid); }, false, 4.0f);
                }
                if (item.notes.isNotEmpty())
                    c.text (item.notes, { pad + 120, ry + 36, mainW - 560, 20 }, sans (14.0f), muted);
                c.text (item.who, { pad + mainW - 420, ry, 190, h }, sans (15.0f), inkSoft);
                c.text (lengthText (item.lengthSec), { pad + mainW - 230, ry, 80, h }, sans (15.5f), ink, juce::Justification::centredRight);
            }

            // Row tools
            int tx2 = pad + mainW - 140;
            const int ty = ry + h / 2 - 16;
            c.iconButton ({ tx2, ty, 32, 32 }, Icon::ChevronUp, "Move " + item.title + " up", [this, i] { move (i, -1); }, i > 0 ? muted : lineSoft);
            c.iconButton ({ tx2 + 32, ty, 32, 32 }, Icon::ChevronDown, "Move " + item.title + " down", [this, i] { move (i, 1); }, i < s.order.size() - 1 ? muted : lineSoft);
            c.iconButton ({ tx2 + 64, ty, 32, 32 }, Icon::Edit, "Edit " + item.title, [this, i] { editItem (i); }, muted);
            c.iconButton ({ tx2 + 96, ty, 32, 32 }, Icon::Trash, "Delete " + item.title, [this, i] { deleteItem (i); }, muted);
            ry += h;
        }
        sheet.setHeight (ry - y);
        c.outline (sheet.toFloat(), line, 12.0f);
        int bottom = ry;

        if (side)
        {
            Rectangle<int> panel (pad + mainW + 24, y - 50, sideW, 0);
            int py = panel.getY() + 22;
            const int px = panel.getX() + 22, pw = sideW - 44;
            sectionTitle (c, "Staffing", px, py, pw);
            const auto tot = totalReadiness (ch, s);
            c.text (juce::String (tot.confirmed) + " of " + juce::String (tot.required), { px, py + 4, pw, 26 }, sans (15.0f), muted, juce::Justification::centredRight);
            py += 46;
            for (auto& r : readiness (ch, s))
            {
                c.hline (py, px, px + pw);
                c.text (ch.teamName (r.teamId), { px, py, pw - 170, 44 }, sans (15.5f, Weight::Semibold), ink);
                c.text (juce::String (r.confirmed) + " / " + juce::String (r.required), { px + pw - 170, py, 60, 44 }, sans (15.0f), inkSoft);
                juce::String lab = "Ready"; Tone t = Tone::Ok;
                if (r.open > 0)          { lab = juce::String (r.open) + " open"; t = Tone::Open; }
                else if (r.declined > 0) { lab = juce::String (r.declined) + " declined"; t = Tone::Declined; }
                else if (r.pending > 0)  { lab = juce::String (r.pending) + " pending"; t = Tone::Pending; }
                c.badge (px + pw - Canvas::badgeWidth (lab), py + 22, t, lab);
                py += 44;
            }
            c.button ({ px, py + 12, pw, 40 }, "Open scheduling board", BtnStyle::Secondary, [this] { ctx.go (Route::Scheduling, serviceId); });
            py += 76;

            sectionTitle (c, "Resources", px, py, pw);
            py += 44;
            juce::StringArray listed;
            for (auto& item : s.order)
            {
                if (item.kind != OrderItem::Kind::Song || listed.contains (item.songId))
                    continue;
                listed.add (item.songId);
                Rectangle<int> r (px, py, pw, 44);
                c.card (r, surface, line, 8.0f);
                c.icon (Icon::File, { (float) px + 12.0f, (float) py + 12.0f, 20.0f, 20.0f }, inkSoft);
                c.text (item.title + " · chart in "_u + prettyChord (item.key), { px + 42, py, pw - 54, 44 }, sans (15.0f), ink);
                const auto sid = item.songId;
                c.hit (r, "Chart for " + item.title, [this, sid] { ctx.go (Route::SongDetail, sid); }, false, 8.0f);
                py += 52;
            }
            Rectangle<int> pr (px, py, pw, 44);
            c.card (pr, surface, line, 8.0f);
            c.icon (Icon::Sliders, { (float) px + 12.0f, (float) py + 12.0f, 20.0f, 20.0f }, inkSoft);
            c.text ("Practice mixes in Studio", { px + 42, py, pw - 54, 44 }, sans (15.0f), ink);
            c.hit (pr, "Practice mixes in Studio", [this, &s]
            {
                for (auto& item : s.order)
                    if (item.kind == OrderItem::Kind::Song) { ctx.go (Route::StudioParts, item.songId); return; }
                ctx.go (Route::StudioParts);
            }, false, 8.0f);
            py += 70;
            panel.setHeight (py - panel.getY());
            if (c.painting())
            {
                // Draw the card behind what we already painted by outlining only.
                c.outline (panel.toFloat(), line, 12.0f);
            }
            bottom = juce::jmax (bottom, panel.getBottom());
        }
        return bottom;
    }

    int renderTeams (Canvas& c, Service& s, int y, int W)
    {
        auto& ch = ctx.church();
        const int cols = W >= 1100 ? 3 : W >= 720 ? 2 : 1;
        const int colW = (W - (cols - 1) * 20) / cols;
        juce::Array<int> colY;
        for (int i = 0; i < cols; ++i) colY.add (y);

        for (auto& r : readiness (ch, s))
        {
            int col = 0;
            for (int i = 1; i < cols; ++i) if (colY[i] < colY[col]) col = i;
            const int x = pad + col * (colW + 20);
            int cy = colY[col];
            int n = 0;
            for (auto& slot : s.slots) if (ch.teamOfPosition (slot.positionId) == r.teamId) ++n;
            Rectangle<int> card (x, cy, colW, 74 + n * 52);
            c.card (card);
            sectionTitle (c, ch.teamName (r.teamId), x + 20, cy + 14, colW - 40, 21.0f);
            c.text ("Call " + clockText (callTimeFor (ch, s, r.teamId)) + " · "_u + juce::String (r.confirmed) + " of " + juce::String (r.required) + " confirmed",
                    { x + 20, cy + 44, colW - 40, 20 }, sans (14.0f), muted);
            cy += 74;
            for (int i = 0; i < s.slots.size(); ++i)
            {
                const auto& slot = s.slots.getReference (i);
                if (ch.teamOfPosition (slot.positionId) != r.teamId)
                    continue;
                c.hline (cy, x, x + colW);
                const auto lab = labelFor (slot);
                const int bw = Canvas::badgeWidth (lab);
                c.text (ch.positionName (slot.positionId), { x + 20, cy + 6, colW - 60 - bw, 20 }, sans (13.5f), muted);
                c.text (slot.isOpen() ? juce::String ("No one assigned") : ch.personName (slot.personId), { x + 20, cy + 24, colW - 60 - bw, 22 },
                        sans (15.5f, Weight::Semibold), slot.isOpen() ? muted : ink);
                c.badge (x + colW - 20 - bw, cy + 26, toneFor (slot), lab);
                c.hit ({ x, cy, colW, 52 }, ch.positionName (slot.positionId) + ": " + lab, [this, i] { ctx.go (Route::Scheduling, serviceId, i); });
                cy += 52;
            }
            colY.set (col, card.getBottom() + 20);
        }
        int bottom = y;
        for (auto v : colY) bottom = juce::jmax (bottom, v);
        return bottom;
    }

    int renderResources (Canvas& c, Service& s, int y, int W)
    {
        auto& ch = ctx.church();
        int any = 0;
        for (auto& item : s.order)
        {
            if (item.kind != OrderItem::Kind::Song)
                continue;
            ++any;
            auto* song = ch.song (item.songId);
            Rectangle<int> r (pad, y, W, 92);
            c.card (r);
            c.text (item.title, { pad + 22, y + 16, W - 500, 28 }, serif (21.0f, false), ink);
            c.keyChip (pad + 22 + Canvas::measure (item.title, serif (21.0f, false)) + 12, y + 30, prettyChord (item.key));
            juce::String det;
            if (song != nullptr && ! song->arrangements.isEmpty())
            {
                const auto& a = song->arrangements[juce::jlimit (0, song->arrangements.size() - 1, item.arrangement)];
                det << a.name << " arrangement · "_u << a.bpm << " bpm · "_u << a.timeSig;
                if (a.sequence.isNotEmpty()) det << " · "_u << a.sequence;
            }
            c.text (det, { pad + 22, y + 52, W - 500, 22 }, sans (15.0f), muted);
            const auto sid = item.songId;
            const int b1 = Canvas::buttonWidth ("Chart", Icon::File), b2 = Canvas::buttonWidth ("Practice mix", Icon::Sliders);
            c.button ({ pad + W - 22 - b2, y + 25, b2, 42 }, "Practice mix", BtnStyle::Secondary, [this, sid] { ctx.go (Route::StudioParts, sid); }, Icon::Sliders);
            c.button ({ pad + W - 22 - b2 - 10 - b1, y + 25, b1, 42 }, "Chart", BtnStyle::Secondary, [this, sid] { ctx.go (Route::SongDetail, sid); }, Icon::File);
            y += 104;
        }
        if (any == 0)
        {
            c.text ("No songs in this plan yet. Add songs on the Order tab.", { pad, y, W, 28 }, sans (16.0f), muted);
            y += 40;
        }

        // Notes and cues from the run sheet, grouped by who needs them.
        juce::StringArray cues;
        for (auto& item : s.order)
            for (auto& cue : item.cues)
                cues.add (item.title + ": " + cue);
        if (! cues.isEmpty())
        {
            y += 12;
            sectionTitle (c, "Cues for production", pad, y, W);
            y += 46;
            Rectangle<int> r (pad, y, W, cues.size() * 40 + 16);
            c.card (r);
            int cy = y + 8;
            for (auto& cue : cues)
            {
                c.text (cue, { pad + 22, cy, W - 44, 40 }, sans (15.0f), inkSoft);
                cy += 40;
            }
            y = r.getBottom() + 12;
        }
        return y;
    }

    void togglePublish()
    {
        if (auto* s = ctx.church().service (serviceId))
        {
            s->published = ! s->published;
            ctx.changed();
            ctx.say (s->published ? "Plan published" : "Plan moved back to draft");
        }
    }

    void moreMenu()
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr)
            return;
        choose ({ s->published ? "Move back to draft" : "Publish", "Edit details", "Save as template", "Delete plan" }, [this] (int i)
        {
            auto& ch = ctx.church();
            auto* sv = ch.service (serviceId);
            if (sv == nullptr) return;
            if (i == 0) togglePublish();
            if (i == 1)
            {
                askText ("Plan details", {}, { "Title", "Times (comma separated)", "Location", "Series" },
                         { sv->title, sv->times.joinIntoString (", "), sv->location, sv->series }, "Save", [this] (juce::StringArray v)
                {
                    if (auto* sv2 = ctx.church().service (serviceId))
                    {
                        if (v[0].isNotEmpty()) sv2->title = v[0];
                        auto times = juce::StringArray::fromTokens (v[1], ",", "");
                        times.trim();
                        times.removeEmptyStrings();
                        for (int k = times.size(); --k >= 0;)
                            if (minutesOf (times[k]) < 0) times.remove (k);
                        if (! times.isEmpty()) sv2->times = times;
                        sv2->location = v[2];
                        sv2->series = v[3];
                        ctx.changed();
                    }
                });
            }
            if (i == 2)
            {
                askText ("Save as template", "Reuse this order and these positions for future plans.", { "Template name" },
                         { sv->title + " · "_u + sv->times.joinIntoString (" & ") }, "Save", [this] (juce::StringArray v)
                {
                    auto& ch2 = ctx.church();
                    if (auto* sv2 = ch2.service (serviceId))
                    {
                        ch2.templates.add (templateFromService (ch2, *sv2, v[0].isNotEmpty() ? v[0] : sv2->title));
                        ctx.changed();
                        ctx.say ("Template saved");
                    }
                });
            }
            if (i == 3)
            {
                confirm ("Delete this plan?", "Its order and everyone's assignments will be removed. This can't be undone.", "Delete", [this]
                {
                    auto& ch2 = ctx.church();
                    ch2.services.removeIf ([this] (const Service& x) { return x.id == serviceId; });
                    ctx.changed();
                    ctx.go (Route::Plans);
                });
            }
        });
    }

    void notifyTeams()
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        if (s == nullptr)
            return;
        int n = 0;
        for (auto& r : readiness (ch, *s))
        {
            auto& t = threadFor (ch, *s, r.teamId);
            t.messages.add ({ ctx.me(), "The plan for " + s->title + " on " + s->day().pretty() + " is ready. Call time is "
                                        + clockText (callTimeFor (ch, *s, r.teamId)) + ". Please check your assignment and the order.", nowIso() });
            t.readBy = { ctx.me() };
            ++n;
        }
        if (! s->published)
            s->published = true;
        ctx.changed();
        ctx.say ("Notified " + plural (n, "team"));
    }

    void move (int i, int delta)
    {
        if (auto* s = ctx.church().service (serviceId))
        {
            moveOrderItem (*s, i, i + delta);
            ctx.changed();
        }
    }

    void deleteItem (int i)
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr || ! juce::isPositiveAndBelow (i, s->order.size()))
            return;
        const auto name = s->order[i].title;
        confirm ("Remove \"" + name + "\"?", {}, "Remove", [this, i]
        {
            if (auto* sv = ctx.church().service (serviceId))
            {
                sv->order.remove (i);
                ctx.changed();
            }
        });
    }

    void editItem (int i)
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr || ! juce::isPositiveAndBelow (i, s->order.size()))
            return;
        const auto item = s->order[i];
        if (item.kind == OrderItem::Kind::Header)
        {
            askText ("Edit header", {}, { "Section name" }, { item.title }, "Save", [this, i] (juce::StringArray v)
            {
                if (auto* sv = ctx.church().service (serviceId); sv != nullptr && v[0].isNotEmpty())
                {
                    sv->order.getReference (i).title = v[0];
                    ctx.changed();
                }
            });
            return;
        }

        juce::StringArray labels { "Title", "Who", "Length (minutes:seconds)", "Notes", "Cues (separate with ;)" };
        juce::StringArray values { item.title, item.who, lengthText (item.lengthSec), item.notes, item.cues.joinIntoString ("; ") };
        if (item.kind == OrderItem::Kind::Song)
        {
            labels.add ("Key");
            values.add (item.key);
        }
        askText ("Edit item", {}, labels, values, "Save", [this, i] (juce::StringArray v)
        {
            auto* sv = ctx.church().service (serviceId);
            if (sv == nullptr) return;
            auto& it = sv->order.getReference (i);
            if (v[0].isNotEmpty()) it.title = v[0];
            it.who = v[1];
            it.lengthSec = juce::jmax (0, parseLength (v[2]));
            it.notes = v[3];
            it.cues = juce::StringArray::fromTokens (v[4], ";", "");
            it.cues.trim();
            it.cues.removeEmptyStrings();
            if (it.kind == OrderItem::Kind::Song && noteIndex (v[5]) >= 0)
                it.key = v[5];
            ctx.changed();
        });
    }

    void addItem (int kind)
    {
        auto& ch = ctx.church();
        if (kind == 1)
        {
            juce::StringArray names;
            for (auto& song : ch.songs) names.add (song.title + "  (" + (song.arrangements.isEmpty() ? juce::String() : song.arrangements[0].key) + ")");
            choose (names, [this] (int si)
            {
                auto& ch2 = ctx.church();
                auto* sv = ch2.service (serviceId);
                if (sv == nullptr) return;
                const auto& song = ch2.songs.getReference (si);
                OrderItem it;
                it.kind = OrderItem::Kind::Song;
                it.songId = song.id;
                it.title = song.title;
                it.key = song.arrangements.isEmpty() ? juce::String ("C") : song.arrangements[0].key;
                it.who = "Worship band";
                it.lengthSec = 300;
                // Put it after the last song so the worship set stays together.
                int at = sv->order.size();
                for (int k = sv->order.size() - 1; k >= 0; --k)
                    if (sv->order[k].kind == OrderItem::Kind::Song) { at = k + 1; break; }
                sv->order.insert (at, it);
                ctx.changed();
            });
            return;
        }

        askText (kind == 2 ? "Add header" : "Add item", {}, kind == 2 ? juce::StringArray { "Section name" } : juce::StringArray { "Title", "Who", "Length (minutes)" },
                 kind == 2 ? juce::StringArray { "" } : juce::StringArray { "", "", "5" }, "Add", [this, kind] (juce::StringArray v)
        {
            auto* sv = ctx.church().service (serviceId);
            if (sv == nullptr || v[0].isEmpty()) return;
            OrderItem it;
            it.kind = kind == 2 ? OrderItem::Kind::Header : OrderItem::Kind::Item;
            it.title = v[0];
            if (kind != 2)
            {
                it.who = v[1];
                it.lengthSec = juce::jmax (0, parseLength (v[2]));
            }
            sv->order.add (it);
            ctx.changed();
        });
    }

    juce::String serviceId;
    int tab = 0;
    int timeIndex = 0;
};

// ===========================================================================
// Scheduling board
// ===========================================================================
class SchedulingPage : public Page
{
public:
    SchedulingPage (AppContext& c, const juce::String& id, int slot) : Page (c)
    {
        auto& ch = ctx.church();
        const Service* anchor = ch.service (id);
        if (anchor == nullptr)
            anchor = nextService (ch, ctx.today, ctx.campus);
        if (anchor != nullptr)
        {
            anchorDate = anchor->day();
            campus = anchor->campus;
            type = anchor->type;
            if (id.isNotEmpty() && slot >= 0)
            {
                selService = anchor->id;
                selSlot = slot;
            }
        }
        else
            anchorDate = ctx.today;
    }

    juce::String title() const override { return "Scheduling"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const bool panel = c.width() >= 1000;
        const int panelW = panel ? 400 : 0;
        const int W = c.width() - 56 - panelW;
        const int x0 = 28;
        int y = 24;

        heading (c, "Scheduling", x0, y, 300, 34.0f);
        int bx = x0 + 220;
        c.button ({ bx, y + 4, 40, 38 }, {}, BtnStyle::Secondary, [this] { anchorDate = anchorDate.plusDays (-7); refresh(); }, Icon::ChevronLeft, true, "Earlier");
        c.button ({ bx + 46, y + 4, 40, 38 }, {}, BtnStyle::Secondary, [this] { anchorDate = anchorDate.plusDays (7); refresh(); }, Icon::ChevronRight, true, "Later");
        const juce::String typeLabel = (type.isEmpty() ? juce::String ("Weekend") : type) + " · "_u + (campus.isEmpty() ? juce::String ("All campuses") : campus);
        const int tw = Canvas::buttonWidth (typeLabel, Icon::ChevronDown);
        c.button ({ bx + 100, y + 4, tw, 38 }, typeLabel, BtnStyle::Secondary, [this] { pickBoard(); }, Icon::ChevronDown);
        y += 58;

        // Team filter chips
        int cx = x0;
        auto teamsInBoard = boardTeams();
        for (auto& tid : teamsInBoard)
        {
            const auto name = ch.teamName (tid);
            const bool on = ! hiddenTeams.contains (tid);
            const int w = Canvas::buttonWidth (name) - 6;
            c.button ({ cx, y, w, 34 }, name, on ? BtnStyle::ChipOn : BtnStyle::Chip, [this, tid]
            {
                if (hiddenTeams.contains (tid)) hiddenTeams.removeString (tid); else hiddenTeams.add (tid);
                refresh();
            }, Icon::None, true, (on ? "Hide " : "Show ") + name);
            cx += w + 8;
        }
        y += 52;

        // Columns
        auto cols = columns();
        const int labelW = 200;
        const int colW = cols.isEmpty() ? 0 : (W - labelW) / cols.size();
        Rectangle<int> board (x0, y, labelW + colW * cols.size(), 0);
        c.fill (Rectangle<int> (x0, y, board.getWidth(), 54), surface2);
        c.text ("POSITION", { x0 + 14, y, labelW, 54 }, sans (12.0f, Weight::Bold), muted);
        for (int i = 0; i < cols.size(); ++i)
        {
            auto* s = cols[i];
            Rectangle<int> h (x0 + labelW + i * colW, y, colW, 54);
            if (s->day() == anchorDate) c.fill (h, greenSoft);
            c.text (s->day().pretty(), { h.getX() + 12, y + 8, colW - 20, 20 }, sans (15.0f, Weight::Bold), ink);
            c.text (s->times.joinIntoString (" & ") + " · "_u + (s->published ? "Published" : "Draft"), { h.getX() + 12, y + 28, colW - 20, 18 }, sans (13.0f), muted);
            const auto sid = s->id;
            c.hit (h, "Open plan for " + s->day().pretty(), [this, sid] { ctx.go (Route::ServicePlan, sid); });
        }
        y += 54;

        if (cols.isEmpty())
        {
            c.text ("No services in this range.", { x0 + 14, y + 10, 400, 30 }, sans (16.0f), muted);
            y += 60;
        }

        for (auto& tid : teamsInBoard)
        {
            if (hiddenTeams.contains (tid))
                continue;
            // Rows: each occurrence of each position across the columns.
            juce::StringArray rowPositions;
            juce::Array<int> rowNth;
            for (auto* pos : ch.positionsOfTeam (tid))
            {
                int maxCount = 0;
                for (auto* s : cols)
                {
                    int n = 0;
                    for (auto& sl : s->slots) if (sl.positionId == pos->id) ++n;
                    maxCount = juce::jmax (maxCount, n);
                }
                for (int k = 0; k < maxCount; ++k)
                {
                    rowPositions.add (pos->id);
                    rowNth.add (k);
                }
            }
            if (rowPositions.isEmpty())
                continue;

            c.fill (Rectangle<int> (x0, y, board.getWidth(), 34), sunken);
            c.hline (y, x0, x0 + board.getWidth(), line);
            c.text (ch.teamName (tid).toUpperCase(), { x0 + 14, y, labelW + colW, 34 }, sans (12.5f, Weight::Bold), inkSoft);
            y += 34;

            for (int r = 0; r < rowPositions.size(); ++r)
            {
                const int rh = 54;
                c.fill (Rectangle<int> (x0, y, board.getWidth(), rh), surface);
                c.hline (y, x0, x0 + board.getWidth());
                auto label = ch.positionName (rowPositions[r]);
                if (rowNth[r] > 0) label << " " << (rowNth[r] + 1);
                c.text (label, { x0 + 14, y, labelW - 20, rh }, sans (15.0f, Weight::Semibold), ink);

                for (int i = 0; i < cols.size(); ++i)
                {
                    auto* s = cols[i];
                    Rectangle<int> cell (x0 + labelW + i * colW, y, colW, rh);
                    c.vline (cell.getX(), y, y + rh);
                    const int slotIdx = nthSlot (*s, rowPositions[r], rowNth[r]);
                    if (slotIdx < 0)
                    {
                        c.text ("–"_u, cell, sans (15.0f), lineSoft, juce::Justification::centred);
                        continue;
                    }
                    const auto& slot = s->slots.getReference (slotIdx);
                    const bool selected = s->id == selService && slotIdx == selSlot;
                    auto inner = cell.reduced (8, 7);
                    if (selected)
                    {
                        c.fill (inner.toFloat(), greenSoft, 7.0f);
                        c.outline (inner.toFloat(), green, 7.0f, 2.0f);
                    }
                    if (slot.isOpen())
                    {
                        if (! selected) c.dashed (inner.toFloat(), openLine);
                        c.text (selected ? "Open · Choosing"_u : "Open · Assign"_u, inner.withTrimmedLeft (10), sans (13.5f, Weight::Bold), openText);
                    }
                    else
                    {
                        c.text (ch.personName (slot.personId), { inner.getX() + 6, inner.getY() + 1, inner.getWidth() - 8, 20 }, sans (14.5f, Weight::Semibold), ink);
                        juce::String st; juce::Colour col;
                        switch (slot.response)
                        {
                            case Response::Confirmed: st = "Confirmed"; col = okText; break;
                            case Response::Pending:   st = "Pending";   col = amberText; break;
                            case Response::Declined:  st = "Declined";  col = redText; break;
                        }
                        c.text (st, { inner.getX() + 6, inner.getY() + 21, inner.getWidth() - 8, 18 }, sans (13.0f, Weight::Bold), col);
                    }
                    const auto sid = s->id;
                    c.hit (inner, label + ", " + s->day().pretty() + ": " + (slot.isOpen() ? juce::String ("open") : ch.personName (slot.personId) + ", " + labelFor (slot)),
                           [this, sid, slotIdx] { selService = sid; selSlot = slotIdx; refresh(); }, false, 7.0f);
                }
                y += rh;
            }
        }
        board.setHeight (y - board.getY());
        c.outline (board.toFloat(), line, 10.0f);
        int bottom = y;

        if (panel)
            bottom = juce::jmax (bottom, renderPanel (c, Rectangle<int> (c.width() - panelW, 0, panelW, juce::jmax (c.height(), bottom + 40))));
        c.setContentHeight (bottom + 40);
    }

private:
    int renderPanel (Canvas& c, Rectangle<int> r)
    {
        auto& ch = ctx.church();
        c.fill (r, surface);
        c.vline (r.getX(), r.getY(), r.getBottom(), line);
        const int x = r.getX() + 24, w = r.getWidth() - 48;
        int y = 28;

        auto* s = ch.service (selService);
        if (s == nullptr || ! juce::isPositiveAndBelow (selSlot, s->slots.size()))
        {
            eyebrow (c, "Assign position", x, y, w);
            sectionTitle (c, "Choose a position", x, y + 22, w);
            c.paragraph ("Select any cell on the board to see who can serve, who is away, and who would be serving too often.",
                         x, y + 64, w, sans (16.0f), muted);
            return y + 160;
        }

        const auto& slot = s->slots.getReference (selSlot);
        eyebrow (c, slot.isOpen() ? "Assign position" : "Position", x, y, w);
        c.iconButton ({ r.getRight() - 56, y - 8, 36, 36 }, Icon::Cross, "Close panel", [this] { selService = {}; selSlot = -1; refresh(); }, muted);
        sectionTitle (c, ch.positionName (slot.positionId), x, y + 20, w);
        c.text (ch.teamName (ch.teamOfPosition (slot.positionId)) + " · "_u + s->day().pretty() + " · "_u + s->times.joinIntoString (" & ")
                + " · call "_u + clockText (callTimeFor (ch, *s, ch.teamOfPosition (slot.positionId))), { x, y + 54, w, 20 }, sans (14.0f), muted);
        y += 90;

        if (! slot.isOpen())
        {
            Rectangle<int> cur (x, y, w, 128);
            c.card (cur, surface2, line, 10.0f);
            auto* p = ch.person (slot.personId);
            c.avatar ({ (float) x + 14.0f, (float) y + 14.0f, 38.0f, 38.0f }, p ? p->initials() : juce::String());
            c.text (ch.personName (slot.personId), { x + 62, y + 12, w - 160, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text (slot.requestedOn.isNotEmpty() ? "Asked " + Date::fromKey (slot.requestedOn).pretty() : juce::String(), { x + 62, y + 34, w - 160, 20 }, sans (13.5f), muted);
            c.badge (cur.getRight() - 14 - Canvas::badgeWidth (labelFor (slot)), y + 32, toneFor (slot), labelFor (slot));
            if (slot.note.isNotEmpty())
                c.text ("\"" + slot.note + "\"", { x + 62, y + 52, w - 76, 20 }, sans (14.0f), inkSoft);
            const int bw = (w - 28 - 16) / 3;
            const auto sid = s->id; const int si = selSlot;
            c.button ({ x + 14, y + 78, bw, 36 }, "Confirmed", BtnStyle::Secondary, [this, sid, si] { setResponse (sid, si, Response::Confirmed); },
                      Icon::None, slot.response != Response::Confirmed, "Mark as confirmed");
            c.button ({ x + 14 + bw + 8, y + 78, bw, 36 }, "Declined", BtnStyle::Secondary, [this, sid, si] { setResponse (sid, si, Response::Declined); },
                      Icon::None, slot.response != Response::Declined, "Mark as declined");
            c.button ({ x + 14 + 2 * (bw + 8), y + 78, bw, 36 }, "Remove", BtnStyle::Danger, [this, sid, si]
            {
                if (auto* sv = ctx.church().service (sid)) { unassign (*sv, si); ctx.changed(); }
            });
            y += 146;
            eyebrow (c, "Or replace with", x, y, w);
            y += 26;
        }

        const auto cands = candidatesFor (ch, *s, selSlot);
        if (cands.isEmpty())
        {
            c.paragraph ("No one else holds this position yet. Add it to someone's profile in People.", x, y, w, sans (15.0f), muted);
            return y + 60;
        }
        for (auto& cand : cands)
        {
            auto* p = ch.person (cand.personId);
            if (p == nullptr) continue;
            c.hline (y, r.getX(), r.getRight());
            const auto fitBg = cand.fit == Fit::Available ? okBg : cand.fit == Fit::Busy ? amberBg : cand.fit == Fit::Conflict ? redBg : draftBg;
            const auto fitFg = cand.fit == Fit::Available ? okText : cand.fit == Fit::Busy ? amberText : cand.fit == Fit::Conflict ? redText : draftText;
            c.avatar ({ (float) x, (float) y + 14.0f, 38.0f, 38.0f }, p->initials(), fitBg, fitFg);
            c.text (p->name, { x + 50, y + 10, w - 150, 22 }, sans (16.0f, Weight::Semibold), ink);
            c.text (cand.reason, { x + 50, y + 32, w - 150, 20 }, sans (13.5f), muted);
            const juce::String fitLabel = cand.fit == Fit::Available ? "Available" : cand.fit == Fit::Busy ? "Busy" : cand.fit == Fit::Conflict ? "Conflict" : "Away";
            c.badge (x + 50, y + 64, cand.fit == Fit::Available ? Tone::Ok : cand.fit == Fit::Busy ? Tone::Pending : cand.fit == Fit::Conflict ? Tone::Declined : Tone::Draft, fitLabel);
            const bool can = cand.fit == Fit::Available || cand.fit == Fit::Busy;
            const auto pid = cand.personId;
            const auto sid = s->id; const int si = selSlot;
            c.button ({ x + w - 86, y + 22, 86, 36 }, "Assign", cand.fit == Fit::Available ? BtnStyle::Primary : BtnStyle::Secondary,
                      [this, sid, si, pid] { doAssign (sid, si, pid); }, Icon::None, can, "Assign " + p->name);
            y += 90;
        }
        return y + 20;
    }

    void doAssign (const juce::String& sid, int si, const juce::String& pid)
    {
        auto& ch = ctx.church();
        if (auto* s = ch.service (sid))
        {
            assign (*s, si, pid, ctx.today);
            ctx.changed();
            ctx.say ("Request sent to " + ch.personName (pid));
        }
    }

    void setResponse (const juce::String& sid, int si, Response r)
    {
        if (auto* s = ctx.church().service (sid))
        {
            respond (*s, si, r, s->slots[si].note, ctx.today);
            ctx.changed();
        }
    }

    juce::Array<const Service*> columns() const
    {
        auto list = servicesBetween (ctx.church(), anchorDate, anchorDate.plusDays (60), type, campus);
        while (list.size() > 4) list.removeLast();
        return list;
    }

    juce::StringArray boardTeams() const
    {
        juce::StringArray out;
        auto& ch = ctx.church();
        for (auto* s : columns())
            for (auto& sl : s->slots)
                out.addIfNotAlreadyThere (ch.teamOfPosition (sl.positionId));
        juce::StringArray ordered;
        for (auto& t : ch.teams) if (out.contains (t.id)) ordered.add (t.id);
        return ordered;
    }

    static int nthSlot (const Service& s, const juce::String& pos, int nth)
    {
        for (int i = 0; i < s.slots.size(); ++i)
            if (s.slots[i].positionId == pos && nth-- == 0)
                return i;
        return -1;
    }

    void pickBoard()
    {
        auto& ch = ctx.church();
        juce::StringArray items;
        juce::Array<std::pair<juce::String, juce::String>> keys;
        for (auto& t : juce::StringArray { "Weekend", "Midweek", "Rehearsal" })
            for (auto& cp : ch.campuses)
            {
                items.add (t + " · "_u + cp);
                keys.add ({ t, cp });
            }
        choose (items, [this, keys] (int i) { type = keys[i].first; campus = keys[i].second; refresh(); });
    }

    Date anchorDate;
    juce::String campus, type = "Weekend";
    juce::String selService;
    int selSlot = -1;
    juce::StringArray hiddenTeams;
};

// ===========================================================================
// Templates
// ===========================================================================
class TemplatesPage : public Page
{
public:
    TemplatesPage (AppContext& c, const juce::String& id) : Page (c), selected (id)
    {
        if (selected.isEmpty() && ! c.church().templates.isEmpty())
            selected = c.church().templates[0].id;
    }

    juce::String title() const override { return "Templates"; }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        const int listW = 340;
        c.fill (Rectangle<int> (0, 0, listW, juce::jmax (c.height(), 900)), bg);
        c.vline (listW, 0, juce::jmax (c.height(), 900), line);
        heading (c, "Templates", 24, 24, listW - 140, 32.0f);
        c.button ({ listW - 104, 26, 84, 38 }, "New", BtnStyle::Primary, [this]
        {
            askText ("New template", "Start empty, or open a plan and use More › Save as template."_u, { "Name", "Type (Weekend, Midweek, Rehearsal)" },
                     { "", "Weekend" }, "Create", [this] (juce::StringArray v)
            {
                if (v[0].isEmpty()) return;
                auto& ch2 = ctx.church();
                Template t;
                t.id = ch2.makeId ("tpl");
                t.name = v[0];
                t.type = v[1].isNotEmpty() ? v[1] : juce::String ("Weekend");
                t.times = { "10:00" };
                ch2.templates.add (t);
                selected = t.id;
                ctx.changed();
            });
        }, Icon::Plus);

        int y = 86;
        juce::StringArray types;
        for (auto& t : ch.templates) types.addIfNotAlreadyThere (t.type);
        for (auto& type : types)
        {
            eyebrow (c, type, 24, y + 8, listW - 48);
            y += 32;
            for (auto& t : ch.templates)
            {
                if (t.type != type) continue;
                Rectangle<int> row (0, y, listW, 64);
                if (t.id == selected)
                {
                    c.fill (row, greenSoft);
                    c.fill (Rectangle<int> (0, y, 3, 64), green);
                }
                c.hline (y, 0, listW);
                c.text (t.name, { 24, y + 10, listW - 40, 22 }, sans (16.0f, Weight::Semibold), ink);
                c.text (t.times.joinIntoString (" & ") + " · "_u + plural (t.positionIds.size(), "position"), { 24, y + 34, listW - 40, 20 }, sans (14.0f), muted);
                const auto tid = t.id;
                c.hit (row, t.name, [this, tid] { selected = tid; refresh(); });
                y += 64;
            }
        }
        int bottom = y;

        auto* t = ch.templ (selected);
        const int x = listW + 32, W = c.width() - x - 32;
        y = 24;
        if (t == nullptr)
        {
            c.text ("Choose a template.", { x, y + 20, W, 30 }, sans (17.0f), muted);
            c.setContentHeight (juce::jmax (bottom, 200));
            return;
        }

        eyebrow (c, "Template · "_u + t->type, x, y, W);
        heading (c, t->name, x, y + 20, W - 380, 32.0f);
        const int cb = Canvas::buttonWidth ("Create plan");
        c.button ({ x + W - cb, y + 18, cb, 42 }, "Create plan", BtnStyle::Primary, [this] { createPlan(); });
        c.button ({ x + W - cb - 52, y + 18, 42, 42 }, {}, BtnStyle::Secondary, [this]
        {
            confirm ("Delete this template?", "Plans already made from it are not affected.", "Delete", [this]
            {
                ctx.church().templates.removeIf ([this] (const Template& x2) { return x2.id == selected; });
                selected = ctx.church().templates.isEmpty() ? juce::String() : ctx.church().templates[0].id;
                ctx.changed();
            });
        }, Icon::Trash, true, "Delete template");
        y += 66;
        int used = 0;
        for (auto& s : ch.services) if (s.title == t->name.upToFirstOccurrenceOf (" · "_u, false, false) && s.type == t->type) ++used;
        c.text (t->location + " · "_u + t->times.joinIntoString (" & ") + " · used for "_u + plural (used, "plan"), { x, y, W, 22 }, sans (15.5f), muted);
        y += 40;

        const bool two = W >= 820;
        const int leftW = two ? (W - 20) * 3 / 5 : W;
        Rectangle<int> order (x, y, leftW, 56 + t->order.size() * 42);
        c.card (order);
        c.text ("Order", { x + 20, y + 14, 200, 26 }, sans (17.0f, Weight::Bold), ink);
        int total = 0;
        for (auto& it : t->order) total += it.lengthSec;
        c.text (juce::String (total / 60) + " min", { x + leftW - 120, y + 14, 100, 26 }, sans (15.0f), muted, juce::Justification::centredRight);
        int oy = y + 56;
        for (auto& it : t->order)
        {
            const bool header = it.kind == OrderItem::Kind::Header;
            c.fill (Rectangle<int> (x + 1, oy, leftW - 2, 42), header ? sunken : surface);
            c.hline (oy, x, x + leftW, header ? line : lineSoft);
            c.text (header ? it.title.toUpperCase() : it.title, { x + 20, oy, leftW - 140, 42 }, header ? sans (12.5f, Weight::Bold) : sans (15.5f), header ? inkSoft : ink);
            if (! header)
                c.text (lengthText (it.lengthSec), { x + leftW - 100, oy, 80, 42 }, sans (15.0f), inkSoft, juce::Justification::centredRight);
            oy += 42;
        }
        bottom = juce::jmax (bottom, order.getBottom());

        const int rx = two ? x + leftW + 20 : x;
        int ry = two ? y : order.getBottom() + 20;
        const int rw = two ? W - leftW - 20 : W;

        // Positions grouped by team
        juce::StringArray teamIds;
        for (auto& pid : t->positionIds) teamIds.addIfNotAlreadyThere (ch.teamOfPosition (pid));
        Rectangle<int> pos (rx, ry, rw, 56 + teamIds.size() * 64);
        c.card (pos);
        c.text ("Required positions", { rx + 20, ry + 14, rw - 100, 26 }, sans (17.0f, Weight::Bold), ink);
        c.text (juce::String (t->positionIds.size()), { rx + rw - 80, ry + 14, 60, 26 }, sans (15.0f), muted, juce::Justification::centredRight);
        int py = ry + 56;
        for (auto& tid : teamIds)
        {
            c.hline (py, rx, rx + rw);
            juce::StringArray names;
            int n = 0;
            for (auto& pid : t->positionIds)
                if (ch.teamOfPosition (pid) == tid) { ++n; names.addIfNotAlreadyThere (ch.positionName (pid)); }
            const auto* team = ch.team (tid);
            c.text (ch.teamName (tid) + (team ? " · call "_u + juce::String (team->callOffsetMin) + " min before" : juce::String()), { rx + 20, py + 8, rw - 80, 22 }, sans (15.5f, Weight::Semibold), ink);
            c.text (names.joinIntoString (", "), { rx + 20, py + 32, rw - 80, 20 }, sans (13.5f), muted);
            c.text (juce::String (n), { rx + rw - 60, py, 40, 64 }, sans (16.0f, Weight::Bold), ink, juce::Justification::centredRight);
            py += 64;
        }
        bottom = juce::jmax (bottom, pos.getBottom());
        c.setContentHeight (bottom + 40);
    }

private:
    void createPlan()
    {
        auto dates = nextSundays (ctx.today.plusDays (1), 10);
        auto* t = ctx.church().templ (selected);
        if (t != nullptr && t->type == "Midweek")
        {
            dates.clear();
            for (int i = 0; i < 10; ++i) dates.add (ctx.today.nextWeekday (3, false).plusDays (7 * i));
        }
        juce::StringArray labels;
        for (auto& d : dates) labels.add (d.prettyLong());
        choose (labels, [this, dates] (int i)
        {
            auto& ch = ctx.church();
            auto* tp = ch.templ (selected);
            if (tp == nullptr) return;
            auto s = serviceFromTemplate (ch, *tp, dates[i], ctx.campus.isNotEmpty() ? ctx.campus : ch.campuses[0]);
            const auto id = s.id;
            ch.services.add (s);
            ctx.changed();
            ctx.go (Route::ServicePlan, id);
        });
    }

    juce::String selected;
};

// ===========================================================================
// Service-day run view
// ===========================================================================
class RunViewPage : public Page, private juce::Timer
{
public:
    RunViewPage (AppContext& c, const juce::String& id, int timeIdx) : Page (c), serviceId (id), timeIndex (juce::jmax (0, timeIdx))
    {
        setWantsKeyboardFocus (true);
        if (auto* s = c.church().service (id))
            current = nextPlayableItem (*s, 0);
        itemStarted = juce::Time::getMillisecondCounter();
        startTimer (500);
    }

    juce::String title() const override { return "Run service"; }
    bool fullScreen() const override { return true; }
    bool dark() const override { return true; }
    bool scrolls() const override { return false; }

    void visibilityChanged() override
    {
        if (isShowing())
            juce::MessageManager::callAsync ([safe = juce::Component::SafePointer<RunViewPage> (this)] { if (safe) safe->grabKeyboardFocus(); });
    }

    bool keyPressed (const juce::KeyPress& k) override
    {
        if (k == juce::KeyPress::rightKey || k == juce::KeyPress::spaceKey) { step (1); return true; }
        if (k == juce::KeyPress::leftKey) { step (-1); return true; }
        return false;
    }

    void render (Canvas& c) override
    {
        auto& ch = ctx.church();
        auto* s = ch.service (serviceId);
        const int W = c.width();
        if (s == nullptr)
        {
            c.text ("This plan no longer exists.", { 40, 40, 600, 30 }, sans (18.0f), dMuted);
            return;
        }
        if (! juce::isPositiveAndBelow (current, s->order.size()))
            current = nextPlayableItem (*s, 0);

        // Header
        c.fill (Rectangle<int> (0, 0, W, 72), dBg);
        c.hline (71, 0, W, dLine);
        c.button ({ 24, 16, 96, 40 }, "Exit", BtnStyle::Dark, [this] { ctx.back(); }, Icon::Cross);
        const int start = minutesOf (s->times[juce::jlimit (0, s->times.size() - 1, timeIndex)]);
        c.text (s->title + " · "_u + clockText (start), { 136, 14, 500, 24 }, sans (17.0f, Weight::Bold), dText);
        c.text (s->day().pretty() + " · "_u + s->campus + " · "_u + s->location, { 136, 38, 500, 20 }, sans (14.0f), dMuted);
        segmented (c, W / 2 - 150, 18, { "Run sheet", "Roster · "_u + juce::String (totalReadiness (ch, *s).confirmed) + " / " + juce::String (s->slots.size()) },
                   tab, [this] (int i) { tab = i; refresh(); }, true, 38);
        const auto now = juce::Time::getCurrentTime();
        c.text (now.formatted ("%H:%M:%S"), { W - 220, 12, 196, 30 }, sans (26.0f, Weight::Bold), dText, juce::Justification::centredRight);

        // Schedule drift, only meaningful on the day itself.
        const auto starts = itemStartTimes (*s, start < 0 ? s->firstStartMin() : start);
        if (s->day() == ctx.today && juce::isPositiveAndBelow (current, starts.size()))
        {
            const int nowMin = now.getHours() * 60 + now.getMinutes();
            const int drift = nowMin - starts[current] - elapsedSec() / 60;
            const juce::String driftText = drift > 0 ? "Running " + juce::String (drift) + " min behind" : drift < 0 ? "Running " + juce::String (-drift) + " min ahead" : juce::String ("On time");
            c.text (driftText, { W - 260, 42, 236, 20 }, sans (13.5f, Weight::Semibold), drift > 0 ? dAmber : dMuted, juce::Justification::centredRight);
        }
        else
            c.text ("Planned " + s->day().pretty(), { W - 260, 42, 236, 20 }, sans (13.5f), dMuted, juce::Justification::centredRight);

        if (tab == 1)
        {
            renderRoster (c, *s);
            return;
        }

        const int sideW = juce::jmin (420, W / 3);
        const int mainW = W - sideW - 72;
        const int top = 96;
        const int nextH = 110;
        Rectangle<int> now2 (24, top, mainW, c.height() - top - nextH - 48);
        c.card (now2, dPanel, dLine, 14.0f);

        if (current < 0)
        {
            c.text ("Nothing to run yet. Add items to the order.", now2.reduced (32), sans (20.0f), dMuted, juce::Justification::centred);
            return;
        }
        const auto& item = s->order.getReference (current);
        const auto section = sectionOf (*s, current);
        int pos = 0, total = 0;
        for (int i = 0; i < s->order.size(); ++i)
            if (s->order[i].kind != OrderItem::Kind::Header && sectionOf (*s, i) == section)
            {
                ++total;
                if (i <= current) pos = total;
            }
        c.text (("Now · "_u + section + " " + juce::String (pos) + " of " + juce::String (total)).toUpperCase(),
                { now2.getX() + 32, now2.getY() + 28, mainW - 300, 20 }, sans (13.0f, Weight::Bold), dAccent);
        c.text ("Planned " + clockText (starts[current]), { now2.getRight() - 232, now2.getY() + 28, 200, 20 }, sans (14.0f), dMuted, juce::Justification::centredRight);
        const float titleSize = juce::jlimit (40.0f, 80.0f, mainW / 11.0f);
        c.text (item.title, { now2.getX() + 32, now2.getY() + 58, mainW - 64, (int) (titleSize * 1.25f) }, serif (titleSize), dText);
        int my = now2.getY() + 58 + (int) (titleSize * 1.25f) + 6;
        juce::StringArray meta;
        if (item.kind == OrderItem::Kind::Song)
        {
            meta.add ("Key of " + prettyChord (item.key));
            if (auto* song = ch.song (item.songId); song != nullptr && ! song->arrangements.isEmpty())
                meta.add (juce::String (song->arrangements[0].bpm) + " bpm");
        }
        if (item.notes.isNotEmpty()) meta.add (item.notes);
        if (item.who.isNotEmpty()) meta.add (item.who);
        c.text (meta.joinIntoString ("  ·  "_u), { now2.getX() + 32, my, mainW - 64, 28 }, sans (19.0f), dText.withAlpha (0.9f));

        // Timer and progress
        const int el = elapsedSec();
        const int len = juce::jmax (1, item.lengthSec);
        const int by = now2.getBottom() - 150;
        c.text (lengthText (el), { now2.getX() + 32, by, 300, 56 }, sans (48.0f, Weight::Bold), el > len ? dAmber : dText);
        c.text ("of " + lengthText (item.lengthSec) + (el > len ? " · over by "_u + lengthText (el - len) : " · "_u + lengthText (len - el) + " left"),
                { now2.getX() + 240, by + 18, mainW - 300, 30 }, sans (17.0f), dMuted);
        c.progress ({ (float) now2.getX() + 32.0f, (float) by + 66.0f, (float) mainW - 64.0f, 10.0f }, (float) el / len, el > len ? dAmber : dGreen, dLine);
        const int bwid = (mainW - 64 - 20) / 4;
        c.button ({ now2.getX() + 32, by + 92, bwid, 48 }, "Previous", BtnStyle::Dark, [this] { step (-1); }, Icon::ChevronLeft);
        c.button ({ now2.getX() + 32 + bwid + 10, by + 92, bwid * 2, 48 }, "Next item", BtnStyle::DarkPrimary, [this] { step (1); }, Icon::ChevronRight);
        c.button ({ now2.getX() + 32 + bwid * 3 + 20, by + 92, bwid, 48 }, "Restart timer", BtnStyle::Dark, [this] { itemStarted = juce::Time::getMillisecondCounter(); refresh(); });

        // Next
        Rectangle<int> next (24, now2.getBottom() + 18, mainW, nextH);
        c.card (next, dPanel, dLine, 14.0f);
        const int ni = nextPlayableItem (*s, current + 1);
        c.text ("NEXT", { next.getX() + 28, next.getY(), 80, nextH }, sans (13.0f, Weight::Bold), dMuted);
        if (ni >= 0)
        {
            const auto& n = s->order.getReference (ni);
            c.text (n.title, { next.getX() + 110, next.getY() + 22, mainW - 260, 36 }, serif (28.0f, false), dText);
            c.text (n.who + (n.notes.isNotEmpty() ? " · "_u + n.notes : juce::String()), { next.getX() + 110, next.getY() + 62, mainW - 260, 24 }, sans (15.0f), dMuted);
            c.text (lengthText (n.lengthSec), { next.getRight() - 140, next.getY(), 110, nextH }, sans (22.0f, Weight::Semibold), dText, juce::Justification::centredRight);
        }
        else
            c.text ("End of service", { next.getX() + 110, next.getY(), mainW - 200, nextH }, serif (26.0f, false), dMuted);

        // Side: cues and up later
        const int sx = W - sideW - 24;
        Rectangle<int> cues (sx, top, sideW, 60 + juce::jmax (1, item.cues.size()) * 50);
        c.card (cues, dPanel, dLine, 14.0f);
        c.text ("CUES FOR THIS ITEM", { sx + 20, top + 18, sideW - 40, 20 }, sans (12.5f, Weight::Bold), dMuted);
        int cy = top + 50;
        if (item.cues.isEmpty())
            c.text ("No cues.", { sx + 20, cy, sideW - 40, 30 }, sans (15.0f), dMuted);
        for (auto& cue : item.cues)
        {
            const auto dept = cue.upToFirstOccurrenceOf (":", false, false).trim();
            const auto rest = cue.fromFirstOccurrenceOf (":", false, false).trim();
            juce::Colour bgc (0xFF2B3644), fg (0xFFA9C8F0);
            if (dept.equalsIgnoreCase ("lights"))     { bgc = juce::Colour (0xFF33402F); fg = juce::Colour (0xFFCFE6A8); }
            else if (dept.equalsIgnoreCase ("sound")) { bgc = juce::Colour (0xFF3B3426); fg = juce::Colour (0xFFF0D08F); }
            else if (dept.equalsIgnoreCase ("stage")) { bgc = juce::Colour (0xFF3D2C33); fg = juce::Colour (0xFFF0B3C4); }
            const int dw = Canvas::measure (dept.toUpperCase(), sans (11.5f, Weight::Bold)) + 14;
            c.fill (juce::Rectangle<float> ((float) sx + 20.0f, (float) cy + 4.0f, (float) dw, 22.0f), bgc, 5.0f);
            c.text (dept.toUpperCase(), { sx + 20, cy + 4, dw, 22 }, sans (11.5f, Weight::Bold), fg, juce::Justification::centred);
            c.paragraph (rest.isNotEmpty() ? rest : cue, sx + 30 + dw, cy + 3, sideW - dw - 50, sans (15.0f), dText, 2);
            cy += 50;
        }

        Rectangle<int> later (sx, cues.getBottom() + 18, sideW, c.height() - cues.getBottom() - 18 - 24);
        c.card (later, dPanel, dLine, 14.0f);
        c.text ("UP LATER", { sx + 20, later.getY() + 18, sideW - 40, 20 }, sans (12.5f, Weight::Bold), dMuted);
        int ly = later.getY() + 48;
        for (int i = nextPlayableItem (*s, current + 1); i >= 0 && ly < later.getBottom() - 46; i = nextPlayableItem (*s, i + 1))
        {
            c.hline (ly, sx, sx + sideW, dLine);
            const auto& it = s->order.getReference (i);
            c.text (clockText (starts[i]), { sx + 20, ly, 60, 46 }, sans (14.5f), dMuted);
            c.text (it.title, { sx + 84, ly, sideW - 170, 46 }, sans (15.5f, i == ni ? Weight::Semibold : Weight::Regular), dText);
            c.text (lengthText (it.lengthSec), { sx + sideW - 90, ly, 70, 46 }, sans (14.5f), dMuted, juce::Justification::centredRight);
            const int idx = i;
            c.hit ({ sx, ly, sideW, 46 }, "Jump to " + it.title, [this, idx] { current = idx; itemStarted = juce::Time::getMillisecondCounter(); refresh(); }, true);
            ly += 46;
        }
    }

private:
    void renderRoster (Canvas& c, const Service& s)
    {
        auto& ch = ctx.church();
        const int W = c.width();
        const int cols = W >= 1300 ? 3 : 2;
        const int colW = (W - 48 - (cols - 1) * 20) / cols;
        juce::Array<int> colY;
        for (int i = 0; i < cols; ++i) colY.add (96);
        for (auto& r : readiness (ch, s))
        {
            int col = 0;
            for (int i = 1; i < cols; ++i) if (colY[i] < colY[col]) col = i;
            const int x = 24 + col * (colW + 20);
            int y = colY[col];
            int n = 0;
            for (auto& sl : s.slots) if (ch.teamOfPosition (sl.positionId) == r.teamId) ++n;
            Rectangle<int> card (x, y, colW, 58 + n * 48);
            c.card (card, dPanel, dLine, 14.0f);
            c.text (ch.teamName (r.teamId), { x + 20, y + 16, colW - 160, 26 }, serif (20.0f, false), dText);
            c.text ("Call " + clockText (callTimeFor (ch, s, r.teamId)), { x + colW - 150, y + 16, 130, 26 }, sans (14.0f), dMuted, juce::Justification::centredRight);
            y += 58;
            for (int i = 0; i < s.slots.size(); ++i)
            {
                const auto& sl = s.slots.getReference (i);
                if (ch.teamOfPosition (sl.positionId) != r.teamId) continue;
                c.hline (y, x, x + colW, dLine);
                const auto key = juce::String (i);
                const bool here = arrived.contains (key);
                Rectangle<int> box (x + 20, y + 13, 22, 22);
                c.fill (box.toFloat(), here ? dGreen : dRaised, 5.0f);
                c.outline (box.toFloat(), here ? dGreen : dControl, 5.0f);
                if (here) c.icon (Icon::Check, box.toFloat().reduced (3.0f), juce::Colours::white, 2.4f);
                c.text (ch.positionName (sl.positionId), { x + 54, y, 150, 48 }, sans (14.0f), dMuted);
                c.text (sl.isOpen() ? juce::String ("Open") : ch.personName (sl.personId), { x + 200, y, colW - 330, 48 },
                        sans (15.5f, Weight::Semibold), sl.isOpen() ? dAmber : dText);
                const juce::String status = here ? "Arrived" : sl.isOpen() ? "Open" : labelFor (sl);
                c.badge (x + colW - 20 - Canvas::badgeWidth (status), y + 24, here ? Tone::DarkOk : sl.isOpen() || sl.response != Response::Confirmed ? Tone::DarkPending : Tone::DarkKey, status);
                c.hit ({ x, y, colW, 48 }, (here ? "Mark not arrived: " : "Mark arrived: ") + ch.personName (sl.personId), [this, key]
                {
                    if (arrived.contains (key)) arrived.removeString (key); else arrived.add (key);
                    refresh();
                }, true);
                y += 48;
            }
            colY.set (col, card.getBottom() + 20);
        }
    }

    int elapsedSec() const { return (int) ((juce::Time::getMillisecondCounter() - itemStarted) / 1000); }

    void step (int delta)
    {
        auto* s = ctx.church().service (serviceId);
        if (s == nullptr) return;
        const int n = delta > 0 ? nextPlayableItem (*s, current + 1) : previousPlayableItem (*s, current - 1);
        if (n >= 0)
        {
            current = n;
            itemStarted = juce::Time::getMillisecondCounter();
            refresh();
        }
    }

    void timerCallback() override { repaint(); }

    juce::String serviceId;
    int timeIndex = 0, current = -1, tab = 0;
    juce::uint32 itemStarted = 0;
    juce::StringArray arrived;
};

std::unique_ptr<Page> makeServicePlan (AppContext& c, const juce::String& id, int tab) { return std::make_unique<ServicePlanPage> (c, id, tab); }
std::unique_ptr<Page> makeScheduling (AppContext& c, const juce::String& id, int slot) { return std::make_unique<SchedulingPage> (c, id, slot); }
std::unique_ptr<Page> makeTemplates (AppContext& c, const juce::String& id)           { return std::make_unique<TemplatesPage> (c, id); }
std::unique_ptr<Page> makeRunView (AppContext& c, const juce::String& id, int t)       { return std::make_unique<RunViewPage> (c, id, t); }
} // namespace hmd
