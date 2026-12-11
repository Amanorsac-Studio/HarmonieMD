#include "Theme.h"
#include <BinaryData.h>

namespace hmd::theme
{
namespace
{
    juce::Typeface::Ptr sansRegular, sansSemibold, sansBold;

    juce::Typeface::Ptr load (const void* data, int size)
    {
        return juce::Typeface::createSystemTypefaceFor (data, (size_t) size);
    }
} // namespace

void loadFonts()
{
    if (sansRegular != nullptr)
        return;
    // Inter (SIL OFL 1.1, Resources/fonts/OFL-Inter.txt): the same face the web app uses.
    sansRegular  = load (HarmonieAssets::InterRegular_ttf,  HarmonieAssets::InterRegular_ttfSize);
    sansSemibold = load (HarmonieAssets::InterSemiBold_ttf, HarmonieAssets::InterSemiBold_ttfSize);
    sansBold     = load (HarmonieAssets::InterBold_ttf,     HarmonieAssets::InterBold_ttfSize);
}

juce::Font sans (float height, Weight w)
{
    loadFonts();
    auto tf = w == Weight::Bold ? sansBold : w == Weight::Semibold ? sansSemibold : sansRegular;
    // Inter sets large for its size; 0.94 keeps the layout's sizes reading as they did.
    return juce::Font (juce::FontOptions (tf).withHeight (height * 0.94f).withKerningFactor (height >= 20.0f ? -0.015f : 0.0f));
}

/** Titles: Inter Bold, set a little smaller and tighter than body text (there is no serif any more). */
juce::Font serif (float height, bool bold)
{
    loadFonts();
    return juce::Font (juce::FontOptions (bold ? sansBold : sansSemibold).withHeight (height * 0.88f).withKerningFactor (-0.022f));
}

Colour partColour (const juce::String& part)
{
    const auto p = part.toLowerCase();
    if (p.contains ("soprano") || p.contains ("vocal")) return Colour (0xFF7C6AC9);
    if (p.contains ("alto"))                            return Colour (0xFF0F8C80);
    if (p.contains ("tenor"))                           return Colour (0xFF2F6FB0);
    if (p == "bass voice")                              return Colour (0xFF5B7F2B);
    if (p.contains ("bass"))                            return Colour (0xFF2F6FB0);
    if (p.contains ("drum"))                            return Colour (0xFF8C5A2B);
    if (p.contains ("guitar"))                          return Colour (0xFFB7791F);
    if (p.contains ("key") || p.contains ("piano"))     return Colour (0xFF204C3B);
    if (p.contains ("take"))                            return red;
    return faint;
}

// ---------------------------------------------------------------------------
LookAndFeel::LookAndFeel()
{
    loadFonts();
    using L = juce::LookAndFeel_V4;
    setColourScheme (L::ColourScheme (bg, surface, surface, line, ink, green, juce::Colours::white, surface, ink));

    setColour (juce::ResizableWindow::backgroundColourId, bg);
    setColour (juce::TextEditor::backgroundColourId, surface);
    setColour (juce::TextEditor::textColourId, ink);
    setColour (juce::TextEditor::outlineColourId, control);
    setColour (juce::TextEditor::focusedOutlineColourId, green);
    setColour (juce::TextEditor::highlightColourId, greenSoft);
    setColour (juce::TextEditor::highlightedTextColourId, ink);
    setColour (juce::CaretComponent::caretColourId, ink);
    setColour (juce::ComboBox::backgroundColourId, surface);
    setColour (juce::ComboBox::textColourId, ink);
    setColour (juce::ComboBox::outlineColourId, control);
    setColour (juce::ComboBox::arrowColourId, muted);
    setColour (juce::PopupMenu::backgroundColourId, surface);
    setColour (juce::PopupMenu::textColourId, ink);
    setColour (juce::PopupMenu::highlightedBackgroundColourId, greenSoft);
    setColour (juce::PopupMenu::highlightedTextColourId, ink);
    setColour (juce::TextButton::buttonColourId, surface);
    setColour (juce::TextButton::textColourOffId, ink);
    setColour (juce::TextButton::textColourOnId, juce::Colours::white);
    setColour (juce::ToggleButton::textColourId, ink);
    setColour (juce::ToggleButton::tickColourId, green);
    setColour (juce::Label::textColourId, ink);
    setColour (juce::ListBox::backgroundColourId, surface);
    setColour (juce::ScrollBar::thumbColourId, faint);
    setColour (juce::Slider::thumbColourId, surface);
    setColour (juce::Slider::trackColourId, green);
    setColour (juce::Slider::backgroundColourId, lineSoft);
    setColour (juce::AlertWindow::backgroundColourId, surface);
    setColour (juce::AlertWindow::textColourId, ink);
    setColour (juce::AlertWindow::outlineColourId, line);
    setColour (juce::TooltipWindow::backgroundColourId, ink);
    setColour (juce::TooltipWindow::textColourId, juce::Colours::white);
}

juce::Typeface::Ptr LookAndFeel::getTypefaceForFont (const juce::Font& f)
{
    loadFonts();
    if (f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() || f.getTypefaceName() == "<Sans-Serif>")
        return f.isBold() ? sansSemibold : sansRegular;
    return LookAndFeel_V4::getTypefaceForFont (f);
}

juce::Font LookAndFeel::getTextButtonFont (juce::TextButton&, int) { return sans (15.0f, Weight::Semibold); }
juce::Font LookAndFeel::getComboBoxFont (juce::ComboBox&)          { return sans (15.0f); }
juce::Font LookAndFeel::getPopupMenuFont()                         { return sans (15.0f); }
juce::Font LookAndFeel::getLabelFont (juce::Label&)                { return sans (15.0f); }

void LookAndFeel::drawButtonBackground (juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down)
{
    auto r = b.getLocalBounds().toFloat().reduced (0.5f);
    const bool primary = b.getProperties()["primary"];
    const bool danger = b.getProperties()["danger"];
    const auto main = danger ? red : green;
    auto fillC = primary ? main : surface;
    if (over)  fillC = primary ? main.darker (0.18f) : surface2;
    if (down)  fillC = fillC.darker (0.08f);
    g.setColour (fillC);
    g.fillRoundedRectangle (r, 8.0f);
    g.setColour (primary ? main : control);
    g.drawRoundedRectangle (r, 8.0f, 1.0f);
    if (b.hasKeyboardFocus (true))
    {
        g.setColour (main.withAlpha (0.35f));
        g.drawRoundedRectangle (r.expanded (2.0f), 10.0f, 2.0f);
    }
}

// Menus: roomier rows, a soft rounded highlight and a tick for the current choice.
void LookAndFeel::getIdealPopupMenuItemSize (const juce::String& text, bool isSeparator, int, int& idealWidth, int& idealHeight)
{
    if (isSeparator) { idealWidth = 50; idealHeight = 9; return; }
    idealHeight = 38;
    idealWidth = juce::GlyphArrangement::getStringWidthInt (sans (15.0f), text) + 64;
}

void LookAndFeel::drawPopupMenuBackground (juce::Graphics& g, int width, int height)
{
    g.fillAll (surface);
    g.setColour (line);
    g.drawRect (0, 0, width, height, 1);
}

void LookAndFeel::drawPopupMenuItem (juce::Graphics& g, const juce::Rectangle<int>& area, bool isSeparator, bool isActive, bool isHighlighted, bool isTicked,
                                     bool, const juce::String& text, const juce::String&, const juce::Drawable*, const juce::Colour*)
{
    if (isSeparator)
    {
        g.setColour (lineSoft);
        g.fillRect (area.reduced (10, 0).withSizeKeepingCentre (area.getWidth() - 20, 1));
        return;
    }
    auto r = area.reduced (5, 2);
    if (isHighlighted && isActive)
    {
        g.setColour (greenSoft);
        g.fillRoundedRectangle (r.toFloat(), 7.0f);
    }
    g.setColour (isActive ? ink : faint);
    g.setFont (sans (15.0f, isTicked ? Weight::Semibold : Weight::Regular));
    g.drawText (text, r.withTrimmedLeft (34).withTrimmedRight (8), juce::Justification::centredLeft, true);
    if (isTicked)
    {
        juce::Path tick;
        const float x = (float) r.getX() + 12.0f, y = (float) r.getCentreY();
        tick.startNewSubPath (x, y);
        tick.lineTo (x + 4.5f, y + 4.5f);
        tick.lineTo (x + 12.0f, y - 5.0f);
        g.setColour (green);
        g.strokePath (tick, juce::PathStrokeType (2.0f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    }
}

void LookAndFeel::fillTextEditorBackground (juce::Graphics& g, int w, int h, juce::TextEditor& e)
{
    g.setColour (e.findColour (juce::TextEditor::backgroundColourId));
    g.fillRoundedRectangle (0, 0, (float) w, (float) h, 8.0f);
}

void LookAndFeel::drawTextEditorOutline (juce::Graphics& g, int w, int h, juce::TextEditor& e)
{
    if (! e.isEnabled())
        return;
    const bool focus = e.hasKeyboardFocus (true) && ! e.isReadOnly();
    g.setColour (focus ? green : e.findColour (juce::TextEditor::outlineColourId));
    g.drawRoundedRectangle (0.5f, 0.5f, (float) w - 1.0f, (float) h - 1.0f, 8.0f, focus ? 2.0f : 1.0f);
}

void LookAndFeel::drawComboBox (juce::Graphics& g, int w, int h, bool, int, int, int, int, juce::ComboBox& box)
{
    auto r = juce::Rectangle<float> (0, 0, (float) w, (float) h).reduced (0.5f);
    g.setColour (box.findColour (juce::ComboBox::backgroundColourId));
    g.fillRoundedRectangle (r, 8.0f);
    g.setColour (box.hasKeyboardFocus (true) ? green : box.findColour (juce::ComboBox::outlineColourId));
    g.drawRoundedRectangle (r, 8.0f, box.hasKeyboardFocus (true) ? 2.0f : 1.0f);

    juce::Path arrow;
    const float cx = (float) w - 16.0f, cy = (float) h * 0.5f;
    arrow.startNewSubPath (cx - 4.0f, cy - 2.0f);
    arrow.lineTo (cx, cy + 2.0f);
    arrow.lineTo (cx + 4.0f, cy - 2.0f);
    g.setColour (box.findColour (juce::ComboBox::arrowColourId));
    g.strokePath (arrow, juce::PathStrokeType (1.6f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
}

void LookAndFeel::positionComboBoxText (juce::ComboBox& box, juce::Label& label)
{
    label.setBounds (8, 1, box.getWidth() - 34, box.getHeight() - 2);
    label.setFont (getComboBoxFont (box));
}

void LookAndFeel::drawToggleButton (juce::Graphics& g, juce::ToggleButton& b, bool over, bool)
{
    // A switch: the label sits on the left, the track on the right.
    const float tw = 44.0f, th = 26.0f;
    auto bounds = b.getLocalBounds().toFloat();
    auto track = juce::Rectangle<float> (bounds.getRight() - tw - 2.0f, bounds.getCentreY() - th / 2, tw, th);
    const bool on = b.getToggleState();
    g.setColour (on ? green : Colour (0xFFC9C5BB));
    g.fillRoundedRectangle (track, th / 2);
    g.setColour (juce::Colours::white);
    const float knob = th - 6.0f;
    g.fillEllipse (on ? track.getRight() - knob - 3.0f : track.getX() + 3.0f, track.getY() + 3.0f, knob, knob);
    if (b.hasKeyboardFocus (false))
    {
        g.setColour (green.withAlpha (0.5f));
        g.drawRoundedRectangle (track.expanded (2.0f), th / 2 + 2.0f, 2.0f);
    }
    g.setColour (over ? ink : inkSoft);
    g.setFont (sans (15.0f));
    g.drawText (b.getButtonText(), bounds.withTrimmedRight (tw + 12.0f).toNearestInt(), juce::Justification::centredLeft);
}

void LookAndFeel::drawLinearSlider (juce::Graphics& g, int x, int y, int w, int h, float pos, float, float,
                                    juce::Slider::SliderStyle style, juce::Slider& s)
{
    const bool vertical = style == juce::Slider::LinearVertical;
    const auto trackC = s.findColour (juce::Slider::trackColourId);
    if (vertical)
    {
        const float cx = x + w * 0.5f;
        auto track = juce::Rectangle<float> (cx - 5.0f, (float) y, 10.0f, (float) h);
        g.setColour (lineSoft);
        g.fillRoundedRectangle (track, 5.0f);
        g.setColour (trackC);
        g.fillRoundedRectangle (track.withTop (pos), 5.0f);
        auto knob = juce::Rectangle<float> (cx - 18.0f, pos - 11.0f, 36.0f, 22.0f);
        g.setColour (juce::Colours::white);
        g.fillRoundedRectangle (knob, 6.0f);
        g.setColour (s.hasKeyboardFocus (false) ? green : Colour (0xFF9AA19D));
        g.drawRoundedRectangle (knob, 6.0f, s.hasKeyboardFocus (false) ? 2.0f : 1.0f);
    }
    else
    {
        const float cy = y + h * 0.5f;
        auto track = juce::Rectangle<float> ((float) x, cy - 3.0f, (float) w, 6.0f);
        g.setColour (lineSoft);
        g.fillRoundedRectangle (track, 3.0f);
        g.setColour (trackC);
        g.fillRoundedRectangle (track.withRight (pos), 3.0f);
        g.setColour (juce::Colours::white);
        g.fillEllipse (pos - 9.0f, cy - 9.0f, 18.0f, 18.0f);
        g.setColour (s.hasKeyboardFocus (false) ? green : Colour (0xFF9AA19D));
        g.drawEllipse (pos - 9.0f, cy - 9.0f, 18.0f, 18.0f, s.hasKeyboardFocus (false) ? 2.0f : 1.0f);
    }
}

void LookAndFeel::drawScrollbar (juce::Graphics& g, juce::ScrollBar&, int x, int y, int w, int h, bool vertical,
                                 int thumbStart, int thumbSize, bool over, bool down)
{
    auto thumb = vertical ? juce::Rectangle<int> (x + 2, thumbStart, w - 4, thumbSize)
                          : juce::Rectangle<int> (thumbStart, y + 2, thumbSize, h - 4);
    g.setColour (faint.withAlpha (over || down ? 0.7f : 0.4f));
    g.fillRoundedRectangle (thumb.toFloat(), 4.0f);
}
} // namespace hmd::theme
