#pragma once

#include <juce_gui_extra/juce_gui_extra.h>

namespace hmd::theme
{
using juce::Colour;

// Light surfaces
inline const Colour bg        { 0xFFF7F6F2 };
inline const Colour surface   { 0xFFFFFFFF };
inline const Colour surface2  { 0xFFFBFAF7 };
inline const Colour sunken    { 0xFFF3F1EB };
inline const Colour ink       { 0xFF202724 };
inline const Colour inkSoft   { 0xFF36403C };
inline const Colour muted     { 0xFF5E6863 };
inline const Colour faint     { 0xFF8C948F };
inline const Colour line      { 0xFFE4E1D9 };
inline const Colour lineSoft  { 0xFFEEEBE4 };
inline const Colour control   { 0xFFCFCBC1 };
inline const Colour rail      { 0xFFF0EEE8 };   // sidebar: one step below the page

// Brand
inline const Colour green     { 0xFF204C3B };
inline const Colour greenDark { 0xFF163628 };
inline const Colour greenSoft { 0xFFE9F1EC };
inline const Colour greenTint { 0xFFF3F7F4 };
inline const Colour onGreen   { 0xFFDCE8E2 };

// Status (each also has a text label wherever it appears)
inline const Colour okBg      { 0xFFE1EEE6 };
inline const Colour okText    { 0xFF1C5A40 };
inline const Colour amberBg   { 0xFFFBEBCB };
inline const Colour amberText { 0xFF7A4600 };
inline const Colour amberLine { 0xFFE7C27A };
inline const Colour amberTint { 0xFFFFFBF2 };
inline const Colour redBg     { 0xFFF6DEDA };
inline const Colour redText   { 0xFF972B21 };
inline const Colour red       { 0xFFB4371F };
inline const Colour openLine  { 0xFF7D8782 };
inline const Colour openText  { 0xFF3F4944 };
inline const Colour draftBg   { 0xFFECEAE4 };
inline const Colour draftText { 0xFF4A5450 };
inline const Colour keyBg     { 0xFFE7E4F2 };
inline const Colour keyText   { 0xFF3B2F75 };

// Dark surfaces (run view, MD mode, chart reader)
inline const Colour dBg       { 0xFF121815 };
inline const Colour dPanel    { 0xFF1A221E };
inline const Colour dRaised   { 0xFF1B2420 };
inline const Colour dLine     { 0xFF2A3631 };
inline const Colour dControl  { 0xFF34413B };
inline const Colour dText     { 0xFFEEF2EF };
inline const Colour dMuted    { 0xFFA3B0A9 };
inline const Colour dGreen    { 0xFF3E8E6A };
inline const Colour dGreenBg  { 0xFF24533F };
inline const Colour dAccent   { 0xFF9FD4BA };
inline const Colour dAmber    { 0xFFE7C27A };
inline const Colour dKeyBg    { 0xFF2E2A44 };
inline const Colour dKeyText  { 0xFFCFC6FF };

/** Colour for a part / stem name in Studio. */
Colour partColour (const juce::String& part);

enum class Weight { Regular, Semibold, Bold };

juce::Font sans (float height, Weight = Weight::Regular);
juce::Font serif (float height, bool bold = true);

/** Loads the bundled fonts. Call once at startup. */
void loadFonts();

class LookAndFeel : public juce::LookAndFeel_V4
{
public:
    LookAndFeel();

    juce::Typeface::Ptr getTypefaceForFont (const juce::Font&) override;
    juce::Font getTextButtonFont (juce::TextButton&, int) override;
    juce::Font getComboBoxFont (juce::ComboBox&) override;
    juce::Font getPopupMenuFont() override;
    juce::Font getLabelFont (juce::Label&) override;

    void drawButtonBackground (juce::Graphics&, juce::Button&, const juce::Colour&, bool over, bool down) override;
    void fillTextEditorBackground (juce::Graphics&, int w, int h, juce::TextEditor&) override;
    void drawTextEditorOutline (juce::Graphics&, int w, int h, juce::TextEditor&) override;
    void drawComboBox (juce::Graphics&, int w, int h, bool down, int bx, int by, int bw, int bh, juce::ComboBox&) override;
    void positionComboBoxText (juce::ComboBox&, juce::Label&) override;
    void drawToggleButton (juce::Graphics&, juce::ToggleButton&, bool over, bool down) override;
    void drawLinearSlider (juce::Graphics&, int x, int y, int w, int h, float pos, float minPos, float maxPos,
                           juce::Slider::SliderStyle, juce::Slider&) override;
    void drawScrollbar (juce::Graphics&, juce::ScrollBar&, int x, int y, int w, int h, bool vertical,
                        int thumbStart, int thumbSize, bool over, bool down) override;
    int getDefaultScrollbarWidth() override { return 10; }
    void getIdealPopupMenuItemSize (const juce::String& text, bool isSeparator, int standardHeight, int& idealWidth, int& idealHeight) override;
    void drawPopupMenuBackground (juce::Graphics&, int width, int height) override;
    void drawPopupMenuItem (juce::Graphics&, const juce::Rectangle<int>& area, bool isSeparator, bool isActive, bool isHighlighted, bool isTicked,
                            bool hasSubMenu, const juce::String& text, const juce::String& shortcutKeyText, const juce::Drawable* icon,
                            const juce::Colour* textColour) override;
};
} // namespace hmd::theme
