#pragma once

#include "../Model/Types.h"

namespace hmd
{
struct TeamReadiness
{
    String teamId;
    int required = 0, confirmed = 0, pending = 0, declined = 0, open = 0;

    bool ready() const { return required > 0 && confirmed == required; }
    int filled() const { return confirmed + pending; }
};

/** Staffing per team for one service, in team order. Teams with no slots are left out. */
juce::Array<TeamReadiness> readiness (const Church&, const Service&);
TeamReadiness totalReadiness (const Church&, const Service&);

struct Attention
{
    enum class Kind { Open, Declined, Pending };
    Kind kind = Kind::Open;
    String serviceId;
    int slotIndex = -1;
    String title, detail;
};

/** Open positions, declines and unanswered requests (older than a day) for a service. */
juce::Array<Attention> needsAttention (const Church&, const Service&, Date today);

enum class Fit { Available, Busy, Conflict, Unavailable };

struct Candidate
{
    String personId;
    Fit fit = Fit::Available;
    String reason;
};

/** People who hold the slot's position, best fits first. */
juce::Array<Candidate> candidatesFor (const Church&, const Service&, int slotIndex);

bool isBlocked (const Church&, const String& personId, const String& dateKey);
const Block* blockFor (const Church&, const String& personId, const String& dateKey);

/** Assigns someone and sends them a request (status Pending). */
void assign (Service&, int slotIndex, const String& personId, Date today);
void unassign (Service&, int slotIndex);
void respond (Service&, int slotIndex, Response, const String& note, Date today);

/** Volunteer asks for someone else: their slot reopens with a note for the scheduler. */
void requestReplacement (Service&, int slotIndex, const String& note);

/** Adds a block and reopens any assignment it covers. Returns the number reopened. */
int addBlock (Church&, Block block);

struct PersonSlot
{
    String serviceId;
    int slotIndex = -1;
};

/** A person's assignments on or after `from`, by date. */
juce::Array<PersonSlot> assignmentsFor (const Church&, const String& personId, Date from, bool includePast = false);

/** Services sorted by date then campus. Pass an empty type to include all. */
juce::Array<const Service*> servicesBetween (const Church&, Date from, Date to, const String& type = {}, const String& campus = {});

/** The next weekend service on or after today (any campus if campus is empty). */
const Service* nextService (const Church&, Date today, const String& campus = {});

/** How many services a person served (confirmed) in the last `days` days before `before`. */
int timesServed (const Church&, const String& personId, Date before, int days);
} // namespace hmd
