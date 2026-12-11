#include "Cloud/UploadPrep.h"

namespace hmd::cloud
{
/** Uploads must fit the storage plan (50 MB per file) and stay playable everywhere. */
struct UploadTests : juce::UnitTest
{
    UploadTests() : juce::UnitTest ("Upload preparation", "HarmonieMD") {}

    static juce::File writeWav (const juce::File& f, double seconds, double rate, int channels, int bits)
    {
        f.deleteFile();
        std::unique_ptr<juce::OutputStream> out (f.createOutputStream());
        juce::WavAudioFormat wav;
        auto w = wav.createWriterFor (out, juce::AudioFormatWriterOptions().withSampleRate (rate).withNumChannels (channels).withBitsPerSample (bits));
        const int block = 48000;
        juce::AudioBuffer<float> buf (channels, block);
        juce::Random rng (7);
        const auto total = (juce::int64) (seconds * rate);
        for (juce::int64 pos = 0; pos < total; pos += block)
        {
            const int n = (int) juce::jmin<juce::int64> (block, total - pos);
            for (int c = 0; c < channels; ++c)
                for (int i = 0; i < n; ++i)   // a voice-like tone plus breath noise, so FLAC can't squash it to nothing
                    buf.setSample (c, i, 0.3f * std::sin ((float) (pos + i) * 0.031f * (1.0f + 0.1f * (float) c)) + 0.05f * (rng.nextFloat() - 0.5f));
            w->writeFromAudioSampleBuffer (buf, 0, n);
        }
        return f;
    }

    static std::unique_ptr<juce::AudioFormatReader> readBack (const PreparedAudio& p, juce::AudioFormatManager& fm)
    {
        auto stream = std::make_unique<juce::MemoryInputStream> (p.data, false);
        return std::unique_ptr<juce::AudioFormatReader> (fm.createReaderFor (std::move (stream)));
    }

    void runTest() override
    {
        auto dir = juce::File::getSpecialLocation (juce::File::tempDirectory).getChildFile ("hmd-upload-tests");
        dir.createDirectory();
        juce::AudioFormatManager fm;
        fm.registerBasicFormats();

        beginTest ("a big 24-bit stereo DAW export fits as a voice part");
        {
            auto big = writeWav (dir.getChildFile ("Alto 1 - Glory.wav"), 300.0, 48000.0, 2, 24);
            expect (big.getSize() > maxUploadBytes, "the test file should be over the limit");
            auto p = prepareForUpload (big, "alto_l");
            expect (p.error.isEmpty(), p.error);
            expectEquals (p.ext, juce::String (".flac"));
            expect ((juce::int64) p.data.getSize() <= maxUploadBytes);
            auto r = readBack (p, fm);
            expect (r != nullptr, "the stored file must decode");
            if (r != nullptr)
            {
                expectEquals ((int) r->numChannels, 1);
                expectWithinAbsoluteError ((double) r->lengthInSamples / r->sampleRate, 300.0, 0.1);
            }
            expectWithinAbsoluteError (p.duration, 300.0, 0.01);
            expectEquals ((int) p.peaks.size(), 1500);
        }

        beginTest ("the Song track keeps stereo");
        {
            auto p = prepareForUpload (dir.getChildFile ("Alto 1 - Glory.wav"), "song");
            expect (p.error.isEmpty(), p.error);
            expect ((juce::int64) p.data.getSize() <= maxUploadBytes);
            auto r = readBack (p, fm);
            expect (r != nullptr && r->numChannels == 2);
        }

        beginTest ("a file that already fits is stored exactly as it is");
        {
            auto small = writeWav (dir.getChildFile ("tenor take.wav"), 20.0, 44100.0, 1, 16);
            auto p = prepareForUpload (small, "tenor_l");
            expect (p.error.isEmpty());
            expect (! p.converted);
            expectEquals ((juce::int64) p.data.getSize(), small.getSize());
            expectEquals (p.contentType, juce::String ("audio/wav"));
        }

        beginTest ("a file that isn't audio gets a clear message");
        {
            auto txt = dir.getChildFile ("notes.txt");
            txt.replaceWithText ("not audio");
            auto p = prepareForUpload (txt, "alto_l");
            expect (p.error.contains ("Export it from your DAW"));
            expect (p.data.getSize() == 0);
        }
        dir.deleteRecursively();
    }
};

static UploadTests uploadTests;
} // namespace hmd::cloud
