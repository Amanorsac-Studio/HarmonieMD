#include "Mdx.h"
#include "Fft.h"
#include <onnxruntime_cxx_api.h>
#include <cmath>
#include <thread>
#include <algorithm>

namespace hmd::sep
{
namespace
{
    constexpr int hop = 1024;
    constexpr double overlap = 0.25;

    std::vector<float> hanning (int length)   // numpy.hanning (symmetric)
    {
        std::vector<float> w ((size_t) length, 1.0f);
        if (length > 1)
            for (int i = 0; i < length; ++i)
                w[(size_t) i] = (float) (0.5 - 0.5 * std::cos (2 * 3.14159265358979323846 * i / (length - 1)));
        return w;
    }
}

struct MdxModel::Impl
{
    MdxSpec spec;
    int frames = 0, chunk = 0, bins = 0;
    FftPlan fft;
    std::vector<double> window;
    Ort::Env env { ORT_LOGGING_LEVEL_WARNING, "hmd" };
    std::unique_ptr<Ort::Session> session;
    std::string inName, outName;

    explicit Impl (MdxSpec s) : spec (std::move (s)), fft (spec.nFft)
    {
        frames = 1 << spec.dimT;
        chunk = hop * (frames - 1);
        bins = spec.nFft / 2 + 1;
        window.resize ((size_t) spec.nFft);
        for (int i = 0; i < spec.nFft; ++i)   // periodic Hann, as torch.hann_window
            window[(size_t) i] = 0.5 - 0.5 * std::cos (2 * 3.14159265358979323846 * i / spec.nFft);
    }

    void open()
    {
        if (session) return;
        Ort::SessionOptions opts;
        opts.SetIntraOpNumThreads (std::max (1, (int) std::thread::hardware_concurrency() - 1));
        opts.SetInterOpNumThreads (1);
        opts.SetGraphOptimizationLevel (GraphOptimizationLevel::ORT_ENABLE_ALL);
        // The network is memory-hungry; skipping the arena keeps it from growing one huge block.
        opts.DisableCpuMemArena();
        opts.DisableMemPattern();
#if JUCE_WINDOWS
        const std::wstring path = spec.modelPath.getFullPathName().toWideCharPointer();
#else
        const std::string path = spec.modelPath.getFullPathName().toStdString();
#endif
        session = std::make_unique<Ort::Session> (env, path.c_str(), opts);
        Ort::AllocatorWithDefaultOptions alloc;
        inName = session->GetInputNameAllocated (0, alloc).get();
        outName = session->GetOutputNameAllocated (0, alloc).get();
    }

    /** [4][dimF][frames] planes: L-real, L-imag, R-real, R-imag. */
    void stft (const float* left, const float* right, std::vector<float>& out)
    {
        const int nFft = spec.nFft, dimF = spec.dimF, pad = nFft / 2, length = chunk;
        out.assign ((size_t) 4 * (size_t) dimF * (size_t) frames, 0.0f);
        std::vector<double> re ((size_t) nFft), im ((size_t) nFft);
        auto at = [&] (const float* x, int i)
        {
            int j = i - pad;
            if (j < 0) j = -j;
            else if (j >= length) j = 2 * length - 2 - j;
            return (double) x[j];
        };
        for (int t = 0; t < frames; ++t)
        {
            const int start = t * hop;
            for (int i = 0; i < nFft; ++i)
            {
                re[(size_t) i] = at (left, start + i) * window[(size_t) i];
                im[(size_t) i] = at (right, start + i) * window[(size_t) i];
            }
            fft.forward (re.data(), im.data());
            for (int f = 0; f < dimF; ++f)
            {
                const int k2 = f == 0 ? 0 : nFft - f;
                const double lr = (re[(size_t) f] + re[(size_t) k2]) / 2;
                const double li = (im[(size_t) f] - im[(size_t) k2]) / 2;
                const double rr = (im[(size_t) f] + im[(size_t) k2]) / 2;
                const double ri = (re[(size_t) k2] - re[(size_t) f]) / 2;
                auto idx = [&] (int plane) { return ((size_t) plane * (size_t) dimF + (size_t) f) * (size_t) frames + (size_t) t; };
                out[idx (0)] = (float) lr; out[idx (1)] = (float) li;
                out[idx (2)] = (float) rr; out[idx (3)] = (float) ri;
            }
        }
    }

    void istft (const float* spec4, std::vector<float>& left, std::vector<float>& right)
    {
        const int nFft = spec.nFft, dimF = spec.dimF, pad = nFft / 2;
        const int total = nFft + hop * (frames - 1);
        std::vector<double> accL ((size_t) total, 0.0), accR ((size_t) total, 0.0), envelope ((size_t) total, 0.0);
        std::vector<double> re ((size_t) nFft), im ((size_t) nFft);
        for (int t = 0; t < frames; ++t)
        {
            std::fill (re.begin(), re.end(), 0.0);
            std::fill (im.begin(), im.end(), 0.0);
            for (int f = 0; f < bins; ++f)
            {
                double lr = 0, li = 0, rr = 0, ri = 0;
                if (f < dimF)
                {
                    auto idx = [&] (int plane) { return ((size_t) plane * (size_t) dimF + (size_t) f) * (size_t) frames + (size_t) t; };
                    lr = spec4[idx (0)]; li = spec4[idx (1)]; rr = spec4[idx (2)]; ri = spec4[idx (3)];
                }
                re[(size_t) f] = lr - ri;
                im[(size_t) f] = li + rr;
                if (f > 0 && f < nFft - f)
                {
                    re[(size_t) (nFft - f)] = lr + ri;
                    im[(size_t) (nFft - f)] = rr - li;
                }
            }
            fft.inverse (re.data(), im.data());
            const int start = t * hop;
            for (int i = 0; i < nFft; ++i)
            {
                accL[(size_t) (start + i)] += re[(size_t) i] * window[(size_t) i];
                accR[(size_t) (start + i)] += im[(size_t) i] * window[(size_t) i];
                envelope[(size_t) (start + i)] += window[(size_t) i] * window[(size_t) i];
            }
        }
        const int length = hop * (frames - 1);
        left.assign ((size_t) length, 0.0f);
        right.assign ((size_t) length, 0.0f);
        for (int i = 0; i < length; ++i)
        {
            const double e = envelope[(size_t) (pad + i)];
            const double g = e > 1e-8 ? 1.0 / e : 0.0;
            left[(size_t) i] = (float) (accL[(size_t) (pad + i)] * g);
            right[(size_t) i] = (float) (accR[(size_t) (pad + i)] * g);
        }
    }

    void runPiece (const float* l, const float* r, std::vector<float>& outL, std::vector<float>& outR)
    {
        std::vector<float> spec4;
        stft (l, r, spec4);
        // UVR silences the three lowest bins before the network sees them.
        for (int c = 0; c < 4; ++c)
            for (int f = 0; f < 3; ++f)
                std::fill_n (spec4.begin() + (ptrdiff_t) (((size_t) c * (size_t) spec.dimF + (size_t) f) * (size_t) frames), frames, 0.0f);

        open();
        const int64_t shape[] = { 1, 4, spec.dimF, frames };
        auto mem = Ort::MemoryInfo::CreateCpu (OrtArenaAllocator, OrtMemTypeDefault);
        auto input = Ort::Value::CreateTensor<float> (mem, spec4.data(), spec4.size(), shape, 4);
        const char* inNames[] = { inName.c_str() };
        const char* outNames[] = { outName.c_str() };
        auto result = session->Run (Ort::RunOptions { nullptr }, inNames, &input, 1, outNames, 1);
        istft (result[0].GetTensorData<float>(), outL, outR);
    }
};

MdxModel::MdxModel (MdxSpec s) : impl (std::make_unique<Impl> (std::move (s))) {}
MdxModel::~MdxModel() = default;

Stereo MdxModel::separate (const std::vector<float>& left, const std::vector<float>& right,
                           const std::function<void (float)>& progress, const std::function<bool()>& cancelled)
{
    auto& m = *impl;
    try
    {
        const int nFft = m.spec.nFft, chunk = m.chunk, trim = nFft / 2, gen = chunk - 2 * trim;
        const size_t length = left.size();
        const size_t pad = (size_t) gen + (size_t) trim - (length % (size_t) gen);
        const size_t total = (size_t) trim + length + pad;

        std::vector<float> mixL (total, 0.0f), mixR (total, 0.0f);
        std::copy (left.begin(), left.end(), mixL.begin() + trim);
        std::copy (right.begin(), right.end(), mixR.begin() + trim);

        const size_t step = (size_t) std::floor ((1.0 - overlap) * chunk);
        std::vector<double> outL (total, 0.0), outR (total, 0.0), divider (total, 0.0);
        const auto fullWindow = hanning (chunk);
        const size_t pieces = (total + step - 1) / step;
        std::vector<float> pieceL ((size_t) chunk), pieceR ((size_t) chunk), yL, yR;

        size_t done = 0;
        for (size_t start = 0; start < total; start += step)
        {
            if (cancelled && cancelled()) return {};
            const size_t end = std::min (start + (size_t) chunk, total);
            const size_t actual = end - start;
            std::fill (pieceL.begin(), pieceL.end(), 0.0f);
            std::fill (pieceR.begin(), pieceR.end(), 0.0f);
            std::copy (mixL.begin() + (ptrdiff_t) start, mixL.begin() + (ptrdiff_t) end, pieceL.begin());
            std::copy (mixR.begin() + (ptrdiff_t) start, mixR.begin() + (ptrdiff_t) end, pieceR.begin());
            m.runPiece (pieceL.data(), pieceR.data(), yL, yR);
            const auto window = actual == (size_t) chunk ? fullWindow : hanning ((int) actual);
            for (size_t i = 0; i < actual; ++i)
            {
                outL[start + i] += (double) yL[i] * window[i];
                outR[start + i] += (double) yR[i] * window[i];
                divider[start + i] += window[i];
            }
            ++done;
            if (progress) progress ((float) done / (float) pieces);
        }

        Stereo out;
        out.l.resize (length);
        out.r.resize (length);
        for (size_t i = 0; i < length; ++i)
        {
            const double d = divider[(size_t) trim + i];
            const double g = d > 1e-8 ? m.spec.compensate / d : 0.0;
            out.l[i] = (float) (outL[(size_t) trim + i] * g);
            out.r[i] = (float) (outR[(size_t) trim + i] * g);
        }
        return out;
    }
    catch (const Ort::Exception& e)
    {
        throw std::runtime_error (std::string ("The separation model failed: ") + e.what());
    }
}
} // namespace hmd::sep
