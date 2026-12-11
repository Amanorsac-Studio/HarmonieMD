#pragma once

#include <juce_core/juce_core.h>

namespace hmd::cloud
{
/** The project the web app uses. The publishable key is meant to ship in apps;
    row-level security on the server decides what each user may see. */
inline const char* const projectUrl = "https://krqpqiazohafojnjybuz.supabase.co";
inline const char* const publishableKey = "sb_publishable_sBW-yJ-uAGrrGJSlQ9S0yg_lw3u9Hw_";

struct Response
{
    int status = 0;
    juce::String body;
    juce::var json;
    juce::String error;     // network failure or the server's message

    bool ok() const { return status >= 200 && status < 300 && error.isEmpty(); }
    /** A readable message for the UI. */
    juce::String message() const;
};

struct Session
{
    juce::String accessToken, refreshToken, userId, email;
    juce::int64 expiresAt = 0;   // unix seconds

    bool valid() const { return accessToken.isNotEmpty() && userId.isNotEmpty(); }
    bool expiresSoon() const { return expiresAt - juce::Time::currentTimeMillis() / 1000 < 120; }
    juce::var toVar() const;
    static Session fromVar (const juce::var&);
};

/** Blocking Supabase calls (auth, PostgREST and storage). Call from a background
    thread; CloudStore does that. Thread-safe. */
class Client
{
public:
    Client (juce::String baseUrl = projectUrl, juce::String apiKey = publishableKey);

    // --- Auth ------------------------------------------------------------------
    Response signIn (const juce::String& email, const juce::String& password);
    Response refresh();
    void signOut();
    Session session() const;
    void setSession (const Session&);
    /** Called (on whatever thread made the change) whenever the session changes,
        including a background token refresh, so it can be saved. */
    std::function<void (const Session&)> onSessionChanged;
    bool signedIn() const { return session().valid(); }
    /** Refreshes the access token if it is about to expire. */
    void ensureFresh();

    // --- Database (PostgREST) ---------------------------------------------------
    /** `query` is everything after /rest/v1/, e.g. "setlists?select=*&team_id=eq.<id>". */
    Response select (const juce::String& query);
    Response insert (const juce::String& table, const juce::var& rowOrRows);
    Response update (const juce::String& tableAndFilter, const juce::var& changes);
    Response upsert (const juce::String& table, const juce::var& row, const juce::String& onConflict);
    Response remove (const juce::String& tableAndFilter);
    /** Calls a database function: POST /rest/v1/rpc/<name> with the arguments object. */
    Response rpc (const juce::String& name, const juce::var& args);

    // --- Storage -----------------------------------------------------------------
    Response download (const juce::String& bucket, const juce::String& path, juce::MemoryBlock& out);
    Response upload (const juce::String& bucket, const juce::String& path, const juce::MemoryBlock& data,
                     const juce::String& contentType);
    Response removeObject (const juce::String& bucket, const juce::String& path);
    /** Address of an object in a public bucket (anyone can read it, no sign-in). */
    juce::String publicUrl (const juce::String& bucket, const juce::String& path) const;

    /** Percent-encodes a value for a query string (eq.<value>). */
    static juce::String enc (const juce::String&);

private:
    Response request (const juce::String& method, const juce::String& url, const juce::MemoryBlock* body,
                      const juce::StringPairArray& headers, juce::MemoryBlock* rawOut = nullptr);
    juce::StringPairArray authHeaders() const;
    Response authCall (const juce::String& grant, const juce::var& body);

    const juce::String base, key;
    mutable juce::CriticalSection lock;
    Session current;
};
} // namespace hmd::cloud
