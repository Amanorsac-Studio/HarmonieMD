#pragma once

#include <juce_core/juce_core.h>

namespace hmd
{
/** UTF-8 string literal: "café"_u. Plain char* literals are read as ASCII by juce::String. */
inline juce::String operator""_u (const char* text, size_t length) { return juce::String::fromUTF8 (text, (int) length); }

/** A calendar date with no time zone, stored in files as "YYYY-MM-DD". */
struct Date
{
    int year = 1970, month = 1, day = 1;

    static Date fromKey (const juce::String& key);
    static Date today();
    static Date fromSerial (int64_t daysSinceEpoch);

    juce::String key() const;
    int64_t serial() const;            // days since 1970-01-01
    int weekday() const;               // 0 = Sunday
    Date plusDays (int days) const;
    int daysTo (const Date& other) const { return (int) (other.serial() - serial()); }
    Date nextWeekday (int weekday, bool allowSameDay) const;
    int daysInMonth() const;
    Date firstOfMonth() const { return { year, month, 1 }; }
    Date plusMonths (int months) const;

    juce::String weekdayShort() const;  // "Sun"
    juce::String weekdayLong() const;   // "Sunday"
    juce::String monthShort() const;    // "Nov"
    juce::String monthLong() const;     // "November"
    juce::String pretty() const;        // "Sun, Nov 15"
    juce::String prettyLong() const;    // "Sunday, November 15"
    juce::String monthYear() const;     // "November 2026"

    bool operator== (const Date& o) const { return serial() == o.serial(); }
    bool operator!= (const Date& o) const { return ! operator== (o); }
    bool operator<  (const Date& o) const { return serial() <  o.serial(); }
    bool operator<= (const Date& o) const { return serial() <= o.serial(); }
    bool operator>  (const Date& o) const { return serial() >  o.serial(); }
    bool operator>= (const Date& o) const { return serial() >= o.serial(); }
};

bool dateInRange (const juce::String& key, const juce::String& fromKey, const juce::String& toKey);

/** "9:00" -> 540. Returns -1 when the text is not a time. */
int minutesOf (const juce::String& clock);

/** 540 -> "9:00" (24-hour clock, no leading zero). */
juce::String clockText (int minutesFromMidnight);

/** 300 -> "5:00", 2100 -> "35:00". */
juce::String lengthText (int seconds);

/** Current local time as an ISO string, used for message timestamps. */
juce::String nowIso();
} // namespace hmd
