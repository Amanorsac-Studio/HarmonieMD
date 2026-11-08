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

void askText (const String& title, const String& message, const juce::StringArray& labels, const juce::StringArray& defaults,
              const String& okText, std::function<void (juce::StringArray)> onOk)
{
    auto* w = new juce::AlertWindow (title, message, juce::MessageBoxIconType::NoIcon);
    for (int i = 0; i < labels.size(); ++i)
        w->addTextEditor ("f" + String (i), defaults[i], labels[i]);
    w->addButton (okText, 1, juce::KeyPress (juce::KeyPress::returnKey));
    w->addButton ("Cancel", 0, juce::KeyPress (juce::KeyPress::escapeKey));
    for (int i = 0; i < w->getNumButtons(); ++i)
        if (auto* b = dynamic_cast<juce::TextButton*> (w->getButton (i)))
            b->getProperties().set ("primary", i == 0);

    w->enterModalState (true, juce::ModalCallbackFunction::create ([w, n = labels.size(), onOk] (int result)
    {
        if (result == 1)
        {
            juce::StringArray values;
            for (int i = 0; i < n; ++i)
                values.add (w->getTextEditorContents ("f" + String (i)).trim());
            onOk (values);
        }
    }), true);
}

void confirm (const String& title, const String& message, const String& okText, std::function<void()> onOk)
{
    auto opts = juce::MessageBoxOptions()
                    .withIconType (juce::MessageBoxIconType::NoIcon)
                    .withTitle (title)
                    .withMessage (message)
                    .withButton (okText)
                    .withButton ("Cancel");
    juce::AlertWindow::showAsync (opts, [onOk] (int result) { if (result == 1) onOk(); });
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
