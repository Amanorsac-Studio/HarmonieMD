#pragma once

#include "Theme.h"
#include "../Model/Types.h"

namespace hmd
{
enum class Icon
{
    None, Logo, Home, Plans, Calendar, Grid, Teams, Person, Music, Message, Mic, Sliders, PlayCircle,
    Template, Chart, Gear, Search, Bell, Pin, Clock, Check, Cross, Mail, ChevronRight, ChevronLeft,
    ChevronDown, ChevronUp, Plus, Play, Pause, Stop, Record, SkipBack, SkipForward, File, Inbox, Lock,
    Heart, Cup, Exit, Loop, Metronome, Edit, Trash, Download, Upload, Monitor, Guitar, Swap
};

/** Strokes (or fills) one of the app's line icons inside `area`. */
void drawIcon (juce::Graphics&, Icon, juce::Rectangle<float> area, juce::Colour, float stroke = 1.7f);

enum class Tone { Pending, Declined, Ok, Open, Draft, Info, Key, Danger, DarkOk, DarkKey, DarkPending };
enum class BtnStyle { Primary, Secondary, Ghost, Danger, Dark, DarkPrimary, Link, Chip, ChipOn, DarkChip, DarkChipOn };

/** Invisible, focusable button that sits over painted content and gives it a click
    target, keyboard focus and an accessible name. */
class HitButton : public juce::Button
{
public:
    HitButton() : juce::Button ({}) { setWantsKeyboardFocus (true); }
    std::function<void()> action;
    bool rowStyle = false;
    bool darkStyle = false;
    float radius = 8.0f;

    using juce::Button::clicked;
    void clicked() override { if (action) action(); }
    void paintButton (juce::Graphics&, bool over, bool down) override;
};

class Page;

/** The rows of one list that can be reordered by dragging. A page keeps one per list. */
struct DragList
{
    juce::Array<juce::Rectangle<int>> rows;
    int dragging = -1, target = -1;     // target = the slot the row would land in (0..rows.size())
};

/** The handle a row is dragged by. Up/Down arrow keys move the row too. */
class DragGrip : public juce::Component
{
public:
    DragGrip() { setWantsKeyboardFocus (true); setMouseCursor (juce::MouseCursor::UpDownResizeCursor); }
    DragList* list = nullptr;
    int index = 0;
    std::function<void (int from, int to)> onMove;

    void paint (juce::Graphics&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;
    bool keyPressed (const juce::KeyPress&) override;
    void focusGained (FocusChangeType) override { repaint(); }
    void focusLost (FocusChangeType) override { repaint(); }
};

/** Immediate-mode drawing for pages. The same render() runs twice: once with no Graphics
    to lay out hit areas and child components, then again to paint. */
class Canvas
{
public:
    Canvas (Page& owner, juce::Graphics* graphics);

    bool painting() const { return g != nullptr; }
    int width() const;
    int height() const;

    // Drawing
    void fill (juce::Rectangle<float>, juce::Colour, float radius = 0.0f);
    void fill (juce::Rectangle<int> r, juce::Colour c, float radius = 0.0f) { fill (r.toFloat(), c, radius); }
    void outline (juce::Rectangle<float>, juce::Colour, float radius = 0.0f, float thickness = 1.0f);
    void dashed (juce::Rectangle<float>, juce::Colour, float radius = 7.0f);
    void hline (int y, int x1, int x2, juce::Colour = theme::lineSoft);
    void vline (int x, int y1, int y2, juce::Colour = theme::lineSoft);
    void text (const juce::String&, juce::Rectangle<int>, const juce::Font&, juce::Colour,
               juce::Justification = juce::Justification::centredLeft);
    /** Wrapped text. Returns its height. */
    int paragraph (const juce::String&, int x, int y, int w, const juce::Font&, juce::Colour, int maxLines = 0);
    static int measure (const juce::String&, const juce::Font&);
    static int paragraphHeight (const juce::String&, int w, const juce::Font&);

    int badge (int x, int centreY, Tone, const juce::String&);
    static int badgeWidth (const juce::String&);
    void card (juce::Rectangle<int>, juce::Colour bg = theme::surface, juce::Colour border = theme::line, float radius = 8.0f);
    void icon (Icon, juce::Rectangle<float>, juce::Colour, float stroke = 1.7f);
    void iconCircle (Icon, juce::Rectangle<float>, juce::Colour bg, juce::Colour fg);
    /** A picture scaled to fill `r` (cropped to it), with rounded corners. */
    void image (const juce::Image&, juce::Rectangle<float> r, float radius = 6.0f);
    void avatar (juce::Rectangle<float>, const juce::String& initials, juce::Colour bg = theme::greenSoft, juce::Colour fg = theme::green);
    void keyChip (int x, int centreY, const juce::String& key, bool dark = false);
    void progress (juce::Rectangle<float>, float fraction, juce::Colour fillColour = theme::green, juce::Colour track = theme::lineSoft);
    void waveform (juce::Rectangle<float>, const std::vector<float>& peaks, juce::Colour, double fromFraction = 0.0, double toFraction = 1.0);

    // Interaction
    void button (juce::Rectangle<int>, const juce::String& label, BtnStyle, std::function<void()>,
                 Icon = Icon::None, bool enabled = true, const juce::String& accessibleName = {});
    static int buttonWidth (const juce::String& label, Icon = Icon::None);
    void iconButton (juce::Rectangle<int>, Icon, const juce::String& accessibleName, std::function<void()>,
                     juce::Colour colour = theme::ink, bool dark = false);
    void hit (juce::Rectangle<int>, const juce::String& accessibleName, std::function<void()>, bool dark = false, float radius = 0.0f);
    void place (juce::Component&, juce::Rectangle<int>);
    /** Makes row `index` of a list draggable by `handle`. `onMove (from, to)` gets the new position. */
    void grip (DragList&, int index, juce::Rectangle<int> row, juce::Rectangle<int> handle, const juce::String& accessibleName,
               std::function<void (int from, int to)> onMove);
    /** While a row is being dragged, shows where it would land. Call after drawing the list. */
    void dropLine (const DragList&, int x, int w);
    bool hovered (juce::Rectangle<int>) const;
    bool pressed (juce::Rectangle<int>) const;

    void setContentHeight (int h);

    juce::Graphics* g;
    Page& page;
};

class AppContext;

/** A screen in the app. Subclasses implement render(). */
class Page : public juce::Component
{
public:
    explicit Page (AppContext& context);
    ~Page() override;

    virtual juce::String title() const = 0;
    virtual void render (Canvas&) = 0;
    virtual bool fullScreen() const { return false; }
    virtual bool dark() const { return false; }
    virtual bool scrolls() const { return true; }

    /** Re-run layout (after data or local state changes) and repaint. */
    void refresh();

    /** Called by the shell when the store changes. */
    virtual void dataChanged() { refresh(); }

    /** Wraps a callback that arrives later (a network reply) so it does nothing
        if this page was closed in the meantime. */
    template <typename Fn>
    auto safely (Fn fn)
    {
        return [safe = juce::Component::SafePointer<Page> (this), fn = std::move (fn)] (auto&&... args) mutable
        {
            if (safe != nullptr) fn (std::forward<decltype (args)> (args)...);
        };
    }

    int getContentHeight() const { return contentHeight; }

    /** Set by the shell: asked to resize the page when its content height changes. */
    std::function<void (int)> onContentHeight;

    void paint (juce::Graphics&) override;
    void resized() override;

protected:
    AppContext& ctx;

private:
    friend class Canvas;
    struct HitSpec
    {
        juce::Rectangle<int> bounds;
        juce::String name;
        std::function<void()> action;
        bool row = false, dark = false, enabled = true;
        float radius = 8.0f;
    };

    void layoutPass();
    HitButton* hitAt (juce::Rectangle<int>) const;

    struct GripSpec
    {
        juce::Rectangle<int> bounds;
        juce::String name;
        DragList* list = nullptr;
        int index = 0;
        std::function<void (int, int)> onMove;
    };

    juce::OwnedArray<HitButton> hits;
    juce::Array<HitSpec> pendingHits;
    juce::OwnedArray<DragGrip> grips;
    juce::Array<GripSpec> pendingGrips;
    juce::Array<juce::Component*> placed;
    int contentHeight = 0;
    bool inLayout = false;
};
} // namespace hmd
