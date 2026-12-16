#include "Separation/Splitter.h"
#include <iostream>

// Same folder the app uses (Amanorsac File & Data Conventions, see Store::machineStateDir).
static juce::File modelsDir()
{
   #if JUCE_WINDOWS
    auto base = juce::File::getSpecialLocation (juce::File::windowsLocalAppData);
   #elif JUCE_MAC
    auto base = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile ("Application Support");
   #else
    auto base = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
   #endif
    return base.getChildFile ("Amanorsac Studio/HarmonieMD/models");
}

int main (int argc, char** argv)
{
    if (argc < 3)
    {
        std::cout << "usage: HarmonieSplit <audio file> <output folder> [model folder]\n";
        return 2;
    }
    const juce::File in = juce::File::getCurrentWorkingDirectory().getChildFile (argv[1]);
    const juce::File out = juce::File::getCurrentWorkingDirectory().getChildFile (argv[2]);
    const juce::File models = argc > 3 ? juce::File::getCurrentWorkingDirectory().getChildFile (argv[3])
                                       : modelsDir();

    hmd::sep::Splitter splitter (models);
    auto progress = [] (float f, const juce::String& what) { std::cout << "\r" << what << " " << (int) (f * 100) << "%   " << std::flush; };
    if (! splitter.modelsReady())
    {
        if (auto e = splitter.downloadModels (progress, {}); e.isNotEmpty()) { std::cerr << "\n" << e << "\n"; return 1; }
        std::cout << "\n";
    }
    hmd::sep::Stereo mix;
    if (auto e = hmd::sep::Splitter::load (in, mix); e.isNotEmpty()) { std::cerr << e << "\n"; return 1; }
    std::cout << "Loaded " << mix.size() / 44100.0 << " s\n";

    const auto t0 = juce::Time::getMillisecondCounterHiRes();
    try
    {
        auto p = splitter.split (mix, progress, {});
        std::cout << "\nSplit in " << (juce::Time::getMillisecondCounterHiRes() - t0) / 1000.0 << " s\n";
        hmd::sep::Splitter::writeWav (out.getChildFile ("instrumental.wav"), p.instrumental);
        hmd::sep::Splitter::writeWav (out.getChildFile ("vocals.wav"), p.vocals);
        hmd::sep::Splitter::writeWav (out.getChildFile ("lead_vocal.wav"), p.lead);
        hmd::sep::Splitter::writeWav (out.getChildFile ("backing_vocals.wav"), p.backing);
        hmd::sep::Splitter::writeFlac (out.getChildFile ("lead_vocal.flac"), p.lead);
    }
    catch (const std::exception& e) { std::cerr << "\n" << e.what() << "\n"; return 1; }
    return 0;
}
