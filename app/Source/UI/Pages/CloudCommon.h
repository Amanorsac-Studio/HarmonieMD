#pragma once

#include "PageList.h"

namespace hmd::cloudui
{
using namespace ui;
using cloud::CloudStore;

    constexpr int maxW = 1040;

    inline bool near (float a, float b) { return std::abs (a - b) < 0.001f; }

    /** Column the page content sits in. */
    inline Rectangle<int> column (Canvas& c)
    {
        const int w = juce::jmin (maxW, c.width() - 2 * pad);
        return { (c.width() - w) / 2, 0, w, c.height() };
    }

    /** Messages for when the team can't be shown. Returns true if it drew one. */
    inline bool teamStateMessage (Canvas& c, AppContext& ctx, int x, int y, int w)
    {
        auto& cloud = ctx.cloud;
        String title, body;
        switch (cloud.state())
        {
            case CloudStore::State::Ready: return false;
            case CloudStore::State::Loading: title = "Loading your team"_u; body = "Getting setlists and songs from HarmonieMD…"_u; break;
            case CloudStore::State::SignedOut: title = "Signed out"; body = cloud.lastError().isNotEmpty() ? cloud.lastError() : "Sign in to see your team's setlists."; break;
            case CloudStore::State::NoTeam: title = "You're not on a team yet"_u; body = "Join your team with its join code, or create a team, in the HarmonieMD web app. Then choose Refresh."; break;
            case CloudStore::State::Pending: title = "Waiting for approval"; body = "Your music director needs to approve you before you can see " + cloud.team().name + ". You can explore public songs meanwhile."; break;
            case CloudStore::State::Error: title = "Couldn't load your team"_u; body = cloud.lastError(); break;
        }
        c.card ({ x, y, w, 150 });
        c.text (title, { x + 24, y + 20, w - 48, 30 }, sans (16.0f, Weight::Semibold), ink);
        c.paragraph (body, x + 24, y + 56, w - 48, sans (15.5f), muted, 2);
        if (cloud.state() == CloudStore::State::SignedOut)
            c.button ({ x + 24, y + 98, 120, 38 }, "Sign in", BtnStyle::Primary, [&ctx] { ctx.go (Route::SignIn); });
        else if (cloud.state() != CloudStore::State::Loading)
            c.button ({ x + 24, y + 98, 120, 38 }, "Refresh", BtnStyle::Secondary, [&ctx] { ctx.cloud.reload(); });
        return true;
    }

    inline juce::Colour laneColour (const String& key)
    {
        if (key == "song") return juce::Colour (0xFF1F8A55);
        if (key == "instrumental") return juce::Colour (0xFF5E6863);
        if (key == "lead_vocal") return juce::Colour (0xFFC2410C).withMultipliedBrightness (0.95f);
        if (key == "backing_vocals") return juce::Colour (0xFF2563A8);
        const bool right = key.endsWith ("_r");
        const auto part = key.startsWith ("harm_") ? key.fromFirstOccurrenceOf ("_", false, false) : cloud::trackPart (key);
        if (part == "soprano") return juce::Colour (right ? 0xFF9A8BDB : 0xFF7C6AC9);
        if (part == "alto")    return juce::Colour (right ? 0xFF3AA79C : 0xFF0F8C80);
        if (part == "tenor")   return juce::Colour (right ? 0xFFCF9A47 : 0xFFB7791F);
        if (part == "bass")    return juce::Colour (right ? 0xFFD97C45 : 0xFFC2571A);
        return muted;
    }

    /** The song's cover, or a quiet placeholder tile with a note while there is none. */
    inline void coverTile (Canvas& c, AppContext& ctx, const cloud::Song& s, juce::Rectangle<float> r, float radius = 6.0f)
    {
        const auto img = ctx.cloud.cover (s);
        if (img.isValid()) { c.image (img, r, radius); return; }
        c.fill (r, greenSoft, radius);
        c.icon (Icon::Music, r.withSizeKeepingCentre (r.getWidth() * 0.42f, r.getHeight() * 0.42f), green, 1.8f);
    }

    inline void songRow (Canvas& c, AppContext& ctx, const cloud::Song& s, Rectangle<int> row, const String& openId, const String& detail,
                         Route route = Route::CloudStudio)
    {
        if (c.hovered (row))
            c.fill (row.toFloat(), greenTint, 10.0f);
        c.hline (row.getBottom() - 1, row.getX(), row.getRight(), lineSoft);
        coverTile (c, ctx, s, { (float) row.getX() + 6.0f, (float) row.getCentreY() - 22.0f, 44.0f, 44.0f });
        c.text (s.title, { row.getX() + 60, row.getY() + 10, row.getWidth() - 300, 24 }, sans (17.0f, Weight::Semibold), ink);
        c.text (detail, { row.getX() + 60, row.getY() + 34, row.getWidth() - 300, 20 }, sans (14.0f), muted);
        int bx = row.getRight() - 16;
        if (s.key.isNotEmpty() && s.key != "?")
        {
            const int kw = juce::jmax (28, Canvas::measure (prettyChord (s.key), sans (13.0f, Weight::Bold)) + 12);
            bx -= kw;
            c.keyChip (bx, row.getCentreY(), prettyChord (s.key));
            bx -= 10;
        }
        if (s.hasAudio)
        {
            bx -= Canvas::badgeWidth ("Audio");
            c.badge (bx, row.getCentreY(), Tone::Ok, "Audio");
        }
        c.hit (row, "Open " + s.title, [&ctx, openId, route] { ctx.go (route, openId); }, false, 10.0f);
    }

} // namespace hmd::cloudui
