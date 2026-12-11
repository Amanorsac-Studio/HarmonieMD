#include "Common.h"

namespace hmd::ui
{
int segmented (Canvas& c, int x, int y, const juce::StringArray& items, int selected, std::function<void (int)> onPick, bool dark, int height)
{
    const auto font = sans (14.5f, Weight::Semibold);
    int total = 0;
    juce::Array<int> widths;
    for (auto& s : items)
    {
        const int w = juce::jmax (44, Canvas::measure (s, font) + 26);
        widths.add (w);
        total += w;
    }

    Rectangle<int> outer (x, y, total, height);
    c.fill (outer.toFloat(), dark ? dRaised : surface, 8.0f);
    c.outline (outer.toFloat(), dark ? dControl : control, 8.0f);

    int cx = x;
    for (int i = 0; i < items.size(); ++i)
    {
        Rectangle<int> r (cx, y, widths[i], height);
        if (i == selected)
            c.fill (r.reduced (3).toFloat(), dark ? dGreenBg : green, 6.0f);
        c.text (items[i], r, font, i == selected ? juce::Colours::white : (dark ? dMuted : inkSoft), juce::Justification::centred);
        c.hit (r, items[i], [onPick, i] { onPick (i); }, dark, 6.0f);
        cx += widths[i];
    }
    return total;
}

void tabs (Canvas& c, int x, int y, int width, const juce::StringArray& items, int selected, std::function<void (int)> onPick)
{
    const auto font = sans (16.0f, Weight::Semibold);
    c.hline (y + 42, x, x + width, line);
    int cx = x;
    for (int i = 0; i < items.size(); ++i)
    {
        const int w = Canvas::measure (items[i], font) + 28;
        Rectangle<int> r (cx, y, w, 43);
        c.text (items[i], r, font, i == selected ? ink : muted, juce::Justification::centred);
        if (i == selected)
            c.fill (Rectangle<int> (cx + 6, y + 40, w - 12, 3).toFloat(), green, 1.5f);
        c.hit (r, items[i], [onPick, i] { onPick (i); }, false, 6.0f);
        cx += w + 4;
    }
}

void dateBlock (Canvas& c, Rectangle<int> r, const Date& d, bool dark)
{
    c.text (d.weekdayShort().toUpperCase(), r.removeFromTop (16), sans (12.0f, Weight::Bold), dark ? dMuted : muted, juce::Justification::centred);
    c.text (String (d.day), r, serif (26.0f), dark ? dText : ink, juce::Justification::centredTop);
}

// ---------------------------------------------------------------------------
// In-app dialogs: a dimmed page with a card in the middle, in the app's own style.
// ---------------------------------------------------------------------------
namespace
{
    juce::Component::SafePointer<juce::Component> dialogHost;

    class Sheet : public juce::Component
    {
    public:
        Sheet (const String& t, const String& m, const juce::StringArray& labels, const juce::StringArray& defaults,
               const String& okText, bool danger, std::function<void (juce::StringArray)> done)
            : title (t), message (m), onOk (std::move (done))
        {
            setWantsKeyboardFocus (true);
            setTitle (title);
            for (int i = 0; i < labels.size(); ++i)
            {
                auto* e = editors.add (new juce::TextEditor());
                // Longer free-text fields get room for several lines.
                const bool multi = labels[i].containsIgnoreCase ("message") || labels[i].containsIgnoreCase ("notes for") || labels[i].containsIgnoreCase ("description");
                styleEditor (*e, {}, multi);
                e->setText (defaults[i], false);
                e->setTitle (labels[i]);
                e->onEscapeKey = [this] { close (false); };
                if (! multi) e->onReturnKey = [this] { close (true); };
                addAndMakeVisible (e);
                names.add (labels[i]);
                tall.add (multi);
            }
            ok.setButtonText (okText);
            ok.getProperties().set ("primary", true);
            ok.getProperties().set ("danger", danger);
            ok.setColour (juce::TextButton::textColourOffId, juce::Colours::white);
            ok.onClick = [this] { close (true); };
            cancel.setButtonText ("Cancel");
            cancel.onClick = [this] { close (false); };
            addAndMakeVisible (ok);
            addAndMakeVisible (cancel);
        }

        void show (juce::Component& host)
        {
            host.addAndMakeVisible (this);
            setBounds (host.getLocalBounds());
            toFront (true);
            setAlpha (0.0f);
            juce::Desktop::getInstance().getAnimator().fadeIn (this, 130);
            if (! editors.isEmpty()) { editors[0]->grabKeyboardFocus(); editors[0]->selectAll(); }
            else ok.grabKeyboardFocus();
        }

        void parentSizeChanged() override { if (auto* p = getParentComponent()) setBounds (p->getLocalBounds()); }

        juce::Rectangle<int> card() const
        {
            const int w = juce::jmin (520, getWidth() - 32);
            int h = 28 + 34;
            if (message.isNotEmpty()) h += Canvas::paragraphHeight (message, w - 56, sans (15.0f)) + 14;
            for (int i = 0; i < editors.size(); ++i) h += 24 + (tall[i] ? 96 : 44) + 12;
            h += 12 + 46 + 24;
            h = juce::jmin (h, getHeight() - 24);
            return { (getWidth() - w) / 2, juce::jmax (12, (getHeight() - h) / 2 - 20), w, h };
        }

        void paint (juce::Graphics& g) override
        {
            g.fillAll (juce::Colour (0xFF10201A).withAlpha (0.42f));
            const auto c = card();
            juce::DropShadow (juce::Colours::black.withAlpha (0.22f), 28, { 0, 10 }).drawForRectangle (g, c);
            g.setColour (surface);
            g.fillRoundedRectangle (c.toFloat(), 14.0f);
            int y = c.getY() + 26;
            g.setColour (ink);
            g.setFont (serif (24.0f));
            g.drawText (title, c.getX() + 28, y, c.getWidth() - 56, 32, juce::Justification::centredLeft);
            y += 40;
            if (message.isNotEmpty())
            {
                juce::AttributedString a;
                a.append (message, sans (15.0f), muted);
                a.setLineSpacing (2.0f);
                juce::TextLayout tl;
                tl.createLayout (a, (float) c.getWidth() - 56.0f);
                tl.draw (g, { (float) c.getX() + 28.0f, (float) y, (float) c.getWidth() - 56.0f, tl.getHeight() });
                y += (int) tl.getHeight() + 14;
            }
            g.setFont (sans (12.0f, Weight::Bold));
            for (int i = 0; i < editors.size(); ++i)
            {
                g.setColour (muted);
                g.drawText (names[i].toUpperCase(), c.getX() + 28, y, c.getWidth() - 56, 18, juce::Justification::centredLeft);
                y += 24 + (tall[i] ? 96 : 44) + 12;
            }
        }

        void resized() override
        {
            const auto c = card();
            int y = c.getY() + 26 + 40;
            if (message.isNotEmpty()) y += Canvas::paragraphHeight (message, c.getWidth() - 56, sans (15.0f)) + 14;
            for (int i = 0; i < editors.size(); ++i)
            {
                const int h = tall[i] ? 96 : 44;
                editors[i]->setBounds (c.getX() + 28, y + 24, c.getWidth() - 56, h);
                y += 24 + h + 12;
            }
            const int okW = juce::jmax (110, Canvas::measure (ok.getButtonText(), sans (15.0f, Weight::Semibold)) + 44);
            ok.setBounds (c.getRight() - 28 - okW, c.getBottom() - 24 - 46, okW, 46);
            cancel.setBounds (ok.getX() - 10 - 104, ok.getY(), 104, 46);
        }

        void mouseDown (const juce::MouseEvent& e) override
        {
            if (! card().contains (e.getPosition())) close (false);
        }

        bool keyPressed (const juce::KeyPress& k) override
        {
            if (k == juce::KeyPress::escapeKey) { close (false); return true; }
            if (k == juce::KeyPress::returnKey && editors.isEmpty()) { close (true); return true; }
            return false;
        }

    private:
        void close (bool accepted)
        {
            if (closing) return;
            closing = true;
            juce::StringArray values;
            for (auto* e : editors) values.add (e->getText().trim());
            auto done = accepted ? onOk : nullptr;
            juce::Desktop::getInstance().getAnimator().fadeOut (this, 90);
            juce::MessageManager::callAsync ([safe = juce::Component::SafePointer<Sheet> (this), done, values]
            {
                if (safe != nullptr) delete safe.getComponent();
                if (done) done (values);
            });
        }

        String title, message;
        juce::StringArray names;
        juce::Array<bool> tall;
        juce::OwnedArray<juce::TextEditor> editors;
        juce::TextButton ok, cancel;
        std::function<void (juce::StringArray)> onOk;
        bool closing = false;
    };

    void showSheet (const String& title, const String& message, const juce::StringArray& labels, const juce::StringArray& defaults,
                    const String& okText, bool danger, std::function<void (juce::StringArray)> onOk)
    {
        if (dialogHost == nullptr) return;
        (new Sheet (title, message, labels, defaults, okText, danger, std::move (onOk)))->show (*dialogHost);
    }
}

void setDialogHost (juce::Component* host) { dialogHost = host; }

void askText (const String& title, const String& message, const juce::StringArray& labels, const juce::StringArray& defaults,
              const String& okText, std::function<void (juce::StringArray)> onOk)
{
    showSheet (title, message, labels, defaults, okText, false, std::move (onOk));
}

void confirm (const String& title, const String& message, const String& okText, std::function<void()> onOk)
{
    const bool danger = okText.containsIgnoreCase ("delete") || okText.containsIgnoreCase ("remove") || okText.containsIgnoreCase ("clear") || okText.containsIgnoreCase ("decline");
    showSheet (title, message, {}, {}, okText, danger, [onOk] (juce::StringArray) { if (onOk) onOk(); });
}

void choose (const juce::StringArray& items, std::function<void (int)> onPick, int ticked)
{
    juce::PopupMenu m;
    for (int i = 0; i < items.size(); ++i)
        m.addItem (i + 1, items[i], true, i == ticked);
    m.showMenuAsync (juce::PopupMenu::Options().withMinimumWidth (220), [onPick] (int r) { if (r > 0) onPick (r - 1); });
}

void styleEditor (juce::TextEditor& e, const String& placeholder, bool multiLine, bool dark)
{
    e.setMultiLine (multiLine, true);
    e.setReturnKeyStartsNewLine (multiLine);
    e.setFont (sans (16.0f));
    e.setIndents (12, multiLine ? 10 : 9);
    e.setTextToShowWhenEmpty (placeholder, dark ? dMuted : muted);
    e.setTitle (placeholder);
    if (dark)
    {
        e.setColour (juce::TextEditor::backgroundColourId, dRaised);
        e.setColour (juce::TextEditor::textColourId, dText);
        e.setColour (juce::TextEditor::outlineColourId, dControl);
        e.setColour (juce::TextEditor::focusedOutlineColourId, dGreen);
    }
}

juce::Array<Date> nextSundays (Date from, int count)
{
    juce::Array<Date> out;
    auto d = from.nextWeekday (0, true);
    for (int i = 0; i < count; ++i)
        out.add (d.plusDays (7 * i));
    return out;
}

int chart (Canvas& c, const String& chartText, int x, int y, int w, float size, bool dark, int maxLines)
{
    const auto lyricFont = serif (size, false);
    const auto chordFont = sans (size * 0.82f, Weight::Bold);
    const auto chordCol = dark ? dAccent : green;
    const auto textCol = dark ? ink : ink;
    const int y0 = y;
    int lines = 0;
    for (auto& line : parseChart (chartText))
    {
        if (maxLines > 0 && lines >= maxLines)
            break;
        if (line.kind == ChartLine::Kind::Blank)
        {
            y += (int) (size * 0.6f);
            continue;
        }
        if (line.kind == ChartLine::Kind::Section)
        {
            y += lines > 0 ? (int) (size * 0.7f) : 0;
            c.text (line.section.toUpperCase(), { x, y, w, (int) (size * 1.1f) }, sans (size * 0.62f, Weight::Bold), dark ? dMuted : muted);
            y += (int) (size * 1.2f);
            ++lines;
            continue;
        }
        int cx = x;
        const int chordH = (int) (size * 1.15f);
        for (auto& seg : line.segments)
        {
            const auto chord = prettyChord (seg.chord);
            const int cw = seg.chord.isNotEmpty() ? Canvas::measure (chord, chordFont) + (int) (size * 0.5f) : 0;
            const int tw = Canvas::measure (seg.text, lyricFont);
            if (seg.chord.isNotEmpty())
                c.text (chord, { cx, y, cw + 20, chordH }, chordFont, chordCol);
            if (line.hasLyrics)
                c.text (seg.text, { cx, y + chordH, tw + 4, (int) (size * 1.3f) }, lyricFont, textCol);
            cx += line.hasLyrics ? juce::jmax (cw, tw) : juce::jmax (cw, tw / 2);
            if (cx > x + w)
                break;
        }
        y += chordH + (line.hasLyrics ? (int) (size * 1.4f) : (int) (size * 0.3f));
        ++lines;
    }
    return y - y0;
}

String plural (int n, const String& one, const String& many)
{
    return String (n) + " " + (n == 1 ? one : (many.isNotEmpty() ? many : one + "s"));
}
} // namespace hmd::ui
