#pragma once

#include <juce_core/juce_core.h>
#include <functional>
#include <memory>
#include <vector>

namespace hmd::sep
{
struct MdxSpec
{
    juce::File modelPath;
    int nFft = 5120, dimF = 2048, dimT = 8;
    float compensate = 1.025f;
};

struct Stereo
{
    std::vector<float> l, r;
    size_t size() const { return l.size(); }
};

/** An MDX-Net separation model (the kind Ultimate Vocal Remover ships) on ONNX Runtime.
    A port of Easy Stems' mdx.cjs: same STFT, windowing and overlap-add, so results match. */
class MdxModel
{
public:
    explicit MdxModel (MdxSpec);
    ~MdxModel();

    /** Separates 44.1 kHz stereo. Returns the model's own stem, already scaled by its
        compensation gain (for the quick model that is the instrumental, for the karaoke
        model it is everything but the lead). Returns an empty result if cancelled.
        Throws std::runtime_error with a readable message on failure. */
    Stereo separate (const std::vector<float>& left, const std::vector<float>& right,
                     const std::function<void (float)>& progress, const std::function<bool()>& cancelled);

private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
} // namespace hmd::sep
