#include "PianoRoll.h"
#include "Theme.h"

namespace hmd
{
using namespace theme;

PianoRoll::PianoRoll()
{
    setWantsKeyboardFocus (true);
    setTitle ("Harmony note editor");
    setDescription ("Click to add a note, drag to move it, drag its right edge to change its length, Delete to remove it.");
}

juce::Colour PianoRoll::partColour (int i)
{
    static const juce::Colour c[] = { juce::Colour (0xFF7C6AC9), juce::Colour (0xFF0F8C80), juce::Colour (0xFFB7791F), juce::Colour (0xFFC2571A) };
    return c[juce::jlimit (0, 3, i)];
}

juce::String PianoRoll::noteName (int midi)
{
    static const char* n[] = { "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B" };
    return juce::String (n[((midi % 12) + 12) % 12]) + juce::String (midi / 12 - 1);
}

std::vector<harmony::Note>& PianoRoll::notes (int part)
{
    return part == 0 ? data.soprano : part == 1 ? data.alto : part == 2 ? data.tenor : data.bass;
}
const std::vector<harmony::Note>& PianoRoll::notes (int part) const
{
    return part == 0 ? data.soprano : part == 1 ? data.alto : part == 2 ? data.tenor : data.bass;
}

void PianoRoll::setParts (const harmony::Parts& p)
{
    data = p;
    selected = -1;
    undoStack.clear();
    fitPitchRange();
    repaint();
}

void PianoRoll::fitPitchRange()
{
    int lo = 127, hi = 0;
    for (int p = 0; p < 4; ++p)
        for (auto& n : notes (p)) { lo = juce::jmin (lo, n.midi); hi = juce::jmax (hi, n.midi); }
    if (lo > hi) { lo = 55; hi = 76; }
    lowMidi = juce::jmax (24, lo - 4);
    highMidi = juce::jmin (100, hi + 4);
}

void PianoRoll::setActivePart (int index)
{
    active = juce::jlimit (0, 3, index);
    selected = -1;
    repaint();
}

void PianoRoll::setLength (double seconds)
{
    length = juce::jmax (4.0, seconds);
    clampView();
    repaint();
}

void PianoRoll::setGrid (double bpm, bool snapOn)
{
    gridStep = bpm >= 30.0 ? 60.0 / bpm / 4.0 : 0.125;
    snap = snapOn;
    repaint();
}

void PianoRoll::setPlayhead (double seconds)
{
    if (std::abs (seconds - playhead) < 0.005) return;
    playhead = seconds;
    // Follow the music while it plays.
    const double visible = (getWidth() - keysW) / pxPerSecond;
    if (playhead > viewStart + visible * 0.92 || playhead < viewStart)
    {
        viewStart = playhead - visible * 0.1;
        clampView();
    }
    repaint();
}

void PianoRoll::zoom (double factor)
{
    const double centre = viewStart + (getWidth() - keysW) / pxPerSecond * 0.5;
    pxPerSecond = juce::jlimit (8.0, 400.0, pxPerSecond * factor);
    viewStart = centre - (getWidth() - keysW) / pxPerSecond * 0.5;
    clampView();
    repaint();
}

void PianoRoll::clampView()
{
    const double visible = juce::jmax (1.0, (double) (getWidth() - keysW)) / pxPerSecond;
    viewStart = juce::jlimit (0.0, juce::jmax (0.0, length - visible * 0.5), viewStart);
}

void PianoRoll::pushUndo()
{
    undoStack.push_back (data);
    if (undoStack.size() > 100) undoStack.erase (undoStack.begin());
}

void PianoRoll::undo()
{
    if (undoStack.empty()) return;
    data = undoStack.back();
    undoStack.pop_back();
    selected = -1;
    changed();
}

void PianoRoll::changed()
{
    auto& v = notes (active);
    // Keep the line in time order, and remember which note is selected.
    harmony::Note sel;
    const bool had = selected >= 0 && selected < (int) v.size();
    if (had) sel = v[(size_t) selected];
    std::stable_sort (v.begin(), v.end(), [] (const harmony::Note& a, const harmony::Note& b) { return a.start < b.start; });
    if (had)
        for (size_t i = 0; i < v.size(); ++i)
            if (std::abs (v[i].start - sel.start) < 1e-9 && v[i].midi == sel.midi && std::abs (v[i].dur - sel.dur) < 1e-9) { selected = (int) i; break; }
    repaint();
    if (onChange) onChange();
}

void PianoRoll::transposeActive (int semis)
{
    if (notes (active).empty()) return;
    pushUndo();
    for (auto& n : notes (active)) n.midi = juce::jlimit (24, 100, n.midi + semis);
    fitPitchRange();
    changed();
}

void PianoRoll::clearActive()
{
    if (notes (active).empty()) return;
    pushUndo();
    notes (active).clear();
    selected = -1;
    changed();
}

// ---- geometry ----------------------------------------------------------------------------
double PianoRoll::timeAt (int x) const { return viewStart + (x - keysW) / pxPerSecond; }
int PianoRoll::xAt (double t) const { return keysW + (int) std::lround ((t - viewStart) * pxPerSecond); }

int PianoRoll::midiAt (int y) const
{
    const double rowH = (double) (getHeight() - rulerH) / (highMidi - lowMidi + 1);
    return juce::jlimit (lowMidi, highMidi, highMidi - (int) ((y - rulerH) / rowH));
}

int PianoRoll::yAt (int midi) const
{
    const double rowH = (double) (getHeight() - rulerH) / (highMidi - lowMidi + 1);
    return rulerH + (int) ((highMidi - midi) * rowH);
}

double PianoRoll::snapTime (double t) const
{
    if (! snap || gridStep <= 0) return juce::jmax (0.0, t);
    return juce::jmax (0.0, std::round (t / gridStep) * gridStep);
}

juce::Rectangle<int> PianoRoll::noteRect (const harmony::Note& n) const
{
    const double rowH = (double) (getHeight() - rulerH) / (highMidi - lowMidi + 1);
    const int x1 = xAt (n.start), x2 = xAt (n.end());
    return { x1, yAt (n.midi) + 1, juce::jmax (4, x2 - x1 - 1), juce::jmax (4, (int) rowH - 2) };
}

int PianoRoll::noteAt (juce::Point<int> p, bool& onRightEdge) const
{
    onRightEdge = false;
    const auto& v = notes (active);
    for (int i = (int) v.size() - 1; i >= 0; --i)
    {
        const auto r = noteRect (v[(size_t) i]).expanded (1, 2);
        if (r.contains (p))
        {
            onRightEdge = p.x >= r.getRight() - juce::jmin (8, r.getWidth() / 3);
            return i;
        }
    }
    return -1;
}

// ---- painting ----------------------------------------------------------------------------
void PianoRoll::paint (juce::Graphics& g)
{
    const int W = getWidth(), H = getHeight();
    g.fillAll (surface);
    const double rowH = (double) (H - rulerH) / (highMidi - lowMidi + 1);

    // Rows: black-key rows are shaded, each C has a line and a name.
    for (int m = lowMidi; m <= highMidi; ++m)
    {
        const int y = yAt (m);
        const int pc = m % 12;
        const bool black = pc == 1 || pc == 3 || pc == 6 || pc == 8 || pc == 10;
        if (black) { g.setColour (sunken); g.fillRect (keysW, y, W - keysW, (int) std::ceil (rowH)); }
        g.setColour (pc == 0 ? line : lineSoft);
        g.drawHorizontalLine (y + (int) rowH, (float) keysW, (float) W);
        g.setColour (black ? inkSoft : surface2);
        g.fillRect (0, y, keysW, (int) std::ceil (rowH));
        g.setColour (line);
        g.drawHorizontalLine (y + (int) rowH, 0.0f, (float) keysW);
        if (pc == 0 || rowH >= 13)
        {
            g.setColour (black ? juce::Colours::white : (pc == 0 ? ink : muted));
            g.setFont (sans (juce::jlimit (9.0f, 12.0f, (float) rowH - 2.0f), pc == 0 ? Weight::Bold : Weight::Regular));
            g.drawText (noteName (m), 4, y, keysW - 8, (int) std::ceil (rowH), juce::Justification::centredRight);
        }
    }

    // Time grid and ruler.
    g.setColour (surface2);
    g.fillRect (0, 0, W, rulerH);
    const double beat = gridStep > 0 ? gridStep * 4.0 : 0.5;
    double major = beat;
    while (major * pxPerSecond < 46.0) major *= 2.0;
    const double t0 = std::floor (viewStart / beat) * beat;
    for (double t = t0; t < viewStart + (W - keysW) / pxPerSecond + beat; t += beat)
    {
        const int x = xAt (t);
        if (x < keysW) continue;
        const bool isMajor = std::abs (std::remainder (t, major)) < 1e-6;
        if (beat * pxPerSecond >= 10.0 || isMajor)
        {
            g.setColour (isMajor ? line : lineSoft);
            g.drawVerticalLine (x, (float) rulerH, (float) H);
        }
        if (isMajor)
        {
            g.setColour (muted);
            g.setFont (sans (11.5f));
            const int secs = (int) std::lround (t);
            g.drawText (juce::String (secs / 60) + ":" + juce::String (secs % 60).paddedLeft ('0', 2), x + 4, 0, 60, rulerH, juce::Justification::centredLeft);
        }
    }
    g.setColour (line);
    g.drawHorizontalLine (rulerH - 1, 0.0f, (float) W);
    g.drawVerticalLine (keysW, 0.0f, (float) H);

    // The other parts, dimmed, then the part being edited.
    g.saveState();
    g.reduceClipRegion (keysW + 1, rulerH, W - keysW - 1, H - rulerH);
    for (int p = 0; p < 4; ++p)
    {
        if (p == active) continue;
        g.setColour (partColour (p).withAlpha (0.28f));
        for (auto& n : notes (p))
            g.fillRoundedRectangle (noteRect (n).toFloat(), 2.5f);
    }
    const auto& v = notes (active);
    for (int i = 0; i < (int) v.size(); ++i)
    {
        const auto r = noteRect (v[(size_t) i]).toFloat();
        g.setColour (partColour (active));
        g.fillRoundedRectangle (r, 3.0f);
        if (i == selected)
        {
            g.setColour (ink);
            g.drawRoundedRectangle (r.expanded (1.0f), 3.5f, 2.0f);
        }
        if (r.getWidth() > 30 && r.getHeight() >= 11)
        {
            g.setColour (juce::Colours::white);
            g.setFont (sans (juce::jmin (11.5f, r.getHeight() - 1.0f), Weight::Bold));
            g.drawText (noteName (v[(size_t) i].midi), r.toNearestInt().reduced (4, 0), juce::Justification::centredLeft);
        }
    }
    // Playhead
    const int px = xAt (playhead);
    if (px >= keysW)
    {
        g.setColour (red);
        g.fillRect (px - 1, 0, 2, H);
    }
    g.restoreState();

    if (hasKeyboardFocus (false))
    {
        g.setColour (green.withAlpha (0.6f));
        g.drawRect (getLocalBounds(), 1);
    }
}

// ---- mouse and keys ------------------------------------------------------------------------
void PianoRoll::mouseMove (const juce::MouseEvent& e)
{
    bool edge = false;
    const int i = e.y > rulerH && e.x > keysW ? noteAt (e.getPosition(), edge) : -1;
    setMouseCursor (i >= 0 ? (edge ? juce::MouseCursor::LeftRightResizeCursor : juce::MouseCursor::DraggingHandCursor)
                           : e.y <= rulerH ? juce::MouseCursor::PointingHandCursor : juce::MouseCursor::CrosshairCursor);
}

void PianoRoll::mouseDown (const juce::MouseEvent& e)
{
    grabKeyboardFocus();
    if (e.y <= rulerH)
    {
        if (onSeek && e.x > keysW) onSeek (juce::jlimit (0.0, length, timeAt (e.x)));
        return;
    }
    if (e.x <= keysW)
    {
        if (onAudition) onAudition (midiAt (e.y));
        return;
    }

    bool edge = false;
    int i = noteAt (e.getPosition(), edge);
    if (e.mods.isPopupMenu())
    {
        if (i >= 0)
        {
            pushUndo();
            notes (active).erase (notes (active).begin() + i);
            selected = -1;
            changed();
        }
        return;
    }
    if (i < 0)
    {
        // A new note where the MD clicked, one beat long.
        pushUndo();
        harmony::Note n;
        n.start = snapTime (timeAt (e.x) - (snap ? gridStep * 0.5 : 0.0));
        n.dur = gridStep > 0 ? gridStep * 4.0 : 0.5;
        n.midi = midiAt (e.y);
        notes (active).push_back (n);
        selected = (int) notes (active).size() - 1;
        changed();
        bool unused = false;
        i = selected >= 0 ? selected : noteAt (e.getPosition(), unused);
        edge = false;
        if (onAudition) onAudition (n.midi);
        dragChanged = true;   // the undo point is already taken
    }
    else
    {
        selected = i;
        dragChanged = false;
        if (onAudition) onAudition (notes (active)[(size_t) i].midi);
    }
    if (selected < 0 || selected >= (int) notes (active).size()) return;
    drag = edge ? Drag::Resize : Drag::Move;
    dragOrigin = notes (active)[(size_t) selected];
    dragStartTime = timeAt (e.x);
    dragStartMidi = midiAt (e.y);
    repaint();
}

void PianoRoll::mouseDrag (const juce::MouseEvent& e)
{
    if (drag == Drag::None || selected < 0 || selected >= (int) notes (active).size()) return;
    auto& n = notes (active)[(size_t) selected];
    const double dt = timeAt (e.x) - dragStartTime;
    harmony::Note next = n;
    if (drag == Drag::Move)
    {
        // A straight up/down drag changes only the pitch; the timing stays exactly as sung.
        next.start = std::abs (e.getDistanceFromDragStartX()) < 5 ? dragOrigin.start : snapTime (dragOrigin.start + dt);
        next.midi = juce::jlimit (lowMidi, highMidi, dragOrigin.midi + (midiAt (e.y) - dragStartMidi));
    }
    else
    {
        const double end = snapTime (dragOrigin.end() + dt);
        next.dur = juce::jmax (gridStep > 0 ? gridStep : 0.05, end - n.start);
    }
    if (next.midi == n.midi && std::abs (next.start - n.start) < 1e-9 && std::abs (next.dur - n.dur) < 1e-9) return;
    if (! dragChanged) { pushUndo(); dragChanged = true; }
    const bool pitchMoved = next.midi != n.midi;
    n = next;
    if (pitchMoved && onAudition) onAudition (n.midi);
    repaint();
}

void PianoRoll::mouseUp (const juce::MouseEvent&)
{
    const bool was = drag != Drag::None && dragChanged;
    drag = Drag::None;
    if (was) changed();
}

void PianoRoll::mouseDoubleClick (const juce::MouseEvent& e)
{
    bool edge = false;
    const int i = noteAt (e.getPosition(), edge);
    if (i < 0) return;
    pushUndo();
    notes (active).erase (notes (active).begin() + i);
    selected = -1;
    changed();
}

void PianoRoll::mouseWheelMove (const juce::MouseEvent& e, const juce::MouseWheelDetails& w)
{
    if (e.mods.isCommandDown() || e.mods.isCtrlDown())
    {
        zoom (w.deltaY > 0 ? 1.2 : 1.0 / 1.2);
        return;
    }
    const double delta = (std::abs (w.deltaX) > std::abs (w.deltaY) ? -w.deltaX : -w.deltaY) * 240.0 / pxPerSecond;
    viewStart += delta;
    clampView();
    repaint();
}

bool PianoRoll::keyPressed (const juce::KeyPress& k)
{
    if (k == juce::KeyPress ('z', juce::ModifierKeys::commandModifier, 0)) { undo(); return true; }
    auto& v = notes (active);
    if (selected < 0 || selected >= (int) v.size()) return false;
    auto& n = v[(size_t) selected];
    const double step = gridStep > 0 ? gridStep : 0.05;
    if (k == juce::KeyPress::deleteKey || k == juce::KeyPress::backspaceKey)
    {
        pushUndo();
        v.erase (v.begin() + selected);
        selected = -1;
        changed();
        return true;
    }
    if (k == juce::KeyPress::upKey)    { pushUndo(); n.midi = juce::jmin (100, n.midi + (k.getModifiers().isShiftDown() ? 12 : 1)); if (onAudition) onAudition (n.midi); fitPitchRange(); changed(); return true; }
    if (k == juce::KeyPress::downKey)  { pushUndo(); n.midi = juce::jmax (24, n.midi - (k.getModifiers().isShiftDown() ? 12 : 1)); if (onAudition) onAudition (n.midi); fitPitchRange(); changed(); return true; }
    if (k == juce::KeyPress::leftKey)  { pushUndo(); if (k.getModifiers().isShiftDown()) n.dur = juce::jmax (step, n.dur - step); else n.start = juce::jmax (0.0, n.start - step); changed(); return true; }
    if (k == juce::KeyPress::rightKey) { pushUndo(); if (k.getModifiers().isShiftDown()) n.dur += step; else n.start += step; changed(); return true; }
    return false;
}
} // namespace hmd
