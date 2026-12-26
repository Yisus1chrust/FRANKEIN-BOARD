cmake_minimum_required(VERSION 3.22)
project(FrankeinBoard VERSION 3.0.0)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Fetch or locate JUCE 8 (configure JUCE_DIR or FetchContent in Abacus AI build step)
if(DEFINED ENV{JUCE_DIR})
    add_subdirectory($ENV{JUCE_DIR} JUCE)
else()
    include(FetchContent)
    FetchContent_Declare(
        JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG 8.0.4
    )
    FetchContent_MakeAvailable(JUCE)
endif()

file(GLOB_RECURSE WEBUI_FILES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/../../dist/*")
if(WEBUI_FILES STREQUAL "")
    message(FATAL_ERROR "dist/ is empty. Run npm run build before configuring JUCE targets.")
endif()
juce_add_binary_data(FrankeinBoardWebUI SOURCES ${WEBUI_FILES})

juce_add_plugin(FrankeinBoard
    COMPANY_NAME "Modular Sound Technologies"
    BUNDLE_ID "com.modularsoundtech.frankeinboard"
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    PLUGIN_MANUFACTURER_CODE Mst8
    PLUGIN_CODE FrkB
    FORMATS VST3 AU Standalone
    PRODUCT_NAME "FRANKEIN-BOARD"
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
)


# Native bridge shim (FrankeinBridge.js) embedded as a C++ raw string, regenerated when the .js changes.
set(FRANKEIN_BRIDGE_JS_SRC "${CMAKE_CURRENT_SOURCE_DIR}/Source/FrankeinBridge.js")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${FRANKEIN_BRIDGE_JS_SRC}")
file(READ "${FRANKEIN_BRIDGE_JS_SRC}" FRANKEIN_BRIDGE_JS)
set(FRANKEIN_GENERATED_DIR "${CMAKE_CURRENT_BINARY_DIR}/frankein_generated")
file(WRITE "${FRANKEIN_GENERATED_DIR}/FrankeinBridgeScript.h.tmp"
     "#pragma once\n// Generated from Source/FrankeinBridge.js by CMake. Do not edit.\nstatic const char* const frankeinBridgeScript = R\"FRKJS(${FRANKEIN_BRIDGE_JS})FRKJS\";\n")
configure_file("${FRANKEIN_GENERATED_DIR}/FrankeinBridgeScript.h.tmp" "${FRANKEIN_GENERATED_DIR}/FrankeinBridgeScript.h" COPYONLY)

set(FRANKEIN_DSP_SOURCES
    Source/PluginProcessor.cpp
    Source/PluginProcessor.h
    Source/RigModel.cpp
    Source/RigModel.h
    Source/RigDsp.cpp
    Source/RigDsp.h
)

target_sources(FrankeinBoard
    PRIVATE
        ${FRANKEIN_DSP_SOURCES}
        Source/PluginEditor.cpp
        Source/PluginEditor.h
)
target_include_directories(FrankeinBoard PRIVATE "${FRANKEIN_GENERATED_DIR}")

if(APPLE)
    # Keeps the WKWebView transparent until the page paints (no white/black first frame).
    target_sources(FrankeinBoard PRIVATE Source/MacWebViewBackground.mm)
    target_link_libraries(FrankeinBoard PRIVATE "-framework WebKit")
endif()

target_compile_definitions(FrankeinBoard
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
)

target_link_libraries(FrankeinBoard
    PRIVATE
        FrankeinBoardWebUI
        juce::juce_audio_utils
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)

# Headless DSP / bridge / state regression tests: cmake -DFRANKEIN_TESTS=ON, then ctest.
option(FRANKEIN_TESTS "Build the FRANKEIN-BOARD headless test runner" OFF)
if(FRANKEIN_TESTS)
    enable_testing()
    juce_add_console_app(FrankeinTests PRODUCT_NAME "FrankeinTests")
    target_sources(FrankeinTests PRIVATE Tests/FrankeinTests.cpp ${FRANKEIN_DSP_SOURCES})
    target_include_directories(FrankeinTests PRIVATE Source)
    target_compile_definitions(FrankeinTests PRIVATE
        FRANKEIN_HEADLESS=1
        JUCE_WEB_BROWSER=0
        JUCE_USE_CURL=0)
    target_link_libraries(FrankeinTests PRIVATE
        juce::juce_audio_processors
        juce::juce_audio_utils
        juce::juce_dsp
        PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_warning_flags)
    add_test(NAME FrankeinTests COMMAND FrankeinTests)
endif()
