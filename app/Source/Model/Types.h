#pragma once

#include <juce_core/juce_core.h>
#include "Dates.h"

namespace hmd
{
using juce::String;
using juce::StringArray;

enum class Role { Admin, Scheduler, TeamLead, Volunteer };
enum class Response { Pending, Confirmed, Declined };

String toString (Role);
String roleLabel (Role);
Role roleFromString (const String&);
String toString (Response);
Response responseFromString (const String&);

struct Person
{
    String id, name, email, phone, campus;
    Role role = Role::Volunteer;
    StringArray positionIds;
    int maxPerMonth = 2;
    bool invitePending = false;      // invited but has not signed in yet
    String joinedOn;                 // date key
    bool notifyRequests = true, notifyReminders = true, notifyPlanChanges = true, notifyByText = false;

    String initials() const;
    String firstName() const { return name.upToFirstOccurrenceOf (" ", false, false); }
};

struct Team
{
    String id, name, ministry, leadId;
    int callOffsetMin = 90;          // minutes before the first service time
};

struct Position
{
    String id, teamId, name;
};

struct Arrangement
{
    String name = "Default";
    String key = "C";
    int bpm = 72;
    String timeSig = "4/4";
    String chart;                    // "# Section" lines and inline [Chord] markers
    String sequence;                 // e.g. "V1 C V2 C B C"
    String notes;
};

struct Song
{
    String id, title, author, ccli;
    juce::Array<Arrangement> arrangements;
    StringArray stems;               // part names available in Studio
};

struct OrderItem
{
    enum class Kind { Header, Item, Song };
    Kind kind = Kind::Item;
    String title, who, notes, songId, key;
    int arrangement = 0;
    int lengthSec = 0;
    StringArray cues;                // "LIGHTS: Full wash on chorus"
};

struct Slot
{
    String positionId, personId;
    Response response = Response::Pending;
    String requestedOn, respondedOn, note;
    bool isOpen() const { return personId.isEmpty(); }
};

struct Service
{
    String id, title, type, campus, date, series, linkedServiceId, location;
    StringArray times;               // "9:00", "11:00"
    bool published = false;
    juce::Array<OrderItem> order;
    juce::Array<Slot> slots;

    Date day() const { return Date::fromKey (date); }
    int firstStartMin() const;
};

struct Template
{
    String id, name, type, location;
    StringArray times;
    juce::Array<OrderItem> order;
    StringArray positionIds;         // one entry per required slot
};

struct Block
{
    String id, personId, from, to, note;
};

struct Message
{
    String authorId, text, sentAt;
};

struct Thread
{
    String id, title, kind, teamId, serviceId;   // kind: "team", "direct", "all"
    StringArray memberIds;
    juce::Array<Message> messages;
    StringArray readBy;              // people who have read the latest message
};

struct Settings
{
    double latencyMs = 0.0;
    bool latencyCalibrated = false;
    String latencyCalibratedOn;
    bool softwareMonitoring = false;
    String audioDeviceState;         // XML from AudioDeviceManager
};

struct Church
{
    String name;
    StringArray campuses;
    String currentUserId;
    int idCounter = 1;

    juce::Array<Person> people;
    juce::Array<Team> teams;
    juce::Array<Position> positions;
    juce::Array<Song> songs;
    juce::Array<Service> services;
    juce::Array<Template> templates;
    juce::Array<Block> blocks;
    juce::Array<Thread> threads;
    Settings settings;

    String makeId (const String& prefix);

    Person* person (const String& id);
    const Person* person (const String& id) const;
    Team* team (const String& id);
    const Team* team (const String& id) const;
    const Position* position (const String& id) const;
    Song* song (const String& id);
    const Song* song (const String& id) const;
    Service* service (const String& id);
    const Service* service (const String& id) const;
    Thread* thread (const String& id);
    const Thread* thread (const String& id) const;
    const Template* templ (const String& id) const;

    const Person* currentUser() const { return person (currentUserId); }
    String personName (const String& id) const;
    String positionName (const String& id) const;
    String teamName (const String& id) const;
    String teamOfPosition (const String& positionId) const;
    juce::Array<const Position*> positionsOfTeam (const String& teamId) const;
    juce::Array<const Person*> membersOfTeam (const String& teamId) const;
    StringArray teamsOfPerson (const String& personId) const;
};

juce::var toVar (const Church&);
bool fromVar (const juce::var&, Church&, String& error);
} // namespace hmd
