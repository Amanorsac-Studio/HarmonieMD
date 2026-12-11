#include "AudioEngine.h"

namespace hmd
{
AudioEngine::AudioEngine()
{
    mixL.assign (2048, 0.0f);
    mixR.assign (2048, 0.0f);
    writerThread.startThread();
}

AudioEngine::~AudioEngine()
{
    stopRecording();
    devices.removeAudioCallback (this);
    devices.closeAudioDevice();
    writerThread.stopThread (2000);
}

juce::String AudioEngine::initialise (const juce::String& savedStateXml)
{
    std::unique_ptr<juce::XmlElement> state;
    if (savedStateXml.isNotEmpty())
        state = juce::parseXML (savedStateXml);

    auto error = devices.initialise (1, 2, state.get(), true);
    devices.addAudioCallback (this);
    if (auto* d = devices.getCurrentAudioDevice())
        currentRate = d->getCurrentSampleRate();
    return error;
}

juce::String AudioEngine::saveState() const
{
    if (auto xml = devices.createStateXml())
        return xml->toString();
    return {};
}

bool AudioEngine::hasOutput() const
{
    auto* d = devices.getCurrentAudioDevice();
    return d != nullptr && d->getActiveOutputChannels().countNumberOfSetBits() > 0;
}

bool AudioEngine::hasInput() const
{
    auto* d = devices.getCurrentAudioDevice();
    return d != nullptr && d->getActiveInputChannels().countNumberOfSetBits() > 0;
}

juce::String AudioEngine::deviceDescription() const
{
    auto* d = devices.getCurrentAudioDevice();
    if (d == nullptr)
        return "No audio device";
    return d->getName() + " · "_u + juce::String (d->getCurrentSampleRate() / 1000.0, 1) + " kHz · "_u
         + juce::String (d->getCurrentBufferSizeSamples()) + " samples";
}

// ---------------------------------------------------------------------------
// Tracks
// ---------------------------------------------------------------------------
std::vector<float> AudioEngine::computePeaks (const float* data, int numSamples, double rate)
{
    const int step = juce::jmax (1, (int) (rate / 100.0));
    std::vector<float> peaks;
    peaks.reserve ((size_t) (numSamples / step + 1));
    for (int i = 0; i < numSamples; i += step)
    {
        float p = 0.0f;
        for (int j = i; j < juce::jmin (numSamples, i + step); ++j)
            p = juce::jmax (p, std::abs (data[j]));
        peaks.push_back (p);
    }
    return peaks;
}

int AudioEngine::addTrack (const juce::String& name, const juce::AudioBuffer<float>& mono, double sourceRate,
                           juce::Colour colour, juce::int64 offsetSamples, bool isTake, const juce::File& file)
{
    auto t = std::make_unique<Track>();
    const double rate = currentRate.load();

    // Mono or stereo; anything wider is folded to its first two channels.
    const int chans = juce::jlimit (1, 2, mono.getNumChannels());
    if (std::abs (sourceRate - rate) > 1.0 && mono.getNumSamples() > 0)
    {
        const double ratio = sourceRate / rate;
        const int outLen = (int) (mono.getNumSamples() / ratio);
        t->data.setSize (chans, outLen);
        for (int ch = 0; ch < chans; ++ch)
        {
            juce::LagrangeInterpolator interp;
            interp.process (ratio, mono.getReadPointer (ch), t->data.getWritePointer (ch), outLen);
        }
    }
    else if (mono.getNumChannels() > 2)
    {
        t->data.setSize (2, mono.getNumSamples());
        for (int ch = 0; ch < 2; ++ch)
            t->data.copyFrom (ch, 0, mono, ch, 0, mono.getNumSamples());
    }
    else
    {
        t->data.makeCopyOf (mono);
    }

    t->info.name = name;
    t->info.colour = colour;
    t->info.offset = offsetSamples;
    t->info.length = t->data.getNumSamples();
    t->info.isTake = isTake;
    t->info.file = file;
    t->info.peaks = computePeaks (t->data.getReadPointer (0), t->data.getNumSamples(), rate);

    const juce::ScopedLock sl (lock);
    tracks.push_back (std::move (t));
    return (int) tracks.size() - 1;
}

void AudioEngine::clearTracks()
{
    std::vector<std::unique_ptr<Track>> old;
    {
        const juce::ScopedLock sl (lock);
        old.swap (tracks);
        loadedSessionKey = {};
    }
}

int AudioEngine::numTracks() const
{
    const juce::ScopedLock sl (lock);
    return (int) tracks.size();
}

AudioEngine::TrackInfo AudioEngine::trackInfo (int index) const
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        return tracks[(size_t) index]->info;
    return {};
}

void AudioEngine::setGain (int index, float gain)
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        tracks[(size_t) index]->info.gain = gain;
}

void AudioEngine::setMute (int index, bool m)
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        tracks[(size_t) index]->info.mute = m;
}

void AudioEngine::setPan (int index, float p)
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        tracks[(size_t) index]->info.pan = juce::jlimit (-1.0f, 1.0f, p);
}

void AudioEngine::updateEq (Track& t, int band)
{
    const float db = band == 0 ? t.info.eqBass : band == 1 ? t.info.eqMid : t.info.eqTreble;
    t.filter[band] = eq::make ((eq::Band) band, db, currentRate.load());
    t.eqActive = std::abs (t.info.eqBass) > 0.01f || std::abs (t.info.eqMid) > 0.01f || std::abs (t.info.eqTreble) > 0.01f;
}

void AudioEngine::setEq (int index, int band, float db)
{
    if (band < 0 || band > 2) return;
    db = juce::jlimit (-12.0f, 12.0f, db);
    const juce::ScopedLock sl (lock);
    if (! juce::isPositiveAndBelow (index, (int) tracks.size())) return;
    auto& t = *tracks[(size_t) index];
    (band == 0 ? t.info.eqBass : band == 1 ? t.info.eqMid : t.info.eqTreble) = db;
    updateEq (t, band);
}

void AudioEngine::setLane (int index, const juce::String& lane)
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        tracks[(size_t) index]->info.lane = lane;
}

void AudioEngine::setSolo (int index, bool s)
{
    const juce::ScopedLock sl (lock);
    if (juce::isPositiveAndBelow (index, (int) tracks.size()))
        tracks[(size_t) index]->info.solo = s;
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------
void AudioEngine::play()
{
    if (playing)
        return;
    const double rate = currentRate.load();
    const auto beat = (juce::int64) (rate * 60.0 / juce::jmax (30.0, bpm.load()));
    const auto countIn = clickOn.load() ? beat * beatsPerBarValue.load() * countInBars.load() : 0;
    position = position.load() - countIn;
    playing = true;
}

void AudioEngine::stop()
{
    playing = false;
    if (position.load() < 0)
        position = 0;
    if (recording)
        stopRecording();
}

void AudioEngine::setPositionSeconds (double seconds)
{
    position = (juce::int64) (juce::jmax (0.0, seconds) * currentRate.load());
}

double AudioEngine::positionSeconds() const
{
    return (double) position.load() / currentRate.load();
}

double AudioEngine::lengthSeconds() const
{
    const juce::ScopedLock sl (lock);
    juce::int64 end = 0;
    for (auto& t : tracks)
        end = juce::jmax (end, t->info.offset + t->info.length);
    return (double) end / currentRate.load();
}

void AudioEngine::setLoop (double startSeconds, double endSeconds)
{
    const double rate = currentRate.load();
    loopStart = (juce::int64) (startSeconds * rate);
    loopEnd = (juce::int64) (endSeconds * rate);
    loopEnabled = endSeconds > startSeconds;
}

void AudioEngine::clearLoop() { loopEnabled = false; }

std::pair<double, double> AudioEngine::loopRange() const
{
    const double rate = currentRate.load();
    return { (double) loopStart.load() / rate, (double) loopEnd.load() / rate };
}

void AudioEngine::setClick (bool enabled, double newBpm, int newBeatsPerBar)
{
    clickOn = enabled;
    bpm = juce::jlimit (30.0, 260.0, newBpm);
    beatsPerBarValue = juce::jlimit (1, 12, newBeatsPerBar);
}

std::pair<int, int> AudioEngine::barBeat() const
{
    const double rate = currentRate.load();
    const auto beatLen = rate * 60.0 / juce::jmax (30.0, bpm.load());
    const auto beats = (juce::int64) std::floor ((double) juce::jmax ((juce::int64) 0, position.load()) / beatLen);
    const int bpb = beatsPerBarValue.load();
    return { (int) (beats / bpb) + 1, (int) (beats % bpb) + 1 };
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------
bool AudioEngine::startRecording (const juce::File& destination, juce::String& error)
{
    if (! hasInput())
    {
        error = "No audio input is available. Choose an input in Settings > Audio.";
        return false;
    }

    stopRecording();
    destination.getParentDirectory().createDirectory();
    destination.deleteFile();

    std::unique_ptr<juce::OutputStream> stream (destination.createOutputStream());
    if (stream == nullptr)
    {
        error = "Couldn't create the take file.";
        return false;
    }

    juce::WavAudioFormat wav;
    std::unique_ptr<juce::OutputStream> outStream (stream.release());
    auto options = juce::AudioFormatWriterOptions().withSampleRate (currentRate.load()).withNumChannels (1).withBitsPerSample (24);
    std::unique_ptr<juce::AudioFormatWriter> created = wav.createWriterFor (outStream, options);
    if (created == nullptr)
    {
        error = "Couldn't create a WAV writer.";
        return false;
    }
    auto* writer = created.release();   // handed to the threaded writer below, which owns it
    {
        const juce::ScopedLock sl (writerLock);
        threadedWriter = std::make_unique<juce::AudioFormatWriter::ThreadedWriter> (writer, writerThread, 32768);
        recordFile = destination;
        recordStartSample = juce::jmax ((juce::int64) 0, position.load());
    }

    recording = true;
    if (! playing)
        play();
    return true;
}

void AudioEngine::stopRecording()
{
    if (! recording.exchange (false))
        return;

    juce::File finished;
    juce::int64 start = 0;
    {
        const juce::ScopedLock sl (writerLock);
        threadedWriter.reset();   // flushes and closes the file
        finished = recordFile;
        start = recordStartSample;
    }

    // Place the take where the player actually played it.
    const auto latencySamples = (juce::int64) (latencyMs.load() * currentRate.load() / 1000.0);
    const auto offset = start - latencySamples;

    if (onTakeFinished)
    {
        auto cb = onTakeFinished;
        juce::MessageManager::callAsync ([cb, finished, offset] { cb (finished, offset); });
    }
}

void AudioEngine::audition (int midiNote)
{
    auditionPos = 0;
    auditionHz = 440.0 * std::pow (2.0, (midiNote - 69) / 12.0);
}

void AudioEngine::renderOffline (float* left, float* right, int numSamples)
{
    float* outs[] = { left, right };
    audioDeviceIOCallbackWithContext (nullptr, 0, outs, 2, numSamples, {});
}

// ---------------------------------------------------------------------------
// Latency test
// ---------------------------------------------------------------------------
bool AudioEngine::startLatencyTest (std::function<void (latency::Result)> done)
{
    if (! hasInput() || ! hasOutput() || latencyActive)
        return false;

    const double rate = currentRate.load();
    probe = latency::makeProbe (rate);
    capture.setSize (1, (int) (rate * 1.0));
    capture.clear();
    captureWritePos = 0;
    probeStart = (int) (rate * 0.1);
    latencyDone = std::move (done);
    stop();
    latencyActive = true;
    return true;
}

// ---------------------------------------------------------------------------
// Audio thread
// ---------------------------------------------------------------------------
void AudioEngine::audioDeviceAboutToStart (juce::AudioIODevice* device)
{
    currentRate = device->getCurrentSampleRate();
    const juce::ScopedLock sl (lock);
    for (auto& t : tracks)
        for (int b = 0; b < 3; ++b)
            updateEq (*t, b);
}

void AudioEngine::audioDeviceStopped() {}

void AudioEngine::renderTracks (float* const* outputs, int numOutputs, int start, int numSamples, juce::int64 pos)
{
    bool anySolo = false;
    for (auto& t : tracks)
        anySolo = anySolo || t->info.solo;

    const bool stereoOut = numOutputs >= 2 && outputs[0] != nullptr && outputs[1] != nullptr;
    const int block = (int) mixL.size();

    for (auto& tp : tracks)
    {
        auto& t = *tp;
        const auto& info = t.info;
        if (info.mute || (anySolo && ! info.solo) || info.gain <= 0.0f)
            continue;

        // Equal-power pan. A stereo source keeps its own image and the pan acts as balance.
        const float angle = (info.pan + 1.0f) * juce::MathConstants<float>::pi * 0.25f;
        const bool stereoSource = t.data.getNumChannels() > 1;
        const float gl = stereoSource ? info.gain * juce::jmin (1.0f, 1.0f - info.pan)
                                      : info.gain * std::cos (angle) * juce::MathConstants<float>::sqrt2;
        const float gr = stereoSource ? info.gain * juce::jmin (1.0f, 1.0f + info.pan)
                                      : info.gain * std::sin (angle) * juce::MathConstants<float>::sqrt2;
        const auto* srcL = t.data.getReadPointer (0);
        const auto* srcR = t.data.getReadPointer (stereoSource ? 1 : 0);

        for (int base = 0; base < numSamples; base += block)
        {
            const int n = juce::jmin (block, numSamples - base);
            bool any = false;
            for (int i = 0; i < n; ++i)
            {
                const auto s = pos + base + i - info.offset;
                if (s < 0 || s >= info.length)
                {
                    mixL[(size_t) i] = mixR[(size_t) i] = 0.0f;
                    continue;
                }
                any = true;
                mixL[(size_t) i] = srcL[s] * gl;
                mixR[(size_t) i] = srcR[s] * gr;
            }
            if (! any && ! t.eqActive)
                continue;

            if (t.eqActive)
                for (int i = 0; i < n; ++i)
                {
                    float l = mixL[(size_t) i], r = mixR[(size_t) i];
                    for (int b = 0; b < 3; ++b)
                    {
                        if (std::abs ((b == 0 ? info.eqBass : b == 1 ? info.eqMid : info.eqTreble)) < 0.01f) continue;
                        l = t.state[0][b].process (t.filter[b], l);
                        r = t.state[1][b].process (t.filter[b], r);
                    }
                    mixL[(size_t) i] = l;
                    mixR[(size_t) i] = r;
                }

            const int o = start + base;
            if (stereoOut)
            {
                for (int i = 0; i < n; ++i) { outputs[0][o + i] += mixL[(size_t) i]; outputs[1][o + i] += mixR[(size_t) i]; }
                for (int ch = 2; ch < numOutputs; ++ch)
                    if (outputs[ch] != nullptr)
                        for (int i = 0; i < n; ++i) outputs[ch][o + i] += (mixL[(size_t) i] + mixR[(size_t) i]) * 0.5f;
            }
            else
            {
                for (int ch = 0; ch < numOutputs; ++ch)
                    if (outputs[ch] != nullptr)
                        for (int i = 0; i < n; ++i) outputs[ch][o + i] += (mixL[(size_t) i] + mixR[(size_t) i]) * 0.5f;
            }
        }
    }
}

void AudioEngine::renderClick (float* const* outputs, int numOutputs, int start, int numSamples, juce::int64 pos)
{
    const double rate = currentRate.load();
    const double beatLen = rate * 60.0 / juce::jmax (30.0, bpm.load());
    const int bpb = beatsPerBarValue.load();
    const int clickLen = (int) (rate * 0.03);

    for (int i = 0; i < numSamples; ++i)
    {
        const auto p = pos + i;
        // Position within the current beat, valid for negative (count-in) positions too.
        const double beats = (double) p / beatLen;
        const auto beatIndex = (juce::int64) std::floor (beats);
        const auto into = (int) ((beats - (double) beatIndex) * beatLen);
        if (into >= clickLen)
            continue;

        const bool accent = ((beatIndex % bpb) + bpb) % bpb == 0;
        const double hz = accent ? 1600.0 : 1000.0;
        const double env = std::exp (-(double) into / (rate * 0.008));
        const float v = (float) (0.35 * env * std::sin (juce::MathConstants<double>::twoPi * hz * into / rate));
        for (int ch = 0; ch < numOutputs; ++ch)
            if (outputs[ch] != nullptr)
                outputs[ch][start + i] += v;
    }
}

void AudioEngine::audioDeviceIOCallbackWithContext (const float* const* inputs, int numInputs,
                                                    float* const* outputs, int numOutputs, int numSamples,
                                                    const juce::AudioIODeviceCallbackContext&)
{
    for (int ch = 0; ch < numOutputs; ++ch)
        if (outputs[ch] != nullptr)
            juce::FloatVectorOperations::clear (outputs[ch], numSamples);

    const float* in = (numInputs > 0 && inputs[0] != nullptr) ? inputs[0] : nullptr;

    // Input meter
    if (in != nullptr)
    {
        float peak = 0.0f;
        for (int i = 0; i < numSamples; ++i)
            peak = juce::jmax (peak, std::abs (in[i]));
        inputPeak = juce::jmax (peak, inputPeak.load() * 0.85f);
    }

    // Latency test owns the device while it runs.
    if (latencyActive)
    {
        for (int i = 0; i < numSamples; ++i)
        {
            const int idx = captureWritePos + i;
            const int p = idx - probeStart;
            if (juce::isPositiveAndBelow (p, probe.getNumSamples()))
                for (int ch = 0; ch < numOutputs; ++ch)
                    if (outputs[ch] != nullptr)
                        outputs[ch][i] = probe.getSample (0, p);
            if (in != nullptr && idx < capture.getNumSamples())
                capture.setSample (0, idx, in[i]);
        }
        captureWritePos += numSamples;
        if (captureWritePos >= capture.getNumSamples())
        {
            latencyActive = false;
            auto done = latencyDone;
            auto rec = capture;
            auto pr = probe;
            const int start = probeStart;
            const double rate = currentRate.load();
            juce::MessageManager::callAsync ([done, rec, pr, start, rate]
            {
                auto r = latency::detect (rec.getReadPointer (0), rec.getNumSamples(), pr, start, rate);
                if (done) done (r);
            });
        }
        return;
    }

    // A note the MD clicked in the editor.
    if (const double hz = auditionHz.load(); hz > 0.0)
    {
        const double rate = currentRate.load();
        int pos = auditionPos.load();
        const int len = (int) (rate * 0.6);
        for (int i = 0; i < numSamples && pos < len; ++i, ++pos)
        {
            const double t = pos / rate;
            const double env = juce::jmin (1.0, t / 0.005) * std::exp (-t / 0.25);
            const float v = (float) (0.2 * env * (std::sin (juce::MathConstants<double>::twoPi * hz * t) + 0.4 * std::sin (juce::MathConstants<double>::twoPi * 2.0 * hz * t)));
            for (int ch = 0; ch < numOutputs; ++ch)
                if (outputs[ch] != nullptr)
                    outputs[ch][i] += v;
        }
        auditionPos = pos;
        if (pos >= len) auditionHz = 0.0;
    }

    if (monitoring && in != nullptr)
        for (int ch = 0; ch < numOutputs; ++ch)
            if (outputs[ch] != nullptr)
                juce::FloatVectorOperations::add (outputs[ch], in, numSamples);

    if (! playing)
        return;

    const juce::ScopedTryLock sl (lock);
    if (! sl.isLocked())
        return;

    int done = 0;
    while (done < numSamples)
    {
        auto pos = position.load();
        int chunk = numSamples - done;

        if (loopEnabled && pos >= 0 && pos < loopEnd.load())
            chunk = (int) juce::jmin ((juce::int64) chunk, loopEnd.load() - pos);

        if (pos >= 0)
            renderTracks (outputs, numOutputs, done, chunk, pos);
        if (clickOn || pos < 0)
            renderClick (outputs, numOutputs, done, chunk, pos);

        if (recording && in != nullptr && pos >= 0)
        {
            const juce::ScopedTryLock wl (writerLock);
            if (wl.isLocked() && threadedWriter != nullptr)
            {
                const float* chans[] = { in + done };
                threadedWriter->write (chans, chunk);
            }
        }

        pos += chunk;
        if (loopEnabled && ! recording && pos >= loopEnd.load())
            pos = loopStart.load();
        position = pos;
        done += chunk;
    }

    // Stop at the end unless recording (recording can run past the last track).
    if (! recording && ! loopEnabled)
    {
        juce::int64 end = 0;
        for (auto& t : tracks)
            end = juce::jmax (end, t->info.offset + t->info.length);
        if (end > 0 && position.load() >= end)
        {
            playing = false;
            position = 0;
        }
    }
}
} // namespace hmd
