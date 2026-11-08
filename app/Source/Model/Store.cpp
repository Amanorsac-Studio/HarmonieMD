#include "Store.h"

namespace hmd
{
Store::Store (juce::File fileToUse) : file (std::move (fileToUse)) {}

juce::File Store::defaultFile()
{
    return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
        .getChildFile ("HarmonieMD")
        .getChildFile ("church.json");
}

bool Store::load (String& error)
{
    if (! file.existsAsFile())
    {
        error = "No church file yet.";
        return false;
    }

    auto parsed = juce::JSON::parse (file.loadFileAsString());
    return fromVar (parsed, church, error);
}

bool Store::save()
{
    file.getParentDirectory().createDirectory();

    // Write to a temporary file first so a crash never leaves a half-written file.
    juce::TemporaryFile temp (file);
    if (! temp.getFile().replaceWithText (juce::JSON::toString (toVar (church), false)))
        return false;
    return temp.overwriteTargetFileWithTemporary();
}

bool Store::importFrom (const juce::File& source, String& error)
{
    Church imported;
    if (! fromVar (juce::JSON::parse (source.loadFileAsString()), imported, error))
        return false;

    replace (std::move (imported));
    return true;
}

bool Store::exportTo (const juce::File& destination) const
{
    return destination.replaceWithText (juce::JSON::toString (toVar (church), false));
}

void Store::replace (Church newData)
{
    church = std::move (newData);
    changed();
}

void Store::changed()
{
    save();
    sendSynchronousChangeMessage();
}

Church makeNewChurch (const String& churchName, const String& adminName, const String& adminEmail, Date today)
{
    Church c;
    c.name = churchName.trim().isNotEmpty() ? churchName.trim() : String ("My Church");
    c.campuses.add ("Main campus");

    Person admin;
    admin.id = c.makeId ("p");
    admin.name = adminName.trim().isNotEmpty() ? adminName.trim() : String ("Admin");
    admin.email = adminEmail.trim();
    admin.campus = c.campuses[0];
    admin.role = Role::Admin;
    admin.joinedOn = today.key();
    c.people.add (admin);
    c.currentUserId = admin.id;

    // A starter template so the first plan is one click away.
    Template t;
    t.id = c.makeId ("tpl");
    t.name = "Sunday service";
    t.type = "Weekend";
    t.location = "Main room";
    t.times.add ("10:00");
    auto add = [&t] (OrderItem::Kind kind, const String& title, int len)
    {
        OrderItem i;
        i.kind = kind;
        i.title = title;
        i.lengthSec = len;
        t.order.add (i);
    };
    add (OrderItem::Kind::Header, "Welcome", 0);
    add (OrderItem::Kind::Item, "Welcome & call to worship", 180);
    add (OrderItem::Kind::Header, "Worship", 0);
    add (OrderItem::Kind::Item, "Song 1", 300);
    add (OrderItem::Kind::Item, "Song 2", 360);
    add (OrderItem::Kind::Header, "Word", 0);
    add (OrderItem::Kind::Item, "Message", 1800);
    add (OrderItem::Kind::Item, "Blessing & dismissal", 180);
    c.templates.add (t);
    return c;
}
} // namespace hmd
