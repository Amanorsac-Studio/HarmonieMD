#include "Transcriber.h"
#include <onnxruntime_cxx_api.h>
#include <juce_audio_basics/juce_audio_basics.h>
#include <thread>

namespace hmd::sep
{
namespace
{
    constexpr int modelRate = 22050, hop = 256, window = 43844, overlap = 30 * hop;
}

struct Transcriber::Impl
{
    Ort::Env env { ORT_LOGGING_LEVEL_WARNING, "hmd-notes" };
    std::unique_ptr<Ort::Session> session;
    std::string inName, noteName;
};

Transcriber::Transcriber (const void* model, size_t modelBytes) : impl (std::make_unique<Impl>())
{
    try
    {
        Ort::SessionOptions opts;
        opts.SetIntraOpNumThreads (std::max (1, (int) std::thread::hardware_concurrency() - 1));
        opts.SetGraphOptimizationLevel (GraphOptimizationLevel::ORT_ENABLE_ALL);
        impl->session = std::make_unique<Ort::Session> (impl->env, model, modelBytes, opts);
        Ort::AllocatorWithDefaultOptions alloc;
        impl->inName = impl->session->GetInputNameAllocated (0, alloc).get();
        // Three outputs: contours (264 wide), notes and onsets (88 wide). Notes is "...:1".
        for (size_t i = 0; i < impl->session->GetOutputCount(); ++i)
        {
            const std::string name = impl->session->GetOutputNameAllocated (i, alloc).get();
            if (name.size() >= 2 && name.substr (name.size() - 2) == ":1") impl->noteName = name;
        }
        if (impl->noteName.empty())
            throw std::runtime_error ("The note model has an unexpected layout.");
    }
    catch (const Ort::Exception& e)
    {
        throw std::runtime_error (std::string ("Couldn't load the note model: ") + e.what());
    }
}

Transcriber::~Transcriber() = default;

std::vector<Transcriber::Frame> Transcriber::activations (const float* mono, int numSamples, double rate,
                                                          const std::function<void (float)>& progress, const std::function<bool()>& cancelled)
{
    // To the model's 22.05 kHz.
    std::vector<float> x;
    if (std::abs (rate - modelRate) < 1.0)
        x.assign (mono, mono + numSamples);
    else
    {
        const double ratio = rate / modelRate;
        x.resize ((size_t) (numSamples / ratio));
        // A gentle low-pass first so nothing above 11 kHz folds back when going down.
        std::vector<float> lp ((size_t) numSamples);
        if (ratio > 1.2)
        {
            const int taps = (int) std::ceil (ratio) * 2 + 1;
            for (int i = 0; i < numSamples; ++i)
            {
                float a = 0; int n = 0;
                for (int k = -taps / 2; k <= taps / 2; ++k) if (i + k >= 0 && i + k < numSamples) { a += mono[i + k]; ++n; }
                lp[(size_t) i] = a / (float) n;
            }
        }
        else lp.assign (mono, mono + numSamples);
        juce::LagrangeInterpolator interp;
        interp.process (ratio, lp.data(), x.data(), (int) x.size());
    }

    const int total = (int) x.size();
    const int T = total / hop + 1;
    std::vector<Frame> out ((size_t) T);
    for (auto& f : out) f.fill (0.0f);

    try
    {
        const int step = window - overlap, pad = overlap / 2;
        std::vector<float> buf ((size_t) window);
        auto mem = Ort::MemoryInfo::CreateCpu (OrtArenaAllocator, OrtMemTypeDefault);
        const int64_t shape[] = { 1, window, 1 };
        const char* inNames[] = { impl->inName.c_str() };
        const char* outNames[] = { impl->noteName.c_str() };
        for (int start = -pad; start < total; start += step)
        {
            if (cancelled && cancelled()) return {};
            for (int i = 0; i < window; ++i)
            {
                const int s = start + i;
                buf[(size_t) i] = s >= 0 && s < total ? x[(size_t) s] : 0.0f;
            }
            auto input = Ort::Value::CreateTensor<float> (mem, buf.data(), buf.size(), shape, 3);
            auto result = impl->session->Run (Ort::RunOptions { nullptr }, inNames, &input, 1, outNames, 1);
            const auto dims = result[0].GetTensorTypeAndShapeInfo().GetShape();   // [1, frames, 88]
            const int frames = (int) dims[1];
            const float* data = result[0].GetTensorData<float>();
            // Each window's frames go at their true time (the edges overlap the next window and are dropped).
            for (int j = 15; j < frames - 15; ++j)
            {
                const int t = (int) std::lround ((double) start / hop + j);
                if (t < 0 || t >= T) continue;
                std::copy_n (data + (size_t) j * 88, 88, out[(size_t) t].begin());
            }
            if (progress) progress (juce::jlimit (0.0f, 1.0f, (float) (start + step) / (float) total));
        }
    }
    catch (const Ort::Exception& e)
    {
        throw std::runtime_error (std::string ("The note model failed: ") + e.what());
    }
    return out;
}
} // namespace hmd::sep
