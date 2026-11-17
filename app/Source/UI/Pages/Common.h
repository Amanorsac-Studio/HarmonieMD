#pragma once

#include "../Canvas.h"
#include "../AppContext.h"
#include "../../Logic/Scheduling.h"
#include "../../Logic/Planning.h"
#include "../../Logic/Music.h"
#include "../../Logic/Reports.h"

namespace hmd
{
std::unique_ptr<Page> createPage (AppContext&, const Nav&);

namespace ui
{
    using namespace theme;
    using juce::Rectangle;
    using juce::String;

    constexpr int pad = 40;              // page side padding (desktop)
    constexpr int rowH = 56;

    inline Tone toneFor (const Slot& s)
    {
        if (s.isOpen()) return Tone::Open;
        switch (s.response)
        {
            case Response::Confirmed: return Tone::Ok;
            case Response::Declined:  return Tone::Declined;
            case Response::Pending:   return Tone::Pending;
        }
        return Tone::Pending;
    }

    inline String labelFor (const Slot& s)
    {
        if (s.isOpen()) return "Open";
        switch (s.response)
        {
            case Response::Confirmed: return "Confirmed";
            case Response::Declined:  return "Declined";
            case Response::Pending:   return "Pending";
        }
        return {};
    }

    /** Small grey uppercase label. */
    inline void eyebrow (Canvas& c, const String& s, int x, int y, int w, juce::Colour col = muted)
    {
        c.text (s.toUpperCase(), { x, y, w, 16 }, sans (12.0f, Weight::Bold), col);
    }

    /** Page title in the serif face. Returns the y below it. */
    inline int heading (Canvas& c, const String& s, int x, int y, int w, float size = 40.0f, juce::Colour col = ink)
    {
        const int h = (int) (size * 1.2f);
        c.text (s, { x, y, w, h }, serif (size), col);
        return y + h;
    }

    inline void sectionTitle (Canvas& c, const String& s, int x, int y, int w, float size = 23.0f)
    {
        c.text (s, { x, y, w, (int) (size * 1.3f) }, serif (size, false), ink);
    }

    /** A segmented control. Returns its width. */
    int segmented (Canvas&, int x, int y, const juce::StringArray& items, int selected, std::function<void (int)> onPick,
                   bool dark = false, int height = 36);

    /** Underlined tabs. Draws the divider across `width`. */
    void tabs (Canvas&, int x, int y, int width, const juce::StringArray& items, int selected, std::function<void (int)> onPick);

    /** A date block: "SUN" over "15". */
    void dateBlock (Canvas&, Rectangle<int>, const Date&, bool dark = false);

    /** Where in-app dialogs appear (the main window's content). Set once at startup. */
    void setDialogHost (juce::Component*);

    /** One-line text field dialog(s). */
    void askText (const String& title, const String& message, const juce::StringArray& labels, const juce::StringArray& defaults,
                  const String& okText, std::function<void (juce::StringArray)> onOk);

    void confirm (const String& title, const String& message, const String& okText, std::function<void()> onOk);

    /** Shows a menu of choices under the mouse. */
    void choose (const juce::StringArray& items, std::function<void (int)> onPick, int ticked = -1);

    /** Shared text editor styling. */
    void styleEditor (juce::TextEditor&, const String& placeholder, bool multiLine = false, bool dark = false);

    /** Sunday-sized weekly dates starting at `from`, used by pickers. */
    juce::Array<Date> nextSundays (Date from, int count);

    String plural (int n, const String& one, const String& many = {});

    /** Draws a chord chart (chords above lyrics). Returns its height. `size` is the lyric text height. */
    int chart (Canvas&, const String& chartText, int x, int y, int w, float size, bool dark, int maxLines = 0);
} // namespace ui
} // namespace hmd
