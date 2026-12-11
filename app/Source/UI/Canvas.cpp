#include "Canvas.h"

namespace hmd
{
// ---------------------------------------------------------------------------
// Icons (24 × 24 line icons)
// ---------------------------------------------------------------------------
namespace
{
    juce::String circle (float cx, float cy, float r)
    {
        return "M" + juce::String (cx - r) + " " + juce::String (cy) + " a" + juce::String (r) + " " + juce::String (r)
             + " 0 1 0 " + juce::String (2 * r) + " 0 a" + juce::String (r) + " " + juce::String (r) + " 0 1 0 "
             + juce::String (-2 * r) + " 0 ";
    }

    juce::String rect (float x, float y, float w, float h, float rx)
    {
        auto s = [] (float v) { return juce::String (v); };
        return "M" + s (x + rx) + " " + s (y) + " H" + s (x + w - rx) + " A" + s (rx) + " " + s (rx) + " 0 0 1 " + s (x + w) + " " + s (y + rx)
             + " V" + s (y + h - rx) + " A" + s (rx) + " " + s (rx) + " 0 0 1 " + s (x + w - rx) + " " + s (y + h)
             + " H" + s (x + rx) + " A" + s (rx) + " " + s (rx) + " 0 0 1 " + s (x) + " " + s (y + h - rx)
             + " V" + s (y + rx) + " A" + s (rx) + " " + s (rx) + " 0 0 1 " + s (x + rx) + " " + s (y) + " Z ";
    }

    juce::String iconPathData (Icon i, bool& filled)
    {
        filled = false;
        switch (i)
        {
            case Icon::Logo:        return "M5 21V10a7 7 0 0 1 14 0v11M3 21h18M12 3v18M8.5 21v-6M15.5 21v-6";
            case Icon::Home:        return "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z";
            case Icon::Plans:       return "M12 3l9 5-9 5-9-5z M3 12.5l9 5 9-5 M3 16.5l9 5 9-5";
            case Icon::Calendar:    return rect (3, 5, 18, 16, 2) + "M3 10h18M8 3v4M16 3v4";
            case Icon::Grid:        return rect (3, 3, 18, 18, 2) + "M3 9h18M3 15h18M9 3v18";
            case Icon::Teams:       return circle (9, 8, 3.5f) + "M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5" + circle (17, 9, 2.5f) + "M17 14.5c2.3.3 3.9 2 4.5 4.5";
            case Icon::Person:      return circle (12, 8, 4) + "M4 21c1-4 4.2-6 8-6s7 2 8 6";
            case Icon::Music:       return "M9 18V5l11-2v13" + circle (6, 18, 3) + circle (17, 16, 3);
            case Icon::Message:     return "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z";
            case Icon::Mic:         return rect (9, 3, 6, 11, 3) + "M5 11a7 7 0 0 0 14 0M12 18v3";
            case Icon::Sliders:     return "M6 4v16M12 4v16M18 4v16M4 14h4M10 8h4M16 16h4";
            case Icon::PlayCircle:  return circle (12, 12, 9) + "M10 8.5l5.5 3.5-5.5 3.5z";
            case Icon::Template:    return rect (4, 3, 16, 18, 2) + "M8 8h8M8 12h8M8 16h5";
            case Icon::Chart:       return "M3 20h18M6 20V11M11 20V5M16 20v-6M21 20V9";
            case Icon::Gear:        return circle (12, 12, 3) + "M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1";
            case Icon::Search:      return circle (11, 11, 7) + "M20 20l-3.5-3.5";
            case Icon::Bell:        return "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0";
            case Icon::Pin:         return "M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" + circle (12, 9, 2.5f);
            case Icon::Clock:       return circle (12, 12, 9) + "M12 7v5l3 2";
            case Icon::Check:       return "M5 12.5l4.5 4.5L19 7.5";
            case Icon::Cross:       return "M6 6l12 12M18 6L6 18";
            case Icon::Mail:        return rect (3, 5, 18, 14, 2) + "M3.5 6.5l8.5 6 8.5-6";
            case Icon::ChevronRight:return "M9 5l7 7-7 7";
            case Icon::ChevronLeft: return "M15 5l-7 7 7 7";
            case Icon::ChevronDown: return "M6 9l6 6 6-6";
            case Icon::ChevronUp:   return "M6 15l6-6 6 6";
            case Icon::Plus:        return "M12 5v14M5 12h14";
            case Icon::Play:        filled = true; return "M7 4.5v15l13-7.5z";
            case Icon::Pause:       filled = true; return rect (6, 4.5f, 4, 15, 1) + rect (14, 4.5f, 4, 15, 1);
            case Icon::Stop:        filled = true; return rect (6, 6, 12, 12, 2);
            case Icon::Record:      filled = true; return circle (12, 12, 7);
            case Icon::SkipBack:    filled = true; return "M18 5v14L8 12z" + rect (5, 5, 2.5f, 14, 1);
            case Icon::SkipForward: filled = true; return "M6 5v14l10-7z" + rect (16.5f, 5, 2.5f, 14, 1);
            case Icon::File:        return "M6 3h9l4 4v14H6z M14 3v5h5";
            case Icon::Inbox:       return "M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M3 13h5l1 2h6l1-2h5";
            case Icon::Lock:        return rect (5, 11, 14, 10, 2) + "M8 11V8a4 4 0 0 1 8 0v3";
            case Icon::Heart:       return "M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z";
            case Icon::Cup:         return "M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M4 21h13";
            case Icon::Exit:        return "M10 4H5v16h5M14 8l4 4-4 4M18 12H9";
            case Icon::Loop:        return "M4 12a6 6 0 0 1 6-6h8M15 3l3 3-3 3M20 12a6 6 0 0 1-6 6H6M9 21l-3-3 3-3";
            case Icon::Metronome:   return "M8 3h8l3 18H5zM12 17l5-9M8 17h8";
            case Icon::Edit:        return "M4 20h4L19 9l-4-4L4 16zM13 7l4 4";
            case Icon::Trash:       return "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3";
            case Icon::Download:    return "M12 4v11M7 10l5 5 5-5M5 20h14";
            case Icon::Upload:      return "M12 15V4M7 9l5-5 5 5M5 20h14";
            case Icon::Monitor:     return rect (3, 5, 18, 12, 1) + "M8 21h8M12 17v4";
            case Icon::Guitar:      return "M14 10l6-6M17 3l4 4" + circle (9, 15, 5) + "M8 15.5a1 1 0 1 0 1.5-1.5";
            case Icon::Swap:        return "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4";
            case Icon::None:        break;
        }
        return {};
    }

    const juce::Path& iconPath (Icon i, bool& filled)
    {
        static std::map<int, std::pair<juce::Path, bool>> cache;
        auto it = cache.find ((int) i);
        if (it == cache.end())
        {
            bool f = false;
            auto data = iconPathData (i, f);
            it = cache.emplace ((int) i, std::make_pair (juce::Drawable::parseSVGPath (data), f)).first;
        }
        filled = it->second.second;
        return it->second.first;
    }
} // namespace

void drawIcon (juce::Graphics& g, Icon i, juce::Rectangle<float> area, juce::Colour c, float stroke)
{
    if (i == Icon::None)
        return;
    bool filled = false;
    auto p = iconPath (i, filled);
    const float scale = juce::jmin (area.getWidth(), area.getHeight()) / 24.0f;
    p.applyTransform (juce::AffineTransform::scale (scale).translated (area.getCentreX() - 12.0f * scale, area.getCentreY() - 12.0f * scale));
    g.setColour (c);
    if (filled)
        g.fillPath (p);
    else
        g.strokePath (p, juce::PathStrokeType (stroke * juce::jmax (0.8f, scale), juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
}

// ---------------------------------------------------------------------------
// HitButton
// ---------------------------------------------------------------------------
void HitButton::paintButton (juce::Graphics& g, bool over, bool down)
{
    auto r = getLocalBounds().toFloat();
    if (rowStyle && (over || down) && isEnabled())
    {
        g.setColour ((darkStyle ? juce::Colours::white : theme::green).withAlpha (down ? 0.08f : 0.04f));
        g.fillRoundedRectangle (r, radius);
    }
    if (hasKeyboardFocus (false))
    {
        g.setColour (darkStyle ? theme::dAccent : theme::green);
        g.drawRoundedRectangle (r.reduced (1.0f), juce::jmax (4.0f, radius), 2.0f);
    }
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------
Canvas::Canvas (Page& owner, juce::Graphics* graphics) : g (graphics), page (owner) {}

int Canvas::width() const  { return page.getWidth(); }
int Canvas::height() const { return page.getHeight(); }

void Canvas::fill (juce::Rectangle<float> r, juce::Colour c, float radius)
{
    if (! g) return;
    g->setColour (c);
    if (radius > 0.0f) g->fillRoundedRectangle (r, radius);
    else               g->fillRect (r);
}

void Canvas::outline (juce::Rectangle<float> r, juce::Colour c, float radius, float thickness)
{
    if (! g) return;
    g->setColour (c);
    g->drawRoundedRectangle (r.reduced (thickness * 0.5f), radius, thickness);
}

void Canvas::dashed (juce::Rectangle<float> r, juce::Colour c, float radius)
{
    if (! g) return;
    juce::Path p;
    p.addRoundedRectangle (r.reduced (0.75f), radius);
    juce::Path d;
    const float dashes[] = { 4.0f, 3.0f };
    juce::PathStrokeType (1.5f).createDashedStroke (d, p, dashes, 2);
    g->setColour (c);
    g->fillPath (d);
}

void Canvas::hline (int y, int x1, int x2, juce::Colour c)
{
    if (! g) return;
    g->setColour (c);
    g->fillRect (x1, y, x2 - x1, 1);
}

void Canvas::vline (int x, int y1, int y2, juce::Colour c)
{
    if (! g) return;
    g->setColour (c);
    g->fillRect (x, y1, 1, y2 - y1);
}

void Canvas::text (const juce::String& s, juce::Rectangle<int> r, const juce::Font& f, juce::Colour c, juce::Justification j)
{
    if (! g) return;
    g->setFont (f);
    g->setColour (c);
    g->drawText (s, r, j, true);
}

int Canvas::measure (const juce::String& s, const juce::Font& f)
{
    return (int) std::ceil (juce::GlyphArrangement::getStringWidth (f, s));
}

int Canvas::paragraphHeight (const juce::String& s, int w, const juce::Font& f)
{
    if (s.isEmpty() || w <= 0)
        return 0;
    juce::AttributedString as;
    as.append (s, f, theme::ink);
    as.setLineSpacing (f.getHeight() * 0.25f);
    juce::TextLayout layout;
    layout.createLayout (as, (float) w);
    return (int) std::ceil (layout.getHeight());
}

int Canvas::paragraph (const juce::String& s, int x, int y, int w, const juce::Font& f, juce::Colour c, int maxLines)
{
    if (s.isEmpty() || w <= 0)
        return 0;
    juce::AttributedString as;
    as.append (s, f, c);
    as.setLineSpacing (f.getHeight() * 0.25f);
    juce::TextLayout layout;
    layout.createLayout (as, (float) w);
    float h = layout.getHeight();
    if (maxLines > 0 && layout.getNumLines() > maxLines)
        h = layout.getLine (maxLines - 1).getLineBoundsY().getEnd();
    if (g)
    {
        juce::Graphics::ScopedSaveState save (*g);
        g->reduceClipRegion (x, y, w, (int) std::ceil (h));
        layout.draw (*g, { (float) x, (float) y, (float) w, layout.getHeight() });
    }
    return (int) std::ceil (h);
}

int Canvas::badgeWidth (const juce::String& s)
{
    return measure (s, theme::sans (12.5f, theme::Weight::Semibold)) + 16;
}

int Canvas::badge (int x, int centreY, Tone t, const juce::String& s)
{
    const int w = badgeWidth (s);
    if (! g)
        return w;

    using namespace theme;
    juce::Colour bgc, fg;
    bool dash = false;
    switch (t)
    {
        case Tone::Pending:     bgc = amberBg; fg = amberText; break;
        case Tone::Declined:    bgc = redBg;   fg = redText; break;
        case Tone::Danger:      bgc = redBg;   fg = redText; break;
        case Tone::Ok:          bgc = okBg;    fg = okText; break;
        case Tone::Open:        bgc = juce::Colours::transparentBlack; fg = openText; dash = true; break;
        case Tone::Draft:       bgc = draftBg; fg = draftText; break;
        case Tone::Info:        bgc = greenSoft; fg = greenDark; break;
        case Tone::Key:         bgc = keyBg;   fg = keyText; break;
        case Tone::DarkOk:      bgc = dGreenBg; fg = dText; break;
        case Tone::DarkKey:     bgc = dKeyBg;  fg = dKeyText; break;
        case Tone::DarkPending: bgc = juce::Colour (0xFF3B3426); fg = dAmber; break;
    }
    auto r = juce::Rectangle<float> ((float) x, centreY - 10.0f, (float) w, 20.0f);
    if (dash)
        dashed (r, openLine, 5.0f);
    else
        fill (r, bgc, 5.0f);
    // Sentence case reads as a label, not a shout; the colour still carries the state.
    const auto label = s.length() > 1 && s == s.toUpperCase() ? s.substring (0, 1) + s.substring (1).toLowerCase() : s;
    text (label, r.toNearestInt(), sans (12.5f, Weight::Semibold), fg, juce::Justification::centred);
    return w;
}

void Canvas::card (juce::Rectangle<int> r, juce::Colour bgc, juce::Colour border, float radius)
{
    fill (r.toFloat(), bgc, radius);
    outline (r.toFloat(), border, radius);
}

void Canvas::icon (Icon i, juce::Rectangle<float> r, juce::Colour c, float stroke)
{
    if (g) drawIcon (*g, i, r, c, stroke);
}

void Canvas::iconCircle (Icon i, juce::Rectangle<float> r, juce::Colour bgc, juce::Colour fg)
{
    if (! g) return;
    g->setColour (bgc);
    g->fillEllipse (r);
    drawIcon (*g, i, r.reduced (r.getWidth() * 0.25f), fg);
}

void Canvas::image (const juce::Image& img, juce::Rectangle<float> r, float radius)
{
    if (! g || ! img.isValid()) return;
    juce::Graphics::ScopedSaveState save (*g);
    juce::Path clip;
    clip.addRoundedRectangle (r, radius);
    g->reduceClipRegion (clip);
    const float scale = juce::jmax (r.getWidth() / (float) img.getWidth(), r.getHeight() / (float) img.getHeight());
    const float w = img.getWidth() * scale, h = img.getHeight() * scale;
    g->setImageResamplingQuality (juce::Graphics::highResamplingQuality);
    g->drawImage (img, { r.getCentreX() - w * 0.5f, r.getCentreY() - h * 0.5f, w, h });
    g->setColour (juce::Colours::black.withAlpha (0.08f));   // a hairline so light covers keep their edge
    g->drawRoundedRectangle (r.reduced (0.5f), radius, 1.0f);
}

void Canvas::avatar (juce::Rectangle<float> r, const juce::String& initials, juce::Colour bgc, juce::Colour fg)
{
    if (! g) return;
    g->setColour (bgc);
    g->fillEllipse (r);
    text (initials, r.toNearestInt(), theme::sans (r.getHeight() * 0.36f, theme::Weight::Semibold), fg, juce::Justification::centred);
}

void Canvas::keyChip (int x, int centreY, const juce::String& key, bool dark)
{
    if (! g) return;
    const auto label = juce::String (key);
    const int w = juce::jmax (28, measure (label, theme::sans (13.0f, theme::Weight::Bold)) + 12);
    auto r = juce::Rectangle<float> ((float) x, centreY - 11.0f, (float) w, 22.0f);
    fill (r, dark ? theme::dKeyBg : theme::keyBg, 5.0f);
    text (label, r.toNearestInt(), theme::sans (13.0f, theme::Weight::Bold), dark ? theme::dKeyText : theme::keyText, juce::Justification::centred);
}

void Canvas::progress (juce::Rectangle<float> r, float fraction, juce::Colour fc, juce::Colour track)
{
    fill (r, track, r.getHeight() * 0.5f);
    fill (r.withWidth (r.getWidth() * juce::jlimit (0.0f, 1.0f, fraction)), fc, r.getHeight() * 0.5f);
}

void Canvas::waveform (juce::Rectangle<float> r, const std::vector<float>& peaks, juce::Colour c, double from, double to)
{
    if (! g || peaks.empty() || r.getWidth() < 2)
        return;
    g->setColour (c);
    const int n = (int) peaks.size();
    const float mid = r.getCentreY();
    for (int x = 0; x < (int) r.getWidth(); x += 2)
    {
        const double f0 = from + (to - from) * x / r.getWidth();
        const double f1 = from + (to - from) * (x + 2) / r.getWidth();
        int i0 = juce::jlimit (0, n - 1, (int) (f0 * n)), i1 = juce::jlimit (0, n - 1, (int) (f1 * n));
        float p = 0.0f;
        for (int i = i0; i <= i1; ++i)
            p = juce::jmax (p, peaks[(size_t) i]);
        const float h = juce::jmax (1.0f, juce::jmin (1.0f, p * 1.4f) * r.getHeight() * 0.48f);
        g->fillRect (r.getX() + (float) x, mid - h, 1.5f, h * 2.0f);
    }
}

int Canvas::buttonWidth (const juce::String& label, Icon i)
{
    return measure (label, theme::sans (14.0f, theme::Weight::Semibold)) + 26 + (i != Icon::None ? (label.isEmpty() ? 4 : 22) : 0);
}

void Canvas::button (juce::Rectangle<int> r, const juce::String& label, BtnStyle style, std::function<void()> fn,
                     Icon ic, bool enabled, const juce::String& accessibleName)
{
    using namespace theme;
    const bool isDark = style == BtnStyle::Dark || style == BtnStyle::DarkPrimary || style == BtnStyle::DarkChip || style == BtnStyle::DarkChipOn;
    const bool chip = style == BtnStyle::Chip || style == BtnStyle::ChipOn || style == BtnStyle::DarkChip || style == BtnStyle::DarkChipOn;
    // Controls are drawn at a desktop size whatever room the layout gives them.
    const auto face = r.withSizeKeepingCentre (r.getWidth(), juce::jmin (r.getHeight(), chip ? 30 : 34));
    constexpr float radius = 6.0f;

    if (! g)
    {
        Page::HitSpec spec;
        spec.bounds = face;
        spec.name = accessibleName.isNotEmpty() ? accessibleName : label;
        spec.action = std::move (fn);
        spec.enabled = enabled;
        spec.dark = isDark;
        spec.radius = radius;
        page.pendingHits.add (spec);
        return;
    }

    const bool over = hovered (r) && enabled;
    const bool down = pressed (r) && enabled;
    juce::Colour bgc, fg, border;
    bool lift = false;
    switch (style)
    {
        case BtnStyle::Primary:     bgc = over ? greenDark : green; fg = juce::Colours::white; border = bgc; lift = true; break;
        case BtnStyle::Secondary:   bgc = over ? surface2 : surface; fg = ink; border = Colour (0xFFDAD6CC); lift = true; break;
        case BtnStyle::Ghost:       bgc = over ? sunken : juce::Colours::transparentBlack; fg = inkSoft; border = juce::Colours::transparentBlack; break;
        case BtnStyle::Danger:      bgc = over ? redBg : surface; fg = redText; border = Colour (0xFFE3B8B1); lift = true; break;
        case BtnStyle::Dark:        bgc = over ? Colour (0xFF24302B) : dRaised; fg = dText; border = dControl; break;
        case BtnStyle::DarkPrimary: bgc = over ? dGreen.brighter (0.1f) : dGreen; fg = juce::Colours::white; border = bgc; break;
        case BtnStyle::Link:        bgc = juce::Colours::transparentBlack; fg = over ? greenDark : green; border = bgc; break;
        case BtnStyle::Chip:        bgc = over ? sunken : juce::Colours::transparentBlack; fg = inkSoft; border = juce::Colours::transparentBlack; break;
        case BtnStyle::ChipOn:      bgc = greenSoft; fg = greenDark; border = Colour (0xFFB9D2C4); break;
        case BtnStyle::DarkChip:    bgc = over ? Colour (0xFF24302B) : juce::Colours::transparentBlack; fg = dMuted; border = juce::Colours::transparentBlack; break;
        case BtnStyle::DarkChipOn:  bgc = dGreenBg; fg = dText; border = dGreen; break;
    }
    if (down) bgc = bgc.isTransparent() ? sunken.darker (0.04f) : bgc.darker (0.06f);
    if (! enabled) { fg = fg.withAlpha (0.45f); border = border.withAlpha (0.45f); bgc = bgc.withMultipliedAlpha (0.6f); lift = false; }

    auto rf = face.toFloat();
    if (lift && ! down)   // a hairline of shadow so raised buttons sit on the page
        fill (rf.translated (0.0f, 1.0f), juce::Colour (0x0F1B2620), radius);
    fill (rf, bgc, radius);
    if (! border.isTransparent())
        outline (rf, border, radius);

    const auto font = sans (14.0f, Weight::Semibold);
    const int tw = label.isNotEmpty() ? measure (label, font) : 0;
    const int iw = ic != Icon::None ? 16 : 0;
    const int gap = (iw > 0 && tw > 0) ? 7 : 0;
    int x = face.getCentreX() - (tw + iw + gap) / 2;
    if (ic != Icon::None)
    {
        icon (ic, { (float) x, face.getCentreY() - 8.0f, 16.0f, 16.0f }, fg, 1.9f);
        x += iw + gap;
    }
    if (label.isNotEmpty())
        text (label, { x, face.getY(), tw + 2, face.getHeight() }, font, fg, juce::Justification::centredLeft);
}

void Canvas::iconButton (juce::Rectangle<int> r, Icon ic, const juce::String& name, std::function<void()> fn, juce::Colour colour, bool dark)
{
    if (! g)
    {
        Page::HitSpec spec;
        spec.bounds = r;
        spec.name = name;
        spec.action = std::move (fn);
        spec.row = true;
        spec.dark = dark;
        spec.radius = 6.0f;
        page.pendingHits.add (spec);
        return;
    }
    if (hovered (r))
        fill (r.toFloat().withSizeKeepingCentre (juce::jmin (32.0f, (float) r.getWidth()), juce::jmin (32.0f, (float) r.getHeight())),
              dark ? juce::Colours::white.withAlpha (0.08f) : theme::sunken, 6.0f);
    icon (ic, r.toFloat().withSizeKeepingCentre (18.0f, 18.0f), colour, 1.8f);
}

void Canvas::hit (juce::Rectangle<int> r, const juce::String& name, std::function<void()> fn, bool dark, float radius)
{
    if (g)
        return;
    Page::HitSpec spec;
    spec.bounds = r;
    spec.name = name;
    spec.action = std::move (fn);
    spec.row = true;
    spec.dark = dark;
    spec.radius = radius;
    page.pendingHits.add (spec);
}

void Canvas::place (juce::Component& c, juce::Rectangle<int> r)
{
    if (g)
        return;
    if (c.getParentComponent() != &page)
        page.addChildComponent (c);
    c.setBounds (r);
    c.setVisible (true);
    page.placed.add (&c);
}

// ---------------------------------------------------------------------------
// Drag to reorder
// ---------------------------------------------------------------------------
void DragGrip::paint (juce::Graphics& g)
{
    // Six dots, the usual "grab here" mark.
    const auto c = getLocalBounds().toFloat().getCentre();
    g.setColour (isMouseOverOrDragging() || hasKeyboardFocus (false) ? theme::green : theme::faint);
    for (int col = 0; col < 2; ++col)
        for (int row = 0; row < 3; ++row)
            g.fillEllipse (c.x - 5.0f + col * 7.0f, c.y - 8.0f + row * 7.0f, 3.2f, 3.2f);
    if (hasKeyboardFocus (false))
    {
        g.setColour (theme::green);
        g.drawRoundedRectangle (getLocalBounds().toFloat().reduced (1.0f), 5.0f, 1.5f);
    }
}

void DragGrip::mouseDrag (const juce::MouseEvent& e)
{
    if (list == nullptr || getParentComponent() == nullptr) return;
    const int y = e.getEventRelativeTo (getParentComponent()).y;
    int slot = list->rows.size();
    for (int i = 0; i < list->rows.size(); ++i)
        if (y < list->rows[i].getCentreY()) { slot = i; break; }
    if (list->dragging != index || list->target != slot)
    {
        list->dragging = index;
        list->target = slot;
        getParentComponent()->repaint();
    }
}

void DragGrip::mouseUp (const juce::MouseEvent&)
{
    if (list == nullptr || list->dragging < 0) return;
    const int from = list->dragging;
    const int to = list->target > from ? list->target - 1 : list->target;
    list->dragging = list->target = -1;
    if (auto* p = getParentComponent()) p->repaint();
    if (to != from && to >= 0 && onMove)
    {
        auto move = onMove;   // the page may rebuild this grip while handling the move
        move (from, to);
    }
}

bool DragGrip::keyPressed (const juce::KeyPress& k)
{
    if (list == nullptr || ! onMove) return false;
    const int to = k == juce::KeyPress::upKey ? index - 1 : k == juce::KeyPress::downKey ? index + 1 : -1;
    if (to < 0 || to >= list->rows.size()) return k == juce::KeyPress::upKey || k == juce::KeyPress::downKey;
    auto move = onMove;
    move (index, to);
    return true;
}

void Canvas::grip (DragList& list, int index, juce::Rectangle<int> row, juce::Rectangle<int> handle, const juce::String& name,
                   std::function<void (int, int)> onMove)
{
    if (g != nullptr)
    {
        if (list.dragging == index)
            fill (row.toFloat(), theme::green.withAlpha (0.08f), 8.0f);
        return;
    }
    if (index == 0) list.rows.clearQuick();
    list.rows.set (index, row);
    Page::GripSpec spec;
    spec.bounds = handle;
    spec.name = name;
    spec.list = &list;
    spec.index = index;
    spec.onMove = std::move (onMove);
    page.pendingGrips.add (spec);
}

void Canvas::dropLine (const DragList& list, int x, int w)
{
    if (g == nullptr || list.dragging < 0 || list.rows.isEmpty()) return;
    const int y = list.target < list.rows.size() ? list.rows[juce::jmax (0, list.target)].getY() - 2 : list.rows.getLast().getBottom() + 1;
    fill (juce::Rectangle<float> ((float) x, (float) y - 1.5f, (float) w, 3.0f), theme::green, 1.5f);
    fill (juce::Rectangle<float> ((float) x - 4.0f, (float) y - 5.0f, 10.0f, 10.0f), theme::green, 5.0f);
}

bool Canvas::hovered (juce::Rectangle<int> r) const
{
    auto* h = page.hitAt (r);
    return h != nullptr && h->isOver();
}

bool Canvas::pressed (juce::Rectangle<int> r) const
{
    auto* h = page.hitAt (r);
    return h != nullptr && h->isDown();
}

void Canvas::setContentHeight (int h) { page.contentHeight = h; }

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
Page::Page (AppContext& context) : ctx (context)
{
    setOpaque (true);
    setWantsKeyboardFocus (false);
}

Page::~Page() = default;

void Page::refresh()
{
    layoutPass();
    repaint();
}

void Page::resized()
{
    layoutPass();
}

HitButton* Page::hitAt (juce::Rectangle<int> r) const
{
    for (auto* h : hits)
        if (h->getBounds() == r)
            return h;
    return nullptr;
}

void Page::layoutPass()
{
    if (inLayout || getWidth() <= 0)
        return;
    inLayout = true;

    pendingHits.clear();
    pendingGrips.clear();
    placed.clear();
    contentHeight = getHeight();
    Canvas c (*this, nullptr);
    render (c);

    // Reuse hit buttons where possible so keyboard focus survives a refresh.
    while (hits.size() > pendingHits.size())
        hits.removeLast();
    for (int i = 0; i < pendingHits.size(); ++i)
    {
        const auto& spec = pendingHits.getReference (i);
        if (i >= hits.size())
        {
            auto* h = hits.add (new HitButton());
            addAndMakeVisible (h);
        }
        auto* h = hits[i];
        h->setBounds (spec.bounds);
        h->action = spec.action;
        h->rowStyle = spec.row;
        h->darkStyle = spec.dark;
        h->radius = spec.radius;
        h->setTitle (spec.name);
        h->setButtonText (spec.name);
        h->setEnabled (spec.enabled);
        h->setMouseCursor (spec.enabled ? juce::MouseCursor::PointingHandCursor : juce::MouseCursor::NormalCursor);
        h->onStateChange = [this] { repaint(); };
    }

    // Drag handles, reused the same way so a drag in progress survives a refresh.
    while (grips.size() > pendingGrips.size())
        grips.removeLast();
    for (int i = 0; i < pendingGrips.size(); ++i)
    {
        const auto& spec = pendingGrips.getReference (i);
        if (i >= grips.size())
            addAndMakeVisible (grips.add (new DragGrip()));
        auto* gr = grips[i];
        gr->setBounds (spec.bounds);
        gr->list = spec.list;
        gr->index = spec.index;
        gr->onMove = spec.onMove;
        gr->setTitle (spec.name);
        gr->setDescription ("Drag to reorder, or press the up and down arrow keys.");
        gr->toFront (false);
    }

    for (auto* child : getChildren())
    {
        if (dynamic_cast<HitButton*> (child) != nullptr || dynamic_cast<DragGrip*> (child) != nullptr)
            continue;
        if (! placed.contains (child))
            child->setVisible (false);
        else
            child->toFront (false);
    }

    inLayout = false;

    if (scrolls() && contentHeight != getHeight() && onContentHeight)
        onContentHeight (contentHeight);
}

void Page::paint (juce::Graphics& g)
{
    g.fillAll (dark() ? theme::dBg : theme::bg);
    Canvas c (*this, &g);
    render (c);
}
} // namespace hmd
