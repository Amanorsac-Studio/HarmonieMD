#include "UploadPrep.h"

namespace hmd::cloud
{
bool isStereoLane (const juce::String& k)
{
    return k == "song" || k == "instrumental" || k == "lead_vocal" || k == "backing_vocals";
}

namespace
{
    constexpr int previewBins = 1500;   // same as webPeaks()
    constexpr int block = 32768;

    /** One streaming pass for the waveform preview (mono mix, peak per bin). */
    std::vector<float> streamPeaks (juce::AudioFormatReader& r)
    {
        std::vector<float> peaks ((size_t) previewBins, 0.0f);
        const auto len = r.lengthInSamples;
        const int ch = (int) juce::jmax (1u, r.numChannels);
        juce::AudioBuffer<float> buf (ch, block);
        for (juce::int64 pos = 0; pos < len; pos += block)
        {
            const int n = (int) juce::jmin<juce::int64> (block, len - pos);
            r.read (&buf, 0, n, pos, true, ch > 1);
            for (int i = 0; i < n; ++i)
            {
                float v = 0.0f;
                for (int c = 0; c < ch; ++c) v = juce::jmax (v, std::abs (buf.getSample (c, i)));
                const auto bin = (size_t) juce::jlimit<juce::int64> (0, previewBins - 1, (pos + i) * previewBins / juce::jmax<juce::int64> (1, len));
                peaks[bin] = juce::jmax (peaks[bin], v);
            }
        }
        for (auto& p : peaks) if (p < 0.012f) p = 0.0f;
        return peaks;
    }

    juce::String typeFor (const juce::String& ext)
    {
        if (ext == ".mp3") return "audio/mpeg";
        if (ext == ".flac") return "audio/flac";
        if (ext == ".wav") return "audio/wav";
        return "application/octet-stream";
    }

    /** Streams the reader through an optional resampler into a 16-bit FLAC. */
    bool encodeFlac (juce::AudioFormatReader& reader, int outCh, double rate, juce::MemoryBlock& out)
    {
        out.reset();
        juce::FlacAudioFormat flac;
        std::unique_ptr<juce::OutputStream> stream = std::make_unique<juce::MemoryOutputStream> (out, false);
        auto opts = juce::AudioFormatWriterOptions().withSampleRate (rate).withNumChannels (outCh).withBitsPerSample (16);
        auto writer = flac.createWriterFor (stream, opts);
        if (writer == nullptr) return false;

        const int inCh = (int) juce::jmax (1u, reader.numChannels);
        const double ratio = reader.sampleRate / rate;
        juce::AudioFormatReaderSource src (&reader, false);
        juce::ResamplingAudioSource resampler (&src, false, inCh);
        resampler.setResamplingRatio (ratio);
        resampler.prepareToPlay (block, rate);
        src.prepareToPlay (block, reader.sampleRate);

        const auto total = (juce::int64) std::ceil ((double) reader.lengthInSamples / ratio);
        juce::AudioBuffer<float> in (inCh, block), mix (outCh, block);
        for (juce::int64 done = 0; done < total; done += block)
        {
            const int n = (int) juce::jmin<juce::int64> (block, total - done);
            juce::AudioSourceChannelInfo info (&in, 0, n);
            if (std::abs (ratio - 1.0) < 1.0e-9) src.getNextAudioBlock (info);
            else resampler.getNextAudioBlock (info);
            for (int c = 0; c < outCh; ++c)
            {
                mix.clear (c, 0, n);
                if (outCh == 1 && inCh > 1)                       // fold to mono
                    for (int ic = 0; ic < inCh; ++ic) mix.addFrom (0, 0, in, ic, 0, n, 1.0f / (float) inCh);
                else
                    mix.copyFrom (c, 0, in, juce::jmin (c, inCh - 1), 0, n);
            }
            if (! writer->writeFromAudioSampleBuffer (mix, 0, n)) return false;
        }
        writer.reset();   // flushes into `out`
        return out.getSize() > 0;
    }
}

PreparedAudio prepareForUpload (const juce::File& file, const juce::String& trackKey, juce::int64 maxBytes)
{
    PreparedAudio res;
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
    if (reader == nullptr || reader->lengthInSamples <= 0 || reader->sampleRate <= 0)
    {
        res.error = "\"" + file.getFileName() + "\" isn't audio HarmonieMD can read. Export it from your DAW as WAV, FLAC or MP3.";
        return res;
    }
    res.duration = (double) reader->lengthInSamples / reader->sampleRate;
    res.peaks = streamPeaks (*reader);

    // Already fine: keep the file exactly as the person made it.
    const auto ext = file.getFileExtension().toLowerCase();
    if ((ext == ".wav" || ext == ".flac" || ext == ".mp3") && file.getSize() <= maxBytes)
    {
        if (! file.loadFileAsData (res.data)) { res.error = "Couldn't read \"" + file.getFileName() + "\"."; return res; }
        res.ext = ext;
        res.contentType = typeFor (ext);
        return res;
    }

    const int outCh = isStereoLane (trackKey) && reader->numChannels > 1 ? 2 : 1;
    for (double rate : { 48000.0, 44100.0, 32000.0, 24000.0, 16000.0 })
    {
        if (rate > reader->sampleRate + 1.0) continue;
        // FLAC of singing and band audio is rarely under 45% of raw 16-bit; skip rates that can't fit.
        const double estimate = res.duration * rate * outCh * 2.0 * 0.45;
        if (estimate > (double) maxBytes) continue;
        if (! encodeFlac (*reader, outCh, rate, res.data)) { res.error = "Couldn't convert \"" + file.getFileName() + "\"."; return res; }
        if ((juce::int64) res.data.getSize() <= maxBytes)
        {
            res.ext = ".flac";
            res.contentType = "audio/flac";
            res.converted = true;
            return res;
        }
    }
    res.data.reset();
    res.error = "\"" + file.getFileName() + "\" is too long to store (" + juce::String (juce::roundToInt (res.duration / 60.0))
              + " minutes). Split it into parts under 20 minutes.";
    return res;
}
} // namespace hmd::cloud
