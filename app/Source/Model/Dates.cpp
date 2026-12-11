#include "Dates.h"

namespace hmd
{
namespace
{
    // Howard Hinnant's civil-from-days algorithms.
    int64_t daysFromCivil (int y, int m, int d)
    {
        y -= m <= 2 ? 1 : 0;
        const int64_t era = (y >= 0 ? y : y - 399) / 400;
        const auto yoe = (unsigned) (y - era * 400);
        const auto doy = (unsigned) ((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1);
        const auto doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + (int64_t) doe - 719468;
    }

    const char* const weekdaysShort[] = { "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" };
    const char* const weekdaysLong[]  = { "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };
    const char* const monthsShort[]   = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
    const char* const monthsLong[]    = { "January", "February", "March", "April", "May", "June", "July",
                                          "August", "September", "October", "November", "December" };
} // namespace

Date Date::fromSerial (int64_t z)
{
    z += 719468;
    const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
    const auto doe = (unsigned) (z - era * 146097);
    const auto yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    const auto doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    const auto mp = (5 * doy + 2) / 153;
    const auto d = (int) (doy - (153 * mp + 2) / 5 + 1);
    const auto m = (int) (mp < 10 ? mp + 3 : mp - 9);
    const auto y = (int) ((int64_t) yoe + era * 400 + (m <= 2 ? 1 : 0));
    return { y, m, d };
}

Date Date::fromKey (const juce::String& key)
{
    auto parts = juce::StringArray::fromTokens (key.trim(), "-", "");
    if (parts.size() != 3)
        return {};

    Date d { parts[0].getIntValue(), parts[1].getIntValue(), parts[2].getIntValue() };
    if (d.month < 1 || d.month > 12 || d.day < 1 || d.day > 31)
        return {};
    return d;
}

Date Date::today()
{
    const auto now = juce::Time::getCurrentTime();
    return { now.getYear(), now.getMonth() + 1, now.getDayOfMonth() };
}

juce::String Date::key() const
{
    return juce::String (year) + "-" + juce::String (month).paddedLeft ('0', 2) + "-" + juce::String (day).paddedLeft ('0', 2);
}

int64_t Date::serial() const { return daysFromCivil (year, month, day); }

int Date::weekday() const
{
    const auto z = serial();
    return (int) (z >= -4 ? (z + 4) % 7 : (z + 5) % 7 + 6);
}

Date Date::plusDays (int days) const { return fromSerial (serial() + days); }

Date Date::nextWeekday (int wd, bool allowSameDay) const
{
    int delta = (wd - weekday() + 7) % 7;
    if (delta == 0 && ! allowSameDay)
        delta = 7;
    return plusDays (delta);
}

int Date::daysInMonth() const
{
    const Date next = plusMonths (1).firstOfMonth();
    return firstOfMonth().daysTo (next);
}

Date Date::plusMonths (int months) const
{
    int total = (year * 12 + (month - 1)) + months;
    Date d { total / 12, total % 12 + 1, 1 };
    const int dim = d.firstOfMonth().daysTo (Date { (total + 1) / 12, (total + 1) % 12 + 1, 1 });
    d.day = juce::jmin (day, dim);
    return d;
}

juce::String Date::weekdayShort() const { return weekdaysShort[weekday()]; }
juce::String Date::weekdayLong() const  { return weekdaysLong[weekday()]; }
juce::String Date::monthShort() const   { return monthsShort[juce::jlimit (1, 12, month) - 1]; }
juce::String Date::monthLong() const    { return monthsLong[juce::jlimit (1, 12, month) - 1]; }
juce::String Date::pretty() const       { return weekdayShort() + ", " + monthShort() + " " + juce::String (day); }
juce::String Date::prettyLong() const   { return weekdayLong() + ", " + monthLong() + " " + juce::String (day); }
juce::String Date::monthYear() const    { return monthLong() + " " + juce::String (year); }

bool dateInRange (const juce::String& key, const juce::String& fromKey, const juce::String& toKey)
{
    // ISO keys sort the same way as dates.
    return key.compare (fromKey) >= 0 && key.compare (toKey) <= 0;
}

int minutesOf (const juce::String& clock)
{
    auto t = clock.trim();
    if (! t.containsChar (':'))
        return -1;
    const int h = t.upToFirstOccurrenceOf (":", false, false).getIntValue();
    const int m = t.fromFirstOccurrenceOf (":", false, false).getIntValue();
    if (h < 0 || h > 23 || m < 0 || m > 59)
        return -1;
    return h * 60 + m;
}

juce::String clockText (int minutes)
{
    minutes = ((minutes % 1440) + 1440) % 1440;
    return juce::String (minutes / 60) + ":" + juce::String (minutes % 60).paddedLeft ('0', 2);
}

juce::String lengthText (int seconds)
{
    seconds = juce::jmax (0, seconds);
    return juce::String (seconds / 60) + ":" + juce::String (seconds % 60).paddedLeft ('0', 2);
}

juce::String nowIso()
{
    return juce::Time::getCurrentTime().toISO8601 (true);
}
} // namespace hmd
