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

    /** Small grey label over a group. Sentence case: a label, not a shout. */
    inline void eyebrow (Canvas& c, const String& s, int x, int y, int w, juce::Colour col = muted)
    {
        const auto label = s.length() > 1 && s == s.toUpperCase() ? s.substring (0, 1) + s.substring (1).toLowerCase() : s;
        c.text (label, { x, y, w, 16 }, sans (12.5f, Weight::Semibold), col == muted ? faint : col);
    }

    /** Page title in the serif face. Returns the y below it. */
    inline int heading (Canvas& c, const String& s, int x, int y, int w, float size = 30.0f, juce::Colour col = ink)
    {
        size = juce::jmin (size, 32.0f);   // page titles: present, not loud
        const int h = (int) (size * 1.3f);
        c.text (s, { x, y, w, h }, serif (size), col);
        return y + h;
    }

    /** Section heading inside a page: the UI face, so only page titles carry the serif. */
    inline void sectionTitle (Canvas& c, const String& s, int x, int y, int w, float size = 23.0f)
    {
        c.text (s, { x, y, w, (int) (size * 1.3f) }, sans (juce::jlimit (15.0f, 18.0f, size * 0.74f), Weight::Semibold), ink);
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
