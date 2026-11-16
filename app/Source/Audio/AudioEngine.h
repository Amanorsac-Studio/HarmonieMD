#pragma once

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_formats/juce_audio_formats.h>
#include "LatencyDetector.h"
#include "Eq.h"
#include "../Model/Dates.h"

namespace hmd
{
/** Multitrack playback, click, count-in, looping and recording for Studio, Rehearse and MD mode.

    Tracks are mono and held in memory (rehearsal-length material). The audio thread only
    ever try-locks, so the UI can never cause a dropout. Recorded takes are written to disk
    on a background thread and placed on the timeline minus the measured round-trip latency,
    so they line up with what the player heard. */
class AudioEngine : private juce::AudioIODeviceCallback
{
public:
    AudioEngine();
    ~AudioEngine() override;

    /** Opens the default devices (or the saved setup). Returns an error message, or empty. */
    juce::String initialise (const juce::String& savedStateXml);
    juce::String saveState() const;
    juce::AudioDeviceManager& deviceManager() { return devices; }

    double sampleRate() const { return currentRate.load(); }
    bool hasOutput() const;
    bool hasInput() const;
    juce::String deviceDescription() const;

    // --- Tracks ------------------------------------------------------------------
    struct TrackInfo
    {
        juce::String name;
        juce::Colour colour;
        float gain = 1.0f;
        float pan = 0.0f;                     // -1 left .. 1 right
        float eqBass = 0.0f, eqMid = 0.0f, eqTreble = 0.0f;   // dB, -12..12
        bool mute = false, solo = false, isTake = false;
        juce::String lane;                    // groups several clips under one mixer lane
        juce::int64 offset = 0, length = 0;   // samples at the engine rate
        std::vector<float> peaks;             // ~one value per 1/100 s, for drawing
        juce::File file;
    };

    int addTrack (const juce::String& name, const juce::AudioBuffer<float>& mono, double sourceRate,
                  juce::Colour colour, juce::int64 offsetSamples = 0, bool isTake = false, const juce::File& file = {});
    void clearTracks();
    int numTracks() const;
    TrackInfo trackInfo (int index) const;
    void setGain (int index, float gain);
    void setMute (int index, bool mute);
    void setSolo (int index, bool solo);
    void setPan (int index, float pan);
    /** Sets one band (0 bass, 1 mid, 2 treble) of a track's EQ, in dB. Safe while playing. */
    void setEq (int index, int band, float db);
    void setLane (int index, const juce::String& lane);
    juce::String loadedKey() const { return loadedSessionKey; }
    void setLoadedKey (const juce::String& k) { loadedSessionKey = k; }

    // --- Transport ---------------------------------------------------------------
    void play();
    void stop();
    void togglePlay() { isPlaying() ? stop() : play(); }
    bool isPlaying() const { return playing.load(); }
    void setPositionSeconds (double seconds);
    double positionSeconds() const;
    double lengthSeconds() const;
    bool inCountIn() const { return position.load() < 0; }

    void setLoop (double startSeconds, double endSeconds);
    void clearLoop();
    bool isLooping() const { return loopEnabled.load(); }
    std::pair<double, double> loopRange() const;

    void setClick (bool enabled, double bpm, int beatsPerBar);
    bool clickEnabled() const { return clickOn.load(); }
    double clickBpm() const { return bpm.load(); }
    int beatsPerBar() const { return beatsPerBarValue.load(); }
    void setCountInBars (int bars) { countInBars = juce::jlimit (0, 4, bars); }
    int countInBarsValue() const { return countInBars.load(); }

    /** Bar and beat (1-based) at the current position. */
    std::pair<int, int> barBeat() const;

    // --- Recording ---------------------------------------------------------------
    bool startRecording (const juce::File& destination, juce::String& error);
    void stopRecording();
    bool isRecording() const { return recording.load(); }
    std::function<void (juce::File, juce::int64 startSample)> onTakeFinished;

    float inputLevel() const { return inputPeak.load(); }
    void setSoftwareMonitoring (bool on) { monitoring = on; }

    /** Plays one short piano-like note now, whether or not the song is playing. */
    void audition (int midiNote);

    /** Renders playback into two buffers without a sound device (used by tests). */
    void renderOffline (float* left, float* right, int numSamples);

    // --- Latency -----------------------------------------------------------------
    void setLatencyMs (double ms) { latencyMs = ms; }
    double getLatencyMs() const { return latencyMs.load(); }
    bool startLatencyTest (std::function<void (latency::Result)> done);
    bool latencyTestRunning() const { return latencyActive.load(); }

    static std::vector<float> computePeaks (const float* data, int numSamples, double rate);

private:
    void audioDeviceIOCallbackWithContext (const float* const* inputs, int numInputs,
                                           float* const* outputs, int numOutputs, int numSamples,
                                           const juce::AudioIODeviceCallbackContext&) override;
    void audioDeviceAboutToStart (juce::AudioIODevice*) override;
    void audioDeviceStopped() override;

    void renderTracks (float* const* outputs, int numOutputs, int start, int numSamples, juce::int64 pos);
    void renderClick (float* const* outputs, int numOutputs, int start, int numSamples, juce::int64 pos);

    struct Track
    {
        TrackInfo info;
        juce::AudioBuffer<float> data;
        eq::Biquad filter[3];
        eq::State state[2][3];   // [channel][band]
        bool eqActive = false;
    };
    void updateEq (Track&, int band);
    std::vector<float> mixL, mixR;   // scratch for one block of one track
    std::atomic<double> auditionHz { 0.0 };
    std::atomic<int> auditionPos { 0 };

    juce::AudioDeviceManager devices;
    mutable juce::CriticalSection lock;
    std::vector<std::unique_ptr<Track>> tracks;
    juce::String loadedSessionKey;

    std::atomic<double> currentRate { 48000.0 };
    std::atomic<juce::int64> position { 0 };
    std::atomic<bool> playing { false };
    std::atomic<bool> loopEnabled { false };
    std::atomic<juce::int64> loopStart { 0 }, loopEnd { 0 };
    std::atomic<bool> clickOn { true };
    std::atomic<double> bpm { 72.0 };
    std::atomic<int> beatsPerBarValue { 4 };
    std::atomic<int> countInBars { 1 };
    std::atomic<float> inputPeak { 0.0f };
    std::atomic<bool> monitoring { false };
    std::atomic<double> latencyMs { 0.0 };

    // Recording
    juce::TimeSliceThread writerThread { "HarmonieMD take writer" };
    std::unique_ptr<juce::AudioFormatWriter::ThreadedWriter> threadedWriter;
    juce::CriticalSection writerLock;
    std::atomic<bool> recording { false };
    juce::int64 recordStartSample = 0;
    juce::File recordFile;

    // Latency test
    std::atomic<bool> latencyActive { false };
    juce::AudioBuffer<float> probe, capture;
    int captureWritePos = 0;
    int probeStart = 0;
    std::function<void (latency::Result)> latencyDone;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (AudioEngine)
};
} // namespace hmd
