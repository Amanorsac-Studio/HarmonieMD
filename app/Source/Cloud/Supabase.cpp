#include "Supabase.h"

namespace hmd::cloud
{
juce::String Response::message() const
{
    if (error.isNotEmpty())
        return error;
    if (ok())
        return {};
    for (auto* k : { "msg", "message", "error_description", "error" })
        if (json.hasProperty (k) && json[k].toString().isNotEmpty())
            return json[k].toString();
    return "The server said " + juce::String (status) + ".";
}

juce::var Session::toVar() const
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("access_token", accessToken);
    o->setProperty ("refresh_token", refreshToken);
    o->setProperty ("user_id", userId);
    o->setProperty ("email", email);
    o->setProperty ("expires_at", expiresAt);
    return juce::var (o);
}

Session Session::fromVar (const juce::var& v)
{
    Session s;
    s.accessToken = v["access_token"].toString();
    s.refreshToken = v["refresh_token"].toString();
    s.userId = v["user_id"].toString();
    s.email = v["email"].toString();
    s.expiresAt = (juce::int64) v["expires_at"];
    return s;
}

Client::Client (juce::String baseUrl, juce::String apiKey) : base (std::move (baseUrl)), key (std::move (apiKey)) {}

juce::String Client::enc (const juce::String& s)
{
    return juce::URL::addEscapeChars (s, true);
}

Session Client::session() const
{
    const juce::ScopedLock sl (lock);
    return current;
}

void Client::setSession (const Session& s)
{
    {
        const juce::ScopedLock sl (lock);
        current = s;
    }
    if (onSessionChanged) onSessionChanged (s);
}

void Client::signOut()
{
    setSession ({});
}

juce::StringPairArray Client::authHeaders() const
{
    juce::StringPairArray h;
    h.set ("apikey", key);
    const auto s = session();
    h.set ("Authorization", "Bearer " + (s.valid() ? s.accessToken : key));
    return h;
}

Response Client::request (const juce::String& method, const juce::String& url, const juce::MemoryBlock* body,
                          const juce::StringPairArray& headers, juce::MemoryBlock* rawOut)
{
    auto u = juce::URL::createWithoutParsing (url);
    const bool hasBody = body != nullptr;
    if (hasBody)
        u = u.withPOSTData (*body);

    juce::String headerText;
    for (auto& k : headers.getAllKeys())
        headerText << k << ": " << headers[k] << "\r\n";

    juce::WebInputStream stream (u, hasBody);
    stream.withExtraHeaders (headerText).withConnectionTimeout (20000);
    if (method != (hasBody ? "POST" : "GET"))
        stream.withCustomRequestCommand (method);

    Response r;
    if (! stream.connect (nullptr))
    {
        r.status = stream.getStatusCode();
        r.error = r.status > 0 ? juce::String() : juce::String ("Can't reach the server. Check your internet connection.");
        if (r.status == 0)
            return r;
    }
    r.status = stream.getStatusCode();

    if (rawOut != nullptr && r.status >= 200 && r.status < 300)
    {
        rawOut->reset();
        juce::MemoryOutputStream mo (*rawOut, false);
        mo.writeFromInputStream (stream, -1);
        return r;
    }

    r.body = stream.readEntireStreamAsString();
    if (r.body.isNotEmpty())
        r.json = juce::JSON::parse (r.body);
    if (r.status < 200 || r.status >= 300)
        r.error = r.message();
    return r;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
Response Client::authCall (const juce::String& grant, const juce::var& body)
{
    juce::StringPairArray h;
    h.set ("apikey", key);
    h.set ("Content-Type", "application/json");
    const auto text = juce::JSON::toString (body, true);
    juce::MemoryBlock mb (text.toRawUTF8(), text.getNumBytesAsUTF8());
    auto r = request ("POST", base + "/auth/v1/token?grant_type=" + grant, &mb, h);
    if (r.ok())
    {
        Session s;
        s.accessToken = r.json["access_token"].toString();
        s.refreshToken = r.json["refresh_token"].toString();
        s.userId = r.json["user"]["id"].toString();
        s.email = r.json["user"]["email"].toString();
        const auto expiresIn = (juce::int64) r.json["expires_in"];
        s.expiresAt = juce::Time::currentTimeMillis() / 1000 + (expiresIn > 0 ? expiresIn : 3600);
        if (! s.valid())
            r.error = "Sign-in didn't return a session.";
        else
            setSession (s);
    }
    else if (r.status == 400 && grant == "password")
    {
        r.error = "That email and password don't match an account.";
        const auto m = r.message();
        if (m.containsIgnoreCase ("confirm"))
            r.error = "Confirm your email first: open the link we sent you, then sign in.";
    }
    return r;
}

Response Client::signIn (const juce::String& email, const juce::String& password)
{
    auto* o = new juce::DynamicObject();
    o->setProperty ("email", email.trim());
    o->setProperty ("password", password);
    return authCall ("password", juce::var (o));
}

Response Client::refresh()
{
    const auto s = session();
    if (s.refreshToken.isEmpty())
        return { 401, {}, {}, "Not signed in." };
    auto* o = new juce::DynamicObject();
    o->setProperty ("refresh_token", s.refreshToken);
    auto r = authCall ("refresh_token", juce::var (o));
    if (! r.ok() && r.status >= 400 && r.status < 500)
        setSession ({});   // the refresh token is no good; sign in again
    return r;
}

void Client::ensureFresh()
{
    const auto s = session();
    if (s.valid() && s.expiresSoon())
        refresh();
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
Response Client::select (const juce::String& query)
{
    ensureFresh();
    return request ("GET", base + "/rest/v1/" + query, nullptr, authHeaders());
}

static juce::MemoryBlock jsonBody (const juce::var& v)
{
    const auto text = juce::JSON::toString (v, true);
    return { text.toRawUTF8(), text.getNumBytesAsUTF8() };
}

Response Client::rpc (const juce::String& name, const juce::var& args)
{
    ensureFresh();
    auto h = authHeaders();
    h.set ("Content-Type", "application/json");
    auto mb = jsonBody (args);
    return request ("POST", base + "/rest/v1/rpc/" + name, &mb, h);
}

Response Client::insert (const juce::String& table, const juce::var& rowOrRows)
{
    ensureFresh();
    auto h = authHeaders();
    h.set ("Content-Type", "application/json");
    h.set ("Prefer", "return=representation");
    auto mb = jsonBody (rowOrRows);
    return request ("POST", base + "/rest/v1/" + table, &mb, h);
}

Response Client::upsert (const juce::String& table, const juce::var& row, const juce::String& onConflict)
{
    ensureFresh();
    auto h = authHeaders();
    h.set ("Content-Type", "application/json");
    h.set ("Prefer", "return=representation,resolution=merge-duplicates");
    auto mb = jsonBody (row);
    return request ("POST", base + "/rest/v1/" + table + "?on_conflict=" + onConflict, &mb, h);
}

Response Client::update (const juce::String& tableAndFilter, const juce::var& changes)
{
    ensureFresh();
    auto h = authHeaders();
    h.set ("Content-Type", "application/json");
    h.set ("Prefer", "return=representation");
    auto mb = jsonBody (changes);
    return request ("PATCH", base + "/rest/v1/" + tableAndFilter, &mb, h);
}

Response Client::remove (const juce::String& tableAndFilter)
{
    ensureFresh();
    return request ("DELETE", base + "/rest/v1/" + tableAndFilter, nullptr, authHeaders());
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
static juce::String objectPath (const juce::String& path)
{
    juce::StringArray parts;
    for (auto& p : juce::StringArray::fromTokens (path, "/", {}))
        parts.add (juce::URL::addEscapeChars (p, false));
    return parts.joinIntoString ("/");
}

// Songs and parts saved since migration 017 live in HarmonieMD's own R2
// bucket, reached through the website. Their paths start with "r2/".
static const juce::String kAudioSite = "https://harmoniemd.amanorsac.studio/api/audio/";
static bool isR2 (const juce::String& path) { return path.startsWith ("r2/"); }

Response Client::download (const juce::String& bucket, const juce::String& path, juce::MemoryBlock& out)
{
    if (isR2 (path))
        return request ("GET", kAudioSite + objectPath (path.substring (3)), nullptr, {}, &out);
    ensureFresh();
    return request ("GET", base + "/storage/v1/object/authenticated/" + bucket + "/" + objectPath (path), nullptr, authHeaders(), &out);
}

Response Client::upload (const juce::String& bucket, const juce::String& path, const juce::MemoryBlock& data,
                         const juce::String& contentType)
{
    ensureFresh();
    auto h = authHeaders();
    h.set ("Content-Type", contentType);
    if (isR2 (path))
        return request ("PUT", kAudioSite + objectPath (path.substring (3)), &data, h);
    h.set ("x-upsert", "true");
    return request ("POST", base + "/storage/v1/object/" + bucket + "/" + objectPath (path), &data, h);
}

juce::String Client::publicUrl (const juce::String& bucket, const juce::String& path) const
{
    return base + "/storage/v1/object/public/" + bucket + "/" + objectPath (path);
}

Response Client::removeObject (const juce::String& bucket, const juce::String& path)
{
    ensureFresh();
    if (isR2 (path))
        return request ("DELETE", kAudioSite + objectPath (path.substring (3)), nullptr, authHeaders());
    return request ("DELETE", base + "/storage/v1/object/" + bucket + "/" + objectPath (path), nullptr, authHeaders());
}
} // namespace hmd::cloud
