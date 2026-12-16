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
# ONNX Runtime (stem separation). Use HARMONIE_ORT_DIR for a local copy, else the
# official prebuilt package for this platform is downloaded at configure time.
# ---------------------------------------------------------------------------
set(HARMONIE_ORT_VERSION "1.22.0")
set(HARMONIE_ORT_DIR "" CACHE PATH "Path to an extracted ONNX Runtime package (optional)")
if(NOT HARMONIE_ORT_DIR)
    if(WIN32)
        set(_ort_pkg "onnxruntime-win-x64-${HARMONIE_ORT_VERSION}.zip")
    elseif(APPLE)
        set(_ort_pkg "onnxruntime-osx-universal2-${HARMONIE_ORT_VERSION}.tgz")
    else()
        set(_ort_pkg "onnxruntime-linux-x64-${HARMONIE_ORT_VERSION}.tgz")
    endif()
    # Two sources for the same official build: the GitHub release package first, and if that
    # can't be fetched (it has returned 404 for every version at times), Microsoft's NuGet package.
    set(_ort_root "${CMAKE_BINARY_DIR}/_deps/onnxruntime-${HARMONIE_ORT_VERSION}")
    if(NOT EXISTS "${_ort_root}/include/onnxruntime_cxx_api.h")
        file(REMOVE_RECURSE "${_ort_root}" "${_ort_root}-tmp")
        file(MAKE_DIRECTORY "${_ort_root}-tmp")
        set(_ort_url "https://github.com/microsoft/onnxruntime/releases/download/v${HARMONIE_ORT_VERSION}/${_ort_pkg}")
        message(STATUS "ONNX Runtime: downloading ${_ort_url}")
        file(DOWNLOAD "${_ort_url}" "${_ort_root}-tmp/${_ort_pkg}" STATUS _ort_status TLS_VERIFY ON)
        list(GET _ort_status 0 _ort_code)
        if(_ort_code EQUAL 0)
            file(ARCHIVE_EXTRACT INPUT "${_ort_root}-tmp/${_ort_pkg}" DESTINATION "${_ort_root}-tmp/x")
            file(GLOB _ort_top "${_ort_root}-tmp/x/onnxruntime-*")
            file(RENAME "${_ort_top}" "${_ort_root}")
        else()
            message(STATUS "ONNX Runtime: GitHub download failed (${_ort_status}); using the NuGet package instead")
            if(WIN32)
                set(_ort_rid "win-x64")
            elseif(APPLE)
                message(FATAL_ERROR "ONNX Runtime could not be downloaded. Set HARMONIE_ORT_DIR to an extracted package.")
            else()
                set(_ort_rid "linux-x64")
            endif()
            file(DOWNLOAD "https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/${HARMONIE_ORT_VERSION}/microsoft.ml.onnxruntime.${HARMONIE_ORT_VERSION}.nupkg"
                 "${_ort_root}-tmp/ort.zip" STATUS _ort_status TLS_VERIFY ON
                 EXPECTED_HASH SHA256=d571e63a2329baacb713f441e65ad75284de354db6e1ac435fe4bebbb417986a)
            list(GET _ort_status 0 _ort_code)
            if(NOT _ort_code EQUAL 0)
                message(FATAL_ERROR "ONNX Runtime could not be downloaded from GitHub or NuGet (${_ort_status}). Set HARMONIE_ORT_DIR to an extracted package.")
            endif()
            file(ARCHIVE_EXTRACT INPUT "${_ort_root}-tmp/ort.zip" DESTINATION "${_ort_root}-tmp/x"
                 PATTERNS "build/native/include/*" "runtimes/${_ort_rid}/native/*")
            file(MAKE_DIRECTORY "${_ort_root}")
            file(RENAME "${_ort_root}-tmp/x/build/native/include" "${_ort_root}/include")
            file(RENAME "${_ort_root}-tmp/x/runtimes/${_ort_rid}/native" "${_ort_root}/lib")
            if(NOT WIN32)   # the release package names the library by its SONAME; NuGet does not
                file(RENAME "${_ort_root}/lib/libonnxruntime.so" "${_ort_root}/lib/libonnxruntime.so.1")
            endif()
        endif()
        file(REMOVE_RECURSE "${_ort_root}-tmp")
    endif()
    set(HARMONIE_ORT_DIR "${_ort_root}")
endif()

add_library(HarmonieOrt SHARED IMPORTED GLOBAL)
set_target_properties(HarmonieOrt PROPERTIES INTERFACE_INCLUDE_DIRECTORIES "${HARMONIE_ORT_DIR}/include")
if(WIN32)
    set_target_properties(HarmonieOrt PROPERTIES
        IMPORTED_IMPLIB "${HARMONIE_ORT_DIR}/lib/onnxruntime.lib"
        IMPORTED_LOCATION "${HARMONIE_ORT_DIR}/lib/onnxruntime.dll")
    set(HARMONIE_ORT_RUNTIME_FILES "${HARMONIE_ORT_DIR}/lib/onnxruntime.dll")
elseif(APPLE)
    set_target_properties(HarmonieOrt PROPERTIES IMPORTED_LOCATION "${HARMONIE_ORT_DIR}/lib/libonnxruntime.${HARMONIE_ORT_VERSION}.dylib")
    set(HARMONIE_ORT_RUNTIME_FILES "${HARMONIE_ORT_DIR}/lib/libonnxruntime.${HARMONIE_ORT_VERSION}.dylib")
else()
    # The app asks for the SONAME (libonnxruntime.so.1), so that is the name we ship.
    set_target_properties(HarmonieOrt PROPERTIES IMPORTED_LOCATION "${HARMONIE_ORT_DIR}/lib/libonnxruntime.so.1"
        IMPORTED_SONAME "libonnxruntime.so.1")
    set(HARMONIE_ORT_RUNTIME_FILES "${HARMONIE_ORT_DIR}/lib/libonnxruntime.so.1")
endif()

set(HARMONIE_SEPARATION_SOURCES
    Source/Separation/Fft.cpp
    Source/Separation/Mdx.cpp
    Source/Separation/Splitter.cpp
    Source/Separation/Transcriber.cpp)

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
    Source/Logic/Harmony.cpp
    Source/Audio/LatencyDetector.cpp
    Source/Audio/PartSynth.cpp
    Source/Cloud/Supabase.cpp
    Source/Cloud/CloudTypes.cpp
    Source/Cloud/UploadPrep.cpp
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
    JUCE_USE_MP3AUDIOFORMAT=1
    JUCE_LOAD_CURL_SYMBOLS_LAZILY=0
    JUCE_DISPLAY_SPLASH_SCREEN=0
    JUCE_STRICT_REFCOUNTEDPOINTER=1)

# ---------------------------------------------------------------------------
# Bundled fonts and icon
# ---------------------------------------------------------------------------
juce_add_binary_data(HarmonieAssets
    NAMESPACE HarmonieAssets
    SOURCES
        Resources/fonts/Inter-Regular.ttf
        Resources/fonts/Inter-SemiBold.ttf
        Resources/fonts/Inter-Bold.ttf
        Resources/icon.png
        Resources/basic_pitch_nmp.onnx)

# ---------------------------------------------------------------------------
# The app
# ---------------------------------------------------------------------------
juce_add_gui_app(HarmonieMD
    PRODUCT_NAME "HarmonieMD"
    COMPANY_NAME "Amanorsac Studio"
    COMPANY_WEBSITE "https://amanorsac.studio"
    COMPANY_EMAIL "hello@amanorsac.studio"
    COMPANY_COPYRIGHT "Copyright Amanorsac Studio"
    BUNDLE_ID "com.harmoniemd.app"
    HARDENED_RUNTIME_ENABLED TRUE
    HARDENED_RUNTIME_OPTIONS "com.apple.security.device.audio-input"
    VERSION ${PROJECT_VERSION}
    ICON_BIG Resources/icon.png
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "HarmonieMD records your part in Studio and measures your audio latency.")

file(GLOB HARMONIE_UI_SOURCES CONFIGURE_DEPENDS
    Source/UI/*.cpp
    Source/UI/Pages/*.cpp)

target_sources(HarmonieMD PRIVATE
    ${HARMONIE_CORE_SOURCES}
    ${HARMONIE_SEPARATION_SOURCES}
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
        HarmonieOrt
        juce::juce_gui_extra
        juce::juce_audio_utils
        juce::juce_audio_devices
        juce::juce_audio_formats
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags)

# Ship the ONNX Runtime library next to the app.
add_custom_command(TARGET HarmonieMD POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different ${HARMONIE_ORT_RUNTIME_FILES} $<TARGET_FILE_DIR:HarmonieMD>
    COMMAND_EXPAND_LISTS)
if(APPLE)
    set_target_properties(HarmonieMD PROPERTIES BUILD_RPATH "@executable_path;@executable_path/../Frameworks")
elseif(UNIX)
    set_target_properties(HarmonieMD PROPERTIES BUILD_RPATH "$ORIGIN" INSTALL_RPATH "$ORIGIN")
endif()

# ---------------------------------------------------------------------------
# Command-line stem splitter, used to test separation on real audio:
#   HarmonieSplit <audio file> <output folder> [model folder]
# ---------------------------------------------------------------------------
juce_add_console_app(HarmonieSplit PRODUCT_NAME "HarmonieSplit")
target_sources(HarmonieSplit PRIVATE ${HARMONIE_SEPARATION_SOURCES} Tools/SplitMain.cpp)
target_include_directories(HarmonieSplit PRIVATE Source)
target_compile_definitions(HarmonieSplit PRIVATE ${HARMONIE_DEFINITIONS})
target_link_libraries(HarmonieSplit
    PRIVATE HarmonieOrt juce::juce_core juce::juce_audio_basics juce::juce_audio_formats
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
add_custom_command(TARGET HarmonieSplit POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different ${HARMONIE_ORT_RUNTIME_FILES} $<TARGET_FILE_DIR:HarmonieSplit>
    COMMAND_EXPAND_LISTS)
if(UNIX AND NOT APPLE)
    set_target_properties(HarmonieSplit PROPERTIES BUILD_RPATH "$ORIGIN")
endif()

# Command-line harmony generator, for checking results on real songs.
juce_add_console_app(HarmonieHarmony PRODUCT_NAME "HarmonieHarmony")
target_sources(HarmonieHarmony PRIVATE ${HARMONIE_SEPARATION_SOURCES} Source/Logic/Harmony.cpp Tools/HarmonyMain.cpp)
target_include_directories(HarmonieHarmony PRIVATE Source)
target_compile_definitions(HarmonieHarmony PRIVATE ${HARMONIE_DEFINITIONS})
target_link_libraries(HarmonieHarmony
    PRIVATE HarmonieOrt juce::juce_core juce::juce_audio_basics juce::juce_audio_formats
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
add_custom_command(TARGET HarmonieHarmony POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different ${HARMONIE_ORT_RUNTIME_FILES} $<TARGET_FILE_DIR:HarmonieHarmony>
    COMMAND_EXPAND_LISTS)
if(UNIX AND NOT APPLE)
    set_target_properties(HarmonieHarmony PROPERTIES BUILD_RPATH "$ORIGIN")
endif()

# ---------------------------------------------------------------------------
# Tests: a console runner for the core logic
# ---------------------------------------------------------------------------
juce_add_console_app(HarmonieTests PRODUCT_NAME "HarmonieTests")

target_sources(HarmonieTests PRIVATE
    ${HARMONIE_CORE_SOURCES}
    Source/Audio/AudioEngine.cpp
    Tests/TestMain.cpp
    Tests/ModelTests.cpp
    Tests/SchedulingTests.cpp
    Tests/MusicTests.cpp
    Tests/AudioTests.cpp
    Tests/CloudTests.cpp
    Tests/UploadTests.cpp
    Tests/HarmonyTests.cpp
    Source/Separation/Fft.cpp)

target_include_directories(HarmonieTests PRIVATE Source)
target_compile_definitions(HarmonieTests PRIVATE ${HARMONIE_DEFINITIONS})

target_link_libraries(HarmonieTests
    PRIVATE
        juce::juce_core
        juce::juce_data_structures
        juce::juce_audio_basics
        juce::juce_audio_formats
        juce::juce_audio_devices
        juce::juce_graphics
        $<$<BOOL:${HARMONIE_USE_CURL}>:CURL::libcurl>
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_warning_flags)

enable_testing()
add_test(NAME HarmonieTests COMMAND HarmonieTests)
