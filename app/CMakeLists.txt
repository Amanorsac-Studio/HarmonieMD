cmake_minimum_required(VERSION 3.22)

project(HarmonieMD VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS version")
set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "Universal binary on macOS")

# Windows: link the C++ runtime statically so the app runs without installing VC++ redistributables.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

# ---------------------------------------------------------------------------
# JUCE: use a local checkout if HARMONIE_JUCE_DIR is set, otherwise fetch it.
# ---------------------------------------------------------------------------
set(HARMONIE_JUCE_DIR "" CACHE PATH "Path to a local JUCE checkout (optional)")
set(HARMONIE_JUCE_TAG "8.0.9" CACHE STRING "JUCE git tag to fetch")

if(HARMONIE_JUCE_DIR)
    add_subdirectory(${HARMONIE_JUCE_DIR} ${CMAKE_BINARY_DIR}/JUCE EXCLUDE_FROM_ALL)
else()
    include(FetchContent)
    FetchContent_Declare(JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG        ${HARMONIE_JUCE_TAG}
        GIT_SHALLOW    TRUE)
    FetchContent_MakeAvailable(JUCE)
endif()

# ---------------------------------------------------------------------------
# Core sources: data model, planning logic and audio DSP that has no UI.
# Compiled into both the app and the test runner.
# ---------------------------------------------------------------------------
set(HARMONIE_CORE_SOURCES
    Source/Model/Dates.cpp
    Source/Model/Types.cpp
    Source/Model/Seed.cpp
    Source/Model/Store.cpp
    Source/Logic/Scheduling.cpp
    Source/Logic/Planning.cpp
    Source/Logic/Music.cpp
    Source/Logic/Reports.cpp
    Source/Audio/LatencyDetector.cpp
    Source/Audio/PartSynth.cpp
    Source/Cloud/Supabase.cpp
    Source/Cloud/CloudTypes.cpp
    Source/Cloud/CloudStore.cpp)

# HTTPS to Supabase: Windows and macOS use the system network stack; Linux needs libcurl.
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
    set(HARMONIE_USE_CURL 1)
    find_package(CURL REQUIRED)
else()
    set(HARMONIE_USE_CURL 0)
endif()

set(HARMONIE_DEFINITIONS
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=${HARMONIE_USE_CURL}
    JUCE_LOAD_CURL_SYMBOLS_LAZILY=0
    JUCE_DISPLAY_SPLASH_SCREEN=0
    JUCE_STRICT_REFCOUNTEDPOINTER=1)

# ---------------------------------------------------------------------------
# Bundled fonts and icon
# ---------------------------------------------------------------------------
juce_add_binary_data(HarmonieAssets
    NAMESPACE HarmonieAssets
    SOURCES
        Resources/fonts/SourceSans3-Regular.otf
        Resources/fonts/SourceSans3-Semibold.otf
        Resources/fonts/SourceSans3-Bold.otf
        Resources/fonts/SourceSerif4-Semibold.otf
        Resources/fonts/SourceSerif4-Bold.otf
        Resources/icon.png)

# ---------------------------------------------------------------------------
# The app
# ---------------------------------------------------------------------------
juce_add_gui_app(HarmonieMD
    PRODUCT_NAME "HarmonieMD"
    COMPANY_NAME "HarmonieMD"
    BUNDLE_ID "com.harmoniemd.app"
    VERSION ${PROJECT_VERSION}
    ICON_BIG Resources/icon.png
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "HarmonieMD records your part in Studio and measures your audio latency.")

file(GLOB HARMONIE_UI_SOURCES CONFIGURE_DEPENDS
    Source/UI/*.cpp
    Source/UI/Pages/*.cpp)

target_sources(HarmonieMD PRIVATE
    ${HARMONIE_CORE_SOURCES}
    Source/Audio/AudioEngine.cpp
    ${HARMONIE_UI_SOURCES}
    Source/Main.cpp)

target_include_directories(HarmonieMD PRIVATE Source)
target_compile_definitions(HarmonieMD PRIVATE
    ${HARMONIE_DEFINITIONS}
    JUCE_APPLICATION_NAME_STRING="$<TARGET_PROPERTY:HarmonieMD,JUCE_PRODUCT_NAME>"
    JUCE_APPLICATION_VERSION_STRING="$<TARGET_PROPERTY:HarmonieMD,JUCE_VERSION>")

target_link_libraries(HarmonieMD
    PRIVATE
        HarmonieAssets
        juce::juce_gui_extra
        juce::juce_audio_utils
        juce::juce_audio_devices
        juce::juce_audio_formats
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags)

# ---------------------------------------------------------------------------
# Tests: a console runner for the core logic
# ---------------------------------------------------------------------------
juce_add_console_app(HarmonieTests PRODUCT_NAME "HarmonieTests")

target_sources(HarmonieTests PRIVATE
    ${HARMONIE_CORE_SOURCES}
    Tests/TestMain.cpp
    Tests/ModelTests.cpp
    Tests/SchedulingTests.cpp
    Tests/MusicTests.cpp
    Tests/AudioTests.cpp
    Tests/CloudTests.cpp)

target_include_directories(HarmonieTests PRIVATE Source)
target_compile_definitions(HarmonieTests PRIVATE ${HARMONIE_DEFINITIONS})

target_link_libraries(HarmonieTests
    PRIVATE
        juce::juce_core
        juce::juce_data_structures
        juce::juce_audio_basics
        juce::juce_audio_formats
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_warning_flags)

enable_testing()
add_test(NAME HarmonieTests COMMAND HarmonieTests)
