#include "Splitter.h"

namespace hmd::sep
{
namespace
{
    struct ModelInfo { const char* file; const char* url; juce::int64 bytes; juce::int64 minBytes; };
    const char* const repo = "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/";
    // Both models are 52,786,726 bytes as published; a file much smaller than that was cut off.
    const ModelInfo quickInfo   { "UVR-MDX-NET-Inst_Main.onnx", "UVR-MDX-NET-Inst_Main.onnx", 52786726, 52 * 1000 * 1000 };
    const ModelInfo karaokeInfo { "UVR_MDXNET_KARA_2.onnx",     "UVR_MDXNET_KARA_2.onnx",     52786726, 52 * 1000 * 1000 };

    MdxSpec quickSpec (const juce::File& f)   { return { f, 5120, 2048, 8, 1.025f }; }
    MdxSpec karaokeSpec (const juce::File& f) { return { f, 5120, 2048, 8, 1.065f }; }

    bool present (const juce::File& f, juce::int64 minBytes) { return f.existsAsFile() && f.getSize() >= minBytes; }

    juce::String fetch (const ModelInfo& m, const juce::File& dest, float from, float to,
                        const Splitter::Progress& progress, const Splitter::Cancelled& cancelled)
    {
        dest.getParentDirectory().createDirectory();
        auto stream = juce::URL (juce::String (repo) + m.url).createInputStream (
            juce::URL::InputStreamOptions (juce::URL::ParameterHandling::inAddress).withConnectionTimeoutMs (20000).withNumRedirectsToFollow (8));
        if (stream == nullptr)
            return "Can't download the separation model. Check your internet connection.";

        const auto tmp = dest.getSiblingFile (dest.getFileName() + ".part");
        tmp.deleteFile();
        const juce::int64 announced = stream->getTotalLength();   // what the server says it will send
        juce::int64 total = announced > 0 ? announced : m.bytes;
        juce::int64 got = 0;
        {
            // The file must be closed before it is renamed: Windows refuses to move an open file.
            juce::FileOutputStream out (tmp);
            if (out.failedToOpen())
                return "Can't write the model to disk (" + tmp.getFullPathName() + "): " + out.getStatus().getErrorMessage();

            std::vector<char> buf (1 << 16);
            while (! stream->isExhausted())
            {
                if (cancelled && cancelled()) { out.flush(); return "Cancelled."; }
                const int n = stream->read (buf.data(), (int) buf.size());
                if (n < 0) return "The download was interrupted.";
                if (n == 0) break;
                if (! out.write (buf.data(), (size_t) n))
                    return "Can't write the model to disk: " + out.getStatus().getErrorMessage();
                got += n;
                if (progress) progress (from + (to - from) * (float) juce::jmin<double> (1.0, (double) got / (double) total), "Downloading the separation models (first time only)");
            }
            out.flush();
        }
        if (got < m.minBytes || (announced > 0 && got != announced))
        {
            tmp.deleteFile();
            return "The model download was incomplete. Check your connection and try again.";
        }
        dest.deleteFile();
        if (! tmp.moveFileTo (dest))
        {
            // Some Windows setups (antivirus scanning the new file) block a rename for a moment; copy instead.
            if (! tmp.copyFileTo (dest))
                return "Couldn't save the model to " + dest.getFullPathName() + ". Check that the folder is writable and has 110 MB free.";
            tmp.deleteFile();
        }
        return {};
    }
}

bool Splitter::modelsReady() const
{
    return present (modelFile (quickInfo.file), quickInfo.minBytes) && present (modelFile (karaokeInfo.file), karaokeInfo.minBytes);
}

juce::int64 Splitter::downloadSize()
{
    return quickInfo.bytes + karaokeInfo.bytes;
}

juce::String Splitter::downloadModels (const Progress& progress, const Cancelled& cancelled)
{
    if (! present (modelFile (quickInfo.file), quickInfo.minBytes))
        if (auto e = fetch (quickInfo, modelFile (quickInfo.file), 0.0f, 0.5f, progress, cancelled); e.isNotEmpty()) return e;
    if (! present (modelFile (karaokeInfo.file), karaokeInfo.minBytes))
        if (auto e = fetch (karaokeInfo, modelFile (karaokeInfo.file), 0.5f, 1.0f, progress, cancelled); e.isNotEmpty()) return e;
    return {};
}

juce::String Splitter::load (const juce::File& file, Stereo& out)
{
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
    if (reader == nullptr || reader->lengthInSamples <= 0)
        return "Couldn't read that audio file.";

    const int n = (int) reader->lengthInSamples;
    juce::AudioBuffer<float> b (2, n);
    reader->read (&b, 0, n, 0, true, true);
    if (reader->numChannels < 2)
        b.copyFrom (1, 0, b, 0, 0, n);

    if (std::abs (reader->sampleRate - sampleRate) > 0.5)
    {
        const double ratio = reader->sampleRate / sampleRate;
        const int outLen = (int) (n / ratio);
        out.l.assign ((size_t) outLen, 0.0f);
        out.r.assign ((size_t) outLen, 0.0f);
        juce::LagrangeInterpolator a, c;
        a.process (ratio, b.getReadPointer (0), out.l.data(), outLen);
        c.process (ratio, b.getReadPointer (1), out.r.data(), outLen);
    }
    else
    {
        out.l.assign (b.getReadPointer (0), b.getReadPointer (0) + n);
        out.r.assign (b.getReadPointer (1), b.getReadPointer (1) + n);
    }
    return {};
}

Splitter::Parts Splitter::split (const Stereo& mix, const Progress& progress, const Cancelled& cancelled)
{
    if (! modelsReady())
        throw std::runtime_error ("The separation models haven't been downloaded yet.");

    Parts p;
    if (! quick) quick = std::make_unique<MdxModel> (quickSpec (modelFile (quickInfo.file)));
    if (! karaoke) karaoke = std::make_unique<MdxModel> (karaokeSpec (modelFile (karaokeInfo.file)));

    // Quick network: the instrumental. The vocals are what is left.
    p.instrumental = quick->separate (mix.l, mix.r, [&] (float f) { if (progress) progress (f * 0.5f, "Finding the vocals"); }, cancelled);
    if (p.instrumental.size() == 0 || (cancelled && cancelled())) return {};
    p.vocals.l.resize (mix.size());
    p.vocals.r.resize (mix.size());
    for (size_t i = 0; i < mix.size(); ++i)
    {
        p.vocals.l[i] = mix.l[i] - p.instrumental.l[i];
        p.vocals.r[i] = mix.r[i] - p.instrumental.r[i];
    }

    // Karaoke network on the vocals: it keeps the backing vocals; the lead is what is removed.
    p.backing = karaoke->separate (p.vocals.l, p.vocals.r, [&] (float f) { if (progress) progress (0.5f + f * 0.5f, "Splitting lead from backing vocals"); }, cancelled);
    if (p.backing.size() == 0 || (cancelled && cancelled())) return {};
    p.lead.l.resize (mix.size());
    p.lead.r.resize (mix.size());
    for (size_t i = 0; i < mix.size(); ++i)
    {
        p.lead.l[i] = p.vocals.l[i] - p.backing.l[i];
        p.lead.r[i] = p.vocals.r[i] - p.backing.r[i];
    }
    if (progress) progress (1.0f, "Done");
    return p;
}

bool Splitter::writeWav (const juce::File& file, const Stereo& s, int bits)
{
    file.getParentDirectory().createDirectory();
    file.deleteFile();
    std::unique_ptr<juce::OutputStream> stream (file.createOutputStream());
    if (stream == nullptr) return false;
    juce::WavAudioFormat wav;
    auto opts = juce::AudioFormatWriterOptions().withSampleRate (sampleRate).withNumChannels (2).withBitsPerSample (bits);
    auto writer = wav.createWriterFor (stream, opts);
    if (writer == nullptr) return false;
    const float* ch[] = { s.l.data(), s.r.data() };
    return writer->writeFromFloatArrays (ch, 2, (int) s.size());
}

bool Splitter::writeFlac (const juce::File& file, const Stereo& st, int bits)
{
    file.getParentDirectory().createDirectory();
    file.deleteFile();
    std::unique_ptr<juce::OutputStream> stream (file.createOutputStream());
    if (stream == nullptr) return false;
    juce::FlacAudioFormat flac;
    auto opts = juce::AudioFormatWriterOptions().withSampleRate (sampleRate).withNumChannels (2).withBitsPerSample (bits);
    auto writer = flac.createWriterFor (stream, opts);
    if (writer == nullptr) return false;
    const float* ch[] = { st.l.data(), st.r.data() };
    return writer->writeFromFloatArrays (ch, 2, (int) st.size());
}
} // namespace hmd::sep
