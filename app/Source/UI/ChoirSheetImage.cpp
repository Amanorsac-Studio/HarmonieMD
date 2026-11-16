#include "ChoirSheetImage.h"
#include "../Model/Dates.h"

namespace hmd
{
using namespace theme;

namespace
{
    constexpr int W = 1080, H = 1920, X = 72, band = 120, top = 164, inner = W - 2 * X, bottom = H - band, textX = X + 106, textW = inner - 106;
    const juce::Colour paper (0xFFF7F2E9), paper2 (0xFFEFE8DB), inkC (0xFF1C1916), ink2 (0xFF55504A), ink3 (0xFF8A837A), rule (0xFFE2DACB),
                       amber (0xFFB9741A), amberSoft (0xFFF6E3C4), amberInk (0xFF7A4A0C);
    const char* const brand = "amanorsac.studio/choir-notes";

    juce::StringArray wrap (const juce::String& text, const juce::Font& font, int maxW, int maxLines = 0)
    {
        juce::StringArray lines;
        juce::String line;
        for (auto& word : juce::StringArray::fromTokens (text, " \n", {}))
        {
            if (word.isEmpty()) continue;
            const auto attempt = line.isEmpty() ? word : line + " " + word;
            if (Canvas::measure (attempt, font) <= maxW || line.isEmpty()) line = attempt;
            else { lines.add (line); line = word; }
        }
        if (line.isNotEmpty()) lines.add (line);
        if (maxLines > 0 && lines.size() > maxLines)
        {
            lines.removeRange (maxLines, lines.size() - maxLines);
            auto last = lines[maxLines - 1];
            const auto dots = juce::String::fromUTF8 ("\xe2\x80\xa6");
            while (last.isNotEmpty() && Canvas::measure (last + dots, font) > maxW) last = last.dropLastCharacters (1);
            lines.set (maxLines - 1, last.trimEnd() + dots);
        }
        return lines;
    }

    juce::String timesText (const cloud::ChoirRow& r)
    {
        return juce::String (r.times) + (r.half ? juce::String::fromUTF8 ("\xc2\xbd") : juce::String()) + juce::String::fromUTF8 ("\xc3\x97");
    }

    void text (juce::Graphics* g, const juce::String& s, int x, int y, int w, int h, const juce::Font& f, juce::Colour c,
               juce::Justification j = juce::Justification::centredLeft)
    {
        if (g == nullptr) return;
        g->setColour (c);
        g->setFont (f);
        g->drawText (s, x, y, w, h, j, false);
    }

    /** A pill with text. Returns its width. */
    int tag (juce::Graphics* g, const juce::String& s, int x, int y, int h, const juce::Font& f, juce::Colour bg, juce::Colour fg, int padX, float radius)
    {
        const int w = Canvas::measure (s, f) + padX * 2;
        if (g != nullptr)
        {
            g->setColour (bg);
            g->fillRoundedRectangle ((float) x, (float) y, (float) w, (float) h, radius);
            text (g, s, x + padX, y, w - padX * 2 + 4, h, f, fg);
        }
        return w;
    }

    /** One section. Returns its height; draws only when g is set. */
    int card (juce::Graphics* g, const cloud::ChoirRow& r, int index, int y, bool first, int room = 0)
    {
        int h = first ? 0 : 30;
        if (g != nullptr && ! first) { g->setColour (rule); g->fillRect (X, y, inner, 2); }
        const int t = y + h;
        const auto secFont = serif (54.0f);
        const auto sec = wrap (r.sec.isEmpty() ? juce::String ("Section") : r.sec, secFont, textW, 2);
        text (g, juce::String (index + 1), X, t, 100, 64, sans (50.0f, Weight::Bold), amber);
        for (int k = 0; k < sec.size(); ++k) text (g, sec[k], textX, t + k * 60, textW, 64, secFont, inkC);
        h += sec.size() * 60 + 14;

        const auto tagFont = sans (30.0f, Weight::Semibold);
        int cx = textX;
        cx += tag (g, timesText (r), cx, y + h, 50, tagFont, amberSoft, amberInk, 18, 12.0f) + 14;
        if (r.parts.isNotEmpty()) tag (g, r.parts, cx, y + h, 50, tagFont, paper2, inkC, 18, 12.0f);
        h += 50;

        if (r.notes.isNotEmpty())
        {
            const auto noteFont = sans (38.0f);
            auto lines = wrap (r.notes, noteFont, textW);
            if (room > 0)
            {
                const int fit = juce::jmax (1, (room - h - 16 - 30) / 51);
                if (lines.size() > fit) lines = wrap (r.notes, noteFont, textW, fit);
            }
            for (int k = 0; k < lines.size(); ++k) text (g, lines[k], textX, y + h + 16 + k * 51, textW, 51, noteFont, ink2);
            h += 16 + lines.size() * 51 + 8;
        }
        return h + 30;
    }

    int head (juce::Graphics* g, const cloud::Song& s, const cloud::ChoirNotes& n, int y)
    {
        const auto titleFont = serif (100.0f);
        const auto title = wrap (s.title.isEmpty() ? juce::String ("Untitled") : s.title, titleFont, inner, 3);
        for (int k = 0; k < title.size(); ++k) text (g, title[k], X, y + k * 104, inner, 110, titleFont, inkC);
        int h = title.size() * 104 + 30;

        juce::StringPairArray facts;
        juce::StringArray order;
        auto add = [&] (const char* k, const juce::String& v) { if (v.isNotEmpty()) { facts.set (k, v); order.add (k); } };
        add ("Key", s.key == "?" ? juce::String() : s.key);
        add ("Tempo", s.bpm > 0 ? juce::String ((int) s.bpm) : juce::String());
        add ("Time", s.timeSig);
        add ("Lead", n.lead);
        add ("Artist", n.artist);
        if (! order.isEmpty())
        {
            const auto f = sans (32.0f, Weight::Semibold);
            int cx = X, cy = y + h;
            for (auto& k : order)
            {
                const int kw = Canvas::measure (k, f) + 12;
                const int w = kw + Canvas::measure (facts[k], f) + 52;
                if (cx > X && cx + w > X + inner) { cx = X; cy += 62 + 14; }
                if (g != nullptr)
                {
                    g->setColour (paper2);
                    g->fillRoundedRectangle ((float) cx, (float) cy, (float) w, 62.0f, 31.0f);
                    text (g, k, cx + 26, cy, kw, 62, f, ink3);
                    text (g, facts[k], cx + 26 + kw, cy, w - kw - 30, 62, f, inkC);
                }
                cx += w + 14;
            }
            h = cy + 62 - y + 44;
        }
        return h;
    }

    void frame (juce::Graphics& g, const cloud::Song& s, int page, int total)
    {
        g.fillAll (paper);
        g.setColour (rule);
        g.fillRect (X, band, inner, 2);
        g.fillRect (X, bottom, inner, 2);
        const auto small = sans (26.0f, Weight::Bold);
        text (&g, "C H O I R   N O T E S", X, 0, 500, band, small, inkC);
        auto right = juce::String ("REHEARSAL SHEET");
        if (page > 0) right = (s.title.isEmpty() ? juce::String ("Untitled") : s.title).toUpperCase().substring (0, 28) + juce::String::fromUTF8 (" \xc2\xb7 CONTINUED");
        text (&g, right, X + 300, 0, inner - 300, band, small, ink3, juce::Justification::centredRight);
        text (&g, brand, X, bottom, 700, band, sans (27.0f, Weight::Semibold), inkC);
        text (&g, juce::String (page + 1) + " of " + juce::String (total), X, bottom, inner, band, sans (27.0f), ink3, juce::Justification::centredRight);
    }
} // namespace

juce::Array<juce::Image> choirSheetImages (const cloud::Song& song, const cloud::ChoirNotes& notes)
{
    // Split the sections between pictures, never one section across two.
    constexpr int more = 72;
    std::vector<std::vector<int>> pages (1);
    int y = top + head (nullptr, song, notes, top);
    for (int i = 0; i < notes.rows.size(); ++i)
    {
        int h = card (nullptr, notes.rows.getReference (i), i, y, pages.back().empty() && pages.size() > 1);
        if (! pages.back().empty() && y + h > bottom - more)
        {
            pages.emplace_back();
            y = top;
            h = card (nullptr, notes.rows.getReference (i), i, y, true);
        }
        pages.back().push_back (i);
        y += h;
    }

    juce::Array<juce::Image> images;
    for (size_t p = 0; p < pages.size(); ++p)
    {
        juce::Image img (juce::Image::RGB, W, H, true);
        juce::Graphics g (img);
        frame (g, song, (int) p, (int) pages.size());
        int py = top;
        if (p == 0) py += head (&g, song, notes, py);
        for (size_t k = 0; k < pages[p].size(); ++k)
        {
            const int i = pages[p][k];
            py += card (&g, notes.rows.getReference (i), i, py, k == 0 && p > 0, bottom - more - py);
        }
        if (p + 1 < pages.size())
        {
            g.setColour (rule);
            g.fillRect (X, py, inner, 2);
            text (&g, "continues on the next image", X, py + 14, inner, 56, sans (28.0f), ink3, juce::Justification::centred);
        }
        images.add (img);
    }
    return images;
}

juce::Array<juce::File> saveChoirSheetImages (const cloud::Song& song, const cloud::ChoirNotes& notes, const juce::File& folder)
{
    juce::Array<juce::File> files;
    folder.createDirectory();
    const auto images = choirSheetImages (song, notes);
    auto base = song.title.toLowerCase().retainCharacters ("abcdefghijklmnopqrstuvwxyz0123456789 ").trim().replaceCharacter (' ', '-');
    if (base.isEmpty()) base = "rehearsal-sheet";
    for (int i = 0; i < images.size(); ++i)
    {
        const auto file = folder.getChildFile (images.size() > 1 ? base + "-" + juce::String (i + 1) + "-of-" + juce::String (images.size()) + ".png" : base + ".png");
        file.deleteFile();
        juce::FileOutputStream out (file);
        if (out.failedToOpen()) continue;
        juce::PNGImageFormat png;
        if (png.writeImageToStream (images[i], out)) files.add (file);
    }
    return files;
}
} // namespace hmd
