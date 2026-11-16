#pragma once

#include <juce_gui_basics/juce_gui_basics.h>
#include "../Logic/Harmony.h"

namespace hmd
{
/** A piano-roll editor for the four harmony parts. One part is edited at a time; the others
    show dimmed behind it so the MD sees the chord.

    Mouse: click an empty spot to add a note, drag a note to move it, drag its right edge to
    change its length, right-click or double-click to delete. Keys: Delete, arrow keys
    (up/down a semitone, left/right a grid step), Ctrl+Z to undo. */
class PianoRoll : public juce::Component
{
public:
    PianoRoll();

    void setParts (const harmony::Parts&);
    const harmony::Parts& parts() const { return data; }
    void setActivePart (int index);                 // 0 soprano, 1 alto, 2 tenor, 3 bass
    int activePart() const { return active; }
    void setLength (double seconds);
    void setGrid (double bpm, bool snapOn);         // grid = a quarter of a beat
    bool snapping() const { return snap; }
    void setPlayhead (double seconds);
    void zoom (double factor);
    bool canUndo() const { return ! undoStack.empty(); }
    void undo();
    void transposeActive (int semitones);
    void clearActive();
    bool hasSelection() const { return selected >= 0; }

    std::function<void()> onChange;                 // notes were edited
    std::function<void (double)> onSeek;            // ruler clicked
    std::function<void (int midi)> onAudition;      // a note was touched: let the MD hear it

    void paint (juce::Graphics&) override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseWheelMove (const juce::MouseEvent&, const juce::MouseWheelDetails&) override;
    bool keyPressed (const juce::KeyPress&) override;

    static juce::Colour partColour (int index);
    static juce::String noteName (int midi);

private:
    std::vector<harmony::Note>& notes (int part);
    const std::vector<harmony::Note>& notes (int part) const;
    void fitPitchRange();
    void pushUndo();
    void changed();
    double timeAt (int x) const;
    int xAt (double t) const;
    int midiAt (int y) const;
    int yAt (int midi) const;
    double snapTime (double t) const;
    int noteAt (juce::Point<int>, bool& onRightEdge) const;
    juce::Rectangle<int> noteRect (const harmony::Note&) const;
    void clampView();

    harmony::Parts data;
    std::vector<harmony::Parts> undoStack;
    int active = 1, selected = -1;
    double length = 30.0, viewStart = 0.0, pxPerSecond = 40.0, playhead = 0.0, gridStep = 0.0;
    bool snap = true;
    int lowMidi = 48, highMidi = 79;

    enum class Drag { None, Move, Resize };
    Drag drag = Drag::None;
    harmony::Note dragOrigin;
    double dragStartTime = 0.0;
    int dragStartMidi = 0;
    bool dragChanged = false;

    static constexpr int keysW = 54, rulerH = 26;
};
} // namespace hmd
